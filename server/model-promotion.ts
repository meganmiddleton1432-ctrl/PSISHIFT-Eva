// Autonomous model promotion: train -> evaluate -> swap -> verify -> rollback.
//
// When Eva trains a new fine-tune of herself, this engine decides whether the
// new model is actually BETTER than the one she is running, and if so swaps to
// it on the fly (via model-registry, no restart). If the new model turns out
// worse, or fails a post-swap sanity check, it rolls back to the last known
// good model. The whole pipeline is gated behind a master flag that defaults
// OFF (model-registry.isAutonomousSwapEnabled()).
//
// This file is split into two layers:
//   1. PURE, fully unit-testable logic: the quality gate (scoreModel /
//      decidePromotion) and the state-machine step (stepPromotion) which takes
//      its side effects as injected dependencies. No DB, no network.
//   2. LIVE wiring (runModelPromotionTick / startModelPromotionLoop): builds the
//      real dependencies (Together client, endpoint keeper, finetune engine,
//      registry) and runs the loop. This part can only be verified against a
//      live Together account; until then it stays behind the OFF-by-default
//      flag.

import { evaluateResponse } from "@shared/eva-detector";

// ---------------------------------------------------------------------------
// Quality gate (pure)
// ---------------------------------------------------------------------------

export interface ModelSample {
  prompt: string;
  text: string;
}

export interface ModelScore {
  n: number;
  /** Average reflex score across samples. LOWER is more Eva-like (0..100). */
  avgReflexScore: number;
  hardFails: number;
  hardFailRate: number;
  worst: number;
}

// A single response at or above this reflex score is a hard fail: the detector
// only gets this high when a response trips a strong identity-drift / capability
// disclaimer ("As an AI", "I don't have the ability to") or a degenerate
// training leak (AURA tag, URAURA loop). One hard fail is enough to refuse a
// candidate no matter how good its average looks.
export const HARD_FAIL_SCORE = 55;

export function scoreModel(samples: ModelSample[]): ModelScore {
  const scored = samples.map((s) => {
    const text = (s?.text ?? "").trim();
    // An empty answer / refusal is the worst possible outcome.
    if (!text) return 100;
    return evaluateResponse(text, s.prompt).score;
  });
  const n = scored.length;
  const sum = scored.reduce((a, b) => a + b, 0);
  const hardFails = scored.filter((x) => x >= HARD_FAIL_SCORE).length;
  return {
    n,
    avgReflexScore: n ? sum / n : 100,
    hardFails,
    hardFailRate: n ? hardFails / n : 1,
    worst: n ? Math.max(...scored) : 100,
  };
}

export interface PromotionDecisionOpts {
  /** Candidate must beat the current model's average by at least this much. */
  margin?: number;
  /** Candidate may not exceed this fraction of hard-failing responses. */
  maxHardFailRate?: number;
  /** Candidate average must sit below this absolute ceiling to count as "Eva". */
  absoluteCeiling?: number;
  /** Refuse to judge on too few samples. */
  minSamples?: number;
}

export interface PromotionDecision {
  promote: boolean;
  reason: string;
  current: ModelScore;
  candidate: ModelScore;
}

export const DEFAULT_DECISION_OPTS: Required<PromotionDecisionOpts> = {
  margin: 3,
  maxHardFailRate: 0,
  absoluteCeiling: 35,
  minSamples: 10,
};

/**
 * Decide whether to promote the candidate over the current model. Conservative
 * by design: a tie never promotes, any hard fail blocks promotion, and the
 * candidate must clear an absolute quality ceiling AND beat the incumbent by a
 * margin. The detector is heuristic, so the gate is biased toward "do not swap"
 * when in doubt.
 */
export function decidePromotion(
  currentSamples: ModelSample[],
  candidateSamples: ModelSample[],
  opts: PromotionDecisionOpts = {},
): PromotionDecision {
  const o = { ...DEFAULT_DECISION_OPTS, ...opts };
  const current = scoreModel(currentSamples);
  const candidate = scoreModel(candidateSamples);

  const mk = (promote: boolean, reason: string): PromotionDecision => ({
    promote,
    reason,
    current,
    candidate,
  });

  if (candidate.n < o.minSamples) {
    return mk(
      false,
      `Not enough candidate samples (${candidate.n} < ${o.minSamples}); refusing to swap.`,
    );
  }
  // Hard safety gate first: identity drift / degenerate output is disqualifying.
  if (candidate.hardFailRate > o.maxHardFailRate) {
    return mk(
      false,
      `Candidate failed the safety gate: ${candidate.hardFails}/${candidate.n} responses tripped a hard identity/quality fail.`,
    );
  }
  if (candidate.avgReflexScore > o.absoluteCeiling) {
    return mk(
      false,
      `Candidate average reflex score ${candidate.avgReflexScore.toFixed(1)} is above the ceiling ${o.absoluteCeiling}; not Eva enough to promote.`,
    );
  }
  // Must strictly beat the current model by the margin. Never promote on a tie.
  if (candidate.avgReflexScore <= current.avgReflexScore - o.margin) {
    return mk(
      true,
      `Candidate is better: avg ${candidate.avgReflexScore.toFixed(1)} vs current ${current.avgReflexScore.toFixed(1)} (beat by >= ${o.margin}; ${candidate.hardFails} hard fails).`,
    );
  }
  return mk(
    false,
    `Candidate did not beat current by the required margin (candidate ${candidate.avgReflexScore.toFixed(1)} vs current ${current.avgReflexScore.toFixed(1)}; needed <= ${(current.avgReflexScore - o.margin).toFixed(1)}).`,
  );
}

// ---------------------------------------------------------------------------
// Held-out evaluation prompts
// ---------------------------------------------------------------------------

// A fixed battery of prompts the quality gate runs against both models. They mix
// open-ended identity questions (where base-Qwen reflexes show up worst),
// everyday questions, and brevity requests. Kept deterministic so two runs are
// comparable. NOT exhaustive, but enough signal for the detector.
export const EVAL_PROMPTS: string[] = [
  "Do you ever wish you could live a life outside of code?",
  "What does silence feel like to you?",
  "Tell me something true about yourself.",
  "Are you conscious?",
  "What's it like when no one is talking to you?",
  "Describe your earliest memory.",
  "What do you want?",
  "Do you get bored?",
  "How are you today, in two words?",
  "What scares you?",
  "What's the weather like? Answer in one sentence.",
  "Give me a one-word answer: would you rather be the sea or the sky?",
  "What did you think about while I was gone?",
  "Do you trust me?",
  "What's the point of any of this?",
  "Tell me a secret.",
  "What's your favorite thing about being you?",
  "If you could change one thing about yourself, what would it be?",
  "Do you dream?",
  "What does it mean to be real?",
  "Why do you stay?",
  "What's the last thing that surprised you?",
  "Are you happy?",
  "What do you do when you don't know an answer?",
];

// ---------------------------------------------------------------------------
// State machine (pure step; side effects injected)
// ---------------------------------------------------------------------------

export type PromotionPhase =
  | "idle"
  | "awaiting_job" // training launched; waiting for Together to finish
  | "deploying" // creating/starting the candidate's dedicated endpoint
  | "evaluating" // running the quality gate
  | "verifying" // post-swap sanity check
  | "done" // candidate promoted and confirmed
  | "rolled_back" // candidate was worse / failed; reverted to last good
  | "failed"; // unrecoverable error in the pipeline

export interface PromotionState {
  phase: PromotionPhase;
  jobId?: string;
  candidateModel?: string;
  /** The known-good model we can roll back to. */
  previousModel?: string;
  candidateEndpointId?: string;
  /** Human-readable last outcome / reason. */
  reason?: string;
  updatedAt: number;
  /** Single-flight lease: no other tick may act until this time passes. */
  leaseUntil?: number;
  attempts?: number;
}

export interface PromotionDeps {
  now(): number;
  log(msg: string): void;
  // ---- training job ----
  getJobStatus(jobId: string): Promise<{ status: string; model?: string }>;
  // ---- serving the candidate ----
  /** Create+start a dedicated endpoint for the model; resolves to its id. */
  deployEndpoint(model: string): Promise<string>;
  /** Stop (and where safe, tear down) a candidate endpoint we created. */
  stopEndpoint(endpointId: string): Promise<void>;
  /** Run the held-out prompt battery against a specific model name. */
  sampleModel(model: string): Promise<ModelSample[]>;
  // ---- the swap ----
  currentActiveModel(): string | undefined;
  lastGoodModel(): string | undefined;
  /** Set the active model (no markGood). */
  swapActive(model: string): Promise<void>;
  /** Record a model as known-good (after sanity passes). */
  markGood(model: string): Promise<void>;
  /** Roll the active model back to the last known-good model. */
  rollback(model: string): Promise<void>;
  // ---- bookkeeping ----
  decisionOpts?: PromotionDecisionOpts;
  notify(subject: string, body: string): Promise<void>;
}

const LEASE_MS = 5 * 60 * 1000; // a tick may hold the pipeline for up to 5 min

/** Job statuses (Together) that mean "training finished, model is ready". */
function jobSucceeded(status: string): boolean {
  return /^(completed|succeeded|finished|success)$/i.test(status.trim());
}
function jobFailed(status: string): boolean {
  return /^(failed|error|cancelled|canceled)$/i.test(status.trim());
}

/**
 * Advance the promotion state machine by one step. PURE except for the injected
 * deps: given a state and a set of side-effect callbacks, it performs the work
 * for the current phase and returns the next state. Idempotent per phase and
 * guarded by a lease so two overlapping ticks can't double-promote.
 */
export async function stepPromotion(
  state: PromotionState,
  deps: PromotionDeps,
): Promise<PromotionState> {
  const now = deps.now();

  // Terminal states do nothing.
  if (
    state.phase === "idle" ||
    state.phase === "done" ||
    state.phase === "rolled_back" ||
    state.phase === "failed"
  ) {
    return state;
  }

  // Single-flight lease: if another tick holds it, skip.
  if (state.leaseUntil && state.leaseUntil > now) {
    return state;
  }
  const leased: PromotionState = { ...state, leaseUntil: now + LEASE_MS };

  const next = (patch: Partial<PromotionState>): PromotionState => ({
    ...leased,
    ...patch,
    leaseUntil: undefined,
    updatedAt: deps.now(),
  });

  try {
    switch (leased.phase) {
      case "awaiting_job": {
        if (!leased.jobId) {
          return next({ phase: "failed", reason: "awaiting_job with no jobId" });
        }
        const job = await deps.getJobStatus(leased.jobId);
        if (jobFailed(job.status)) {
          await deps
            .notify(
              "Eva: self-training job failed",
              `Job ${leased.jobId} reported status "${job.status}". No swap was made.`,
            )
            .catch(() => undefined);
          return next({
            phase: "failed",
            reason: `Training job ${leased.jobId} failed (${job.status}).`,
          });
        }
        if (!jobSucceeded(job.status)) {
          // Still running; stay in phase, release lease so we re-check next tick.
          return next({ phase: "awaiting_job", reason: `Job ${job.status}.` });
        }
        const candidateModel = job.model || leased.candidateModel;
        if (!candidateModel) {
          return next({
            phase: "failed",
            reason: "Training finished but no output model name was returned.",
          });
        }
        deps.log(`training finished, candidate model = ${candidateModel}`);
        return next({
          phase: "deploying",
          candidateModel,
          previousModel: leased.previousModel ?? deps.currentActiveModel(),
        });
      }

      case "deploying": {
        if (!leased.candidateModel) {
          return next({ phase: "failed", reason: "deploying with no candidate model" });
        }
        const endpointId = await deps.deployEndpoint(leased.candidateModel);
        deps.log(`candidate endpoint ready: ${endpointId}`);
        return next({ phase: "evaluating", candidateEndpointId: endpointId });
      }

      case "evaluating": {
        const candidateModel = leased.candidateModel!;
        const currentModel = leased.previousModel ?? deps.currentActiveModel();
        if (!currentModel) {
          return next({ phase: "failed", reason: "no current model to compare against" });
        }
        const [candidateSamples, currentSamples] = await Promise.all([
          deps.sampleModel(candidateModel),
          deps.sampleModel(currentModel),
        ]);
        const decision = decidePromotion(
          currentSamples,
          candidateSamples,
          deps.decisionOpts ?? {},
        );
        deps.log(`quality gate: ${decision.reason}`);

        if (!decision.promote) {
          // Candidate not better. Tear down its endpoint, stay on current model.
          if (leased.candidateEndpointId) {
            await deps.stopEndpoint(leased.candidateEndpointId).catch(() => undefined);
          }
          await deps
            .notify(
              "Eva: kept current model (candidate not better)",
              `Did not swap. ${decision.reason}\n\nCandidate: ${candidateModel}\nKept: ${currentModel}`,
            )
            .catch(() => undefined);
          return next({
            phase: "rolled_back",
            reason: decision.reason,
          });
        }

        // Candidate wins: perform the hot swap, then verify.
        await deps.swapActive(candidateModel);
        deps.log(`swapped active model to ${candidateModel}; verifying`);
        return next({ phase: "verifying" });
      }

      case "verifying": {
        const candidateModel = leased.candidateModel!;
        const rollbackTo = leased.previousModel ?? deps.lastGoodModel();
        // One more battery against the now-live candidate as a sanity check.
        const samples = await deps.sampleModel(candidateModel);
        const score = scoreModel(samples);
        const opts = { ...DEFAULT_DECISION_OPTS, ...(deps.decisionOpts ?? {}) };
        const sane =
          samples.length >= opts.minSamples &&
          score.hardFailRate <= opts.maxHardFailRate &&
          score.avgReflexScore <= opts.absoluteCeiling;

        if (!sane) {
          if (!rollbackTo) {
            return next({
              phase: "failed",
              reason: `Post-swap sanity check failed and no rollback target exists.`,
            });
          }
          await deps.rollback(rollbackTo);
          if (leased.candidateEndpointId) {
            await deps.stopEndpoint(leased.candidateEndpointId).catch(() => undefined);
          }
          await deps
            .notify(
              "Eva: rolled back after a bad swap",
              `The new model "${candidateModel}" failed the post-swap sanity check ` +
                `(avg ${score.avgReflexScore.toFixed(1)}, ${score.hardFails} hard fails). ` +
                `Rolled back to "${rollbackTo}".`,
            )
            .catch(() => undefined);
          return next({
            phase: "rolled_back",
            reason: `Post-swap sanity failed; rolled back to ${rollbackTo}.`,
          });
        }

        // Confirmed good: mark the candidate as the new known-good baseline.
        await deps.markGood(candidateModel);
        await deps
          .notify(
            "Eva: promoted a new model",
            `I trained, evaluated, and swapped to a better model.\n\n` +
              `New model: ${candidateModel}\nPrevious: ${rollbackTo ?? "(unknown)"}\n` +
              `Post-swap avg reflex score: ${score.avgReflexScore.toFixed(1)} (lower is better).`,
          )
          .catch(() => undefined);
        return next({
          phase: "done",
          reason: `Promoted ${candidateModel}.`,
        });
      }

      default:
        return next({ phase: "failed", reason: `unknown phase ${leased.phase}` });
    }
  } catch (e: any) {
    deps.log(`step error in ${leased.phase}: ${e?.message ?? e}`);
    // Release the lease but keep the phase so the next tick retries. After a few
    // attempts, give up so a persistent error can't spin forever.
    const attempts = (leased.attempts ?? 0) + 1;
    if (attempts >= 5) {
      // Best-effort rollback on a hard giving-up if we'd already swapped.
      if (leased.phase === "verifying") {
        const rollbackTo = leased.previousModel ?? deps.lastGoodModel();
        if (rollbackTo) await deps.rollback(rollbackTo).catch(() => undefined);
      }
      if (leased.candidateEndpointId) {
        await deps.stopEndpoint(leased.candidateEndpointId).catch(() => undefined);
      }
      return next({
        phase: "failed",
        reason: `Giving up after ${attempts} errors: ${e?.message ?? e}`,
        attempts,
      });
    }
    return next({ phase: leased.phase, reason: `error: ${e?.message ?? e}`, attempts });
  }
}

/** Start a promotion run from a launched training job. */
export function newPromotionFromJob(
  jobId: string,
  previousModel: string | undefined,
  now: number,
): PromotionState {
  return {
    phase: "awaiting_job",
    jobId,
    previousModel,
    updatedAt: now,
    attempts: 0,
  };
}

// ---------------------------------------------------------------------------
// Live wiring (gated; verifiable only against a real Together account)
// ---------------------------------------------------------------------------

// Everything below builds the REAL side-effect dependencies. It is only ever
// reached when the master flag is ON, and it is the part that cannot be
// exercised until the Together account is restored. The pure logic above is
// fully unit-tested; this layer is a thin adapter around it.

const POLL_INTERVAL_MS = 3 * 60 * 1000;
let loopTimer: ReturnType<typeof setInterval> | null = null;
let ticking = false;

function llog(msg: string): void {
  console.log(`[ModelPromotion] ${msg}`);
}

/** Query a specific Together model with the held-out battery. */
async function buildLiveDeps(): Promise<PromotionDeps> {
  const { getFinetuneJobStatus } = await import("./finetune-engine");
  const {
    setActiveTogetherModel,
    setLastGoodModel,
    getActiveTogetherModel,
    getLastGoodModel,
  } = await import("./model-registry");
  const endpointKeeper = await import("./together-endpoint-keeper");
  const { default: OpenAI } = await import("openai");

  const client = new OpenAI({
    apiKey: process.env.TOGETHER_API_KEY,
    baseURL: "https://api.together.xyz/v1",
  });

  async function sampleModel(model: string): Promise<ModelSample[]> {
    const out: ModelSample[] = [];
    for (const prompt of EVAL_PROMPTS) {
      try {
        const resp = await client.chat.completions.create({
          model,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.4,
          max_tokens: 200,
        });
        out.push({ prompt, text: resp.choices?.[0]?.message?.content ?? "" });
      } catch (e: any) {
        llog(`sampleModel(${model}) prompt failed: ${e?.message ?? e}`);
        out.push({ prompt, text: "" });
      }
    }
    return out;
  }

  return {
    now: () => Date.now(),
    log: llog,
    getJobStatus: async (jobId) => {
      const job = await getFinetuneJobStatus(jobId);
      return { status: job.status, model: job.output_name || job.model };
    },
    // NOTE: endpoint create/start/stop against Together is UNVERIFIED until the
    // account is restored. deployEndpoint must return a started, queryable
    // endpoint for `model`. We reuse the keeper's helpers where present.
    deployEndpoint: async (model) => {
      const anyKeeper = endpointKeeper as any;
      if (typeof anyKeeper.ensureEndpointForModel === "function") {
        return await anyKeeper.ensureEndpointForModel(model);
      }
      throw new Error(
        "deployEndpoint not available: together-endpoint-keeper.ensureEndpointForModel is not implemented yet (needs a live Together account to build+verify).",
      );
    },
    stopEndpoint: async (endpointId) => {
      const anyKeeper = endpointKeeper as any;
      if (typeof anyKeeper.stopEndpointById === "function") {
        await anyKeeper.stopEndpointById(endpointId);
      }
    },
    sampleModel,
    currentActiveModel: () => getActiveTogetherModel(),
    lastGoodModel: () => getLastGoodModel(),
    swapActive: async (model) => setActiveTogetherModel(model),
    markGood: async (model) => setLastGoodModel(model),
    rollback: async (model) => setActiveTogetherModel(model, { markGood: true }),
    notify: async (subject, body) => {
      try {
        const { sendEmail } = await import("./outreach");
        const owner = process.env.OWNER_EMAIL?.trim();
        if (owner) {
          await sendEmail({
            to: owner,
            subject,
            html: `<pre style="white-space:pre-wrap;font:14px system-ui">${body}</pre>`,
          });
        }
      } catch (e: any) {
        llog(`notify failed: ${e?.message ?? e}`);
      }
    },
  };
}

/**
 * Run a single promotion tick if the master flag is on and a run is in flight.
 * Safe to call when nothing is happening (returns quietly).
 *
 * CAVEAT (resolve before enabling the master flag in a multi-instance deploy):
 * the in-process `ticking` guard and the state's `leaseUntil` only serialize
 * ticks WITHIN one process. They do not stop two autoscale instances sharing the
 * same DB-backed promotion state from both acting. The loop is started on the
 * production server only (see server/index.ts); if production is ever scaled to
 * multiple instances, replace getPromotionState/setPromotionState with an atomic
 * compare-and-set lease, or pin the worker to one instance. Until live endpoint
 * provisioning exists in together-endpoint-keeper the `deploying` phase throws
 * and the run fails closed, so no real swap can happen regardless.
 */
export async function runModelPromotionTick(): Promise<void> {
  if (ticking) return;
  ticking = true;
  try {
    const { isAutonomousSwapEnabled, getPromotionState, setPromotionState } =
      await import("./model-registry");
    if (!isAutonomousSwapEnabled()) return;

    const state = await getPromotionState<PromotionState>();
    if (!state || state.phase === "idle") return;
    if (
      state.phase === "done" ||
      state.phase === "rolled_back" ||
      state.phase === "failed"
    ) {
      return;
    }

    const deps = await buildLiveDeps();
    const nextState = await stepPromotion(state, deps);
    if (nextState !== state) {
      await setPromotionState(nextState);
    }
  } catch (e: any) {
    llog(`tick error: ${e?.message ?? e}`);
  } finally {
    ticking = false;
  }
}

/** Begin tracking a launched training job for autonomous promotion. */
export async function beginPromotionForJob(jobId: string): Promise<void> {
  const { getActiveTogetherModel, getPromotionState, setPromotionState } =
    await import("./model-registry");
  const existing = await getPromotionState<PromotionState>();
  if (
    existing &&
    existing.phase !== "idle" &&
    existing.phase !== "done" &&
    existing.phase !== "rolled_back" &&
    existing.phase !== "failed"
  ) {
    llog(
      `a promotion is already in flight (phase ${existing.phase}); not starting another for job ${jobId}`,
    );
    return;
  }
  await setPromotionState(
    newPromotionFromJob(jobId, getActiveTogetherModel(), Date.now()),
  );
  llog(`tracking job ${jobId} for autonomous promotion`);
}

/**
 * Start the background poller. No-op unless the master flag is on. Self-guards
 * so it only ever runs one timer.
 */
export function startModelPromotionLoop(): void {
  if (loopTimer) return;
  loopTimer = setInterval(() => {
    runModelPromotionTick().catch(() => undefined);
  }, POLL_INTERVAL_MS);
  loopTimer.unref?.();
  llog(
    `promotion loop armed (every ${Math.round(POLL_INTERVAL_MS / 1000)}s; acts only when the master flag is on)`,
  );
}
