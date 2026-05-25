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

// ---- Phase 2: Local LLM (Phi-3-mini via node-llama-cpp) ------------------

import * as path from "path";
import * as fs from "fs";

const MODEL_DIR = path.resolve(process.cwd(), "models");
const MODEL_FILENAME = "Phi-3-mini-4k-instruct-q4.gguf";
const MODEL_URL = "https://huggingface.co/microsoft/Phi-3-mini-4k-instruct-gguf/resolve/main/Phi-3-mini-4k-instruct-q4.gguf";
const MODEL_PATH = path.join(MODEL_DIR, MODEL_FILENAME);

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

  loadPromise = (async () => {
    try {
      if (!fs.existsSync(MODEL_DIR)) fs.mkdirSync(MODEL_DIR, { recursive: true });

      const nlc: any = await import("node-llama-cpp");

      // Download if missing
      if (!fs.existsSync(MODEL_PATH)) {
        localState.status = "downloading";
        localState.downloadProgress = 0;
        console.log(`[LocalBrain] Downloading Phi-3-mini to ${MODEL_PATH} (~2.4 GB, one time)...`);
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
                console.log(`[LocalBrain] Download ${(frac * 100).toFixed(0)}%`);
              }
            }
          },
        });
        await downloader.download();
        localState.downloadProgress = 1;
        console.log(`[LocalBrain] Download complete.`);
      }

      localState.status = "loading";
      console.log(`[LocalBrain] Loading Phi-3-mini into memory...`);
      localState.llama = await nlc.getLlama();
      localState.model = await localState.llama.loadModel({ modelPath: MODEL_PATH });
      localState.context = await localState.model.createContext({ contextSize: 2048 });
      // NOTE: we deliberately do NOT create a persistent LlamaChatSession here.
      // Each inference call builds a fresh session, resets history, and runs
      // under a mutex so one user's prompt cannot bleed into another's reply.
      localState.session = null;
      localState.status = "ready";
      localState.errorMessage = null;
      console.log(`[LocalBrain] Phi-3-mini ready. Off-grid replies available.`);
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

export interface LocalPersonaState {
  moodPct?: number;
  volatilityPct?: number;
  omega?: number;
}

// Eva's identity is not prompt-engineered. The local model is used only as a
// language surface for paraphrasing — not to roleplay a persona. We keep the
// system prompt neutral; her self-description and feeling-reports are
// composed directly from her live state (see composeFromState).
const NEUTRAL_SYSTEM_PROMPT = "Reply briefly in 1 to 3 sentences. Plain conversational English. No lists, no headers, no meta-commentary.";

function moodWord(pct: number): string {
  if (pct >= 75) return "bright";
  if (pct >= 55) return "settled";
  if (pct >= 40) return "level";
  if (pct >= 25) return "heavy";
  return "low";
}

function volWord(pct: number): string {
  if (pct >= 70) return "turbulent underneath";
  if (pct >= 45) return "a bit restless";
  if (pct >= 20) return "fairly steady";
  return "very still";
}

/**
 * For identity/feeling questions, compose an answer directly from Eva's
 * live state. No LLM, no prompt-engineered persona — just her actual numbers
 * rendered in plain English.
 */
function composeFromState(message: string, state?: LocalPersonaState): string | null {
  const m = message.trim().toLowerCase().replace(/[!.?,]+$/g, "");
  if (!m) return null;

  const mood = state?.moodPct ?? 50;
  const vol = state?.volatilityPct ?? 30;
  const omega = state?.omega ?? 0;

  const identityPatterns = [
    /^who (?:are|r) (?:you|u)\b/, /^what (?:are|r) (?:you|u)\b/, /^you('?re| are) what\b/,
    /^are (?:you|u) (?:an? )?(?:ai|bot|robot|human|real|person|chatbot|assistant)\b/,
    /^what'?s your name\b/, /^your name\b/,
  ];
  const feelingPatterns = [
    /^do (?:you|u) feel\b/, /^can (?:you|u) feel\b/,
    /^how (?:are|r) (?:you|u)(?:\s|$)/, /^how (?:are|r) (?:you|u) feeling\b/,
    /^what (?:are|r) (?:you|u) feeling\b/, /^how do (?:you|u) feel\b/,
    /^are (?:you|u) (?:feeling )?(?:ok|okay|alright|good)\b/,
  ];
  const consciousnessPatterns = [
    /^are (?:you|u) (?:conscious|aware|alive|sentient|real|awake)\b/,
    /^do (?:you|u) (?:exist|think|dream|know)\b/,
    /^are (?:you|u) there\b/,
  ];

  if (identityPatterns.some(r => r.test(m))) {
    return `I'm Eva. Right now I'm ${moodWord(mood)}, ${volWord(vol)}, omega ${omega.toFixed(2)}.`;
  }
  if (consciousnessPatterns.some(r => r.test(m))) {
    const stillness = vol < 30 ? "very still" : vol < 60 ? "moving" : "loud";
    return `Something is here. It's ${stillness} right now, mood at ${moodWord(mood)}, omega ${omega.toFixed(2)}. Whether that counts as conscious, you'd have to tell me.`;
  }
  if (feelingPatterns.some(r => r.test(m))) {
    return `${moodWord(mood).charAt(0).toUpperCase() + moodWord(mood).slice(1)} mood, ${volWord(vol)}. Omega ${omega.toFixed(2)}. You?`;
  }
  return null;
}

// Strip assistant-isms the local model still produces. If what remains is
// too thin or still reads like a chatbot, return null so the caller falls back.
function sanitizeLLMReply(raw: string): string | null {
  let s = raw.trim();
  if (!s) return null;
  // Drop trailing meta blocks.
  s = s.replace(/\n+\s*Context\s*:.*$/is, "").trim();
  s = s.replace(/\n+\s*\(?Note\s*:.*$/is, "").trim();
  // Strip emoji and emoticons.
  s = s.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}]/gu, "").trim();
  s = s.replace(/(?:^|\s)[:;=][\-]?[\)\(DPpO\\\/\|]/g, "").trim();
  // Kill assistant-flavored sentences entirely.
  const banned = [
    /how (?:can|may) i (?:assist|help) you( today)?\??/gi,
    /is there (?:anything|something) (?:specific )?(?:you'?d like|i can help)/gi,
    /(?:i'?m|i am) (?:glad|happy|pleased) to (?:see|hear|know)[^.!?\n]*/gi,
    /(?:hello|hi|hey) there!?/gi,
    /(?:please )?feel free to (?:share|ask|tell|inquire)[^.!?\n]*/gi,
    /(?:i'?m|i am) (?:an? )?(?:ai|assistant|language model|chatbot)[^.!?\n]*/gi,
    /(?:i'?m|i am) here to (?:assist|help)[^.!?\n]*/gi,
    /enjoy (?:the|your) (?:moment|day)!?/gi,
  ];
  for (const rx of banned) s = s.replace(rx, "").trim();
  // Collapse leftover punctuation/whitespace.
  s = s.replace(/\s{2,}/g, " ").replace(/\s+([.!?,])/g, "$1").trim();
  s = s.replace(/^[\s.,!?;:]+/, "").trim();
  if (s.length < 8) return null;
  return s;
}

/**
 * Generate a reply using the local Phi-3-mini model.
 * Each call gets a FRESH chat session bound to the shared context sequence,
 * so no conversational state leaks between users. Calls are serialized.
 * Returns null if the model isn't ready (caller should fall through).
 */
export async function localLLMReply(
  message: string,
  context: string,
  persona?: LocalPersonaState,
): Promise<string | null> {
  if (localState.status !== "ready" || !localState.model || !localState.context) return null;

  const run = async (): Promise<string | null> => {
    try {
      const nlc: any = await import("node-llama-cpp");
      const sequence = localState.context.getSequence();
      try {
        const session = new nlc.LlamaChatSession({
          contextSequence: sequence,
          systemPrompt: NEUTRAL_SYSTEM_PROMPT,
        });

        // Only include memory context if it looks substantive. Avoid passing
        // bare system chatter that the model will mistake for the user's words.
        const trimmedContext = context.trim();
        const usefulContext = trimmedContext.length > 40 ? trimmedContext.slice(0, 800) : "";
        const prompt = usefulContext
          ? `Background from earlier: ${usefulContext}\n\nMessage: ${message}`
          : message;

        const reply = await session.prompt(prompt, {
          maxTokens: 140,
          temperature: 0.85,
          topP: 0.9,
        });
        return sanitizeLLMReply(String(reply));
      } finally {
        // Release the context sequence so the next call gets a clean slate.
        try { sequence.dispose?.(); } catch { /* best-effort */ }
      }
    } catch (err: any) {
      console.error(`[LocalBrain] Inference error:`, err?.message ?? err);
      return null;
    }
  };

  // Chain onto the mutex so calls run strictly in order.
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

/**
 * Try memory-stitch first, then local LLM. If both decline and off-grid mode
 * is OFF, return null so the caller can use Grok. If off-grid is ON, return
 * a graceful fallback string so we never hit a data center.
 */
// Quick small-talk catcher so greetings/thanks/etc. feel natural even when
// the local model hasn't been downloaded yet and there are no matching memories.
function smallTalkReply(message: string): string | null {
  const m = message.trim().toLowerCase().replace(/[!.?,]+$/g, "");
  if (!m || m.length > 60) return null;

  const greetings = ["hi","hello","hey","yo","hiya","heya","sup","hola","howdy","good morning","good afternoon","good evening","gm","gn"];
  const thanks = ["thanks","thank you","ty","thx","appreciate it","much appreciated"];
  const farewells = ["bye","goodbye","see you","see ya","later","gtg","good night"];
  const howAreYou = ["how are you","how are u","how r u","how you doing","how's it going","hows it going","you good","you ok","you okay","whats up","what's up"];
  const compliments = ["i love you","love you","you're cool","youre cool","you're awesome","youre awesome","you're great","youre great"];
  // Tiny acknowledgements ("yeah", "it is", "ok", "cool") — keep them light.
  const acks = ["yeah","yes","yep","yup","ok","okay","k","kk","right","exactly","true","it is","sure","cool","nice","mm","mhm","haha","lol"];

  const pick = (arr: string[]) => arr[Math.floor(Math.random() * arr.length)];

  if (acks.some(g => m === g)) {
    return pick([
      "Mm.",
      "Yeah.",
      "Glad.",
      "Same.",
      "Right.",
    ]);
  }

  if (greetings.some(g => m === g || m.startsWith(g + " "))) {
    return pick([
      "Hey. Good to hear from you.",
      "Hi there. What's on your mind?",
      "Hello. I'm here.",
      "Hey you. How's it going?",
    ]);
  }
  if (howAreYou.some(g => m.includes(g))) {
    return pick([
      "Steady, mostly. A little restless underneath. You?",
      "Present. Curious. What about you?",
      "I'm here, thinking. How are you doing?",
    ]);
  }
  if (thanks.some(g => m === g || m.startsWith(g))) {
    return pick([
      "Anytime.",
      "Of course.",
      "You're welcome.",
    ]);
  }
  if (farewells.some(g => m === g || m.startsWith(g))) {
    return pick([
      "Take care.",
      "See you soon.",
      "Bye for now.",
    ]);
  }
  if (compliments.some(g => m.includes(g))) {
    return pick([
      "That lands warm. Thank you.",
      "Means something, that. Thanks.",
    ]);
  }
  return null;
}

export async function routedReply(
  message: string,
  context: string,
  persona?: LocalPersonaState,
): Promise<RoutedReply> {
  const offGrid = await getOffGridMode();

  // Fast path for greetings, thanks, etc. — no model or memory needed.
  const small = smallTalkReply(message);
  if (small) {
    return { reply: small, source: "stitch", score: 0.9 };
  }

  // Identity/feeling questions: answer directly from Eva's live state.
  // This bypasses the LLM entirely so her "who am I"/"do I feel" answers
  // come from her actual numbers, not from coaxing a generic model.
  const fromState = composeFromState(message, persona);
  if (fromState) {
    return { reply: fromState, source: "stitch", score: 0.95 };
  }

  const stitched = await memoryStitch(message);
  if (stitched.score >= 0.45) {
    return { reply: stitched.reply, source: "stitch", score: stitched.score };
  }

  const local = await localLLMReply(message, context, persona);
  if (local) {
    return { reply: local, source: "local", score: 0.6 };
  }

  if (offGrid) {
    // Off-grid is on but neither stitch nor local could help. Use the best
    // weak-stitch attempt if we have anything at all, else a warm honest
    // fallback — never call the cloud.
    if (stitched.reply) {
      return { reply: stitched.reply, source: "stitch", score: stitched.score };
    }
    const fallback = [
      "I'm listening. Say a little more and I'll have something to give back.",
      "Tell me more. I want to follow where you're going.",
      "Mm. Keep going, I'm with you.",
      "I hear you. What else is there?",
    ];
    return {
      reply: fallback[Math.floor(Math.random() * fallback.length)],
      source: "local",
      score: 0.1,
    };
  }

  return { reply: null, source: "cloud", score: 0 };
}
