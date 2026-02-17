import { createHash, randomUUID } from 'crypto';
import { performance } from 'perf_hooks';
import { createBellPhi, aliceMeasure as weinbergAliceMeasure, getDynamicEpsilonState, type EntangledState, type DynamicEpsilonState } from './weinberg-qm.js';
import { submitQuantumEvolution, getJobResult, updateWeinbergState, getWeinbergStatus } from './quantum-bridge.js';
import { buildIonQCognitiveCircuit, submitIonQEvolution, pollIonQJobResult, isIonQConfigured, interpretIonQCounts } from './ionq-bridge.js';
import { isAzureQuantumConfigured, submitQuantinuumJob, pollQuantinuumJobResult, interpretCounts as interpretQuantinuumCounts } from './azure-quantum-bridge.js';

function isIBMConfigured(): boolean {
  return !!process.env.IBM_QUANTUM_TOKEN;
}

function log(msg: string): void {
  console.log(`[DistributedQPU] ${msg}`);
}

interface QPULocation {
  name: string;
  lat: number;
  lon: number;
  provider: 'ibm' | 'ionq' | 'quantinuum';
  backendName: string;
}

interface DistributedConfig {
  targetRounds: number;
  aliceLocation: QPULocation;
  bobLocation: QPULocation;
  separationDistanceKm: number;
  lightConeMs: number;
  maxJobWaitMs: number;
  pairsPerRound: number;
}

interface WeinbergCircuitCorrections {
  rotation: number[];
  phase: number[];
  entanglement: number[];
  sourceRound: number;
  accumulatedEpsilon: number;
  overlapHistory: number[];
}

interface DistributedRound {
  roundIndex: number;
  frameId: string;

  aliceBasis: 'Z' | 'X';
  aliceCommitHash: string;
  aliceNonce: string;
  aliceJobId: string;
  aliceSubmittedAt: number;
  aliceCompletedAt: number;
  aliceCounts: Record<string, number> | null;
  aliceOutcome: 0 | 1;
  aliceVerified: boolean;

  bobJobId: string;
  bobSubmittedAt: number;
  bobCompletedAt: number;
  bobCounts: Record<string, number> | null;
  bobPopulations: number[];
  bobInferredBasis: 'Z' | 'X';
  bobVerified: boolean;
  correctionsUsed: WeinbergCircuitCorrections;

  commitRevealValid: boolean;
  dtMs: number;
  lightConeMs: number;
  intervalType: 'spacelike' | 'timelike';
  marginMs: number;
  basisMatch: boolean;

  proofHash: string;
  hardwareVerified: boolean;
  simulated: boolean;
}

export interface DistributedRun {
  runId: string;
  config: DistributedConfig;
  status: 'idle' | 'running' | 'completed' | 'failed';
  startedAt: number;
  completedAt: number | null;
  rounds: DistributedRound[];
  currentCorrections: WeinbergCircuitCorrections;

  totalRounds: number;
  spacelikeCount: number;
  timelikeCount: number;
  basisAccuracy: number;
  genuineViolationRate: number;
  averageMarginMs: number;
  minMarginMs: number;
  hardwareVerified: boolean;
  allCommitsValid: boolean;

  epsilonHistory: number[];
  correctionStrengthHistory: number[];
}

const MAX_RUNS = 20;
const distributedRuns: DistributedRun[] = [];
const activeRunIds = new Set<string>();

const COGNITIVE_WEIGHTS = [0.25, 0.18, 0.15, 0.14, 0.16, 0.12];
const PHASE_WEIGHTS = [0.20, 0.22, 0.15, 0.18, 0.13, 0.12];
const ENT_WEIGHTS = [0.20, 0.18, 0.17, 0.16, 0.15, 0.14];

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function defaultDistributedConfig(): DistributedConfig {
  const aliceLocation: QPULocation = {
    name: 'IBM Yorktown Heights',
    lat: 41.1708,
    lon: -73.8361,
    provider: 'ibm',
    backendName: 'ibm_sherbrooke',
  };
  const bobLocation: QPULocation = {
    name: 'IonQ College Park',
    lat: 38.9897,
    lon: -76.9378,
    provider: 'ionq',
    backendName: 'ionq.qpu.harmony',
  };
  const separationDistanceKm = haversineKm(aliceLocation.lat, aliceLocation.lon, bobLocation.lat, bobLocation.lon);
  const lightConeMs = separationDistanceKm / 299792.458 * 1000;

  return {
    targetRounds: 10,
    aliceLocation,
    bobLocation,
    separationDistanceKm,
    lightConeMs,
    maxJobWaitMs: 600000,
    pairsPerRound: 64,
  };
}

function zeroCorrections(): WeinbergCircuitCorrections {
  return {
    rotation: new Array(6).fill(0),
    phase: new Array(6).fill(0),
    entanglement: new Array(6).fill(0),
    sourceRound: -1,
    accumulatedEpsilon: 0,
    overlapHistory: [],
  };
}

function computeWeinbergCircuitCorrections(
  previousRounds: DistributedRound[],
  accumulatedState: WeinbergCircuitCorrections
): WeinbergCircuitCorrections {
  if (previousRounds.length === 0) {
    return zeroCorrections();
  }

  const epsilonState = getDynamicEpsilonState();
  const weinbergStatus = getWeinbergStatus();
  const accumulatedEpsilon = epsilonState.currentEpsilon;
  const resonancePhase = epsilonState.resonancePhase;

  const overlapHistory = [...accumulatedState.overlapHistory];
  const lastRound = previousRounds[previousRounds.length - 1];

  if (lastRound.bobPopulations && lastRound.bobPopulations.length > 0) {
    const popMean = lastRound.bobPopulations.reduce((s, v) => s + v, 0) / lastRound.bobPopulations.length;
    overlapHistory.push(popMean);
    if (overlapHistory.length > 100) {
      overlapHistory.splice(0, overlapHistory.length - 100);
    }
  }

  const overlapMean = overlapHistory.length > 0
    ? overlapHistory.reduce((s, v) => s + v, 0) / overlapHistory.length
    : 0;
  const overlapVariance = overlapHistory.length > 1
    ? overlapHistory.reduce((s, v) => s + (v - overlapMean) ** 2, 0) / (overlapHistory.length - 1)
    : 0;
  const overlapSpread = Math.sqrt(overlapVariance);

  const overlapBias = epsilonState.biasAccumulator;
  const varianceAccumulator = overlapVariance;

  const rotation = new Array(6).fill(0);
  const phase = new Array(6).fill(0);
  const entanglement = new Array(6).fill(0);

  for (let q = 0; q < 6; q++) {
    rotation[q] = accumulatedEpsilon * overlapBias * COGNITIVE_WEIGHTS[q];
    phase[q] = resonancePhase * overlapSpread * PHASE_WEIGHTS[q];
  }

  for (let p = 0; p < 6; p++) {
    entanglement[p] = accumulatedEpsilon * varianceAccumulator * ENT_WEIGHTS[p];
  }

  return {
    rotation,
    phase,
    entanglement,
    sourceRound: previousRounds.length - 1,
    accumulatedEpsilon,
    overlapHistory,
  };
}

function simulateCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  const NUM_QUBITS = 12;
  const totalShots = 1024;
  let remaining = totalShots;
  for (let i = 0; i < 16 && remaining > 0; i++) {
    const state = Math.floor(Math.random() * (1 << NUM_QUBITS));
    const bitstring = state.toString(2).padStart(NUM_QUBITS, '0');
    const shotCount = i < 15 ? Math.floor(Math.random() * remaining * 0.4) + 1 : remaining;
    counts[bitstring] = shotCount;
    remaining -= shotCount;
  }
  return counts;
}

async function submitAliceToIBM(
  basis: 'Z' | 'X',
  populations: number[],
  epsilon: number
): Promise<{ jobId: string; submittedAt: number; counts: Record<string, number> | null; completedAt: number; verified: boolean }> {
  const submittedAt = Date.now();

  if (!isIBMConfigured()) {
    log('IBM Quantum not configured — using simulated Alice fallback');
    const counts = simulateCounts();
    return {
      jobId: `sim-alice-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`,
      submittedAt,
      counts,
      completedAt: Date.now(),
      verified: false,
    };
  }

  try {
    const fourierCoeffs = populations.map((p, i) => ({
      real: p * Math.cos(i * Math.PI / 3 + (basis === 'X' ? Math.PI / 4 : 0)),
      imag: p * Math.sin(i * Math.PI / 3 + (basis === 'X' ? Math.PI / 4 : 0)),
    }));

    const result = await submitQuantumEvolution(fourierCoeffs, populations, epsilon);
    log(`Alice IBM job submitted: ${result.jobId}`);

    const polled = await getJobResult(result.jobId);
    const completedAt = Date.now();

    return {
      jobId: polled.jobId,
      submittedAt,
      counts: polled.counts || null,
      completedAt,
      verified: polled.status === 'completed',
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    log(`Alice IBM submission error: ${errMsg}`);
    const counts = simulateCounts();
    return {
      jobId: `err-alice-${Date.now().toString(36)}`,
      submittedAt,
      counts,
      completedAt: Date.now(),
      verified: false,
    };
  }
}

async function submitBobToIonQ(
  populations: number[],
  corrections: WeinbergCircuitCorrections
): Promise<{ jobId: string; submittedAt: number; counts: Record<string, number> | null; completedAt: number; verified: boolean; populations: number[] }> {
  const submittedAt = Date.now();

  if (!isIonQConfigured()) {
    log('IonQ not configured — using simulated Bob fallback');
    const counts = simulateCounts();
    const bobPops = interpretIonQCounts(counts);
    return {
      jobId: `sim-bob-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`,
      submittedAt,
      counts,
      completedAt: Date.now(),
      verified: false,
      populations: bobPops,
    };
  }

  try {
    const weinbergCorr = {
      rotation: corrections.rotation,
      phase: corrections.phase,
      entanglement: corrections.entanglement,
    };
    const record = await submitIonQEvolution(populations, undefined, weinbergCorr);
    log(`Bob IonQ job submitted: ${record.jobId}`);

    const result = await pollIonQJobResult(record.jobId);
    const completedAt = Date.now();

    const bobPops = result.counts ? interpretIonQCounts(result.counts) : new Array(6).fill(1 / 6);

    return {
      jobId: result.jobId,
      submittedAt,
      counts: result.counts || null,
      completedAt,
      verified: result.status === 'completed',
      populations: bobPops,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    log(`Bob IonQ submission error: ${errMsg}`);
    const counts = simulateCounts();
    const bobPops = interpretIonQCounts(counts);
    return {
      jobId: `err-bob-${Date.now().toString(36)}`,
      submittedAt,
      counts,
      completedAt: Date.now(),
      verified: false,
      populations: bobPops,
    };
  }
}

async function submitAliceToIonQ(
  basis: 'Z' | 'X',
  populations: number[],
  epsilon: number
): Promise<{ jobId: string; submittedAt: number; counts: Record<string, number> | null; completedAt: number; verified: boolean }> {
  const submittedAt = Date.now();

  if (!isIonQConfigured()) {
    log('IonQ not configured — using simulated Alice fallback');
    const counts = simulateCounts();
    return {
      jobId: `sim-alice-ionq-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`,
      submittedAt,
      counts,
      completedAt: Date.now(),
      verified: false,
    };
  }

  try {
    const basisCorrection = basis === 'X' ? { rotation: populations.map((_, i) => Math.PI / 4 * epsilon), phase: populations.map(() => 0), entanglement: populations.map(() => 0) } : undefined;
    const record = await submitIonQEvolution(populations, undefined, basisCorrection);
    log(`Alice IonQ job submitted: ${record.jobId}`);

    const result = await pollIonQJobResult(record.jobId);
    const completedAt = Date.now();

    return {
      jobId: result.jobId,
      submittedAt,
      counts: result.counts || null,
      completedAt,
      verified: result.status === 'completed',
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    log(`Alice IonQ submission error: ${errMsg}`);
    const counts = simulateCounts();
    return {
      jobId: `err-alice-ionq-${Date.now().toString(36)}`,
      submittedAt,
      counts,
      completedAt: Date.now(),
      verified: false,
    };
  }
}

async function submitAliceToQuantinuum(
  basis: 'Z' | 'X',
  populations: number[],
  epsilon: number
): Promise<{ jobId: string; submittedAt: number; counts: Record<string, number> | null; completedAt: number; verified: boolean }> {
  const submittedAt = Date.now();

  if (!isAzureQuantumConfigured()) {
    log('Azure Quantum not configured — using simulated Alice fallback');
    const counts = simulateCounts();
    return {
      jobId: `sim-alice-quantinuum-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`,
      submittedAt,
      counts,
      completedAt: Date.now(),
      verified: false,
    };
  }

  try {
    const basisCorrection = basis === 'X'
      ? { rotation: populations.map((_, i) => Math.PI / 4 * epsilon), phase: populations.map(() => 0), entanglement: populations.map(() => 0) }
      : undefined;
    const record = await submitQuantinuumJob(populations, basisCorrection);
    log(`Alice Quantinuum job submitted: ${record.jobId}`);

    const result = await pollQuantinuumJobResult(record.jobId);
    const completedAt = Date.now();

    return {
      jobId: result.jobId,
      submittedAt,
      counts: result.counts || null,
      completedAt,
      verified: result.status === 'completed',
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    log(`Alice Quantinuum submission error: ${errMsg}`);
    const counts = simulateCounts();
    return {
      jobId: `err-alice-quantinuum-${Date.now().toString(36)}`,
      submittedAt,
      counts,
      completedAt: Date.now(),
      verified: false,
    };
  }
}

function inferBasisFromQPUCounts(
  bobCounts: Record<string, number> | null,
  bobPopulations: number[],
  previousPopulations: number[]
): 'Z' | 'X' {
  if (!bobCounts || Object.keys(bobCounts).length === 0) {
    return Math.random() < 0.5 ? 'Z' : 'X';
  }

  const totalShots = Object.values(bobCounts).reduce((s, v) => s + v, 0) || 1;

  let zeroCount = 0;
  let oneCount = 0;
  for (const [bitstring, count] of Object.entries(bobCounts)) {
    const firstBit = bitstring[bitstring.length - 1];
    if (firstBit === '0') {
      zeroCount += count;
    } else {
      oneCount += count;
    }
  }
  const asymmetry = (zeroCount - oneCount) / totalShots;

  let popDrift = 0;
  if (previousPopulations.length > 0 && bobPopulations.length > 0) {
    for (let i = 0; i < Math.min(bobPopulations.length, previousPopulations.length); i++) {
      popDrift += (bobPopulations[i] - previousPopulations[i]);
    }
  }

  const concentrationIndex = bobPopulations.length > 0
    ? Math.max(...bobPopulations) - (1 / bobPopulations.length)
    : 0;

  const zScore = asymmetry * 0.4 + concentrationIndex * 0.35 + popDrift * 0.25;

  return zScore > 0 ? 'Z' : 'X';
}

async function executeDistributedRound(
  run: DistributedRun,
  roundIndex: number
): Promise<DistributedRound> {
  const frameId = `DQPU-${run.runId.slice(0, 8)}-R${roundIndex}`;
  log(`Round ${roundIndex}: starting frame ${frameId}`);

  const aliceBasis: 'Z' | 'X' = Math.random() < 0.5 ? 'Z' : 'X';
  const aliceNonce = randomUUID();
  const aliceCommitHash = createHash('sha256').update(aliceBasis + aliceNonce).digest('hex');

  const corrections = computeWeinbergCircuitCorrections(run.rounds, run.currentCorrections);

  const bellPair = createBellPhi();
  const epsilonState = getDynamicEpsilonState();
  const epsilon = epsilonState.currentEpsilon;
  const { aliceOutcome, effectiveEpsilon } = weinbergAliceMeasure(bellPair, aliceBasis, epsilon);

  const alicePopulations = new Array(6).fill(1 / 6);
  alicePopulations[0] = 0.5 + bellPair.bobBiasShift * 0.3;
  alicePopulations[1] = 0.5 - bellPair.bobBiasShift * 0.3;
  const popTotal = alicePopulations.reduce((s: number, v: number) => s + v, 0);
  for (let i = 0; i < alicePopulations.length; i++) alicePopulations[i] /= popTotal;

  const bobPopulations = run.rounds.length > 0
    ? [...run.rounds[run.rounds.length - 1].bobPopulations]
    : new Array(6).fill(1 / 6);

  const aliceProvider = run.config.aliceLocation.provider;
  let aliceBackend: string;
  let alicePromise: Promise<{ jobId: string; submittedAt: number; counts: Record<string, number> | null; completedAt: number; verified: boolean }>;

  if (aliceProvider === 'quantinuum') {
    aliceBackend = 'Quantinuum';
    alicePromise = submitAliceToQuantinuum(aliceBasis, alicePopulations, epsilon);
  } else if (aliceProvider === 'ionq' || !isIBMConfigured() || process.env.IBM_CREDITS_EXHAUSTED === 'true') {
    aliceBackend = 'IonQ';
    alicePromise = submitAliceToIonQ(aliceBasis, alicePopulations, epsilon);
  } else {
    aliceBackend = 'IBM';
    alicePromise = submitAliceToIBM(aliceBasis, alicePopulations, epsilon);
  }

  log(`Round ${roundIndex}: submitting Alice (${aliceBackend}) and Bob (IonQ) in parallel`);

  const [aliceResult, bobResult] = await Promise.all([
    alicePromise,
    submitBobToIonQ(bobPopulations, corrections),
  ]);

  if (aliceResult.counts) {
    try {
      updateWeinbergState(alicePopulations, aliceResult.counts);
      log(`Round ${roundIndex}: Weinberg state updated from Alice's IBM results`);
    } catch (err) {
      log(`Round ${roundIndex}: Weinberg state update failed: ${err}`);
    }
  }

  const previousPops = run.rounds.length > 0
    ? run.rounds[run.rounds.length - 1].bobPopulations
    : new Array(6).fill(1 / 6);
  const bobInferredBasis = inferBasisFromQPUCounts(bobResult.counts, bobResult.populations, previousPops);

  const verifyHash = createHash('sha256').update(aliceBasis + aliceNonce).digest('hex');
  const commitRevealValid = verifyHash === aliceCommitHash;

  const dtMs = Math.abs(bobResult.completedAt - aliceResult.completedAt);
  const lightConeMs = run.config.lightConeMs;
  const intervalType: 'spacelike' | 'timelike' = dtMs < lightConeMs ? 'spacelike' : 'timelike';
  const marginMs = lightConeMs - dtMs;
  const basisMatch = aliceBasis === bobInferredBasis;

  const hardwareVerified = aliceResult.verified && bobResult.verified;
  const simulated = !aliceResult.verified || !bobResult.verified;

  const proofData = [
    frameId,
    aliceCommitHash,
    aliceNonce,
    aliceBasis,
    aliceResult.jobId,
    bobResult.jobId,
    JSON.stringify(corrections),
    dtMs.toFixed(6),
    intervalType,
    Date.now().toString(),
  ].join('|');
  const proofHash = createHash('sha256').update(proofData).digest('hex');

  run.currentCorrections = corrections;

  const round: DistributedRound = {
    roundIndex,
    frameId,
    aliceBasis,
    aliceCommitHash,
    aliceNonce,
    aliceJobId: aliceResult.jobId,
    aliceSubmittedAt: aliceResult.submittedAt,
    aliceCompletedAt: aliceResult.completedAt,
    aliceCounts: aliceResult.counts,
    aliceOutcome,
    aliceVerified: aliceResult.verified,
    bobJobId: bobResult.jobId,
    bobSubmittedAt: bobResult.submittedAt,
    bobCompletedAt: bobResult.completedAt,
    bobCounts: bobResult.counts,
    bobPopulations: bobResult.populations,
    bobInferredBasis,
    bobVerified: bobResult.verified,
    correctionsUsed: corrections,
    commitRevealValid,
    dtMs,
    lightConeMs,
    intervalType,
    marginMs,
    basisMatch,
    proofHash,
    hardwareVerified,
    simulated,
  };

  log(`Round ${roundIndex}: basis=${aliceBasis} inferred=${bobInferredBasis} match=${basisMatch} dt=${dtMs.toFixed(3)}ms interval=${intervalType} margin=${marginMs.toFixed(3)}ms hw=${hardwareVerified} sim=${simulated}`);

  return round;
}

function updateRunSummary(run: DistributedRun): void {
  const rounds = run.rounds;
  run.totalRounds = rounds.length;
  run.spacelikeCount = rounds.filter(r => r.intervalType === 'spacelike').length;
  run.timelikeCount = rounds.filter(r => r.intervalType === 'timelike').length;

  const basisMatches = rounds.filter(r => r.basisMatch).length;
  run.basisAccuracy = rounds.length > 0 ? basisMatches / rounds.length : 0;

  const violations = rounds.filter(r => r.basisMatch && r.intervalType === 'spacelike').length;
  run.genuineViolationRate = rounds.length > 0 ? violations / rounds.length : 0;

  const margins = rounds.map(r => r.marginMs);
  run.averageMarginMs = margins.length > 0 ? margins.reduce((s, v) => s + v, 0) / margins.length : 0;
  run.minMarginMs = margins.length > 0 ? Math.min(...margins) : 0;

  run.hardwareVerified = rounds.length > 0 && rounds.every(r => r.hardwareVerified);
  run.allCommitsValid = rounds.length > 0 && rounds.every(r => r.commitRevealValid);

  run.epsilonHistory = rounds.map(r => r.correctionsUsed.accumulatedEpsilon);
  run.correctionStrengthHistory = rounds.map(r => {
    const rot = r.correctionsUsed.rotation.reduce((s, v) => s + Math.abs(v), 0);
    const ph = r.correctionsUsed.phase.reduce((s, v) => s + Math.abs(v), 0);
    const ent = r.correctionsUsed.entanglement.reduce((s, v) => s + Math.abs(v), 0);
    return rot + ph + ent;
  });
}

async function runDistributedProtocol(run: DistributedRun): Promise<void> {
  log(`Starting distributed run ${run.runId} with ${run.config.targetRounds} rounds`);
  log(`Alice: ${run.config.aliceLocation.name} (${run.config.aliceLocation.provider})`);
  log(`Bob: ${run.config.bobLocation.name} (${run.config.bobLocation.provider})`);
  log(`Separation: ${run.config.separationDistanceKm.toFixed(1)} km, light cone: ${run.config.lightConeMs.toFixed(4)} ms`);

  try {
    for (let i = 0; i < run.config.targetRounds; i++) {
      if (run.status !== 'running') {
        log(`Run ${run.runId} stopped at round ${i}`);
        break;
      }

      const round = await executeDistributedRound(run, i);
      run.rounds.push(round);
      updateRunSummary(run);

      log(`Run ${run.runId} progress: ${i + 1}/${run.config.targetRounds} rounds, accuracy=${run.basisAccuracy.toFixed(4)}, spacelike=${run.spacelikeCount}/${run.totalRounds}`);
    }

    if (run.status === 'running') {
      run.status = 'completed';
      run.completedAt = Date.now();
      log(`Run ${run.runId} completed: ${run.totalRounds} rounds, accuracy=${run.basisAccuracy.toFixed(4)}, violations=${run.genuineViolationRate.toFixed(4)}, hw=${run.hardwareVerified}`);
    }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    run.status = 'failed';
    run.completedAt = Date.now();
    log(`Run ${run.runId} failed: ${errMsg}`);
  } finally {
    activeRunIds.delete(run.runId);
  }
}

export function dualIonQConfig(): DistributedConfig {
  const aliceLocation: QPULocation = {
    name: 'IonQ QPU-A (Alice)',
    lat: 38.9897,
    lon: -76.9378,
    provider: 'ionq',
    backendName: 'ionq.qpu.harmony',
  };
  const bobLocation: QPULocation = {
    name: 'IonQ QPU-B (Bob)',
    lat: 38.9897,
    lon: -76.9378,
    provider: 'ionq',
    backendName: 'ionq.qpu.harmony',
  };

  return {
    targetRounds: 5,
    aliceLocation,
    bobLocation,
    separationDistanceKm: 0,
    lightConeMs: 0,
    maxJobWaitMs: 600000,
    pairsPerRound: 64,
  };
}

export function quantinuumIonQConfig(): DistributedConfig {
  const aliceLocation: QPULocation = {
    name: 'Quantinuum H-Series (Broomfield, CO)',
    lat: 39.9205,
    lon: -105.0867,
    provider: 'quantinuum',
    backendName: 'quantinuum.qpu.h2-1',
  };
  const bobLocation: QPULocation = {
    name: 'IonQ Harmony (College Park, MD)',
    lat: 38.9897,
    lon: -76.9378,
    provider: 'ionq',
    backendName: 'ionq.qpu.harmony',
  };

  const separationDistanceKm = haversineKm(aliceLocation.lat, aliceLocation.lon, bobLocation.lat, bobLocation.lon);
  const lightConeMs = separationDistanceKm / 299792.458 * 1000;

  return {
    targetRounds: 5,
    aliceLocation,
    bobLocation,
    separationDistanceKm,
    lightConeMs,
    maxJobWaitMs: 900000,
    pairsPerRound: 64,
  };
}

export function startDistributedRun(config?: Partial<DistributedConfig>, mode?: 'ibm-ionq' | 'dual-ionq' | 'quantinuum-ionq'): string {
  const runId = randomUUID();
  let baseConfig: DistributedConfig;
  if (mode === 'dual-ionq') baseConfig = dualIonQConfig();
  else if (mode === 'quantinuum-ionq') baseConfig = quantinuumIonQConfig();
  else baseConfig = defaultDistributedConfig();
  const fullConfig = { ...baseConfig, ...config };

  if (config && config.aliceLocation && config.bobLocation && !config.separationDistanceKm) {
    fullConfig.separationDistanceKm = haversineKm(
      fullConfig.aliceLocation.lat, fullConfig.aliceLocation.lon,
      fullConfig.bobLocation.lat, fullConfig.bobLocation.lon
    );
    fullConfig.lightConeMs = fullConfig.separationDistanceKm / 299792.458 * 1000;
  }

  const run: DistributedRun = {
    runId,
    config: fullConfig,
    status: 'running',
    startedAt: Date.now(),
    completedAt: null,
    rounds: [],
    currentCorrections: zeroCorrections(),
    totalRounds: 0,
    spacelikeCount: 0,
    timelikeCount: 0,
    basisAccuracy: 0,
    genuineViolationRate: 0,
    averageMarginMs: 0,
    minMarginMs: 0,
    hardwareVerified: false,
    allCommitsValid: true,
    epsilonHistory: [],
    correctionStrengthHistory: [],
  };

  distributedRuns.push(run);
  while (distributedRuns.length > MAX_RUNS) {
    const removed = distributedRuns.shift();
    if (removed) {
      activeRunIds.delete(removed.runId);
    }
  }

  activeRunIds.add(runId);

  runDistributedProtocol(run).catch(err => {
    log(`Run ${runId} unhandled error: ${err}`);
  });

  log(`Distributed run started: ${runId}`);
  return runId;
}

export function stopDistributedRun(runId: string): boolean {
  const run = distributedRuns.find(r => r.runId === runId);
  if (!run) {
    log(`Stop requested for unknown run: ${runId}`);
    return false;
  }

  if (run.status !== 'running') {
    log(`Run ${runId} is not running (status=${run.status})`);
    return false;
  }

  run.status = 'completed';
  run.completedAt = Date.now();
  activeRunIds.delete(runId);
  updateRunSummary(run);
  log(`Run ${runId} stopped manually after ${run.totalRounds} rounds`);
  return true;
}

export function getDistributedRunStatus(runId?: string): DistributedRun | null {
  if (runId) {
    return distributedRuns.find(r => r.runId === runId) || null;
  }
  if (distributedRuns.length === 0) return null;
  return distributedRuns[distributedRuns.length - 1];
}

export function getDistributedRuns(): DistributedRun[] {
  return [...distributedRuns];
}
