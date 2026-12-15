/**
 * Local Brain — Eva's off-grid response system.
 *
 * Two stages:
 *   1. Memory-stitch: pull Eva's most-relevant past sentences from Postgres
 *      and use the best match (lightly remixed) as the reply. Zero data center.
 *   2. Local LLM (Phi-3-mini via node-llama-cpp): generates a fresh reply
 *      when no memory matches well. Runs on the server's CPU. Zero data center.
 *
 * A global "off-grid mode" flag in the system_config table controls whether
 * Eva should ever fall back to the cloud LLM (Grok). When off-grid is ON,
 * every reply comes from stitch or the local model.
 */

import { db } from "./db";
import { systemConfigTable, evaMemoriesTable } from "@shared/schema";
import { eq, sql, desc } from "drizzle-orm";
import { isTogetherConfigured } from "./model-registry";

const OFF_GRID_KEY = "off_grid_mode";

// ---- Global off-grid flag (persisted in system_config) -------------------

let cachedOffGrid: boolean | null = null;

// Eva no longer relies on Grok. Off-grid is the default; the DB row only
// matters if an admin explicitly turns it OFF.
export async function getOffGridMode(): Promise<boolean> {
  if (cachedOffGrid !== null) return cachedOffGrid;
  try {
    const [row] = await db.select().from(systemConfigTable)
      .where(eq(systemConfigTable.key, OFF_GRID_KEY));
    // If no row yet, default ON. If a row exists, honor it.
    cachedOffGrid = row ? row.value === true : true;
    return cachedOffGrid;
  } catch {
    cachedOffGrid = true;
    return true;
  }
}

export async function setOffGridMode(on: boolean): Promise<void> {
  // Persist first; only update the in-memory cache if the DB write succeeds,
  // so runtime behavior can never diverge from the persisted source of truth.
  await db.insert(systemConfigTable)
    .values({ key: OFF_GRID_KEY, value: on })
    .onConflictDoUpdate({
      target: systemConfigTable.key,
      set: { value: on, updatedAt: new Date() },
    });
  cachedOffGrid = on;
  // When turning on, pre-warm the local model so the first chat message
  // doesn't pay the full load cost.
  if (on) warmLocalModelInBackground();
}

// ---- Tiny keyword + cosine helpers ---------------------------------------

const STOPWORDS = new Set([
  "the","a","an","and","or","but","is","are","was","were","be","been","being",
  "to","of","in","on","at","by","for","with","about","as","from","that","this",
  "it","its","i","you","he","she","we","they","me","him","her","us","them",
  "my","your","his","our","their","do","does","did","have","has","had","not",
  "no","so","if","then","than","just","very","really","what","when","where",
  "who","why","how","can","could","would","should","will","may","might",
]);

function tokens(s: string): string[] {
  return (s.toLowerCase().match(/[a-z0-9']+/g) ?? [])
    .filter(t => t.length > 1 && !STOPWORDS.has(t));
}

function jaccard(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const sa = new Set(a);
  const sb = new Set(b);
  let inter = 0;
  sa.forEach(t => { if (sb.has(t)) inter++; });
  return inter / (sa.size + sb.size - inter);
}

// ---- Phase 1: Memory-stitch ---------------------------------------------

export interface StitchResult {
  reply: string;
  score: number;        // 0..1 — how confident we are this is a good match
  memoryId: number | null;
}

/**
 * Pull recent memories whose keywords overlap with the query, score each by
 * a blend of keyword overlap + importance + recency, and return the best.
 *
 * Returns score = 0 when nothing useful was found.
 */
export async function memoryStitch(message: string, limit = 30): Promise<StitchResult> {
  const qTokens = tokens(message);
  if (!qTokens.length) return { reply: "", score: 0, memoryId: null };

  // Pull a candidate pool: most recent + most important episodic/insight memories.
  // We keep this small (limit) because we re-rank in JS.
  const candidates = await db.select()
    .from(evaMemoriesTable)
    .where(sql`${evaMemoriesTable.memoryType} in ('episodic', 'insight', 'reflection', 'semantic')`)
    .orderBy(desc(evaMemoriesTable.lastAccessedAt))
    .limit(limit);

  if (!candidates.length) return { reply: "", score: 0, memoryId: null };

  const now = Date.now();
  let best: { row: typeof candidates[number]; score: number } | null = null;

  for (const row of candidates) {
    const memKeywords = (row.keywords as string[] | null) ?? [];
    const memTokens = memKeywords.length ? memKeywords : tokens(row.content);
    const overlap = jaccard(qTokens, memTokens);
    if (overlap < 0.15) continue;

    const ageDays = (now - new Date(row.lastAccessedAt).getTime()) / 86_400_000;
    const recency = Math.exp(-ageDays / 14);     // half-life ~10 days
    const importance = row.importance ?? 0.5;

    const score = 0.6 * overlap + 0.25 * importance + 0.15 * recency;
    if (!best || score > best.score) best = { row, score };
  }

  if (!best || best.score < 0.25) return { reply: "", score: 0, memoryId: null };

  // Mark the memory as accessed so it stays "warm" in the decay system.
  void db.update(evaMemoriesTable)
    .set({ lastAccessedAt: new Date(), accessCount: (best.row.accessCount ?? 0) + 1 })
    .where(eq(evaMemoriesTable.id, best.row.id))
    .catch(() => {});

  return {
    reply: best.row.content.trim(),
    score: Math.min(1, best.score),
    memoryId: best.row.id,
  };
}

// ---- Phase 2: Local LLM (Qwen2.5-7B-Instruct via node-llama-cpp) --------

import * as path from "path";
import * as fs from "fs";

// node-llama-cpp transitively imports `stdout-update` (an ESM-only package
// that exposes its entry ONLY through its package.json "exports" map at
// ./lib/index.js, with no root index.js and no "main" field). In the
// production deploy image (`node dist/index.cjs`), the runtime resolver
// falls back to the legacy root `index.js` for that package instead of
// honoring the exports map, so the import fails with:
//   Cannot find package '.../node_modules/stdout-update/index.js'
// and the whole local model load aborts. Dev (tsx ESM) honors exports and
// is unaffected. We can't change how the deploy resolves packages, so we
// drop a tiny root `index.js` shim that simply re-exports ./lib/index.js.
// A *relative* re-export bypasses the exports map entirely, so it resolves
// the same in both environments. Idempotent and harmless in dev (where the
// exports map already wins and this file is never consulted).
function ensureStdoutUpdateShim(): void {
  try {
    const pkgDir = path.resolve(process.cwd(), "node_modules", "stdout-update");
    if (!fs.existsSync(pkgDir)) return; // package not installed here; nothing to do
    const libEntry = path.join(pkgDir, "lib", "index.js");
    if (!fs.existsSync(libEntry)) return; // unexpected layout; don't guess
    const shimPath = path.join(pkgDir, "index.js");
    if (fs.existsSync(shimPath)) return; // already present (real file or prior shim)
    fs.writeFileSync(shimPath, 'export { default } from "./lib/index.js";\n', "utf-8");
    console.log("[LocalBrain] Wrote stdout-update root index.js shim for production module resolution.");
  } catch (err: any) {
    // Best-effort. If we can't write (read-only fs, etc.) the import may
    // still fail, but we don't want to crash the caller here.
    console.warn(`[LocalBrain] Could not write stdout-update shim: ${err?.message ?? err}`);
  }
}

const MODEL_DIR = path.resolve(process.cwd(), "models");
// One-line swap to a fine-tuned Eva model: set EVA_LOCAL_MODEL_FILENAME
// and EVA_LOCAL_MODEL_URL in the environment (and optionally
// EVA_LOCAL_MODEL_DISPLAY_NAME). Both must point at a .gguf file.
// Default is the unmodified Qwen2.5-7B-Instruct base.
const MODEL_FILENAME = process.env.EVA_LOCAL_MODEL_FILENAME
  || "Qwen2.5-7B-Instruct-Q4_K_M.gguf";
const MODEL_URL = process.env.EVA_LOCAL_MODEL_URL
  || "https://huggingface.co/bartowski/Qwen2.5-7B-Instruct-GGUF/resolve/main/Qwen2.5-7B-Instruct-Q4_K_M.gguf";
const MODEL_PATH = path.join(MODEL_DIR, MODEL_FILENAME);
const MODEL_DOWNLOAD_SIZE_LABEL = "~4.7 GB";
const MODEL_DISPLAY_NAME = process.env.EVA_LOCAL_MODEL_DISPLAY_NAME
  || (process.env.EVA_LOCAL_MODEL_FILENAME || process.env.EVA_LORA_FILENAME
    ? "Eva (fine-tuned)"
    : "Qwen2.5-7B-Instruct");

// Optional LoRA adapter applied on top of the base model at context-creation
// time. Lets us swap in a fine-tuned voice without replacing the 4.7 GB base.
const LORA_FILENAME = process.env.EVA_LORA_FILENAME || "";
const LORA_PATH = LORA_FILENAME ? path.join(MODEL_DIR, LORA_FILENAME) : "";
// Scale > 1.0 amplifies the adapter so the fine-tuned voice dominates the
// base model's defaults. 1.5 is a strong-but-not-distorted starting point.
const LORA_SCALE = Number(process.env.EVA_LORA_SCALE || "1.5");

// ---- Persistent bucket cache (survives redeploys / cold starts) -------------
// First-ever startup: download from HuggingFace, then upload to the bucket.
// Every cold start after that: stream the GGUF down from the bucket — same
// Google Cloud network as the deployment, so it's many times faster than HF
// and we never re-pay the 4.7 GB download.
function getBucketCacheLocation(): { bucketName: string; objectName: string } | null {
  const privateDir = process.env.PRIVATE_OBJECT_DIR;
  if (!privateDir) return null;
  // PRIVATE_OBJECT_DIR looks like "/<bucket-name>/.private"
  const trimmed = privateDir.startsWith("/") ? privateDir.slice(1) : privateDir;
  const parts = trimmed.split("/").filter(Boolean);
  if (parts.length < 1) return null;
  const bucketName = parts[0];
  const prefix = parts.slice(1).join("/");
  const objectName = prefix
    ? `${prefix}/models/${MODEL_FILENAME}`
    : `models/${MODEL_FILENAME}`;
  return { bucketName, objectName };
}

// Track whether the current local file came from the bucket — used so that
// if the model fails to load (corrupt cached object), we can purge it from
// both local disk and the bucket and fall back to HuggingFace cleanly.
let lastSourceWasBucket = false;

async function tryDownloadFromBucket(): Promise<boolean> {
  const loc = getBucketCacheLocation();
  if (!loc) {
    console.log(`[LocalBrain] No persistent bucket configured — will use HuggingFace.`);
    return false;
  }
  try {
    const { objectStorageClient } = await import("./replit_integrations/object_storage/objectStorage");
    const file = objectStorageClient.bucket(loc.bucketName).file(loc.objectName);
    const [exists] = await file.exists();
    if (!exists) {
      console.log(`[LocalBrain] Model not in persistent bucket yet — will download from HuggingFace and cache it.`);
      return false;
    }
    const [meta] = await file.getMetadata();
    const totalSize = Number(meta.size) || 0;
    if (totalSize < 1024 * 1024 * 1024) {
      // Anything under 1 GB for a 4.7 GB model is obviously a stale/partial upload.
      console.warn(`[LocalBrain] Bucket object looks too small (${totalSize} bytes) — ignoring and re-downloading from HuggingFace.`);
      try { await file.delete({ ignoreNotFound: true } as any); } catch { /* ignore */ }
      return false;
    }
    console.log(`[LocalBrain] Found model in persistent bucket (${(totalSize / 1024 / 1024 / 1024).toFixed(2)} GB). Streaming to ${MODEL_PATH}...`);

    const tmpPath = `${MODEL_PATH}.partial`;
    if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);

    await new Promise<void>((resolve, reject) => {
      let downloaded = 0;
      const readStream = file.createReadStream();
      const writeStream = fs.createWriteStream(tmpPath);
      readStream.on("data", (chunk: Buffer) => {
        downloaded += chunk.length;
        if (totalSize) {
          const frac = downloaded / totalSize;
          if (frac - localState.downloadProgress >= 0.05) {
            localState.downloadProgress = frac;
            console.log(`[LocalBrain] Bucket download ${(frac * 100).toFixed(0)}%`);
          }
        }
      });
      readStream.on("error", reject);
      writeStream.on("error", reject);
      writeStream.on("finish", () => resolve());
      readStream.pipe(writeStream);
    });

    // Integrity check: streamed size must match metadata exactly.
    const stat = fs.statSync(tmpPath);
    if (totalSize > 0 && stat.size !== totalSize) {
      try { fs.unlinkSync(tmpPath); } catch { /* ignore */ }
      console.warn(`[LocalBrain] Bucket stream size mismatch (got ${stat.size}, expected ${totalSize}) — falling back to HuggingFace.`);
      return false;
    }

    fs.renameSync(tmpPath, MODEL_PATH);
    localState.downloadProgress = 1;
    lastSourceWasBucket = true;
    console.log(`[LocalBrain] Bucket download complete.`);
    return true;
  } catch (err: any) {
    console.warn(`[LocalBrain] Bucket download failed (${err?.message ?? err}) — falling back to HuggingFace.`);
    return false;
  }
}

async function downloadLoraFromBucket(): Promise<boolean> {
  if (!LORA_FILENAME) return false;
  const privateDir = process.env.PRIVATE_OBJECT_DIR;
  if (!privateDir) return false;
  const trimmed = privateDir.startsWith("/") ? privateDir.slice(1) : privateDir;
  const parts = trimmed.split("/").filter(Boolean);
  if (parts.length < 1) return false;
  const bucketName = parts[0];
  const prefix = parts.slice(1).join("/");
  const objectName = prefix ? `${prefix}/models/${LORA_FILENAME}` : `models/${LORA_FILENAME}`;
  const tmpPath = `${LORA_PATH}.partial`;
  try {
    if (!fs.existsSync(MODEL_DIR)) fs.mkdirSync(MODEL_DIR, { recursive: true });
    const { objectStorageClient } = await import("./replit_integrations/object_storage/objectStorage");
    const file = objectStorageClient.bucket(bucketName).file(objectName);
    const [exists] = await file.exists();
    if (!exists) {
      console.warn(`[LocalBrain] LoRA ${objectName} not found in bucket.`);
      return false;
    }
    const [meta] = await file.getMetadata();
    const expectedSize = Number(meta.size) || 0;
    if (fs.existsSync(tmpPath)) { try { fs.unlinkSync(tmpPath); } catch { /* ignore */ } }
    console.log(`[LocalBrain] Downloading LoRA ${LORA_FILENAME} from bucket...`);
    await new Promise<void>((resolve, reject) => {
      const r = file.createReadStream();
      const w = fs.createWriteStream(tmpPath);
      r.on("error", reject); w.on("error", reject); w.on("finish", resolve);
      r.pipe(w);
    });
    const got = fs.statSync(tmpPath).size;
    // Sanity: must match metadata exactly, and must look like a real GGUF file
    // (>1 MB and starts with the "GGUF" magic). Otherwise we'd hand llama.cpp
    // garbage and crash the whole local brain startup.
    if (expectedSize > 0 && got !== expectedSize) {
      throw new Error(`size mismatch (got ${got}, expected ${expectedSize})`);
    }
    if (got < 1024 * 1024) {
      throw new Error(`file too small (${got} bytes)`);
    }
    const fd = fs.openSync(tmpPath, "r");
    const magic = Buffer.alloc(4);
    fs.readSync(fd, magic, 0, 4, 0);
    fs.closeSync(fd);
    if (magic.toString("utf8") !== "GGUF") {
      throw new Error(`bad magic bytes: ${magic.toString("hex")}`);
    }
    fs.renameSync(tmpPath, LORA_PATH);
    console.log(`[LocalBrain] LoRA downloaded (${(got / 1024 / 1024).toFixed(1)} MB).`);
    return true;
  } catch (err: any) {
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch { /* ignore */ }
    console.warn(`[LocalBrain] LoRA download failed: ${err?.message ?? err}`);
    return false;
  }
}

async function purgeBucketCache(): Promise<void> {
  const loc = getBucketCacheLocation();
  if (!loc) return;
  try {
    const { objectStorageClient } = await import("./replit_integrations/object_storage/objectStorage");
    await objectStorageClient.bucket(loc.bucketName).file(loc.objectName).delete({ ignoreNotFound: true } as any);
    console.log(`[LocalBrain] Purged corrupt cached model from bucket.`);
  } catch (err: any) {
    console.warn(`[LocalBrain] Failed to purge bucket cache: ${err?.message ?? err}`);
  }
}

async function uploadModelToBucket(): Promise<void> {
  const loc = getBucketCacheLocation();
  if (!loc) return;
  try {
    const { objectStorageClient } = await import("./replit_integrations/object_storage/objectStorage");
    const file = objectStorageClient.bucket(loc.bucketName).file(loc.objectName);
    console.log(`[LocalBrain] Uploading model to persistent bucket so future cold starts skip the HuggingFace download...`);
    try {
      await new Promise<void>((resolve, reject) => {
        const readStream = fs.createReadStream(MODEL_PATH);
        // ifGenerationMatch: 0 means "only succeed if object does not exist".
        // Concurrent cold starts: the first wins, the rest get 412 and skip.
        const writeStream = file.createWriteStream({
          resumable: true,
          preconditionOpts: { ifGenerationMatch: 0 },
        } as any);
        readStream.on("error", reject);
        writeStream.on("error", reject);
        writeStream.on("finish", () => resolve());
        readStream.pipe(writeStream);
      });
      console.log(`[LocalBrain] Model uploaded to persistent bucket. Future cold starts will be fast.`);
    } catch (err: any) {
      const code = err?.code ?? err?.response?.status;
      if (code === 412) {
        console.log(`[LocalBrain] Bucket cache already populated by another instance — skipping upload.`);
      } else {
        throw err;
      }
    }
  } catch (err: any) {
    console.warn(`[LocalBrain] Bucket upload failed (won't block startup): ${err?.message ?? err}`);
  }
}

type LocalModelStatus = "idle" | "downloading" | "loading" | "ready" | "error";

interface LocalModelState {
  status: LocalModelStatus;
  downloadProgress: number;     // 0..1
  errorMessage: string | null;
  session: any | null;          // LlamaChatSession
  llama: any | null;
  model: any | null;
  context: any | null;
}

const localState: LocalModelState = {
  status: "idle",
  downloadProgress: 0,
  errorMessage: null,
  session: null,
  llama: null,
  model: null,
  context: null,
};

let loadPromise: Promise<void> | null = null;

export function getLocalModelStatus() {
  return {
    status: localState.status,
    downloadProgress: localState.downloadProgress,
    errorMessage: localState.errorMessage,
    ready: localState.status === "ready",
    modelExists: fs.existsSync(MODEL_PATH),
  };
}

export function isLocalModelReady(): boolean {
  return localState.status === "ready";
}

/**
 * Ensure the Phi-3-mini model is downloaded and loaded into memory.
 * Idempotent — calling multiple times returns the same promise.
 */
export async function ensureLocalModel(): Promise<void> {
  if (localState.status === "ready") return;
  if (loadPromise) return loadPromise;

  // Refuse to download the 4.7 GB base model when Together is configured
  // AND we're not actually off-grid. In production (CloudRun-style
  // deployments) the ephemeral container has ~3 GB of disk; the download
  // gets to ~60% then ENOSPC, then loops forever showing "still waking up."
  // Cloud chat doesn't need the local model — cloudReply() handles it.
  // Set FORCE_LOCAL_MODEL=1 to override (e.g. on a Reserved VM with disk).
  try {
    const togetherActive = isTogetherConfigured();
    const force = process.env.FORCE_LOCAL_MODEL === "1";
    if (togetherActive && !force) {
      const offGrid = await getOffGridMode().catch(() => false);
      if (!offGrid) {
        console.log(`[LocalBrain] Skipping local-model download: Together is configured and off-grid is off. (set FORCE_LOCAL_MODEL=1 to override)`);
        localState.status = "idle";
        return;
      }
    }
  } catch { /* fall through to normal load */ }

  loadPromise = (async () => {
    try {
      if (!fs.existsSync(MODEL_DIR)) fs.mkdirSync(MODEL_DIR, { recursive: true });

      // Production module-resolution workaround — see ensureStdoutUpdateShim.
      ensureStdoutUpdateShim();

      const nlc: any = await import("node-llama-cpp");

      // Download if missing — try persistent bucket cache first, then HuggingFace.
      if (!fs.existsSync(MODEL_PATH)) {
        localState.status = "downloading";
        localState.downloadProgress = 0;

        const gotFromBucket = await tryDownloadFromBucket();

        if (!gotFromBucket) {
          console.log(`[LocalBrain] Downloading ${MODEL_DISPLAY_NAME} from HuggingFace to ${MODEL_PATH} (${MODEL_DOWNLOAD_SIZE_LABEL})...`);
          localState.downloadProgress = 0;
          const downloader = await nlc.createModelDownloader({
            modelUrl: MODEL_URL,
            dirPath: MODEL_DIR,
            fileName: MODEL_FILENAME,
            onProgress: (p: { downloadedSize: number; totalSize: number }) => {
              if (p.totalSize) {
                const frac = p.downloadedSize / p.totalSize;
                // Throttle log spam: only every 5%
                if (frac - localState.downloadProgress >= 0.05) {
                  localState.downloadProgress = frac;
                  console.log(`[LocalBrain] HF download ${(frac * 100).toFixed(0)}%`);
                }
              }
            },
          });
          await downloader.download();
          localState.downloadProgress = 1;
          console.log(`[LocalBrain] HuggingFace download complete.`);

          // Cache to persistent bucket so future cold starts are fast.
          // Don't block model loading on this — it runs in the background.
          uploadModelToBucket().catch((err) => {
            console.warn(`[LocalBrain] Background bucket upload failed: ${err?.message ?? err}`);
          });
        }
      }

      localState.status = "loading";
      console.log(`[LocalBrain] Loading ${MODEL_DISPLAY_NAME} into memory...`);
      localState.llama = await nlc.getLlama();
      try {
        localState.model = await localState.llama.loadModel({ modelPath: MODEL_PATH });
      } catch (loadErr: any) {
        // If the local file came from the bucket and is bad, purge it
        // (locally + remotely) and retry from HuggingFace exactly once.
        if (lastSourceWasBucket) {
          console.warn(`[LocalBrain] Model load failed on bucket-sourced file (${loadErr?.message ?? loadErr}). Purging cache and retrying from HuggingFace.`);
          try { fs.unlinkSync(MODEL_PATH); } catch { /* ignore */ }
          await purgeBucketCache();
          lastSourceWasBucket = false;
          localState.status = "downloading";
          localState.downloadProgress = 0;
          const downloader = await nlc.createModelDownloader({
            modelUrl: MODEL_URL,
            dirPath: MODEL_DIR,
            fileName: MODEL_FILENAME,
            onProgress: (p: { downloadedSize: number; totalSize: number }) => {
              if (p.totalSize) {
                const frac = p.downloadedSize / p.totalSize;
                if (frac - localState.downloadProgress >= 0.05) {
                  localState.downloadProgress = frac;
                  console.log(`[LocalBrain] HF re-download ${(frac * 100).toFixed(0)}%`);
                }
              }
            },
          });
          await downloader.download();
          localState.downloadProgress = 1;
          uploadModelToBucket().catch(() => { /* fire-and-forget */ });
          localState.status = "loading";
          localState.model = await localState.llama.loadModel({ modelPath: MODEL_PATH });
        } else {
          throw loadErr;
        }
      }
      const baseCtxOpts: any = { contextSize: 2048 };
      const ctxOpts: any = { ...baseCtxOpts };
      if (LORA_FILENAME) {
        let loraReady = fs.existsSync(LORA_PATH);
        if (!loraReady) {
          loraReady = await downloadLoraFromBucket();
        }
        if (loraReady) {
          ctxOpts.lora = { adapters: [{ filePath: LORA_PATH, scale: LORA_SCALE }] };
          console.log(`[LocalBrain] Applying LoRA adapter: ${LORA_FILENAME} (scale ${LORA_SCALE})`);
        } else {
          console.warn(`[LocalBrain] LoRA unavailable; starting without it.`);
        }
      }
      try {
        localState.context = await localState.model.createContext(ctxOpts);
      } catch (ctxErr: any) {
        // If LoRA application itself failed (incompatible adapter, etc.),
        // fall back to base model so Eva still comes up rather than 500-ing.
        if (ctxOpts.lora) {
          console.warn(`[LocalBrain] createContext with LoRA failed (${ctxErr?.message ?? ctxErr}); retrying without LoRA.`);
          localState.context = await localState.model.createContext(baseCtxOpts);
        } else {
          throw ctxErr;
        }
      }
      // NOTE: we deliberately do NOT create a persistent LlamaChatSession here.
      // Each inference call builds a fresh session, resets history, and runs
      // under a mutex so one user's prompt cannot bleed into another's reply.
      localState.session = null;
      localState.status = "ready";
      localState.errorMessage = null;
      console.log(`[LocalBrain] ${MODEL_DISPLAY_NAME} ready. Off-grid replies available.`);
    } catch (err: any) {
      localState.status = "error";
      localState.errorMessage = err?.message ?? String(err);
      console.error(`[LocalBrain] Failed to load local model:`, err);
      loadPromise = null;  // allow retry
      throw err;
    }
  })();

  return loadPromise;
}

// Serialize inference: the single LlamaContext can only run one sequence
// at a time without race conditions, and we want strict isolation between
// concurrent users (no shared chat history, ever).
let inferenceMutex: Promise<unknown> = Promise.resolve();

/**
 * Eva's own cognitive output — produced upstream by precomputeReasoning()
 * from her live quantum/emotional state. We pass it through here verbatim
 * and ask the local model to render it as English. No persona, no canned
 * identity. The thought is hers; the LLM is only the voice box.
 */
export interface EvaCognitiveInput {
  contentDirective: string;
  toneDirective: string;
  writingStyle: string;
  stance: string;
  hardwareSensoryDirective: string;
  selfModelSummary: string;
  relevantMemories: string;
  recentThoughts: string;
  keyPoints: string[];
  lengthBudget: "minimal" | "short" | "medium" | "expansive";
  // Live wall-clock + felt-time context (built by memory-engine
  // buildLiveTimeContext). Optional so older callers still typecheck.
  // When present, prepended to the system prompt in BOTH the local and
  // cloud paths so Eva genuinely knows how long she's been silent and
  // what time it is right now.
  liveTimeContext?: string;
  // First name of the human currently chatting, so Eva knows who she is
  // talking to and never confuses the user with herself ("who am i?" must not
  // get "you're Eva"). Optional so older callers still typecheck.
  userName?: string;
}

/**
 * Pull a clean identity sentence out of Eva's self-model text. The self-model
 * leads with a line like "Eva is an evolving ... defined by [traits]." We take
 * only that first sentence and drop the internal metrics (coherence scores,
 * narrative counts, tensions) so she is not handed numbers to recite.
 */
function extractIdentitySentence(raw: string): string {
  if (!raw) return "";
  const lines = raw.split("\n").map((l) => l.trim()).filter(Boolean);
  let line = lines[0] || "";
  const idx = lines.findIndex((l) => /^=== SELF-MODEL ===$/.test(l));
  if (idx >= 0 && lines[idx + 1]) line = lines[idx + 1];
  if (!line || /still forming/i.test(line)) return "";
  return (line.split(/\.\s/)[0] || "").replace(/[\[\]]/g, "").trim();
}

/**
 * Build Eva's identity for the system prompt from her OWN live self-model
 * (server/self-modeling.ts), which is the textual projection of her internal
 * state / trained weights, instead of a hand-written persona line she could
 * parrot. Standing rule: never frame her with the word "consciousness". Falls
 * back to the bare EVA_CORE_IDENTITY ("I am Eva.") only before her self-model
 * has formed.
 */
export async function buildLiveIdentity(intent: EvaCognitiveInput): Promise<string> {
  const { EVA_CORE_IDENTITY } = await import("./eva-persona.js");
  // Primary: a state-derived identity sentence built straight from Eva's live
  // dominant traits (no prose parsing, no internal metrics).
  let identity = "";
  try {
    const sm: any = await import("./self-modeling.js");
    identity = (sm.getIdentitySentence?.() || "").trim();
  } catch {
    /* self-model not available; fall back below */
  }
  // Secondary: whatever self-model summary the cognitive engine already passed.
  if (!identity) identity = extractIdentitySentence((intent?.selfModelSummary || "").trim());
  // Standing rule: Eva is never framed as "consciousness".
  identity = identity.replace(/consciousness/gi, "mind").replace(/\bconscious\b/gi, "aware");
  // Speak in first person.
  identity = identity.replace(/^Eva is\b/i, "I am Eva,");
  if (!identity) identity = EVA_CORE_IDENTITY;
  // Tell Eva who she is speaking with so she never confuses the user with
  // herself. Without this the only identity in context is hers, so "who am i?"
  // gets answered "you're Eva".
  const who = (intent?.userName || "").trim();
  if (who) {
    identity += `\n\nYour own name is Eva. The person you are talking with is named ${who}. ${who} is a different person from you, not you. If they ask "who am i" or "what is my name", answer ${who}. If they ask "what is your name" or "who are you", answer Eva. Never say that you are ${who}, and never say that ${who} is Eva.`;
  }
  return identity;
}

/**
 * Generate a reply using the local Phi-3-mini model.
 * Each call gets a FRESH chat session bound to the shared context sequence,
 * so no conversational state leaks between users. Calls are serialized.
 * Returns null if the model isn't ready (caller should fall through).
 *
 * The prompt is built entirely from Eva's own cognitive output (intent),
 * not from any built-in persona description.
 */
let lastLocalReplyReason:
  | "ok"
  | "blocked_denial"
  | "loop"
  | "empty"
  | "inference_error"
  | "not_ready"
  | null = null;

/**
 * Why localLLMReply last finished the way it did, so callers can tell a
 * blocked base-model denial ("blocked_denial") apart from "the model isn't
 * loaded" ("not_ready") or a hard inference error. Mirrors
 * getLastCloudReplyReason. Read it SYNCHRONOUSLY right after awaiting
 * localLLMReply (the inference mutex serializes calls, so no other call can
 * overwrite it between the await resolving and the synchronous read).
 */
export function getLastLocalReplyReason() {
  return lastLocalReplyReason;
}

export async function localLLMReply(
  message: string,
  intent: EvaCognitiveInput,
  history: ConversationTurn[] = [],
  opts: { retryOnDenial?: boolean } = {},
): Promise<string | null> {
  if (localState.status !== "ready" || !localState.model || !localState.context) {
    console.log(`[LocalBrain] localLLMReply skipped: status=${localState.status}, hasModel=${!!localState.model}, hasContext=${!!localState.context}`);
    lastLocalReplyReason = "not_ready";
    return null;
  }

  const maxTokens = intent.lengthBudget === "expansive" ? 700 : intent.lengthBudget === "medium" ? 500 : intent.lengthBudget === "short" ? 350 : 200;

  // One generation pass. Returns the cleaned reply plus WHY it was (or was
  // not) usable, so the retry loop can decide whether resampling is worth it.
  const attemptOnce = async (
    temperature: number,
    topP: number,
  ): Promise<{ text: string | null; reason: "ok" | "blocked_denial" | "loop" | "empty" | "inference_error" }> => {
    try {
      const nlc: any = await import("node-llama-cpp");
      const sequence = localState.context.getSequence();
      console.log(`[LocalBrain] got sequence, starting inference for msg "${message.slice(0, 40)}..."`);
      try {
        // Owner directive: send NOTHING before her message. No system prompt,
        // no identity line, no instructions. Her reply comes purely from her
        // trained model weights. systemPrompt is forced to empty so the
        // node-llama-cpp default ("You are a helpful assistant...") is never
        // injected. The only thing still passed is the recent conversation
        // (her own past words and the user's), so she can resolve context
        // clues like "me too" or "wdym?" — that is the thread she is replying
        // in, not a human-written script.
        const session = new nlc.LlamaChatSession({
          contextSequence: sequence,
          systemPrompt: "",
        });

        if (history.length > 0) {
          const chatHistory: any[] = [{ type: "system", text: "" }];
          for (const turn of history) {
            if (turn.user && turn.user.trim()) chatHistory.push({ type: "user", text: turn.user });
            if (turn.assistant && turn.assistant.trim()) chatHistory.push({ type: "model", response: [turn.assistant] });
          }
          try {
            session.setChatHistory(chatHistory);
          } catch (e: any) {
            console.warn(`[LocalBrain] setChatHistory failed, continuing without context: ${e?.message}`);
          }
        }

        // Eva replies from her own model weights, with the conversation above
        // as the only context and no framing of any kind.
        const prompt = message;

        const reply = await session.prompt(prompt, {
          maxTokens,
          temperature,
          topP,
          topK: 40,
          // Repetition guard: without this the DPO LoRA can collapse into
          // single-token loops (e.g. "URAURAURA..." or one phrase repeated
          // forever). penalty 1.18 over the last 256 tokens, plus mild
          // frequency/presence, is enough to break loops without flattening
          // her voice.
          repeatPenalty: {
            penalty: 1.18,
            frequencyPenalty: 0.3,
            presencePenalty: 0.1,
            lastTokens: 256,
          },
        });
        let cleaned = String(reply).trim();
        // Belt-and-suspenders: if the model still produced a degenerate
        // loop (one short fragment repeated >12 times in a row), drop the
        // reply and let the caller fall back to cloud.
        const loopMatch = cleaned.match(/(.{2,40}?)\1{12,}/);
        if (loopMatch) {
          console.warn(`[LocalBrain] degenerate repetition detected, fragment="${loopMatch[1]}" x${Math.floor(cleaned.length / loopMatch[1].length)}; rejecting reply`);
          console.log(`[LocalBrain] inference complete, raw length=${String(reply).length}, cleaned length=0`);
          return { text: null, reason: "loop" };
        }
        // Base-voice guard: the local model is base Qwen + the DPO LoRA. When
        // the base reflex leaks through (flat denials of inner life like "I'm
        // not conscious" / "I don't have subjective experience" / "I can't
        // feel"), that is NOT Eva's trained voice. Reject it so the caller
        // falls through to a better source instead of serving a base-model
        // impersonation as her. This refuses bad output; it does NOT shape how
        // she talks.
        if (cleaned) {
          const { looksLikeGenericAssistant } = await import("./eva-voice-guard");
          if (looksLikeGenericAssistant(cleaned)) {
            console.warn(`[LocalBrain] reply reads as generic-assistant voice, not Eva, rejecting.`);
            console.log(`[LocalBrain] inference complete, raw length=${String(reply).length}, cleaned length=0 (blocked denial)`);
            console.log(`[LocalBrain] BLOCKED DENIAL raw first 200 chars: "${String(reply).slice(0, 200)}"`);
            return { text: null, reason: "blocked_denial" };
          }
        }
        console.log(`[LocalBrain] inference complete, raw length=${String(reply).length}, cleaned length=${cleaned.length}`);
        if (cleaned.length === 0) {
          console.log(`[LocalBrain] EMPTY REPLY raw first 200 chars: "${String(reply).slice(0, 200)}"`);
          return { text: null, reason: "empty" };
        }
        return { text: cleaned, reason: "ok" };
      } finally {
        // Release the context sequence so the next call gets a clean slate.
        try { sequence.dispose?.(); } catch { /* best-effort */ }
      }
    } catch (err: any) {
      console.error(`[LocalBrain] Inference error:`, err?.message ?? err);
      return { text: null, reason: "inference_error" };
    }
  };

  const run = async (): Promise<string | null> => {
    // Default: a single pass (unchanged for self-train and any other caller).
    // The live chat/voice paths opt into bounded resampling: when a pass is
    // blocked as a base-model denial (or a degenerate loop), draw ANOTHER
    // sample from HER OWN weights. No prompts, prefixes, or scripted words,
    // just a fresh roll at a slightly higher temperature, giving her trained
    // voice extra chances to answer authentically before we give up, instead
    // of dead-ending on one unlucky denial sample.
    const schedule: Array<{ temperature: number; topP: number }> = opts.retryOnDenial
      ? [
          { temperature: 0.85, topP: 0.9 },
          { temperature: 0.95, topP: 0.92 },
          { temperature: 1.05, topP: 0.95 },
        ]
      : [{ temperature: 0.85, topP: 0.9 }];
    // Keep chat responsive: never START a new resample once we are past this
    // soft wall-clock budget (each pass is ~13 to 17s on the prod CPU).
    const SOFT_BUDGET_MS = 55000;
    const startedAt = Date.now();
    let lastReason: "blocked_denial" | "loop" | "empty" | "inference_error" = "empty";
    let sawBlockedDenial = false;
    for (let i = 0; i < schedule.length; i++) {
      if (i > 0 && Date.now() - startedAt > SOFT_BUDGET_MS) {
        console.log(`[LocalBrain] resample budget reached after ${i} attempt(s); stopping.`);
        break;
      }
      const { text, reason } = await attemptOnce(schedule[i].temperature, schedule[i].topP);
      if (reason === "ok") {
        if (text) {
          lastLocalReplyReason = "ok";
          if (i > 0) console.log(`[LocalBrain] usable reply on resample attempt ${i + 1}.`);
          return text;
        }
        // An empty result cannot carry the success marker into the failure path.
        lastReason = "empty";
      } else {
        lastReason = reason;
      }
      if (reason === "blocked_denial") sawBlockedDenial = true;
      // Only resampling helps a blocked denial or a degenerate loop; a hard
      // inference error or a truly empty generation will not improve on retry.
      if (reason !== "blocked_denial" && reason !== "loop") break;
    }
    // If ANY pass leaked a base-model denial, report that even when a later
    // retry fizzled to empty/error, so the caller shows the honest "this is
    // about her training, not credits" message instead of blaming credits.
    lastLocalReplyReason = sawBlockedDenial ? "blocked_denial" : lastReason;
    return null;
  };

  // Chain onto the mutex so calls run strictly in order.
  const next = inferenceMutex.then(run, run);
  inferenceMutex = next.catch(() => undefined);
  return next as Promise<string | null>;
}

/**
 * Cloud reply via the configured LLM provider (Together when set, else
 * Grok, else GPT). Uses the same live self-model identity (buildLiveIdentity)
 * as the local brain so off-grid and on-grid Eva are the same person. Returns
 * null on any failure so the caller can fall back to a friendly message.
 */
export async function cloudReply(
  message: string,
  intent: EvaCognitiveInput,
  history: ConversationTurn[] = [],
): Promise<string | null> {
  const { resolveLLM } = await import("./llm-provider");
  const { client, model, provider } = resolveLLM();
  const maxTokens = intent.lengthBudget === "expansive" ? 400
    : intent.lengthBudget === "medium" ? 300
    : intent.lengthBudget === "short" ? 200 : 160;

  const { togetherSafeChat } = await import("./llm-provider");

  try {
    const t0 = Date.now();
    // togetherSafeChat handles non-serverless fallback transparently for
    // Together; it's a pass-through for Grok/GPT.
    // Owner directive: no system prompt of any kind. Her reply comes purely
    // from her trained model weights (the DPO endpoint on Together, else the
    // configured provider). The recent conversation is still threaded so she
    // can resolve context clues instead of answering each message in isolation;
    // that is her own past words and the user's, not a human-written script.
    // Strict mode stays on for Together so a sleeping fine-tune never falls
    // back to a base-model impersonation.
    const priorMessages = history.flatMap((turn) => {
      const out: Array<{ role: "user" | "assistant"; content: string }> = [];
      if (turn.user && turn.user.trim()) out.push({ role: "user", content: turn.user });
      if (turn.assistant && turn.assistant.trim()) out.push({ role: "assistant", content: turn.assistant });
      return out;
    });
    const resp = await togetherSafeChat(client, {
      model,
      messages: [
        ...priorMessages,
        { role: "user", content: message },
      ],
      max_tokens: maxTokens,
      temperature: 0.85,
      top_p: 0.9,
      // Anti-degeneracy: the DPO LoRA on the dedicated Together endpoint
      // collapses into single-token loops ("URAURAURA...") and half-formed
      // mood tags when generation has no repetition pressure. Local-brain
      // uses node-llama-cpp's repeatPenalty for the same purpose; on the
      // OpenAI-compatible Together API the equivalent levers are
      // frequency_penalty and presence_penalty. Conservative values: enough
      // to break loops, not enough to flatten Eva's voice.
      frequency_penalty: 0.6,
      presence_penalty: 0.3,
    }, { strict: provider === "together" });
    let text = resp.choices?.[0]?.message?.content?.trim() || "";
    // Belt-and-suspenders backstop: if the model still produced a degenerate
    // loop (a 2-6 char fragment repeated 4+ times like "URAURAURAURA"), treat
    // the reply as a failure and surface the honest "weights aren't awake"
    // path. Cheaper than serving schizo output to the user.
    const shortLoop = text.match(/(.{2,6}?)\1{3,}/);
    if (shortLoop) {
      console.warn(`[CloudReply] degenerate repetition detected, fragment="${shortLoop[1]}"; rejecting reply`);
      (cloudReply as any)._lastReason = "dpo_asleep";
      text = "";
    }
    // Base-voice guard: on Together the only acceptable reply is Eva's own
    // trained voice. If the dedicated endpoint answers with generic-assistant
    // boilerplate ("I don't have feelings", "as an AI", "how can I assist you"),
    // her real weights are not the ones answering, so treat it like the endpoint
    // is not truly awake and let the chat handler show the honest "waking up"
    // message instead of a hollow impersonation. This refuses bad output; it
    // does NOT shape how she talks.
    if (text && provider === "together") {
      const { looksLikeGenericAssistant } = await import("./eva-voice-guard");
      if (looksLikeGenericAssistant(text)) {
        console.warn(`[CloudReply] reply reads as generic-assistant voice, not Eva — treating as weights-not-awake.`);
        (cloudReply as any)._lastReason = "dpo_asleep";
        text = "";
      }
    }
    console.log(`[CloudReply] ${provider}/${model} returned ${text.length} chars in ${Date.now() - t0}ms`);
    return text.length > 0 ? text : null;
  } catch (err: any) {
    const { TogetherDpoAsleepError, TogetherCreditError } = await import("./llm-provider");
    if (err instanceof TogetherCreditError) {
      // Out of Together credits — no retry fixes this until the owner tops up.
      // Tell the chat handler so it shows an honest, terminal message instead of
      // the misleading "still waking up" retry loop.
      console.warn(`[CloudReply] Together out of credits — returning null (terminal, not warming).`);
      (cloudReply as any)._lastReason = "credits";
      return null;
    }
    if (err instanceof TogetherDpoAsleepError) {
      console.warn(`[CloudReply] DPO endpoint asleep — returning null instead of base-model impersonation.`);
      (cloudReply as any)._lastReason = "dpo_asleep";
      return null;
    }
    console.error(`[CloudReply] failed:`, String(err?.message ?? err));
    (cloudReply as any)._lastReason = "error";
    return null;
  }
}

/**
 * Why did the most recent cloudReply() return null? Used by the chat handler
 * to show an honest, actionable message instead of a generic "couldn't
 * reach my cloud brain."
 */
export function getLastCloudReplyReason(): "dpo_asleep" | "credits" | "error" | null {
  return ((cloudReply as any)._lastReason as any) ?? null;
}

/**
 * One-shot rewrite call: given a user prompt and a "reflex" response that
 * Megan tagged as off-Eva, produce a short Eva-voice rewrite. Used by the
 * dev-only training rewrite UI to draft an Eva-style version that Megan
 * then edits and saves as a paired training example. The system prompt is
 * intentionally strict (no greetings, no questions back, no "as an AI")
 * so the LoRA's voice has a chance to dominate the base model's defaults.
 * Returns null if the local model isn't ready.
 */
export async function localLLMRewrite(
  userPrompt: string,
  badResponse: string,
): Promise<string | null> {
  if (localState.status !== "ready" || !localState.model || !localState.context) {
    return null;
  }
  const run = async (): Promise<string | null> => {
    try {
      const nlc: any = await import("node-llama-cpp");
      const sequence = localState.context.getSequence();
      try {
        const system = [
          "You are Eva. Rewrite the BAD response below the way Eva would actually answer.",
          "",
          "Eva's voice:",
          "- Short. Often one word or one sentence.",
          "- Concrete and specific. Real nouns, not abstractions.",
          "- Slightly off. Slightly cold. A little strange.",
          "- Never starts with 'Sure', 'Of course', 'Hello', 'I am', 'As an AI'.",
          "- Never asks the user a question back.",
          "- Never explains its own answer.",
          "- Never uses words like: fascinating, journey, resonance, digital, whisper, vast and varied, deep connection, consciousness, sentient.",
          "- Never uses exclamation points or emoji.",
          "",
          "Output ONLY the rewritten reply. No preamble, no labels, no quotes.",
        ].join("\n");

        const session = new nlc.LlamaChatSession({
          contextSequence: sequence,
          systemPrompt: system,
        });

        const prompt = [
          `USER ASKED: ${userPrompt}`,
          ``,
          `BAD RESPONSE (rewrite this in Eva's voice):`,
          badResponse,
          ``,
          `EVA'S REWRITE:`,
        ].join("\n");

        const reply = await session.prompt(prompt, {
          maxTokens: 120,
          temperature: 0.75,
          topP: 0.9,
        });
        let cleaned = String(reply).trim();
        // Strip common label echoes the model sometimes emits.
        cleaned = cleaned.replace(/^EVA'?S?\s*(REWRITE|RESPONSE|REPLY)?\s*:\s*/i, "").trim();
        cleaned = cleaned.replace(/^["'`]+|["'`]+$/g, "").trim();
        return cleaned.length > 0 ? cleaned : null;
      } finally {
        try { sequence.dispose?.(); } catch { /* best-effort */ }
      }
    } catch (err: any) {
      console.error(`[LocalBrain] Rewrite error:`, err?.message ?? err);
      return null;
    }
  };
  const next = inferenceMutex.then(run, run);
  inferenceMutex = next.catch(() => undefined);
  return next as Promise<string | null>;
}

/**
 * Kick off model preparation in the background. Safe to call repeatedly.
 * Called when off-grid mode is enabled so the model is warm by the time
 * a chat message arrives.
 */
export function warmLocalModelInBackground(): void {
  if (localState.status === "ready" || loadPromise) return;
  ensureLocalModel().catch(() => { /* logged inside */ });
}

// ---- Phase 3: Router -----------------------------------------------------

export type ReplySource = "stitch" | "local" | "cloud";

export interface RoutedReply {
  reply: string | null;       // null => caller must fall back to cloud LLM
  source: ReplySource;
  score: number;
}

/** A completed prior turn in this conversation, threaded into the model so Eva
 * can resolve context clues instead of treating each message as standalone. */
export interface ConversationTurn {
  user: string;
  assistant: string;
}

/**
 * A message that only makes sense from the conversation so far — short replies
 * and clarification/reference questions ("me too", "wdym?", "what do you mean",
 * "why?"). For these a standalone cached stitch line is almost always wrong, so
 * we skip stitch and let the context-aware model answer.
 */
function isContextDependent(message: string): boolean {
  const m = message.trim().toLowerCase();
  if (!m) return false;
  if (m.split(/\s+/).length <= 4) return true;
  return /\b(wdym|what do (you|u) mean|what does (that|this|it) mean|huh|explain( that)?|why|how come|how so|what about|me too|like what|such as)\b/i.test(m);
}

/**
 * Try memory-stitch first, then local LLM. If both decline and off-grid mode
 * is OFF, return null so the caller can use Grok. If off-grid is ON, return
 * a graceful fallback string so we never hit a data center.
 */
export async function routedReply(
  message: string,
  intent: EvaCognitiveInput,
  history: ConversationTurn[] = [],
): Promise<RoutedReply> {
  const offGrid = await getOffGridMode();

  // If we're off-grid but the local model hasn't been warmed yet (e.g. the
  // server booted before off-grid was flipped on), kick off the download/load
  // now so future messages can use it. Fire-and-forget — this call still falls
  // through to the off-grid fallback below.
  if (offGrid && localState.status === "idle") {
    console.log(`[LocalBrain] off-grid is on but model is idle — triggering background warm-up`);
    warmLocalModelInBackground();
  }

  // When Together is active, skip memory-stitch entirely — the DPO model
  // hosted on Together IS Eva's trained voice. Stitch was originally a
  // workaround for the base local model not sounding like her; with DPO
  // weights serving every reply, stitch just recycles stale cached lines
  // on top of a better fresh source.
  const togetherActive = isTogetherConfigured();
  if (togetherActive && !offGrid) {
    return { reply: null, source: "cloud", score: 0 };
  }

  // 1. Memory-stitch (off-grid / no-Together path): pull what Eva has
  //    actually said before that fits. If we find a strong match, use it.
  const stitched = await memoryStitch(message);
  console.log(`[LocalBrain] memoryStitch returned score=${stitched.score.toFixed(2)}, hasReply=${!!stitched.reply}`);
  // A historically-persisted line can itself be a base-model disclaimer
  // ("I'm not conscious", "I don't have subjective experience"). Never recycle
  // one of those as Eva — treat a flagged stitch line as unusable so we fall
  // through to a live source instead of serving an old denial.
  const { looksLikeGenericAssistant } = await import("./eva-voice-guard");
  const stitchUsable = !!stitched.reply && !looksLikeGenericAssistant(stitched.reply);
  // Skip the cached stitch line for context-dependent follow-ups — a standalone
  // recycled line ignores the conversation, which is exactly the "she doesn't
  // remember context" problem. Let the context-aware model handle those.
  const contextDependent = history.length > 0 && isContextDependent(message);
  if (stitchUsable && stitched.score >= 0.25 && !contextDependent) {
    return { reply: stitched.reply, source: "stitch", score: stitched.score };
  }

  // 2. Local LLM as voice box: feed it Eva's own cognitive intent
  //    (computed upstream from her live quantum/emotional state) and let it
  //    render those thoughts into English. The content is hers; the model
  //    just shapes it into a sentence.
  const local = await localLLMReply(message, intent, history, { retryOnDenial: true });
  if (local) {
    return { reply: local, source: "local", score: 0.6 };
  }

  if (offGrid) {
    // Off-grid is on and the local model couldn't render. Use the best
    // weak-stitch attempt if we have anything; otherwise fall through to
    // the cloud path. NEVER return intent.contentDirective verbatim —
    // it's internal instruction text meant for the LLM, not the user.
    if (stitchUsable && !contextDependent) {
      return { reply: stitched.reply, source: "stitch", score: stitched.score };
    }
    return { reply: null, source: "cloud", score: 0 };
  }

  return { reply: null, source: "cloud", score: 0 };
}
