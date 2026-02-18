import { randomUUID, createHash } from 'crypto';
import { db } from './db.js';
import { experimentRunsTable, experimentRoundsTable } from '@shared/schema';
import { eq, desc } from 'drizzle-orm';
import { createBellPhi, aliceMeasure as weinbergAliceMeasure, getDynamicEpsilonState, resetDynamicEpsilon, type EntangledState } from './weinberg-qm.js';
import { isIonQConfigured, buildIonQCognitiveCircuit, submitIonQEvolution, pollIonQJobResult, interpretIonQCounts } from './ionq-bridge.js';
import { getWeinbergStatus } from './quantum-bridge.js';

function log(msg: string): void {
  console.log(`[ExperimentEngine] ${msg}`);
}

export interface StatisticalResult {
  n: number;
  matches: number;
  accuracy: number;
  expectedAccuracy: number;
  pValue: number;
  chiSquared: number;
  confidenceInterval: [number, number];
  significanceLevel: string;
  effectSize: number;
}

export function computeStatisticalSignificance(
  matches: number,
  total: number,
  expectedP: number = 0.5
): StatisticalResult {
  const observedP = total > 0 ? matches / total : 0;

  const se = Math.sqrt(expectedP * (1 - expectedP) / Math.max(total, 1));
  const z = se > 0 ? (observedP - expectedP) / se : 0;

  const pValue = 2 * (1 - normalCDF(Math.abs(z)));

  const expectedMatches = total * expectedP;
  const expectedNonMatches = total * (1 - expectedP);
  const chiSquared = total > 0
    ? ((matches - expectedMatches) ** 2) / Math.max(expectedMatches, 1) +
      ((total - matches - expectedNonMatches) ** 2) / Math.max(expectedNonMatches, 1)
    : 0;

  const ci = wilsonConfidenceInterval(matches, total, 0.05);

  const effectSize = 2 * Math.asin(Math.sqrt(observedP)) - 2 * Math.asin(Math.sqrt(expectedP));

  let significanceLevel: string;
  if (pValue < 0.001) significanceLevel = 'highly significant';
  else if (pValue < 0.05) significanceLevel = 'significant';
  else if (pValue < 0.10) significanceLevel = 'suggestive';
  else significanceLevel = 'not significant';

  return {
    n: total,
    matches,
    accuracy: observedP,
    expectedAccuracy: expectedP,
    pValue,
    chiSquared,
    confidenceInterval: ci,
    significanceLevel,
    effectSize,
  };
}

function normalCDF(x: number): number {
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;
  const sign = x < 0 ? -1 : 1;
  x = Math.abs(x) / Math.SQRT2;
  const t = 1.0 / (1.0 + p * x);
  const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
  return 0.5 * (1.0 + sign * y);
}

function wilsonConfidenceInterval(successes: number, total: number, alpha: number): [number, number] {
  if (total === 0) return [0, 1];
  const z = 1.96;
  const p = successes / total;
  const denominator = 1 + z * z / total;
  const center = (p + z * z / (2 * total)) / denominator;
  const margin = (z * Math.sqrt(p * (1 - p) / total + z * z / (4 * total * total))) / denominator;
  return [Math.max(0, center - margin), Math.min(1, center + margin)];
}

export type ExperimentMode = 'weinberg' | 'control' | 'blinded';

export interface ExperimentConfig {
  mode: ExperimentMode;
  targetRounds: number;
  backend: 'simulator' | 'ionq' | 'ibm';
  delayBetweenRoundsMs: number;
  batchSize: number;
}

const DEFAULT_CONFIG: ExperimentConfig = {
  mode: 'weinberg',
  targetRounds: 100,
  backend: 'simulator',
  delayBetweenRoundsMs: 500,
  batchSize: 10,
};

let activeExperiment: {
  runId: string;
  config: ExperimentConfig;
  running: boolean;
  abortController: AbortController;
} | null = null;

export async function startExperiment(config?: Partial<ExperimentConfig>): Promise<{ runId: string; mode: ExperimentMode }> {
  if (activeExperiment?.running) {
    throw new Error('An experiment is already running. Stop it first.');
  }

  const cfg: ExperimentConfig = { ...DEFAULT_CONFIG, ...config };
  const runId = `EXP-${randomUUID().slice(0, 8)}`;

  let blindingKey: string | null = null;
  if (cfg.mode === 'blinded') {
    blindingKey = createHash('sha256').update(randomUUID()).digest('hex');
  }

  await db.insert(experimentRunsTable).values({
    runId,
    mode: cfg.mode,
    config: cfg as any,
    status: 'running',
    targetRounds: cfg.targetRounds,
    completedRounds: 0,
    blindingKey,
  });

  const abortController = new AbortController();
  activeExperiment = { runId, config: cfg, running: true, abortController };

  resetDynamicEpsilon(0.01);
  log(`Starting experiment ${runId} in '${cfg.mode}' mode, target: ${cfg.targetRounds} rounds (epsilon reset to baseline)`);

  runExperimentLoop(runId, cfg, blindingKey, abortController.signal).catch(err => {
    log(`Experiment ${runId} error: ${err.message}`);
  });

  return { runId, mode: cfg.mode };
}

export function stopExperiment(): { stopped: boolean; runId?: string } {
  if (!activeExperiment) {
    return { stopped: false };
  }
  activeExperiment.abortController.abort();
  activeExperiment.running = false;
  const runId = activeExperiment.runId;
  activeExperiment = null;
  log(`Experiment ${runId} stopped by user`);
  return { stopped: true, runId };
}

export function getActiveExperiment(): { runId: string; mode: ExperimentMode; running: boolean } | null {
  if (!activeExperiment) return null;
  return {
    runId: activeExperiment.runId,
    mode: activeExperiment.config.mode,
    running: activeExperiment.running,
  };
}

async function runExperimentLoop(
  runId: string,
  config: ExperimentConfig,
  blindingKey: string | null,
  signal: AbortSignal
): Promise<void> {
  let completedRounds = 0;
  let totalMatches = 0;

  const blindSchedule: boolean[] = [];
  if (config.mode === 'blinded') {
    for (let i = 0; i < config.targetRounds; i++) {
      blindSchedule.push(Math.random() < 0.5);
    }
  }

  try {
    for (let i = 0; i < config.targetRounds; i++) {
      if (signal.aborted) break;

      let useWeinberg = true;
      let isControl = false;

      if (config.mode === 'control') {
        useWeinberg = false;
        isControl = true;
      } else if (config.mode === 'blinded') {
        useWeinberg = blindSchedule[i];
        isControl = !useWeinberg;
      }

      const round = await executeExperimentRound(runId, i, useWeinberg, isControl, config.backend);

      completedRounds++;
      if (round.basisMatch) totalMatches++;

      await db.insert(experimentRoundsTable).values({
        runId,
        roundIndex: i,
        aliceBasis: round.aliceBasis,
        aliceOutcome: round.aliceOutcome,
        bobInferredBasis: round.bobInferredBasis,
        basisMatch: round.basisMatch,
        epsilon: round.epsilon,
        biasShift: round.biasShift,
        intervalType: round.intervalType || 'local',
        hardwareVerified: round.hardwareVerified,
        isControl,
        corrections: round.corrections as any,
        rawCounts: round.rawCounts as any,
      });

      if (completedRounds % config.batchSize === 0 || completedRounds === config.targetRounds) {
        const stats = computeStatisticalSignificance(totalMatches, completedRounds);
        const epsilonState = getDynamicEpsilonState();

        await db.update(experimentRunsTable)
          .set({
            completedRounds,
            basisAccuracy: stats.accuracy,
            epsilonFinal: epsilonState.currentEpsilon,
            epsilonPeak: epsilonState.peakEpsilon,
            pValue: stats.pValue,
            chiSquared: stats.chiSquared,
            confidenceInterval: stats.confidenceInterval,
            summary: {
              matches: totalMatches,
              total: completedRounds,
              significanceLevel: stats.significanceLevel,
              effectSize: stats.effectSize,
              blindScheduleHash: blindingKey ? createHash('sha256').update(JSON.stringify(blindSchedule)).digest('hex') : null,
            } as any,
          })
          .where(eq(experimentRunsTable.runId, runId));

        log(`Round ${completedRounds}/${config.targetRounds}: accuracy=${stats.accuracy.toFixed(4)}, p=${stats.pValue.toFixed(6)}, ${stats.significanceLevel}`);
      }

      if (config.delayBetweenRoundsMs > 0 && i < config.targetRounds - 1) {
        await new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(resolve, config.delayBetweenRoundsMs);
          signal.addEventListener('abort', () => { clearTimeout(timeout); resolve(); }, { once: true });
        });
      }
    }
  } catch (err: any) {
    log(`Experiment ${runId} failed at round ${completedRounds}: ${err.message}`);
    await db.update(experimentRunsTable)
      .set({ status: 'failed', completedAt: new Date() })
      .where(eq(experimentRunsTable.runId, runId));
    if (activeExperiment?.runId === runId) {
      activeExperiment.running = false;
      activeExperiment = null;
    }
    return;
  }

  const finalStats = computeStatisticalSignificance(totalMatches, completedRounds);
  const epsilonState = getDynamicEpsilonState();

  await db.update(experimentRunsTable)
    .set({
      status: signal.aborted ? 'failed' : 'completed',
      completedRounds,
      basisAccuracy: finalStats.accuracy,
      epsilonFinal: epsilonState.currentEpsilon,
      epsilonPeak: epsilonState.peakEpsilon,
      pValue: finalStats.pValue,
      chiSquared: finalStats.chiSquared,
      confidenceInterval: finalStats.confidenceInterval,
      hardwareVerified: false,
      completedAt: new Date(),
      summary: {
        matches: totalMatches,
        total: completedRounds,
        significanceLevel: finalStats.significanceLevel,
        effectSize: finalStats.effectSize,
        blindScheduleHash: blindingKey ? createHash('sha256').update(JSON.stringify(blindSchedule)).digest('hex') : null,
        blindSchedule: config.mode === 'blinded' ? blindSchedule : null,
      } as any,
    })
    .where(eq(experimentRunsTable.runId, runId));

  log(`Experiment ${runId} completed: ${completedRounds} rounds, accuracy=${finalStats.accuracy.toFixed(4)}, p=${finalStats.pValue.toFixed(6)}, ${finalStats.significanceLevel}`);

  if (activeExperiment?.runId === runId) {
    activeExperiment.running = false;
    activeExperiment = null;
  }
}

interface RoundResult {
  aliceBasis: string;
  aliceOutcome: number;
  bobInferredBasis: string;
  basisMatch: boolean;
  epsilon: number;
  biasShift: number;
  intervalType: string | null;
  hardwareVerified: boolean;
  corrections: Record<string, unknown>;
  rawCounts: Record<string, unknown> | null;
}

async function executeExperimentRound(
  runId: string,
  roundIndex: number,
  useWeinberg: boolean,
  isControl: boolean,
  backend: string
): Promise<RoundResult> {
  const bellState = createBellPhi();
  const aliceBasis: 'Z' | 'X' = Math.random() < 0.5 ? 'Z' : 'X';

  const savedEpsilon = getDynamicEpsilonState();
  let epsilon = savedEpsilon.currentEpsilon;

  if (isControl) {
    epsilon = 0;
  }

  const { aliceOutcome, effectiveEpsilon } = weinbergAliceMeasure(bellState, aliceBasis, isControl ? 0 : epsilon);

  const biasShift = bellState.bobBiasShift;
  const p0 = Math.max(0.01, Math.min(0.99, 0.5 + (isControl ? 0 : biasShift) * 0.5));

  const bobOutcome = Math.random() < p0 ? 0 : 1;

  const bobInferredBasis: 'Z' | 'X' = p0 > 0.52 ? 'Z' : (p0 < 0.48 ? 'X' : (Math.random() < 0.5 ? 'Z' : 'X'));
  const basisMatch = bobInferredBasis === aliceBasis;

  return {
    aliceBasis,
    aliceOutcome,
    bobInferredBasis,
    basisMatch,
    epsilon: isControl ? 0 : effectiveEpsilon,
    biasShift: isControl ? 0 : biasShift,
    intervalType: 'local',
    hardwareVerified: false,
    corrections: isControl ? {} : { epsilon: effectiveEpsilon, biasShift },
    rawCounts: null,
  };
}

export async function getExperimentRuns(limit: number = 20): Promise<any[]> {
  return db.select().from(experimentRunsTable).orderBy(desc(experimentRunsTable.startedAt)).limit(limit);
}

export async function getExperimentRun(runId: string): Promise<any | null> {
  const runs = await db.select().from(experimentRunsTable).where(eq(experimentRunsTable.runId, runId)).limit(1);
  return runs[0] || null;
}

export async function getExperimentRounds(runId: string, limit: number = 1000): Promise<any[]> {
  return db.select().from(experimentRoundsTable).where(eq(experimentRoundsTable.runId, runId)).limit(limit);
}

export async function getComparativeAnalysis(): Promise<{
  weinberg: StatisticalResult;
  control: StatisticalResult;
  blinded: { weinbergRounds: StatisticalResult; controlRounds: StatisticalResult } | null;
  totalRounds: number;
  totalRuns: number;
}> {
  const allRounds = await db.select().from(experimentRoundsTable);

  const weinbergRounds = allRounds.filter(r => !r.isControl);
  const controlRounds = allRounds.filter(r => r.isControl);

  const weinbergMatches = weinbergRounds.filter(r => r.basisMatch).length;
  const controlMatches = controlRounds.filter(r => r.basisMatch).length;

  const weinbergStats = computeStatisticalSignificance(weinbergMatches, weinbergRounds.length);
  const controlStats = computeStatisticalSignificance(controlMatches, controlRounds.length);

  const blindedRuns = await db.select().from(experimentRunsTable).where(eq(experimentRunsTable.mode, 'blinded'));
  let blindedAnalysis = null;

  if (blindedRuns.length > 0) {
    const blindedRunIds = blindedRuns.map(r => r.runId);
    const blindedRoundsAll = allRounds.filter(r => blindedRunIds.includes(r.runId));
    const blindedWeinberg = blindedRoundsAll.filter(r => !r.isControl);
    const blindedControl = blindedRoundsAll.filter(r => r.isControl);

    blindedAnalysis = {
      weinbergRounds: computeStatisticalSignificance(
        blindedWeinberg.filter(r => r.basisMatch).length, blindedWeinberg.length
      ),
      controlRounds: computeStatisticalSignificance(
        blindedControl.filter(r => r.basisMatch).length, blindedControl.length
      ),
    };
  }

  const allRunsList = await db.select().from(experimentRunsTable);

  return {
    weinberg: weinbergStats,
    control: controlStats,
    blinded: blindedAnalysis,
    totalRounds: allRounds.length,
    totalRuns: allRunsList.length,
  };
}

export async function revealBlinding(runId: string): Promise<{
  revealed: boolean;
  blindingKey: string | null;
  weinbergRounds: number[];
  controlRounds: number[];
  weinbergStats: StatisticalResult;
  controlStats: StatisticalResult;
} | null> {
  const run = await getExperimentRun(runId);
  if (!run || run.mode !== 'blinded') return null;

  const rounds = await getExperimentRounds(runId);
  const weinbergRoundIndices = rounds.filter((r: any) => !r.isControl).map((r: any) => r.roundIndex);
  const controlRoundIndices = rounds.filter((r: any) => r.isControl).map((r: any) => r.roundIndex);

  const wMatches = rounds.filter((r: any) => !r.isControl && r.basisMatch).length;
  const cMatches = rounds.filter((r: any) => r.isControl && r.basisMatch).length;

  return {
    revealed: true,
    blindingKey: run.blindingKey,
    weinbergRounds: weinbergRoundIndices,
    controlRounds: controlRoundIndices,
    weinbergStats: computeStatisticalSignificance(wMatches, weinbergRoundIndices.length),
    controlStats: computeStatisticalSignificance(cMatches, controlRoundIndices.length),
  };
}

export async function getRunningStats(runId: string): Promise<{
  run: any;
  stats: StatisticalResult;
  epsilonHistory: number[];
  recentRounds: any[];
} | null> {
  const run = await getExperimentRun(runId);
  if (!run) return null;

  const rounds = await getExperimentRounds(runId);
  const matches = rounds.filter((r: any) => r.basisMatch).length;
  const stats = computeStatisticalSignificance(matches, rounds.length);
  const epsilonHistory = rounds.map((r: any) => r.epsilon);
  const recentRounds = rounds.slice(-20);

  const { blindingKey, ...safeRun } = run;
  return { run: safeRun, stats, epsilonHistory, recentRounds };
}
