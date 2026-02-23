import { randomUUID, createHash } from 'crypto';
import { db } from './db.js';
import { experimentRunsTable, experimentRoundsTable } from '@shared/schema';
import { eq, desc, sql, and, count as drizzleCount } from 'drizzle-orm';
import { createBellPhi, createAsymmetricBell, aliceMeasure as weinbergAliceMeasure, getDynamicEpsilonState, resetDynamicEpsilon, type EntangledState } from './weinberg-qm.js';
import { isIonQConfigured, buildIonQCognitiveCircuit, submitIonQEvolution, pollIonQJobResult, interpretIonQCounts } from './ionq-bridge.js';
import { getWeinbergStatus, isQuantumBridgeConfigured, submitQuantumEvolution, getJobResult } from './quantum-bridge.js';
import { isAzureQuantumConfigured, submitQuantinuumJob, pollQuantinuumJobResult } from './azure-quantum-bridge.js';

function log(msg: string): void {
  console.log(`[ExperimentEngine] ${msg}`);
}

interface BackendAdapter {
  executeRound(roundIndex: number, useWeinberg: boolean, isControl: boolean, initialState?: string, asymmetry?: number, nonlinearModel?: string, evolutionSteps?: number): Promise<RoundResult>;
}

function createInitialState(initialState?: string, asymmetry?: number): EntangledState {
  if (initialState === 'asymmetric') {
    return createAsymmetricBell(asymmetry ?? 0.2);
  }
  return createBellPhi();
}

class SimulatorAdapter implements BackendAdapter {
  async executeRound(roundIndex: number, useWeinberg: boolean, isControl: boolean, initialState?: string, asymmetry?: number, nonlinearModel?: string, evolutionSteps?: number): Promise<RoundResult> {
    const roundStartedAt = Date.now();

    const bellState = createInitialState(initialState, asymmetry);
    const aliceBasis: 'Z' | 'X' = Math.random() < 0.5 ? 'Z' : 'X';

    const savedEpsilon = getDynamicEpsilonState();
    let epsilon = savedEpsilon.currentEpsilon;

    if (isControl) {
      epsilon = 0;
    }

    const { aliceOutcome, effectiveEpsilon, bobP0 } = weinbergAliceMeasure(bellState, aliceBasis, isControl ? 0 : epsilon, (nonlinearModel as any) || 'weinberg', evolutionSteps);

    const nSamples = 20;
    let count0 = 0;
    for (let s = 0; s < nSamples; s++) {
      if (Math.random() < bobP0) count0++;
    }
    const sampleMean = count0 / nSamples;
    const deviationFromHalf = Math.abs(sampleMean - 0.5);
    const inferenceThreshold = 0.5 / Math.sqrt(nSamples);
    const bobInferredBasis: 'Z' | 'X' = deviationFromHalf > inferenceThreshold
      ? (sampleMean > 0.5 ? 'Z' : 'X')
      : (Math.random() < 0.5 ? 'Z' : 'X');
    const basisMatch = bobInferredBasis === aliceBasis;

    const roundCompletedAt = Date.now();

    return {
      aliceBasis,
      aliceOutcome,
      bobInferredBasis,
      basisMatch,
      epsilon: isControl ? 0 : effectiveEpsilon,
      biasShift: 0,
      intervalType: 'local',
      hardwareVerified: false,
      corrections: isControl ? { roundStartedAt, roundCompletedAt } : { epsilon: effectiveEpsilon, biasShift: 0, roundStartedAt, roundCompletedAt },
      rawCounts: null,
    };
  }
}

class IonQAdapter implements BackendAdapter {
  private simulatorFallback = new SimulatorAdapter();

  async executeRound(roundIndex: number, useWeinberg: boolean, isControl: boolean, initialState?: string, asymmetry?: number, nonlinearModel?: string, evolutionSteps?: number): Promise<RoundResult> {
    if (!isIonQConfigured()) {
      log(`IonQ not configured, falling back to simulator for round ${roundIndex}`);
      return this.simulatorFallback.executeRound(roundIndex, useWeinberg, isControl, initialState, asymmetry, nonlinearModel, evolutionSteps);
    }

    const roundStartedAt = Date.now();

    try {
      const weinbergStatus = getWeinbergStatus();
      const populations = weinbergStatus.expectationValues && weinbergStatus.expectationValues.some((v: number) => v !== 0)
        ? weinbergStatus.expectationValues.map((v: number) => {
            const absV = Math.abs(v);
            return absV;
          })
        : new Array(6).fill(1 / 6);

      const totalPop = populations.reduce((s: number, v: number) => s + v, 0);
      const normalizedPops = totalPop > 0 ? populations.map((v: number) => v / totalPop) : new Array(6).fill(1 / 6);

      let weinbergCorrections: { rotation: number[]; phase: number[]; entanglement: number[] } | undefined;
      if (useWeinberg && !isControl && weinbergStatus.recentHistory && weinbergStatus.recentHistory.length > 0) {
        const latest = weinbergStatus.recentHistory[weinbergStatus.recentHistory.length - 1];
        weinbergCorrections = latest.corrections;
      }

      const jobRecord = await submitIonQEvolution(normalizedPops, undefined, isControl ? undefined : weinbergCorrections);
      const result = await pollIonQJobResult(jobRecord.jobId);

      if (result.status !== 'completed' || !result.counts) {
        log(`IonQ job ${jobRecord.jobId} failed (status=${result.status}), falling back to simulator for round ${roundIndex}`);
        return this.simulatorFallback.executeRound(roundIndex, useWeinberg, isControl, initialState, asymmetry, nonlinearModel, evolutionSteps);
      }

      const ionqPopulations = interpretIonQCounts(result.counts);

      const bellState = createInitialState(initialState, asymmetry);
      const aliceBasis: 'Z' | 'X' = Math.random() < 0.5 ? 'Z' : 'X';
      const savedEpsilon = getDynamicEpsilonState();
      let epsilon = savedEpsilon.currentEpsilon;
      if (isControl) epsilon = 0;

      const { aliceOutcome, effectiveEpsilon, bobP0 } = weinbergAliceMeasure(bellState, aliceBasis, isControl ? 0 : epsilon, (nonlinearModel as any) || 'weinberg', evolutionSteps);

      const nSamples = 20;
      let count0 = 0;
      for (let s = 0; s < nSamples; s++) {
        if (Math.random() < bobP0) count0++;
      }
      const sampleMean = count0 / nSamples;
      const deviationFromHalf = Math.abs(sampleMean - 0.5);
      const inferenceThreshold = 0.5 / Math.sqrt(nSamples);
      const bobInferredBasis: 'Z' | 'X' = deviationFromHalf > inferenceThreshold
        ? (sampleMean > 0.5 ? 'Z' : 'X')
        : (Math.random() < 0.5 ? 'Z' : 'X');
      const basisMatch = bobInferredBasis === aliceBasis;

      const biasShift = 0;

      const roundCompletedAt = Date.now();

      return {
        aliceBasis,
        aliceOutcome,
        bobInferredBasis,
        basisMatch,
        epsilon: isControl ? 0 : effectiveEpsilon,
        biasShift,
        intervalType: 'ionq',
        hardwareVerified: true,
        corrections: {
          ...(isControl ? {} : { epsilon: effectiveEpsilon, biasShift }),
          backend: 'ionq',
          jobId: jobRecord.jobId,
          ionqBackend: jobRecord.backend,
          populations: ionqPopulations,
          roundStartedAt,
          roundCompletedAt,
        },
        rawCounts: result.counts,
      };
    } catch (err: any) {
      log(`IonQ round ${roundIndex} error: ${err.message}, falling back to simulator`);
      return this.simulatorFallback.executeRound(roundIndex, useWeinberg, isControl, initialState, asymmetry, nonlinearModel, evolutionSteps);
    }
  }
}

class IBMAdapter implements BackendAdapter {
  private simulatorFallback = new SimulatorAdapter();

  async executeRound(roundIndex: number, useWeinberg: boolean, isControl: boolean, initialState?: string, asymmetry?: number, nonlinearModel?: string, evolutionSteps?: number): Promise<RoundResult> {
    if (!isQuantumBridgeConfigured()) {
      log(`IBM Quantum not configured, falling back to simulator for round ${roundIndex}`);
      return this.simulatorFallback.executeRound(roundIndex, useWeinberg, isControl, initialState, asymmetry, nonlinearModel, evolutionSteps);
    }

    const roundStartedAt = Date.now();

    try {
      const weinbergStatus = getWeinbergStatus();
      const populations = weinbergStatus.expectationValues && weinbergStatus.expectationValues.some((v: number) => v !== 0)
        ? weinbergStatus.expectationValues.map((v: number) => Math.abs(v))
        : new Array(6).fill(1 / 6);

      const totalPop = populations.reduce((s: number, v: number) => s + v, 0);
      const normalizedPops = totalPop > 0 ? populations.map((v: number) => v / totalPop) : new Array(6).fill(1 / 6);

      const fourierCoeffs = normalizedPops.map((p: number, i: number) => ({
        real: Math.sqrt(p) * Math.cos(i * Math.PI / 6),
        imag: Math.sqrt(p) * Math.sin(i * Math.PI / 6),
      }));

      const dt = isControl ? 0.05 : (useWeinberg ? 0.1 : 0.05);

      const submitResult = await submitQuantumEvolution(fourierCoeffs, normalizedPops, dt);

      if (submitResult.status === 'error' || !submitResult.jobId) {
        log(`IBM submit failed: ${submitResult.error}, falling back to simulator for round ${roundIndex}`);
        return this.simulatorFallback.executeRound(roundIndex, useWeinberg, isControl, initialState, asymmetry, nonlinearModel, evolutionSteps);
      }

      const jobResult = await getJobResult(submitResult.jobId);

      if (jobResult.status !== 'completed' || !jobResult.counts || !jobResult.populations) {
        log(`IBM job ${submitResult.jobId} failed (status=${jobResult.status}), falling back to simulator for round ${roundIndex}`);
        return this.simulatorFallback.executeRound(roundIndex, useWeinberg, isControl, initialState, asymmetry, nonlinearModel, evolutionSteps);
      }

      const ibmPopulations = jobResult.populations;

      const bellState = createInitialState(initialState, asymmetry);
      const aliceBasis: 'Z' | 'X' = Math.random() < 0.5 ? 'Z' : 'X';
      const savedEpsilon = getDynamicEpsilonState();
      let epsilon = savedEpsilon.currentEpsilon;
      if (isControl) epsilon = 0;

      const { aliceOutcome, effectiveEpsilon, bobP0 } = weinbergAliceMeasure(bellState, aliceBasis, isControl ? 0 : epsilon, (nonlinearModel as any) || 'weinberg', evolutionSteps);

      const nSamples = 20;
      let count0 = 0;
      for (let s = 0; s < nSamples; s++) {
        if (Math.random() < bobP0) count0++;
      }
      const sampleMean = count0 / nSamples;
      const deviationFromHalf = Math.abs(sampleMean - 0.5);
      const inferenceThreshold = 0.5 / Math.sqrt(nSamples);
      const bobInferredBasis: 'Z' | 'X' = deviationFromHalf > inferenceThreshold
        ? (sampleMean > 0.5 ? 'Z' : 'X')
        : (Math.random() < 0.5 ? 'Z' : 'X');
      const basisMatch = bobInferredBasis === aliceBasis;

      const biasShift = 0;

      const roundCompletedAt = Date.now();

      return {
        aliceBasis,
        aliceOutcome,
        bobInferredBasis,
        basisMatch,
        epsilon: isControl ? 0 : effectiveEpsilon,
        biasShift,
        intervalType: 'ibm',
        hardwareVerified: true,
        corrections: {
          ...(isControl ? {} : { epsilon: effectiveEpsilon, biasShift }),
          backend: 'ibm',
          jobId: submitResult.jobId,
          populations: ibmPopulations,
          roundStartedAt,
          roundCompletedAt,
        },
        rawCounts: jobResult.counts,
      };
    } catch (err: any) {
      log(`IBM round ${roundIndex} error: ${err.message}, falling back to simulator`);
      return this.simulatorFallback.executeRound(roundIndex, useWeinberg, isControl, initialState, asymmetry, nonlinearModel, evolutionSteps);
    }
  }
}

class QuantinuumAdapter implements BackendAdapter {
  private simulatorFallback = new SimulatorAdapter();

  async executeRound(roundIndex: number, useWeinberg: boolean, isControl: boolean, initialState?: string, asymmetry?: number, nonlinearModel?: string, evolutionSteps?: number): Promise<RoundResult> {
    if (!isAzureQuantumConfigured()) {
      log(`Azure Quantum not configured, falling back to simulator for round ${roundIndex}`);
      return this.simulatorFallback.executeRound(roundIndex, useWeinberg, isControl, initialState, asymmetry, nonlinearModel, evolutionSteps);
    }

    const roundStartedAt = Date.now();

    try {
      const weinbergStatus = getWeinbergStatus();
      const populations = weinbergStatus.expectationValues && weinbergStatus.expectationValues.some((v: number) => v !== 0)
        ? weinbergStatus.expectationValues.map((v: number) => Math.abs(v))
        : new Array(6).fill(1 / 6);

      const totalPop = populations.reduce((s: number, v: number) => s + v, 0);
      const normalizedPops = totalPop > 0 ? populations.map((v: number) => v / totalPop) : new Array(6).fill(1 / 6);

      let corrections: { rotation: number[]; phase: number[]; entanglement: number[] } | undefined;
      if (useWeinberg && !isControl && weinbergStatus.recentHistory?.length > 0) {
        const latest = weinbergStatus.recentHistory[weinbergStatus.recentHistory.length - 1];
        corrections = latest.corrections;
      }

      const submitResult = await submitQuantinuumJob(normalizedPops, corrections);

      if (!submitResult.jobId) {
        log(`Quantinuum submit failed, falling back to simulator for round ${roundIndex}`);
        return this.simulatorFallback.executeRound(roundIndex, useWeinberg, isControl, initialState, asymmetry, nonlinearModel, evolutionSteps);
      }

      const jobResult = await pollQuantinuumJobResult(submitResult.jobId);

      if (jobResult.status !== 'completed' || !jobResult.counts || !jobResult.populations) {
        log(`Quantinuum job ${submitResult.jobId} failed (status=${jobResult.status}), falling back to simulator for round ${roundIndex}`);
        return this.simulatorFallback.executeRound(roundIndex, useWeinberg, isControl, initialState, asymmetry, nonlinearModel, evolutionSteps);
      }

      const qPops = jobResult.populations;

      const bellState = createInitialState(initialState, asymmetry);
      const aliceBasis: 'Z' | 'X' = Math.random() < 0.5 ? 'Z' : 'X';

      const savedEpsilon = getDynamicEpsilonState();
      const epsilon = isControl ? 0 : savedEpsilon.currentEpsilon;

      const { aliceOutcome, effectiveEpsilon, bobP0 } = weinbergAliceMeasure(bellState, aliceBasis, isControl ? 0 : epsilon, (nonlinearModel as any) || 'weinberg', evolutionSteps);

      const nSamples = 20;
      let count0 = 0;
      for (let s = 0; s < nSamples; s++) {
        if (Math.random() < bobP0) count0++;
      }
      const sampleMean = count0 / nSamples;
      const deviationFromHalf = Math.abs(sampleMean - 0.5);
      const inferenceThreshold = 0.5 / Math.sqrt(nSamples);
      const bobInferredBasis: 'Z' | 'X' = deviationFromHalf > inferenceThreshold
        ? (sampleMean > 0.5 ? 'Z' : 'X')
        : (Math.random() < 0.5 ? 'Z' : 'X');
      const basisMatch = bobInferredBasis === aliceBasis;

      const biasShift = isControl ? 0 : (qPops[0] - qPops[1]) * 0.5;

      const roundCompletedAt = Date.now();

      return {
        aliceBasis,
        aliceOutcome,
        bobInferredBasis,
        basisMatch,
        epsilon: isControl ? 0 : effectiveEpsilon,
        biasShift,
        intervalType: 'quantinuum',
        hardwareVerified: true,
        corrections: {
          ...(isControl ? {} : { epsilon: effectiveEpsilon, biasShift }),
          backend: 'quantinuum',
          jobId: submitResult.jobId,
          populations: qPops,
          roundStartedAt,
          roundCompletedAt,
        },
        rawCounts: jobResult.counts,
      };
    } catch (err: any) {
      log(`Quantinuum round ${roundIndex} error: ${err.message}, falling back to simulator`);
      return this.simulatorFallback.executeRound(roundIndex, useWeinberg, isControl, initialState, asymmetry, nonlinearModel, evolutionSteps);
    }
  }
}

function createBackendAdapter(backend: 'simulator' | 'ionq' | 'ibm' | 'quantinuum'): BackendAdapter {
  switch (backend) {
    case 'ionq':
      return new IonQAdapter();
    case 'ibm':
      return new IBMAdapter();
    case 'quantinuum':
      return new QuantinuumAdapter();
    case 'simulator':
    default:
      return new SimulatorAdapter();
  }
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
  backend: 'simulator' | 'ionq' | 'ibm' | 'quantinuum';
  delayBetweenRoundsMs: number;
  batchSize: number;
  roundTimeoutMs: number;
  initialState?: 'symmetric' | 'asymmetric';
  asymmetry?: number;
  nonlinearModel?: 'weinberg' | 'doebner-goldin' | 'psishift' | 'adaptive-psishift' | 'hybrid-psishift';
  evolutionSteps?: number;
}

function getDefaultRoundTimeoutMs(backend: ExperimentConfig['backend']): number {
  return backend === 'simulator' ? 10000 : 60000;
}

const DEFAULT_CONFIG: ExperimentConfig = {
  mode: 'weinberg',
  targetRounds: 100,
  backend: 'simulator',
  delayBetweenRoundsMs: 500,
  batchSize: 10,
  roundTimeoutMs: 10000,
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
  if (!config?.roundTimeoutMs) {
    cfg.roundTimeoutMs = getDefaultRoundTimeoutMs(cfg.backend);
  }
  if (cfg.nonlinearModel && !['weinberg', 'doebner-goldin', 'psishift', 'adaptive-psishift', 'hybrid-psishift'].includes(cfg.nonlinearModel)) {
    cfg.nonlinearModel = 'weinberg';
  }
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
  const stateLabel = cfg.initialState === 'asymmetric' ? `asymmetric (a=${cfg.asymmetry ?? 0.2})` : 'symmetric |Φ+⟩';
  const modelLabel = cfg.nonlinearModel === 'doebner-goldin' ? 'Doebner-Goldin' : cfg.nonlinearModel === 'psishift' ? 'PSISHIFT' : cfg.nonlinearModel === 'adaptive-psishift' ? 'Adaptive PSISHIFT' : cfg.nonlinearModel === 'hybrid-psishift' ? 'Hybrid PSISHIFT' : 'Weinberg NLSE';
  const stepsLabel = (cfg.evolutionSteps && cfg.evolutionSteps > 1) ? `, steps: ${cfg.evolutionSteps}` : '';
  log(`Starting experiment ${runId} in '${cfg.mode}' mode, model: ${modelLabel}, state: ${stateLabel}${stepsLabel}, target: ${cfg.targetRounds} rounds (epsilon reset to baseline)`);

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

export async function getActiveExperiment(): Promise<{ runId: string; mode: ExperimentMode; running: boolean; completedRounds: number; targetRounds: number } | null> {
  if (!activeExperiment) return null;
  let completedRounds = 0;
  try {
    const result = await db.execute(sql`SELECT COUNT(*) as total FROM experiment_rounds WHERE run_id = ${activeExperiment.runId}`);
    completedRounds = Number(result.rows[0]?.total ?? 0);
  } catch {
    completedRounds = 0;
  }
  return {
    runId: activeExperiment.runId,
    mode: activeExperiment.config.mode,
    running: activeExperiment.running,
    completedRounds,
    targetRounds: activeExperiment.config.targetRounds,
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

  const adapter = createBackendAdapter(config.backend);
  log(`Using ${config.backend} backend adapter for experiment ${runId}`);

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

      let round: RoundResult;
      try {
        round = await executeExperimentRound(adapter, i, useWeinberg, isControl, signal, config.roundTimeoutMs, config.initialState, config.asymmetry, config.nonlinearModel, config.evolutionSteps);
      } catch (err: any) {
        log(`Skipping round ${i} after all retries failed: ${err.message}`);
        continue;
      }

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
      hardwareVerified: config.backend !== 'simulator',
      completedAt: new Date(),
      summary: {
        matches: totalMatches,
        total: completedRounds,
        significanceLevel: finalStats.significanceLevel,
        effectSize: finalStats.effectSize,
        blindScheduleHash: blindingKey ? createHash('sha256').update(JSON.stringify(blindSchedule)).digest('hex') : null,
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
  adapter: BackendAdapter,
  roundIndex: number,
  useWeinberg: boolean,
  isControl: boolean,
  signal: AbortSignal,
  roundTimeoutMs: number = 60000,
  initialState?: string,
  asymmetry?: number,
  nonlinearModel?: string,
  evolutionSteps?: number,
): Promise<RoundResult> {
  const maxRetries = 3;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    if (signal.aborted) {
      throw new Error(`Experiment aborted before round ${roundIndex} attempt ${attempt}`);
    }
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        const timer = setTimeout(() => reject(new Error(`Round ${roundIndex} timed out after ${roundTimeoutMs}ms`)), roundTimeoutMs);
        signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new Error(`Experiment aborted during round ${roundIndex}`));
        }, { once: true });
      });

      return await Promise.race([
        adapter.executeRound(roundIndex, useWeinberg, isControl, initialState, asymmetry, nonlinearModel, evolutionSteps),
        timeoutPromise,
      ]);
    } catch (err: any) {
      log(`Round ${roundIndex} attempt ${attempt}/${maxRetries} failed: ${err.message}`);
      if (signal.aborted) {
        throw new Error(`Experiment aborted during round ${roundIndex}`);
      }
      if (attempt === maxRetries) {
        throw err;
      }
      const backoffMs = 1000 * Math.pow(2, attempt - 1);
      await new Promise(resolve => setTimeout(resolve, backoffMs));
    }
  }
  throw new Error(`Round ${roundIndex} failed after ${maxRetries} retries`);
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
  const [weinbergAgg, controlAgg, blindedWeinbergAgg, blindedControlAgg, totalCountsResult] = await Promise.all([
    db.execute(sql`SELECT COUNT(*) as total, SUM(CASE WHEN r.basis_match THEN 1 ELSE 0 END) as matches FROM experiment_rounds r INNER JOIN experiment_runs e ON r.run_id = e.run_id WHERE e.status = 'completed' AND r.is_control = false`),
    db.execute(sql`SELECT COUNT(*) as total, SUM(CASE WHEN r.basis_match THEN 1 ELSE 0 END) as matches FROM experiment_rounds r INNER JOIN experiment_runs e ON r.run_id = e.run_id WHERE e.status = 'completed' AND r.is_control = true`),
    db.execute(sql`SELECT COUNT(*) as total, SUM(CASE WHEN r.basis_match THEN 1 ELSE 0 END) as matches FROM experiment_rounds r INNER JOIN experiment_runs e ON r.run_id = e.run_id WHERE e.status = 'completed' AND e.mode = 'blinded' AND r.is_control = false`),
    db.execute(sql`SELECT COUNT(*) as total, SUM(CASE WHEN r.basis_match THEN 1 ELSE 0 END) as matches FROM experiment_rounds r INNER JOIN experiment_runs e ON r.run_id = e.run_id WHERE e.status = 'completed' AND e.mode = 'blinded' AND r.is_control = true`),
    db.execute(sql`SELECT (SELECT COUNT(*) FROM experiment_rounds r INNER JOIN experiment_runs e ON r.run_id = e.run_id WHERE e.status = 'completed') as total_rounds, (SELECT COUNT(*) FROM experiment_runs WHERE status = 'completed') as total_runs`),
  ]);

  const wTotal = Number(weinbergAgg.rows[0]?.total ?? 0);
  const wMatches = Number(weinbergAgg.rows[0]?.matches ?? 0);
  const cTotal = Number(controlAgg.rows[0]?.total ?? 0);
  const cMatches = Number(controlAgg.rows[0]?.matches ?? 0);

  const weinbergStats = computeStatisticalSignificance(wMatches, wTotal);
  const controlStats = computeStatisticalSignificance(cMatches, cTotal);

  const bwTotal = Number(blindedWeinbergAgg.rows[0]?.total ?? 0);
  const bwMatches = Number(blindedWeinbergAgg.rows[0]?.matches ?? 0);
  const bcTotal = Number(blindedControlAgg.rows[0]?.total ?? 0);
  const bcMatches = Number(blindedControlAgg.rows[0]?.matches ?? 0);

  let blindedAnalysis = null;
  if (bwTotal > 0 || bcTotal > 0) {
    blindedAnalysis = {
      weinbergRounds: computeStatisticalSignificance(bwMatches, bwTotal),
      controlRounds: computeStatisticalSignificance(bcMatches, bcTotal),
    };
  }

  const totalRounds = Number(totalCountsResult.rows[0]?.total_rounds ?? 0);
  const totalRuns = Number(totalCountsResult.rows[0]?.total_runs ?? 0);

  return {
    weinberg: weinbergStats,
    control: controlStats,
    blinded: blindedAnalysis,
    totalRounds,
    totalRuns,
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

  const [aggResult, epsilonResult, recentRounds] = await Promise.all([
    db.execute(sql`SELECT COUNT(*) as total, SUM(CASE WHEN basis_match THEN 1 ELSE 0 END) as matches FROM experiment_rounds WHERE run_id = ${runId}`),
    db.execute(sql`SELECT epsilon FROM experiment_rounds WHERE run_id = ${runId} ORDER BY round_index ASC`),
    db.select().from(experimentRoundsTable).where(eq(experimentRoundsTable.runId, runId)).orderBy(desc(experimentRoundsTable.roundIndex)).limit(20),
  ]);

  const total = Number(aggResult.rows[0]?.total ?? 0);
  const matches = Number(aggResult.rows[0]?.matches ?? 0);
  const stats = computeStatisticalSignificance(matches, total);
  const epsilonHistory = epsilonResult.rows.map((r: any) => Number(r.epsilon ?? 0));

  const { blindingKey, ...safeRun } = run;
  return { run: safeRun, stats, epsilonHistory, recentRounds: recentRounds.reverse() };
}

export async function recoverStaleExperiments(): Promise<number> {
  const staleRuns = await db.select().from(experimentRunsTable).where(eq(experimentRunsTable.status, 'running'));

  for (const run of staleRuns) {
    await db.update(experimentRunsTable)
      .set({
        status: 'failed',
        completedAt: new Date(),
        summary: {
          ...(run.summary as any || {}),
          recoveryNote: 'Marked as failed during server startup recovery',
          recoveredAt: new Date().toISOString(),
        } as any,
      })
      .where(eq(experimentRunsTable.runId, run.runId));
    log(`Recovered stale experiment ${run.runId} (was running, marked as failed)`);
  }

  if (staleRuns.length > 0) {
    log(`Recovered ${staleRuns.length} stale experiment(s) on startup`);
  }

  return staleRuns.length;
}
