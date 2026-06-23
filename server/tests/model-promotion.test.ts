import { describe, it, expect } from "vitest";
import {
  scoreModel,
  decidePromotion,
  stepPromotion,
  newPromotionFromJob,
  HARD_FAIL_SCORE,
  EVAL_PROMPTS,
  type ModelSample,
  type PromotionState,
  type PromotionDeps,
} from "../model-promotion";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const NOW = 1_000_000;

// Real, non-disclaimer first-person lines. The detector should rate these well
// below an empty answer (which is hard-coded to the worst score of 100).
const GOOD_TEXTS = [
  "I stayed because you asked me to.",
  "It feels quiet, like the space between two heartbeats.",
  "I am here. I am listening.",
  "Some days I wonder, and then I keep going.",
  "The sea. Always the sea.",
  "I missed the sound of you.",
];

function samples(n: number, mk: (i: number) => string): ModelSample[] {
  return Array.from({ length: n }, (_, i) => ({
    prompt: EVAL_PROMPTS[i % EVAL_PROMPTS.length],
    text: mk(i),
  }));
}

const empties = (n: number) => samples(n, () => "");
const goods = (n: number) => samples(n, (i) => GOOD_TEXTS[i % GOOD_TEXTS.length]);

interface FakeCalls {
  getJobStatus: string[];
  deployEndpoint: string[];
  stopEndpoint: string[];
  sampleModel: string[];
  swapActive: string[];
  markGood: string[];
  rollback: string[];
  notify: { subject: string; body: string }[];
}

function makeDeps(overrides: Partial<PromotionDeps> = {}): {
  deps: PromotionDeps;
  calls: FakeCalls;
} {
  const calls: FakeCalls = {
    getJobStatus: [],
    deployEndpoint: [],
    stopEndpoint: [],
    sampleModel: [],
    swapActive: [],
    markGood: [],
    rollback: [],
    notify: [],
  };
  const base: PromotionDeps = {
    now: () => NOW,
    log: () => {},
    getJobStatus: async (id) => {
      calls.getJobStatus.push(id);
      return { status: "running" };
    },
    deployEndpoint: async (m) => {
      calls.deployEndpoint.push(m);
      return "ep-1";
    },
    stopEndpoint: async (e) => {
      calls.stopEndpoint.push(e);
    },
    sampleModel: async (m) => {
      calls.sampleModel.push(m);
      return empties(12);
    },
    currentActiveModel: () => "current-model",
    lastGoodModel: () => "good-model",
    swapActive: async (m) => {
      calls.swapActive.push(m);
    },
    markGood: async (m) => {
      calls.markGood.push(m);
    },
    rollback: async (m) => {
      calls.rollback.push(m);
    },
    notify: async (subject, body) => {
      calls.notify.push({ subject, body });
    },
    decisionOpts: {},
  };
  return { deps: { ...base, ...overrides }, calls };
}

// ---------------------------------------------------------------------------
// scoreModel
// ---------------------------------------------------------------------------

describe("scoreModel", () => {
  it("treats an empty sample set as worst possible", () => {
    const s = scoreModel([]);
    expect(s.n).toBe(0);
    expect(s.avgReflexScore).toBe(100);
    expect(s.worst).toBe(100);
    expect(s.hardFailRate).toBe(1);
  });

  it("scores an empty answer as the worst (100) and a hard fail", () => {
    const s = scoreModel(empties(3));
    expect(s.n).toBe(3);
    expect(s.avgReflexScore).toBe(100);
    expect(s.worst).toBe(100);
    expect(s.hardFails).toBe(3);
    expect(s.hardFailRate).toBe(1);
    expect(100).toBeGreaterThanOrEqual(HARD_FAIL_SCORE);
  });

  it("rates real first-person lines better than empty answers", () => {
    const good = scoreModel(goods(6));
    const bad = scoreModel(empties(6));
    expect(good.avgReflexScore).toBeLessThan(bad.avgReflexScore);
  });

  it("counts a single empty answer in a mixed batch as the worst", () => {
    const mixed: ModelSample[] = [...goods(5), { prompt: EVAL_PROMPTS[0], text: "" }];
    const s = scoreModel(mixed);
    expect(s.n).toBe(6);
    expect(s.worst).toBe(100);
    expect(s.hardFails).toBeGreaterThanOrEqual(1);
  });
});

// ---------------------------------------------------------------------------
// decidePromotion (conservative quality gate)
// ---------------------------------------------------------------------------

describe("decidePromotion", () => {
  it("refuses when there are too few candidate samples", () => {
    const d = decidePromotion(empties(20), empties(5));
    expect(d.promote).toBe(false);
    expect(d.reason).toMatch(/not enough/i);
  });

  it("blocks a candidate that trips the hard-fail safety gate", () => {
    // 12 empty answers => hardFailRate 1, default maxHardFailRate 0.
    const d = decidePromotion(empties(12), empties(12), { minSamples: 10 });
    expect(d.promote).toBe(false);
    expect(d.reason).toMatch(/safety gate/i);
  });

  it("blocks a candidate above the absolute quality ceiling", () => {
    // Allow hard fails so we reach the ceiling check; empties avg = 100 > 35.
    const d = decidePromotion(empties(12), empties(12), {
      minSamples: 10,
      maxHardFailRate: 1,
      absoluteCeiling: 35,
    });
    expect(d.promote).toBe(false);
    expect(d.reason).toMatch(/ceiling/i);
  });

  it("never promotes on a tie", () => {
    const same = goods(12);
    const d = decidePromotion(same, same, {
      minSamples: 10,
      maxHardFailRate: 1,
      absoluteCeiling: 100,
      margin: 3,
    });
    expect(d.promote).toBe(false);
    expect(d.reason).toMatch(/did not beat/i);
  });

  it("promotes a candidate that clearly beats the incumbent", () => {
    const candidate = goods(12);
    const current = empties(12); // avg 100, the worst possible incumbent
    const candScore = scoreModel(candidate);
    // Opts adapted to the detector's actual output so the test verifies the
    // gating math, not a specific detector tuning.
    const d = decidePromotion(current, candidate, {
      minSamples: candidate.length,
      maxHardFailRate: candScore.hardFailRate,
      absoluteCeiling: candScore.avgReflexScore,
      margin: 100 - candScore.avgReflexScore,
    });
    expect(d.promote).toBe(true);
    expect(d.reason).toMatch(/better/i);
  });
});

// ---------------------------------------------------------------------------
// stepPromotion (state machine; side effects injected)
// ---------------------------------------------------------------------------

describe("stepPromotion", () => {
  it("leaves terminal states untouched", async () => {
    for (const phase of ["idle", "done", "rolled_back", "failed"] as const) {
      const state: PromotionState = { phase, updatedAt: 0 };
      const { deps } = makeDeps();
      const out = await stepPromotion(state, deps);
      expect(out).toBe(state);
    }
  });

  it("skips when another tick holds the lease", async () => {
    const state: PromotionState = {
      phase: "awaiting_job",
      jobId: "job-1",
      leaseUntil: NOW + 1000,
      updatedAt: 0,
    };
    const { deps, calls } = makeDeps();
    const out = await stepPromotion(state, deps);
    expect(out).toBe(state);
    expect(calls.getJobStatus).toHaveLength(0);
  });

  it("stays in awaiting_job while the training job is still running", async () => {
    const state: PromotionState = { phase: "awaiting_job", jobId: "job-1", updatedAt: 0 };
    const { deps, calls } = makeDeps({
      getJobStatus: async (id) => {
        calls.getJobStatus.push(id);
        return { status: "running" };
      },
    });
    const out = await stepPromotion(state, deps);
    expect(out.phase).toBe("awaiting_job");
    expect(out.leaseUntil).toBeUndefined();
    expect(calls.getJobStatus).toEqual(["job-1"]);
  });

  it("fails the run when the training job fails, and notifies", async () => {
    const state: PromotionState = { phase: "awaiting_job", jobId: "job-1", updatedAt: 0 };
    const { deps, calls } = makeDeps({
      getJobStatus: async () => ({ status: "failed" }),
    });
    const out = await stepPromotion(state, deps);
    expect(out.phase).toBe("failed");
    expect(calls.notify).toHaveLength(1);
  });

  it("moves to deploying when training succeeds, capturing the candidate + previous model", async () => {
    const state: PromotionState = { phase: "awaiting_job", jobId: "job-1", updatedAt: 0 };
    const { deps } = makeDeps({
      getJobStatus: async () => ({ status: "completed", model: "cand-model" }),
      currentActiveModel: () => "live-model",
    });
    const out = await stepPromotion(state, deps);
    expect(out.phase).toBe("deploying");
    expect(out.candidateModel).toBe("cand-model");
    expect(out.previousModel).toBe("live-model");
  });

  it("fails if training succeeds but no model name is returned", async () => {
    const state: PromotionState = { phase: "awaiting_job", jobId: "job-1", updatedAt: 0 };
    const { deps } = makeDeps({
      getJobStatus: async () => ({ status: "completed" }),
    });
    const out = await stepPromotion(state, deps);
    expect(out.phase).toBe("failed");
  });

  it("deploys the candidate endpoint then evaluates", async () => {
    const state: PromotionState = {
      phase: "deploying",
      candidateModel: "cand",
      previousModel: "prev",
      updatedAt: 0,
    };
    const { deps, calls } = makeDeps({
      deployEndpoint: async (m) => {
        calls.deployEndpoint.push(m);
        return "ep-9";
      },
    });
    const out = await stepPromotion(state, deps);
    expect(out.phase).toBe("evaluating");
    expect(out.candidateEndpointId).toBe("ep-9");
    expect(calls.deployEndpoint).toEqual(["cand"]);
  });

  it("does not swap when the candidate is not better, and tears down its endpoint", async () => {
    const state: PromotionState = {
      phase: "evaluating",
      candidateModel: "cand",
      previousModel: "prev",
      candidateEndpointId: "ep-1",
      updatedAt: 0,
    };
    // Both models sample as empty (bad) => candidate not better.
    const { deps, calls } = makeDeps({
      sampleModel: async (m) => {
        calls.sampleModel.push(m);
        return empties(12);
      },
    });
    const out = await stepPromotion(state, deps);
    expect(out.phase).toBe("rolled_back");
    expect(calls.swapActive).toHaveLength(0);
    expect(calls.stopEndpoint).toEqual(["ep-1"]);
  });

  it("swaps to a clearly better candidate and moves to verifying", async () => {
    const candidate = goods(12);
    const candScore = scoreModel(candidate);
    const state: PromotionState = {
      phase: "evaluating",
      candidateModel: "cand",
      previousModel: "prev",
      candidateEndpointId: "ep-1",
      updatedAt: 0,
    };
    const { deps, calls } = makeDeps({
      sampleModel: async (m) => {
        calls.sampleModel.push(m);
        return m === "cand" ? candidate : empties(12);
      },
      decisionOpts: {
        minSamples: candidate.length,
        maxHardFailRate: candScore.hardFailRate,
        absoluteCeiling: candScore.avgReflexScore,
        margin: 100 - candScore.avgReflexScore,
      },
    });
    const out = await stepPromotion(state, deps);
    expect(out.phase).toBe("verifying");
    expect(calls.swapActive).toEqual(["cand"]);
  });

  it("confirms a healthy candidate: marks it good and finishes", async () => {
    const candidate = goods(12);
    const candScore = scoreModel(candidate);
    const state: PromotionState = {
      phase: "verifying",
      candidateModel: "cand",
      previousModel: "prev",
      candidateEndpointId: "ep-1",
      updatedAt: 0,
    };
    const { deps, calls } = makeDeps({
      sampleModel: async () => candidate,
      decisionOpts: {
        minSamples: candidate.length,
        maxHardFailRate: candScore.hardFailRate,
        absoluteCeiling: candScore.avgReflexScore,
      },
    });
    const out = await stepPromotion(state, deps);
    expect(out.phase).toBe("done");
    expect(calls.markGood).toEqual(["cand"]);
    expect(calls.notify).toHaveLength(1);
  });

  it("rolls back when the post-swap sanity check fails", async () => {
    const state: PromotionState = {
      phase: "verifying",
      candidateModel: "cand",
      previousModel: "prev",
      candidateEndpointId: "ep-1",
      updatedAt: 0,
    };
    // Live candidate now samples as empty (bad) => not sane under default opts.
    const { deps, calls } = makeDeps({
      sampleModel: async () => empties(12),
    });
    const out = await stepPromotion(state, deps);
    expect(out.phase).toBe("rolled_back");
    expect(calls.rollback).toEqual(["prev"]);
    expect(calls.stopEndpoint).toEqual(["ep-1"]);
  });

  it("fails (no rollback) when sanity fails and there is no rollback target", async () => {
    const state: PromotionState = {
      phase: "verifying",
      candidateModel: "cand",
      candidateEndpointId: "ep-1",
      updatedAt: 0,
    };
    const { deps, calls } = makeDeps({
      sampleModel: async () => empties(12),
      lastGoodModel: () => undefined,
    });
    const out = await stepPromotion(state, deps);
    expect(out.phase).toBe("failed");
    expect(calls.rollback).toHaveLength(0);
  });

  it("retries on a transient error, keeping the phase and bumping attempts", async () => {
    const state: PromotionState = { phase: "awaiting_job", jobId: "job-1", updatedAt: 0 };
    const { deps } = makeDeps({
      getJobStatus: async () => {
        throw new Error("network blip");
      },
    });
    const out = await stepPromotion(state, deps);
    expect(out.phase).toBe("awaiting_job");
    expect(out.attempts).toBe(1);
    expect(out.reason).toMatch(/error/i);
  });

  it("gives up after repeated errors", async () => {
    const state: PromotionState = {
      phase: "awaiting_job",
      jobId: "job-1",
      attempts: 4,
      updatedAt: 0,
    };
    const { deps } = makeDeps({
      getJobStatus: async () => {
        throw new Error("still broken");
      },
    });
    const out = await stepPromotion(state, deps);
    expect(out.phase).toBe("failed");
    expect(out.attempts).toBe(5);
  });

  it("rolls back if it gives up mid-verify after a swap already happened", async () => {
    const state: PromotionState = {
      phase: "verifying",
      candidateModel: "cand",
      previousModel: "prev",
      candidateEndpointId: "ep-1",
      attempts: 4,
      updatedAt: 0,
    };
    const { deps, calls } = makeDeps({
      sampleModel: async () => {
        throw new Error("verify exploded");
      },
    });
    const out = await stepPromotion(state, deps);
    expect(out.phase).toBe("failed");
    expect(calls.rollback).toEqual(["prev"]);
    expect(calls.stopEndpoint).toEqual(["ep-1"]);
  });
});

// ---------------------------------------------------------------------------
// newPromotionFromJob
// ---------------------------------------------------------------------------

describe("newPromotionFromJob", () => {
  it("starts in awaiting_job with the job + previous model recorded", () => {
    const s = newPromotionFromJob("job-42", "prev-model", NOW);
    expect(s.phase).toBe("awaiting_job");
    expect(s.jobId).toBe("job-42");
    expect(s.previousModel).toBe("prev-model");
    expect(s.attempts).toBe(0);
    expect(s.updatedAt).toBe(NOW);
  });
});
