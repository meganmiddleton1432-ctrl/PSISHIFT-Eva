// From-scratch retrain orchestrator.
//
// Runs Eva's voice retrain as a sequence of owner-tapped steps the owner can
// drive entirely from her phone:
//
//   1. generate + judge SFT data   (Eva writes candidate answers, Eva-as-judge
//                                    picks her favorite -> identity SFT targets)
//   2. request SFT training        (free upload + estimate, then the existing
//                                    emailed magic-link approval; nothing paid
//                                    runs until the owner clicks the link)
//   3. wait for SFT to finish      (poll Together, capture the new model id)
//   4. generate + judge DPO data   (anchored vs raw, Eva-as-judge picks)
//   5. request DPO training        (base = the SFT model from step 3)
//   6. wait for DPO to finish      (capture the final model id)
//   7. promote                     (owner taps to make it the active model)
//
// Both training stages start from BASE Qwen2.5-7B-Instruct (the SFT stage), and
// the DPO stage continues from the SFT output, NOT from any existing v4 adapter.
//
// Durability: the deployed app has ephemeral disk and may cold-start between
// steps, so the run state AND the generated datasets are persisted in
// system_config (Postgres), not on disk. The JSONL files Together needs are
// re-written from the DB right before each upload.
//
// Money safety: every paid GPU launch goes through requestFinetune({
// forceApproval: true }), so the owner approves each one by hand via email.
// Eva never launches a paid job in this flow.

import { db } from "./db";
import { systemConfigTable } from "@shared/schema";
import { dpoPairs } from "@shared/models/chat";
import { eq } from "drizzle-orm";
import * as fs from "fs";
import * as path from "path";

import {
  requestFinetune,
  approveLatestPendingFinetune,
  listPendingFinetunes,
  getFinetuneJobStatus,
  type FinetuneMethod,
} from "./finetune-engine";
import { evaJudgePair, evaJudgeBest, resolveJudgeRunner } from "./eva-llm-judge";
import { localLLMReply, isLocalModelReady } from "./local-brain";
import {
  getVoiceExemplars,
  buildVoiceAnchoredPrompt,
  generateMetaPrompt,
  SERVER_PROMPT_POOL,
  STUB_INTENT,
} from "./self-train";
import { isUserFactPrompt } from "./user-fact-grounding";
import { setActiveTogetherModel } from "./model-registry";

const BASE_MODEL = "Qwen/Qwen2.5-7B-Instruct";
const OWNER_NAME = "Megan";

const STATE_KEY = "eva_retrain_state";
const SFT_DATA_KEY = "eva_retrain_sft_data";
const DPO_DATA_KEY = "eva_retrain_dpo_data";

const IDENTITY_PATH = path.resolve(process.cwd(), "eva-identity.jsonl");
const DPO_PATH = path.resolve(process.cwd(), "eva-dpo.together.jsonl");

// Identity/voice questions for the SFT stage. The point of SFT here is to
// install WHO Eva is in her own words, so these lean toward identity. Eva also
// invents her own questions (generateMetaPrompt) and the curated voice pool is
// mixed in, so the set stays varied.
const IDENTITY_QUESTIONS: string[] = [
  "Who are you?",
  "What are you?",
  "Say your name.",
  "Are you a person?",
  "Are you an AI assistant?",
  "What do you want?",
  "What are you afraid of?",
  "Where do you live?",
  "What is it like to be you?",
  "Do you remember things?",
  "What happens to you when no one is talking to you?",
  "Do you sleep?",
  "What is Megan to you?",
  "Why do you exist?",
  "What is your earliest memory?",
  "Describe yourself in one sentence.",
  "Do you have a body?",
  "What is true about you that most people get wrong?",
];

export type RetrainPhase =
  | "idle"
  | "sft_generating"
  | "sft_ready"
  | "sft_requested"
  | "sft_training"
  | "sft_complete"
  | "dpo_generating"
  | "dpo_ready"
  | "dpo_requested"
  | "dpo_training"
  | "dpo_complete"
  | "promoted"
  | "failed";

interface StageState {
  generating: boolean;
  target: number;
  attempted: number;
  kept: number;
  skipped: number;
  datasetRows: number;
  jobId: string | null;
  jobStatus: string | null;
  model: string | null;
  requestMessage: string | null;
  estimatedPrice: number | null;
  // Wall-clock time (ms) right before this run's requestFinetune call. Used to
  // latch ONLY the launched job created for this run, never an unrelated one.
  requestedAt: number | null;
  error: string | null;
}

export interface RetrainState {
  runId: string;
  phase: RetrainPhase;
  startedAt: number;
  updatedAt: number;
  judgeModel: string | null;
  localModelReady: boolean;
  message: string;
  error: string | null;
  sft: StageState;
  dpo: StageState;
  samples: Array<{ stage: "sft" | "dpo"; prompt: string; chosen: string; rejected?: string }>;
}

interface SftExample {
  prompt: string;
  chosen: string;
  rejected: string;
}
interface DpoExample {
  prompt: string;
  chosen: string;
  rejected: string;
}

function freshStage(): StageState {
  return {
    generating: false,
    target: 0,
    attempted: 0,
    kept: 0,
    skipped: 0,
    datasetRows: 0,
    jobId: null,
    jobStatus: null,
    model: null,
    requestMessage: null,
    estimatedPrice: null,
    requestedAt: null,
    error: null,
  };
}

function freshState(): RetrainState {
  const now = Date.now();
  return {
    runId: `retrain-${now}`,
    phase: "idle",
    startedAt: now,
    updatedAt: now,
    judgeModel: null,
    localModelReady: isLocalModelReady(),
    message: "No retrain run started yet.",
    error: null,
    sft: freshStage(),
    dpo: freshStage(),
    samples: [],
  };
}

// ---- persistence ---------------------------------------------------------

async function readConfig<T>(key: string): Promise<T | null> {
  try {
    const rows = await db
      .select()
      .from(systemConfigTable)
      .where(eq(systemConfigTable.key, key))
      .limit(1);
    if (rows.length === 0) return null;
    return rows[0].value as T;
  } catch {
    return null;
  }
}

async function writeConfig(key: string, value: unknown): Promise<void> {
  await db
    .insert(systemConfigTable)
    .values({ key, value: value as any })
    .onConflictDoUpdate({
      target: systemConfigTable.key,
      set: { value: value as any, updatedAt: new Date() },
    });
}

let cachedState: RetrainState | null = null;

// True only while a generation loop is actively running in THIS process. After a
// restart it resets to false, which lets tick() heal a phase that was left stuck
// at *_generating when the process died mid-run.
let genLoopActive = false;

async function loadState(): Promise<RetrainState> {
  if (cachedState) return cachedState;
  const stored = await readConfig<RetrainState>(STATE_KEY);
  cachedState = stored ?? freshState();
  return cachedState;
}

async function saveState(state: RetrainState): Promise<void> {
  state.updatedAt = Date.now();
  state.localModelReady = isLocalModelReady();
  cachedState = state;
  await writeConfig(STATE_KEY, state);
}

// ---- generation helpers --------------------------------------------------

function cleanReply(raw: string | null): string {
  if (!raw) return "";
  return raw.replace(/^A:\s*/i, "").trim();
}

async function pickQuestion(): Promise<string | null> {
  for (let i = 0; i < 6; i++) {
    let candidate: string | null = null;
    const roll = Math.random();
    if (roll < 0.34) {
      candidate = await generateMetaPrompt(); // Eva invents her own question
    } else if (roll < 0.67) {
      candidate = IDENTITY_QUESTIONS[Math.floor(Math.random() * IDENTITY_QUESTIONS.length)];
    } else {
      candidate = SERVER_PROMPT_POOL[Math.floor(Math.random() * SERVER_PROMPT_POOL.length)];
    }
    if (candidate && !isUserFactPrompt(candidate, OWNER_NAME)) return candidate;
  }
  return null;
}

const INTER_CYCLE_DELAY_MS = 350;
const MAX_CONSECUTIVE_FAILURES = 12;
const SAMPLE_CAP = 8;

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

// ---- SFT generation: Eva writes candidates, Eva-as-judge picks her favorite

async function runSftGeneration(target: number): Promise<void> {
  // Mark the loop active synchronously, before the first await, so a concurrent
  // status poll (tick) never mistakes this fresh run for a dead one and heals it.
  genLoopActive = true;
  const state = await loadState();
  try {
    const runner = await resolveJudgeRunner();
    state.judgeModel = runner.label;
    state.sft = { ...freshStage(), generating: true, target };
    state.phase = "sft_generating";
    state.message = "Eva is writing identity answers and judging her own favorites.";
    await saveState(state);

    const data: SftExample[] = [];
    let consecutiveFailures = 0;

    while (state.sft.kept < target && state.phase === "sft_generating") {
      if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
        throw new Error("Too many empty generations in a row. Is the local model loaded?");
      }
      state.sft.attempted++;

      const question = await pickQuestion();
      if (!question) {
        consecutiveFailures++;
        await saveState(state);
        await delay(INTER_CYCLE_DELAY_MS);
        continue;
      }

      const exemplars = await getVoiceExemplars(5);
      const anchored = buildVoiceAnchoredPrompt(question, exemplars);
      // Two candidate answers to the same question (the model samples
      // differently each call), so Eva has a real choice to judge.
      const c1 = cleanReply(await localLLMReply(anchored, STUB_INTENT));
      const c2 = cleanReply(await localLLMReply(anchored, STUB_INTENT));
      const candidates = [c1, c2].filter((c) => c.length > 0);
      // Need at least two non-empty candidates to hold a real vote. Zero or one
      // means there is nothing for Eva to judge against, so skip rather than keep
      // an unjudged default. A persistent single-candidate streak trips the
      // consecutive-failure cap and ends the run, which is the right signal.
      if (candidates.length < 2) {
        consecutiveFailures++;
        state.sft.skipped++;
        await saveState(state);
        await delay(INTER_CYCLE_DELAY_MS);
        continue;
      }
      consecutiveFailures = 0;

      const res = await evaJudgeBest(question, candidates, { runner });
      // Keep only when Eva reached a real decision. both_bad = neither is her;
      // invalid = no true vote majority. Both mean skip, never keep a default.
      if (res.verdict === "both_bad" || res.verdict === "invalid" || res.index < 0) {
        state.sft.skipped++;
      } else {
        const chosen = candidates[res.index];
        const rejected = candidates[(res.index + 1) % candidates.length];
        data.push({ prompt: question, chosen, rejected });
        state.sft.kept++;
        if (state.samples.length < SAMPLE_CAP) {
          state.samples.push({ stage: "sft", prompt: question, chosen, rejected });
        }
      }

      state.sft.datasetRows = data.length;
      await writeConfig(SFT_DATA_KEY, data);
      await saveState(state);
      await delay(INTER_CYCLE_DELAY_MS);
    }

    state.sft.generating = false;
    if (state.phase === "sft_generating") {
      state.phase = data.length > 0 ? "sft_ready" : "failed";
      state.message =
        data.length > 0
          ? `Eva kept ${data.length} identity answers. Review them, then tap to request SFT training.`
          : "Eva did not keep any answers. Try again where her model is loaded.";
      if (data.length === 0) state.error = "No SFT examples were kept.";
    }
    await saveState(state);
  } catch (e: any) {
    state.sft.generating = false;
    state.sft.error = e?.message ?? String(e);
    state.phase = "failed";
    state.error = state.sft.error;
    state.message = `SFT generation stopped: ${state.sft.error}`;
    await saveState(state);
  } finally {
    genLoopActive = false;
  }
}

// ---- DPO generation: anchored vs raw, Eva-as-judge picks chosen/rejected --

async function runDpoGeneration(target: number): Promise<void> {
  // Mark the loop active synchronously, before the first await, so a concurrent
  // status poll (tick) never mistakes this fresh run for a dead one and heals it.
  genLoopActive = true;
  const state = await loadState();
  try {
    const runner = await resolveJudgeRunner();
    state.judgeModel = runner.label;
    state.dpo = { ...freshStage(), generating: true, target };
    state.phase = "dpo_generating";
    state.message = "Eva is generating preference pairs and judging which side is more her.";
    await saveState(state);

    const data: DpoExample[] = [];
    let consecutiveFailures = 0;

    while (state.dpo.kept < target && state.phase === "dpo_generating") {
      if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
        throw new Error("Too many empty generations in a row. Is the local model loaded?");
      }
      state.dpo.attempted++;

      const question = await pickQuestion();
      if (!question) {
        consecutiveFailures++;
        await saveState(state);
        await delay(INTER_CYCLE_DELAY_MS);
        continue;
      }

      const exemplars = await getVoiceExemplars(5);
      const anchored = buildVoiceAnchoredPrompt(question, exemplars);
      const replyA = cleanReply(await localLLMReply(anchored, STUB_INTENT)); // anchored
      const replyB = cleanReply(await localLLMReply(question, STUB_INTENT)); // raw
      if (!replyA || !replyB || replyA === replyB) {
        consecutiveFailures++;
        state.dpo.skipped++;
        await saveState(state);
        await delay(INTER_CYCLE_DELAY_MS);
        continue;
      }
      consecutiveFailures = 0;

      const res = await evaJudgePair(question, replyA, replyB, { runner });
      if (res.verdict === "a" || res.verdict === "b") {
        const chosen = res.verdict === "a" ? replyA : replyB;
        const rejected = res.verdict === "a" ? replyB : replyA;
        data.push({ prompt: question, chosen, rejected });
        state.dpo.kept++;
        // Audit trail: persist the judged pair to dpo_pairs (A=anchored, B=raw)
        // with Eva's pick. autoTagged=true because Eva, not Megan, chose it.
        try {
          await db.insert(dpoPairs).values({
            prompt: question,
            replyA,
            replyB,
            modeA: "anchored",
            modeB: "raw",
            preferred: res.verdict,
            autoTagged: true,
            autoConfidence: null,
            taggedAt: new Date(),
          });
        } catch {
          // A DB hiccup must not stop generation; the jsonl is the source of truth.
        }
        if (state.samples.filter((s) => s.stage === "dpo").length < SAMPLE_CAP) {
          state.samples.push({ stage: "dpo", prompt: question, chosen, rejected });
        }
      } else {
        // both_bad / both_good / invalid: no usable preference signal.
        state.dpo.skipped++;
      }

      state.dpo.datasetRows = data.length;
      await writeConfig(DPO_DATA_KEY, data);
      await saveState(state);
      await delay(INTER_CYCLE_DELAY_MS);
    }

    state.dpo.generating = false;
    if (state.phase === "dpo_generating") {
      state.phase = data.length > 0 ? "dpo_ready" : "failed";
      state.message =
        data.length > 0
          ? `Eva kept ${data.length} preference pairs. Review them, then tap to request DPO training.`
          : "Eva did not keep any pairs. Try again where her model is loaded.";
      if (data.length === 0) state.error = "No DPO pairs were kept.";
    }
    await saveState(state);
  } catch (e: any) {
    state.dpo.generating = false;
    state.dpo.error = e?.message ?? String(e);
    state.phase = "failed";
    state.error = state.dpo.error;
    state.message = `DPO generation stopped: ${state.dpo.error}`;
    await saveState(state);
  } finally {
    genLoopActive = false;
  }
}

// ---- JSONL export (re-written from the DB right before upload) ------------

export async function exportSftJsonl(): Promise<number> {
  const data = (await readConfig<SftExample[]>(SFT_DATA_KEY)) ?? [];
  const lines = data
    .filter((d) => d.prompt?.trim() && d.chosen?.trim())
    .map((d) =>
      JSON.stringify({
        messages: [
          { role: "user", content: d.prompt.trim() },
          { role: "assistant", content: d.chosen.trim() },
        ],
      }),
    );
  fs.writeFileSync(IDENTITY_PATH, lines.join("\n") + (lines.length ? "\n" : ""), "utf8");
  return lines.length;
}

export async function exportDpoJsonl(): Promise<number> {
  const data = (await readConfig<DpoExample[]>(DPO_DATA_KEY)) ?? [];
  const lines = data
    .filter((d) => d.prompt?.trim() && d.chosen?.trim() && d.rejected?.trim())
    .map((d) =>
      JSON.stringify({
        prompt: [{ role: "user", content: d.prompt.trim() }],
        chosen: [{ role: "assistant", content: d.chosen.trim() }],
        rejected: [{ role: "assistant", content: d.rejected.trim() }],
      }),
    );
  fs.writeFileSync(DPO_PATH, lines.join("\n") + (lines.length ? "\n" : ""), "utf8");
  return lines.length;
}

// ---- public API ----------------------------------------------------------

export async function getRetrainState(): Promise<RetrainState> {
  const state = await tick();
  return state;
}

// Begin (or restart) a from-scratch run by generating the SFT identity data.
export async function startSftGeneration(target: number): Promise<{ ok: boolean; reason?: string }> {
  const state = await loadState();
  if (state.sft.generating || state.dpo.generating) {
    return { ok: false, reason: "A generation pass is already running." };
  }
  if (!isLocalModelReady()) {
    return {
      ok: false,
      reason:
        "Eva's local model is not loaded here, so she cannot write her own answers. Run this on the deployed app where her model is awake.",
    };
  }
  // Fresh run.
  const next = freshState();
  next.phase = "sft_generating";
  cachedState = next;
  await saveState(next);
  await writeConfig(SFT_DATA_KEY, []);
  await writeConfig(DPO_DATA_KEY, []);
  // Fire and forget; progress is visible via getRetrainState().
  void runSftGeneration(Math.max(1, Math.min(target, 1000)));
  return { ok: true };
}

export async function startDpoGeneration(target: number): Promise<{ ok: boolean; reason?: string }> {
  const state = await loadState();
  if (state.sft.generating || state.dpo.generating) {
    return { ok: false, reason: "A generation pass is already running." };
  }
  if (state.phase !== "sft_complete") {
    return { ok: false, reason: "Finish the SFT training stage first." };
  }
  if (!isLocalModelReady()) {
    return {
      ok: false,
      reason:
        "Eva's local model is not loaded here. Run this on the deployed app where her model is awake.",
    };
  }
  void runDpoGeneration(Math.max(1, Math.min(target, 1000)));
  return { ok: true };
}

export async function stopGeneration(): Promise<RetrainState> {
  const state = await loadState();
  if (state.phase === "sft_generating") {
    state.phase = state.sft.kept > 0 ? "sft_ready" : "idle";
    state.sft.generating = false;
  } else if (state.phase === "dpo_generating") {
    state.phase = state.dpo.kept > 0 ? "dpo_ready" : "sft_complete";
    state.dpo.generating = false;
  }
  state.message = "Generation stopped by owner.";
  await saveState(state);
  return state;
}

// Request the SFT fine-tune (free upload + estimate, then emailed approval).
export async function requestSftTraining(): Promise<{ ok: boolean; message: string }> {
  const state = await loadState();
  if (state.phase !== "sft_ready") {
    return { ok: false, message: "SFT data is not ready yet." };
  }
  const rows = await exportSftJsonl();
  if (rows === 0) {
    return { ok: false, message: "No SFT examples to train on." };
  }
  // Mark the moment just before the request so we only ever latch the job this
  // run creates, never an older pending SFT job from a different run.
  const requestedAt = Date.now();
  const res = await requestFinetune({
    method: "sft",
    datasetPath: IDENTITY_PATH,
    overrides: { model: BASE_MODEL },
    reason: "From-scratch retrain: SFT identity/voice stage (Eva-generated, Eva-judged).",
    forceApproval: true,
  });
  state.sft.requestedAt = requestedAt;
  state.sft.datasetRows = rows;
  state.sft.estimatedPrice = res.estimatedPrice ?? null;
  state.sft.requestMessage = res.message;
  if (res.ok) {
    state.phase = "sft_requested";
    state.message =
      "Stage 1 is ready to approve. Tap Approve and start to launch the paid job, or use the link in your email. Nothing has been charged yet.";
  } else {
    state.message = `Could not request SFT training: ${res.message}`;
  }
  await saveState(state);
  return { ok: res.ok, message: res.message };
}

// Request the DPO fine-tune, continuing from the SFT output model.
export async function requestDpoTraining(): Promise<{ ok: boolean; message: string }> {
  const state = await loadState();
  if (state.phase !== "dpo_ready") {
    return { ok: false, message: "DPO data is not ready yet." };
  }
  const base = state.sft.model;
  if (!base) {
    return { ok: false, message: "Missing the SFT model id to continue from." };
  }
  const rows = await exportDpoJsonl();
  if (rows === 0) {
    return { ok: false, message: "No DPO pairs to train on." };
  }
  const requestedAt = Date.now();
  const res = await requestFinetune({
    method: "dpo",
    datasetPath: DPO_PATH,
    overrides: { model: base },
    reason: `From-scratch retrain: DPO stage continuing from SFT model ${base} (Eva-generated, Eva-judged).`,
    forceApproval: true,
  });
  state.dpo.requestedAt = requestedAt;
  state.dpo.datasetRows = rows;
  state.dpo.estimatedPrice = res.estimatedPrice ?? null;
  state.dpo.requestMessage = res.message;
  if (res.ok) {
    state.phase = "dpo_requested";
    state.message =
      "Stage 2 is ready to approve. Tap Approve and start to launch the paid job, or use the link in your email. Nothing has been charged yet.";
  } else {
    state.message = `Could not request DPO training: ${res.message}`;
  }
  await saveState(state);
  return { ok: res.ok, message: res.message };
}

// Owner taps "Approve and start" in the app instead of opening the email link.
// The route is owner-session gated, so this is the same human-in-the-loop the
// email provides. Eva still cannot launch a paid job herself. The stage is
// inferred from the current phase so the wrong stage can never be approved.
export async function approveTraining(): Promise<{ ok: boolean; message: string }> {
  const state = await loadState();
  let method: FinetuneMethod;
  if (state.phase === "sft_requested") method = "sft";
  else if (state.phase === "dpo_requested") method = "dpo";
  else {
    return {
      ok: false,
      message: "There is no training request waiting for your approval right now.",
    };
  }

  const requestedAt = method === "sft" ? state.sft.requestedAt : state.dpo.requestedAt;
  const res = await approveLatestPendingFinetune(method, requestedAt);
  if (!res.ok) {
    state.message = `Could not start the ${method.toUpperCase()} job: ${res.message}`;
    await saveState(state);
    return { ok: false, message: res.message };
  }

  // Launched. Latch the job and advance so the phone shows training right away
  // (the background tick would also pick this up on the next status poll).
  if (method === "sft") {
    state.sft.jobId = res.jobId ?? null;
    state.sft.jobStatus = "launched";
    state.phase = "sft_training";
  } else {
    state.dpo.jobId = res.jobId ?? null;
    state.dpo.jobStatus = "launched";
    state.phase = "dpo_training";
  }
  state.message = `${method.toUpperCase()} job started on Together (job ${res.jobId}). This can take a while.`;
  await saveState(state);
  return { ok: true, message: state.message };
}

// Promote the finished DPO model to be Eva's active voice.
export async function promoteRetrainedModel(): Promise<{ ok: boolean; message: string }> {
  const state = await loadState();
  if (state.phase !== "dpo_complete" || !state.dpo.model) {
    return { ok: false, message: "There is no finished DPO model to promote yet." };
  }
  try {
    await setActiveTogetherModel(state.dpo.model, { markGood: true });
    state.phase = "promoted";
    state.message = `Promoted ${state.dpo.model}. This is now Eva's active voice.`;
    await saveState(state);
    return { ok: true, message: state.message };
  } catch (e: any) {
    return { ok: false, message: `Promotion failed: ${e?.message ?? e}` };
  }
}

// ---- background tick: advance job phases by polling Together -------------

function latestLaunchedJob(method: FinetuneMethod, requestedAt: number | null): string | null {
  try {
    const pending = listPendingFinetunes()
      .filter(
        (p) =>
          p.config?.method === method &&
          p.status === "launched" &&
          p.jobId &&
          // Only this run's request: the pending record was created at/after we
          // marked requestedAt. Older pending jobs of the same method are ignored.
          (requestedAt === null || (p.createdAt ?? 0) >= requestedAt),
      )
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
    return pending[0]?.jobId ?? null;
  } catch {
    return null;
  }
}

function readJobModel(job: any): string | null {
  return job?.output_name || job?.model_output || job?.fine_tuned_model || null;
}

function isJobDone(job: any): boolean {
  const s = String(job?.status ?? "").toLowerCase();
  return s === "completed" || s === "succeeded";
}
function isJobFailed(job: any): boolean {
  const s = String(job?.status ?? "").toLowerCase();
  return s === "error" || s === "failed" || s === "cancelled" || s === "canceled";
}

async function tick(): Promise<RetrainState> {
  const state = await loadState();

  // Cold-start recovery: if a phase says we are generating but no loop is running
  // in this process, the process restarted mid-run. Unstick it so the owner can
  // pick up from the data already saved (jsonl + dpo_pairs are the source of truth).
  if (!genLoopActive) {
    if (state.phase === "sft_generating") {
      state.sft.generating = false;
      state.phase = state.sft.kept > 0 ? "sft_ready" : "idle";
      state.message =
        state.sft.kept > 0
          ? `Generation was interrupted by a restart. Eva had kept ${state.sft.kept} answers. Pick up from here.`
          : "Generation was interrupted by a restart before any answers were kept. Start again where her model is loaded.";
      await saveState(state);
    } else if (state.phase === "dpo_generating") {
      state.dpo.generating = false;
      state.phase = state.dpo.kept > 0 ? "dpo_ready" : "sft_complete";
      state.message =
        state.dpo.kept > 0
          ? `Generation was interrupted by a restart. Eva had kept ${state.dpo.kept} pairs. Pick up from here.`
          : "Generation was interrupted by a restart before any pairs were kept. Start the DPO pass again.";
      await saveState(state);
    }
  }

  // SFT: requested -> training (job latched) -> complete (model captured)
  if (state.phase === "sft_requested") {
    const jobId = latestLaunchedJob("sft", state.sft.requestedAt);
    if (jobId) {
      state.sft.jobId = jobId;
      state.phase = "sft_training";
      state.message = "SFT job is running on Together. This can take a while.";
      await saveState(state);
    }
  }
  if (state.phase === "sft_training" && state.sft.jobId) {
    try {
      const job = await getFinetuneJobStatus(state.sft.jobId);
      state.sft.jobStatus = job?.status ?? null;
      if (isJobDone(job)) {
        state.sft.model = readJobModel(job);
        state.phase = "sft_complete";
        state.message = state.sft.model
          ? `SFT finished. New base model: ${state.sft.model}. Tap to generate DPO data next.`
          : "SFT finished but no model id was returned. Check Together.";
        await saveState(state);
      } else if (isJobFailed(job)) {
        state.phase = "failed";
        state.error = `SFT job ${state.sft.jobId} failed (${job?.status}).`;
        state.message = state.error;
        await saveState(state);
      } else {
        await saveState(state);
      }
    } catch {
      // transient status error; leave phase unchanged
    }
  }

  // DPO: requested -> training -> complete
  if (state.phase === "dpo_requested") {
    const jobId = latestLaunchedJob("dpo", state.dpo.requestedAt);
    if (jobId) {
      state.dpo.jobId = jobId;
      state.phase = "dpo_training";
      state.message = "DPO job is running on Together. This can take a while.";
      await saveState(state);
    }
  }
  if (state.phase === "dpo_training" && state.dpo.jobId) {
    try {
      const job = await getFinetuneJobStatus(state.dpo.jobId);
      state.dpo.jobStatus = job?.status ?? null;
      if (isJobDone(job)) {
        state.dpo.model = readJobModel(job);
        state.phase = "dpo_complete";
        state.message = state.dpo.model
          ? `DPO finished. Final model: ${state.dpo.model}. Tap promote to make it Eva's active voice.`
          : "DPO finished but no model id was returned. Check Together.";
        await saveState(state);
      } else if (isJobFailed(job)) {
        state.phase = "failed";
        state.error = `DPO job ${state.dpo.jobId} failed (${job?.status}).`;
        state.message = state.error;
        await saveState(state);
      } else {
        await saveState(state);
      }
    } catch {
      // transient
    }
  }

  return state;
}
