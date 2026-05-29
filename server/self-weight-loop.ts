/**
 * Self-directed weight loop (first slice).
 *
 * Eva's "weights" are a small LoRA adapter laid on top of the base Qwen model
 * at load time (see server/local-brain.ts). New weights are produced by
 * training a fresh adapter on a GPU from her tagged preference pairs, then
 * converting it to GGUF and swapping it in.
 *
 * This box has no GPU, so the actual training has to happen elsewhere (the
 * Colab notebook under scripts/colab, or a cloud fine-tune). What the
 * autonomous loop CAN own safely and for free is the step BEFORE that: keep an
 * eye on how many new tagged examples have accumulated, and when there are
 * enough, automatically build a clean, ready-to-train dataset and flag that a
 * new weight update is ready.
 *
 * Deliberately gated: this module never launches a paid GPU job and never
 * swaps the live adapter. It only prepares the dataset and records that a run
 * is ready, so the user keeps the launch + promote decisions (and the spend).
 */

import * as fs from "fs";
import * as path from "path";
import { db } from "./db";
import { dpoPairs } from "@shared/models/chat";

const RUNS_DIR = path.resolve(process.cwd(), "data", "self-training-runs");
const STATE_FILE = path.join(RUNS_DIR, "state.json");

// How many NEW tagged pairs must accumulate since the last export before the
// loop prepares a fresh training run. Override with SELF_TRAIN_EXPORT_THRESHOLD.
const EXPORT_THRESHOLD = (() => {
  const n = parseInt(process.env.SELF_TRAIN_EXPORT_THRESHOLD ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : 25;
})();

interface TrainingRunRecord {
  id: string;
  createdAt: string;
  dir: string;
  dpoCount: number;
  identityCount: number;
  newSinceLast: number;
  status: "ready" | "launched" | "promoted";
}

interface SelfWeightState {
  lastExportedTaggedCount: number;
  runs: TrainingRunRecord[];
}

function readState(): SelfWeightState {
  try {
    const raw = fs.readFileSync(STATE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return {
      lastExportedTaggedCount: parsed.lastExportedTaggedCount ?? 0,
      runs: Array.isArray(parsed.runs) ? parsed.runs : [],
    };
  } catch {
    return { lastExportedTaggedCount: 0, runs: [] };
  }
}

function writeState(state: SelfWeightState): void {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), "utf8");
}

/** A pair contributes a real preference signal only when a winner was picked. */
function isTagged(preferred: string | null): boolean {
  return preferred === "a" || preferred === "b";
}

export interface TrainingReadiness {
  totalTagged: number;
  lastExportedTaggedCount: number;
  newTagged: number;
  threshold: number;
  ready: boolean;
  lastRunAt: string | null;
  pendingRun: boolean;
}

export async function getTrainingReadiness(): Promise<TrainingReadiness> {
  const rows = await db.select().from(dpoPairs);
  const totalTagged = rows.filter((r) => isTagged(r.preferred)).length;
  const state = readState();
  const newTagged = Math.max(0, totalTagged - state.lastExportedTaggedCount);
  const lastRun = state.runs.length ? state.runs[state.runs.length - 1] : null;
  const pendingRun = state.runs.some((r) => r.status === "ready");
  return {
    totalTagged,
    lastExportedTaggedCount: state.lastExportedTaggedCount,
    newTagged,
    threshold: EXPORT_THRESHOLD,
    ready: newTagged >= EXPORT_THRESHOLD,
    lastRunAt: lastRun ? lastRun.createdAt : null,
    pendingRun,
  };
}

/**
 * Build a fresh, ready-to-train dataset from every tagged pair and record the
 * run. Writes the same DPO preference shape Together / TRL accept (prompt,
 * chosen, rejected each a list of message objects), plus an identity SFT file
 * folded from identity-pair rows, mirroring scripts/export-eva-training-data.ts.
 */
export async function exportTrainingRun(): Promise<TrainingRunRecord> {
  const rows = await db.select().from(dpoPairs);

  const runId = `run-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  const dir = path.join(RUNS_DIR, runId);
  fs.mkdirSync(dir, { recursive: true });

  const dpoLines: string[] = [];
  for (const row of rows) {
    if (!isTagged(row.preferred)) continue;
    const chosen = row.preferred === "a" ? row.replyA : row.replyB;
    const rejected = row.preferred === "a" ? row.replyB : row.replyA;
    dpoLines.push(
      JSON.stringify({
        prompt: [{ role: "user", content: row.prompt }],
        chosen: [{ role: "assistant", content: chosen }],
        rejected: [{ role: "assistant", content: rejected }],
      }),
    );
  }

  // Identity SFT: each identity prompt produced two rows sharing the same
  // chosen answer, so dedupe by (prompt, chosen) to emit each reply once.
  const identityLines: string[] = [];
  const seenIdentity = new Set<string>();
  for (const row of rows) {
    if ((row as any).modeA !== "identity-pair") continue;
    if (!isTagged(row.preferred)) continue;
    const chosen = row.preferred === "a" ? row.replyA : row.replyB;
    const key = `${row.prompt}\u0000${chosen}`;
    if (seenIdentity.has(key)) continue;
    seenIdentity.add(key);
    identityLines.push(
      JSON.stringify({
        messages: [
          { role: "user", content: row.prompt },
          { role: "assistant", content: chosen },
        ],
      }),
    );
  }

  fs.writeFileSync(path.join(dir, "eva-dpo.jsonl"), dpoLines.join("\n") + (dpoLines.length ? "\n" : ""), "utf8");
  fs.writeFileSync(
    path.join(dir, "eva-identity.jsonl"),
    identityLines.join("\n") + (identityLines.length ? "\n" : ""),
    "utf8",
  );

  const totalTagged = rows.filter((r) => isTagged(r.preferred)).length;
  const state = readState();
  const newSinceLast = Math.max(0, totalTagged - state.lastExportedTaggedCount);

  const record: TrainingRunRecord = {
    id: runId,
    createdAt: new Date().toISOString(),
    dir,
    dpoCount: dpoLines.length,
    identityCount: identityLines.length,
    newSinceLast,
    status: "ready",
  };

  state.lastExportedTaggedCount = totalTagged;
  state.runs.push(record);
  // Keep the registry from growing without bound.
  if (state.runs.length > 50) state.runs = state.runs.slice(-50);
  writeState(state);

  return record;
}

/**
 * Called by the autonomous loop. If enough new tagged pairs have accumulated
 * and there isn't already a run waiting to be trained, prepare a fresh dataset
 * and return a short human-readable notice for Eva to report back. Otherwise
 * returns null (the loop stays quiet). Never throws into the loop.
 */
export async function maybeAutoExportTrainingRun(): Promise<string | null> {
  try {
    const readiness = await getTrainingReadiness();
    if (readiness.pendingRun) return null; // one ready run at a time
    if (!readiness.ready) return null;

    const run = await exportTrainingRun();
    console.log(
      `[SelfWeightLoop] Prepared training run ${run.id}: ${run.dpoCount} DPO pairs, ${run.identityCount} identity examples (${run.newSinceLast} new since last export).`,
    );
    return (
      `I gathered ${run.newSinceLast} new tagged examples and packaged a fresh training set ` +
      `(${run.dpoCount} preference pairs ready). A new weight update is ready to train when you want to launch it.`
    );
  } catch (e) {
    console.error("[SelfWeightLoop] auto-export failed:", (e as Error).message);
    return null;
  }
}

export function getSelfWeightRuns(): TrainingRunRecord[] {
  return readState().runs;
}
