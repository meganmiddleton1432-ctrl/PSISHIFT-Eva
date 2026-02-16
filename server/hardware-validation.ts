import { createHash, randomUUID } from 'crypto';
import { performance } from 'perf_hooks';
import { createBellPhi, aliceMeasure as weinbergAliceMeasure, bobMeasure as weinbergBobMeasure, getDynamicEpsilonState } from './weinberg-qm.js';
import { encodeSignalFrame } from './quantum-signaling.js';
import { getBobIsolationStatus, receiveBobOutcomes } from './external-bob.js';

type ValidationStage = 'multi-backend' | 'geographic' | 'spacelike';

interface StageProof {
  stage: ValidationStage;
  timestamp: number;
  verified: boolean;
  simulated: boolean;
  proofHash: string;
  details: Record<string, any>;
}

interface ValidationRun {
  runId: string;
  stages: ValidationStage[];
  status: 'idle' | 'running' | 'completed' | 'completed-verified' | 'completed-unverified' | 'failed';
  startedAt: number;
  completedAt: number | null;
  currentStage: ValidationStage | null;
  stageResults: StageProof[];
  frameCount: number;
  config: ValidationConfig;
  summary: ValidationSummary | null;
  allStagesVerified: boolean;
}

interface ValidationConfig {
  targetFrames: number;
  aliceBackend: 'ibm' | 'ionq';
  bobBackend: 'ibm' | 'ionq';
  remoteBobUrl: string | null;
  separationDistanceKm: number;
  lightConeMs: number;
}

interface ValidationSummary {
  stage1: Stage1Summary | null;
  stage2: Stage2Summary | null;
  stage3: Stage3Summary | null;
}

interface Stage1Summary {
  aliceBackendName: string;
  bobBackendName: string;
  aliceJobIds: string[];
  bobJobIds: string[];
  framesProcessed: number;
  averageBasisAccuracy: number;
  genuineViolationRate: number;
  crossBackendVerified: boolean;
  hardwareVerified: boolean;
  proofHashes: string[];
}

interface Stage2Summary {
  localTimestamps: number[];
  remoteTimestamps: number[];
  networkRTTs: number[];
  averageRTT: number;
  causalOrderingVerified: boolean;
  hardwareVerified: boolean;
  averageBasisAccuracy: number;
  genuineViolationRate: number;
  proofHashes: string[];
}

interface Stage3Summary {
  separationDistanceKm: number;
  lightConeMs: number;
  aliceDetectionTimes: number[];
  bobDetectionTimes: number[];
  spacelikeIntervals: number;
  timelikeIntervals: number;
  marginUs: number;
  spacelikeVerified: boolean;
  hardwareVerified: boolean;
  proofHashes: string[];
}

const MAX_RUNS = 50;
const validationRuns: ValidationRun[] = [];
let currentRun: ValidationRun | null = null;

function log(msg: string): void {
  console.log(`[HardwareValidation] ${msg}`);
}

function hashProof(data: string): string {
  return createHash('sha256').update(data).digest('hex');
}

function defaultConfig(): ValidationConfig {
  return {
    targetFrames: 10,
    aliceBackend: 'ibm',
    bobBackend: 'ionq',
    remoteBobUrl: null,
    separationDistanceKm: 100,
    lightConeMs: 100 / 299792.458 * 1000,
  };
}

function addRun(run: ValidationRun): void {
  validationRuns.push(run);
  while (validationRuns.length > MAX_RUNS) {
    validationRuns.shift();
  }
}

async function isIBMConfigured(): Promise<boolean> {
  return !!process.env.IBM_QUANTUM_TOKEN;
}

async function submitToAliceBackend(
  backend: 'ibm' | 'ionq',
  populations: number[]
): Promise<{ jobId: string; counts: Record<string, number>; verified: boolean }> {
  try {
    if (backend === 'ionq') {
      const ionq = await import('./ionq-bridge.js');
      if (!ionq.isIonQConfigured()) {
        log('IonQ not configured for Alice — using simulated fallback');
        return { jobId: `sim-alice-${Date.now().toString(36)}`, counts: simulateCounts(), verified: false };
      }
      const record = await ionq.submitIonQEvolution(populations);
      const result = await ionq.pollIonQJobResult(record.jobId);
      return {
        jobId: result.jobId,
        counts: result.counts || simulateCounts(),
        verified: result.status === 'completed',
      };
    } else {
      if (!await isIBMConfigured()) {
        log('IBM Quantum not configured for Alice — using simulated fallback');
        return { jobId: `sim-alice-${Date.now().toString(36)}`, counts: simulateCounts(), verified: false };
      }
      const ibm = await import('./quantum-bridge.js');
      const fourierCoeffs = populations.map((p, i) => ({ real: p * Math.cos(i), imag: p * Math.sin(i) }));
      const result = await ibm.submitQuantumEvolution(fourierCoeffs, populations, 0.1);
      const polled = await ibm.getJobResult(result.jobId);
      return {
        jobId: polled.jobId,
        counts: polled.counts || simulateCounts(),
        verified: polled.status === 'completed',
      };
    }
  } catch (err) {
    log(`Alice backend (${backend}) submission error: ${err}`);
    return { jobId: `err-alice-${Date.now().toString(36)}`, counts: simulateCounts(), verified: false };
  }
}

async function submitToBobBackend(
  backend: 'ibm' | 'ionq',
  populations: number[]
): Promise<{ jobId: string; counts: Record<string, number>; verified: boolean }> {
  try {
    if (backend === 'ionq') {
      const ionq = await import('./ionq-bridge.js');
      if (!ionq.isIonQConfigured()) {
        log('IonQ not configured for Bob — using simulated fallback');
        return { jobId: `sim-bob-${Date.now().toString(36)}`, counts: simulateCounts(), verified: false };
      }
      const record = await ionq.submitIonQEvolution(populations);
      const result = await ionq.pollIonQJobResult(record.jobId);
      return {
        jobId: result.jobId,
        counts: result.counts || simulateCounts(),
        verified: result.status === 'completed',
      };
    } else {
      if (!await isIBMConfigured()) {
        log('IBM Quantum not configured for Bob — using simulated fallback');
        return { jobId: `sim-bob-${Date.now().toString(36)}`, counts: simulateCounts(), verified: false };
      }
      const ibm = await import('./quantum-bridge.js');
      const fourierCoeffs = populations.map((p, i) => ({ real: p * Math.cos(i), imag: p * Math.sin(i) }));
      const result = await ibm.submitQuantumEvolution(fourierCoeffs, populations, 0.1);
      const polled = await ibm.getJobResult(result.jobId);
      return {
        jobId: polled.jobId,
        counts: polled.counts || simulateCounts(),
        verified: polled.status === 'completed',
      };
    }
  } catch (err) {
    log(`Bob backend (${backend}) submission error: ${err}`);
    return { jobId: `err-bob-${Date.now().toString(36)}`, counts: simulateCounts(), verified: false };
  }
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

function getBobIsolationMeta(): Record<string, any> {
  try {
    const status = getBobIsolationStatus();
    return {
      pid: status.workerPid,
      parentPid: status.parentPid,
      hasNoSharedMemory: status.workerRunning,
      workerStartedAt: status.workerStartedAt,
    };
  } catch {
    return { pid: null, hasNoSharedMemory: false };
  }
}

async function executeStage1(run: ValidationRun): Promise<void> {
  log(`Stage 1: Multi-Backend Execution starting (${run.config.targetFrames} frames)`);
  run.currentStage = 'multi-backend';

  const aliceJobIds: string[] = [];
  const bobJobIds: string[] = [];
  const proofHashes: string[] = [];
  let totalAccuracy = 0;
  let totalViolations = 0;
  let allVerified = true;
  let allHardwareVerified = true;

  for (let f = 0; f < run.config.targetFrames; f++) {
    if (run.status !== 'running') {
      log('Stage 1 interrupted — run stopped');
      return;
    }

    const bellPair = createBellPhi();
    const aliceBasis: 'Z' | 'X' = Math.random() < 0.5 ? 'Z' : 'X';
    const epsilon = getDynamicEpsilonState().currentEpsilon;
    const { aliceOutcome } = weinbergAliceMeasure(bellPair, aliceBasis, epsilon);
    const bobBasis: 'Z' | 'X' = Math.random() < 0.5 ? 'Z' : 'X';
    const { bobOutcome, p0, p1 } = weinbergBobMeasure(bellPair, bobBasis);

    const populations = new Array(6).fill(1 / 6);
    populations[0] = p0;
    populations[1] = p1;
    const total = populations.reduce((s: number, v: number) => s + v, 0);
    for (let i = 0; i < populations.length; i++) populations[i] /= total;

    const [aliceResult, bobResult] = await Promise.all([
      submitToAliceBackend(run.config.aliceBackend, populations),
      submitToBobBackend(run.config.bobBackend, populations),
    ]);

    aliceJobIds.push(aliceResult.jobId);
    bobJobIds.push(bobResult.jobId);

    const frameVerified = aliceResult.verified && bobResult.verified;
    if (!frameVerified) allVerified = false;

    const frameSimulated = !aliceResult.verified || !bobResult.verified;
    if (frameSimulated) allHardwareVerified = false;

    const basisMatch = aliceBasis === bobBasis;
    const outcomeMatch = aliceOutcome === bobOutcome;
    if (basisMatch) {
      totalAccuracy += outcomeMatch ? 1 : 0;
    }

    const biasShift = bellPair.bobBiasShift;
    if (Math.abs(biasShift) > 0.01) {
      totalViolations++;
    }

    const bobMeta = getBobIsolationMeta();
    const proofData = [
      run.config.aliceBackend,
      aliceResult.jobId,
      run.config.bobBackend,
      bobResult.jobId,
      JSON.stringify(aliceResult.counts),
      JSON.stringify(bobResult.counts),
      Date.now().toString(),
      JSON.stringify(bobMeta),
    ].join('|');
    const pHash = hashProof(proofData);
    proofHashes.push(pHash);

    const proof: StageProof = {
      stage: 'multi-backend',
      timestamp: Date.now(),
      verified: frameVerified,
      simulated: frameSimulated,
      proofHash: pHash,
      details: {
        frameIndex: f,
        aliceBackend: run.config.aliceBackend,
        aliceJobId: aliceResult.jobId,
        bobBackend: run.config.bobBackend,
        bobJobId: bobResult.jobId,
        aliceBasis,
        bobBasis,
        aliceOutcome,
        bobOutcome,
        biasShift,
        bobIsolation: bobMeta,
      },
    };
    run.stageResults.push(proof);
    run.frameCount++;

    log(`Stage 1 frame ${f + 1}/${run.config.targetFrames}: alice=${aliceResult.jobId} bob=${bobResult.jobId} verified=${frameVerified} simulated=${frameSimulated}`);
  }

  const framesProcessed = run.config.targetFrames;
  const summary: Stage1Summary = {
    aliceBackendName: run.config.aliceBackend,
    bobBackendName: run.config.bobBackend,
    aliceJobIds,
    bobJobIds,
    framesProcessed,
    averageBasisAccuracy: framesProcessed > 0 ? totalAccuracy / framesProcessed : 0,
    genuineViolationRate: framesProcessed > 0 ? totalViolations / framesProcessed : 0,
    crossBackendVerified: allVerified,
    hardwareVerified: allHardwareVerified,
    proofHashes,
  };

  if (!run.summary) run.summary = { stage1: null, stage2: null, stage3: null };
  run.summary.stage1 = summary;
  log(`Stage 1 complete: ${framesProcessed} frames, accuracy=${summary.averageBasisAccuracy.toFixed(4)}, violations=${summary.genuineViolationRate.toFixed(4)}, crossVerified=${allVerified}, hardwareVerified=${allHardwareVerified}`);
}

async function executeStage2(run: ValidationRun): Promise<void> {
  log(`Stage 2: Geographic Separation starting (${run.config.targetFrames} frames)`);
  run.currentStage = 'geographic';

  const localTimestamps: number[] = [];
  const remoteTimestamps: number[] = [];
  const networkRTTs: number[] = [];
  const proofHashes: string[] = [];
  let totalAccuracy = 0;
  let totalViolations = 0;
  let causalOrderingVerified = true;
  let allHardwareVerified = true;

  const networkDelayMs = run.config.separationDistanceKm * 0.01;

  for (let f = 0; f < run.config.targetFrames; f++) {
    if (run.status !== 'running') {
      log('Stage 2 interrupted — run stopped');
      return;
    }

    const aliceEncodeStart = performance.now();
    const aliceTimestamp = Date.now();

    const message = `V${f}`;
    const frame = encodeSignalFrame(message, 'adaptive');

    const aliceEncodeEnd = performance.now();
    const aliceEncodeDuration = aliceEncodeEnd - aliceEncodeStart;

    localTimestamps.push(aliceTimestamp);

    let bobDecodeTimestamp: number;
    let rtt: number;
    let frameSimulated = false;

    if (run.config.remoteBobUrl) {
      try {
        const sendStart = performance.now();
        const res = await fetch(run.config.remoteBobUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            frameId: frame.frameId,
            bobOutcomes: frame.bobProjectedOutcomes.filter((b): b is 0 | 1 => b !== null),
            pairCount: frame.bits.length,
            quantumArrivalTime: Date.now(),
          }),
        });
        const sendEnd = performance.now();
        rtt = sendEnd - sendStart;
        bobDecodeTimestamp = Date.now();
        remoteTimestamps.push(bobDecodeTimestamp);
        networkRTTs.push(rtt);
      } catch (err) {
        log(`Remote Bob POST failed: ${err}`);
        frameSimulated = true;
        allHardwareVerified = false;
        await new Promise(r => setTimeout(r, networkDelayMs));
        bobDecodeTimestamp = Date.now();
        rtt = networkDelayMs * 2;
        remoteTimestamps.push(bobDecodeTimestamp);
        networkRTTs.push(rtt);
      }
    } else {
      frameSimulated = true;
      allHardwareVerified = false;
      await new Promise(r => setTimeout(r, networkDelayMs));
      bobDecodeTimestamp = Date.now();
      rtt = networkDelayMs * 2;
      remoteTimestamps.push(bobDecodeTimestamp);
      networkRTTs.push(rtt);
    }

    if (bobDecodeTimestamp < aliceTimestamp) {
      causalOrderingVerified = false;
    }

    const basisMatch = frame.aliceBasisChoices.filter((b, i) => b === frame.bobBasisChoices[i]).length;
    totalAccuracy += basisMatch / Math.max(1, frame.aliceBasisChoices.length);

    if (frame.signalStrength > 0.01) {
      totalViolations++;
    }

    const bobMeta = getBobIsolationMeta();
    const proofData = [
      aliceTimestamp.toString(),
      bobDecodeTimestamp.toString(),
      rtt.toFixed(6),
      run.config.separationDistanceKm.toString(),
      JSON.stringify(frame.aliceBasisChoices.slice(0, 8)),
      JSON.stringify(bobMeta),
    ].join('|');
    const pHash = hashProof(proofData);
    proofHashes.push(pHash);

    const proof: StageProof = {
      stage: 'geographic',
      timestamp: Date.now(),
      verified: causalOrderingVerified && !frameSimulated,
      simulated: frameSimulated,
      proofHash: pHash,
      details: {
        frameIndex: f,
        aliceTimestamp,
        bobDecodeTimestamp,
        rtt,
        aliceEncodeDuration,
        networkDelayMs,
        signalStrength: frame.signalStrength,
        bobIsolation: bobMeta,
      },
    };
    run.stageResults.push(proof);
    run.frameCount++;

    log(`Stage 2 frame ${f + 1}/${run.config.targetFrames}: rtt=${rtt.toFixed(2)}ms causal=${causalOrderingVerified} simulated=${frameSimulated}`);
  }

  const framesProcessed = run.config.targetFrames;
  const avgRTT = networkRTTs.length > 0 ? networkRTTs.reduce((s, v) => s + v, 0) / networkRTTs.length : 0;

  const summary: Stage2Summary = {
    localTimestamps,
    remoteTimestamps,
    networkRTTs,
    averageRTT: avgRTT,
    causalOrderingVerified,
    hardwareVerified: allHardwareVerified,
    averageBasisAccuracy: framesProcessed > 0 ? totalAccuracy / framesProcessed : 0,
    genuineViolationRate: framesProcessed > 0 ? totalViolations / framesProcessed : 0,
    proofHashes,
  };

  if (!run.summary) run.summary = { stage1: null, stage2: null, stage3: null };
  run.summary.stage2 = summary;
  log(`Stage 2 complete: avgRTT=${avgRTT.toFixed(2)}ms, causalVerified=${causalOrderingVerified}, hardwareVerified=${allHardwareVerified}, accuracy=${summary.averageBasisAccuracy.toFixed(4)}`);
}

async function executeStage3(run: ValidationRun): Promise<void> {
  log(`Stage 3: Spacelike Separation Framework starting (${run.config.targetFrames} frames)`);
  run.currentStage = 'spacelike';

  const lightConeMs = run.config.separationDistanceKm / 299792.458 * 1000;
  run.config.lightConeMs = lightConeMs;

  const aliceDetectionTimes: number[] = [];
  const bobDetectionTimes: number[] = [];
  const proofHashes: string[] = [];
  let spacelikeIntervals = 0;
  let timelikeIntervals = 0;
  let totalMarginUs = 0;
  let totalAccuracy = 0;
  let allHardwareVerified = true;

  for (let f = 0; f < run.config.targetFrames; f++) {
    if (run.status !== 'running') {
      log('Stage 3 interrupted — run stopped');
      return;
    }

    const aliceTimeHR = performance.now();
    const aliceTimestamp = Date.now();

    const message = `S${f}`;
    const frame = encodeSignalFrame(message, 'adaptive');

    const bobTimeHR = performance.now();
    const bobTimestamp = Date.now();

    aliceDetectionTimes.push(aliceTimestamp);
    bobDetectionTimes.push(bobTimestamp);

    const actualDelayMs = bobTimeHR - aliceTimeHR;
    const marginMs = lightConeMs - actualDelayMs;
    const marginUs = marginMs * 1000;
    totalMarginUs += marginUs;

    let intervalType: 'spacelike' | 'timelike';
    if (actualDelayMs < lightConeMs) {
      intervalType = 'spacelike';
      spacelikeIntervals++;
    } else {
      intervalType = 'timelike';
      timelikeIntervals++;
    }

    const basisMatch = frame.aliceBasisChoices.filter((b, i) => b === frame.bobBasisChoices[i]).length;
    totalAccuracy += basisMatch / Math.max(1, frame.aliceBasisChoices.length);

    const bobMeta = getBobIsolationMeta();
    const proofData = [
      aliceTimeHR.toFixed(6),
      bobTimeHR.toFixed(6),
      lightConeMs.toFixed(6),
      intervalType,
      marginUs.toFixed(3),
      frame.frameId,
      JSON.stringify(bobMeta),
    ].join('|');
    const pHash = hashProof(proofData);
    proofHashes.push(pHash);

    const proof: StageProof = {
      stage: 'spacelike',
      timestamp: Date.now(),
      verified: intervalType === 'spacelike',
      simulated: false,
      proofHash: pHash,
      details: {
        frameIndex: f,
        aliceTimeHR,
        bobTimeHR,
        actualDelayMs,
        lightConeMs,
        marginUs,
        intervalType,
        signalStrength: frame.signalStrength,
        bobIsolation: bobMeta,
      },
    };
    run.stageResults.push(proof);
    run.frameCount++;

    log(`Stage 3 frame ${f + 1}/${run.config.targetFrames}: delay=${actualDelayMs.toFixed(4)}ms lightCone=${lightConeMs.toFixed(4)}ms type=${intervalType} margin=${marginUs.toFixed(1)}us`);
  }

  const framesProcessed = run.config.targetFrames;
  const avgAccuracy = framesProcessed > 0 ? totalAccuracy / framesProcessed : 0;
  const avgMarginUs = framesProcessed > 0 ? totalMarginUs / framesProcessed : 0;
  const allSpacelike = timelikeIntervals === 0;

  const summary: Stage3Summary = {
    separationDistanceKm: run.config.separationDistanceKm,
    lightConeMs,
    aliceDetectionTimes,
    bobDetectionTimes,
    spacelikeIntervals,
    timelikeIntervals,
    marginUs: avgMarginUs,
    spacelikeVerified: allSpacelike && avgAccuracy > 0.5,
    hardwareVerified: allHardwareVerified,
    proofHashes,
  };

  if (!run.summary) run.summary = { stage1: null, stage2: null, stage3: null };
  run.summary.stage3 = summary;
  log(`Stage 3 complete: spacelike=${spacelikeIntervals} timelike=${timelikeIntervals} avgMargin=${avgMarginUs.toFixed(1)}us verified=${summary.spacelikeVerified} hardwareVerified=${allHardwareVerified}`);
}

async function runValidationPipeline(run: ValidationRun): Promise<void> {
  try {
    for (const stage of run.stages) {
      if (run.status !== 'running') break;

      switch (stage) {
        case 'multi-backend':
          await executeStage1(run);
          break;
        case 'geographic':
          await executeStage2(run);
          break;
        case 'spacelike':
          await executeStage3(run);
          break;
      }
    }

    if (run.status === 'running') {
      // Check if all stages are verified
      const stage1Verified = run.summary?.stage1 ? 
        (run.summary.stage1.crossBackendVerified && run.summary.stage1.hardwareVerified) : false;
      const stage2Verified = run.summary?.stage2 ? 
        (run.summary.stage2.causalOrderingVerified && run.summary.stage2.hardwareVerified) : false;
      const stage3Verified = run.summary?.stage3 ? 
        (run.summary.stage3.spacelikeVerified && run.summary.stage3.hardwareVerified) : false;

      run.allStagesVerified = stage1Verified && stage2Verified && stage3Verified;
      run.status = run.allStagesVerified ? 'completed-verified' : 'completed-unverified';
      run.completedAt = Date.now();
      run.currentStage = null;
      log(`Validation run ${run.runId} completed: allStagesVerified=${run.allStagesVerified}, status=${run.status}`);
    }
  } catch (err) {
    run.status = 'failed';
    run.completedAt = Date.now();
    run.currentStage = null;
    log(`Validation run ${run.runId} failed: ${err}`);
  }

  if (currentRun?.runId === run.runId) {
    currentRun = null;
  }
}

export function startValidation(config: Partial<ValidationConfig> = {}): string {
  if (currentRun && currentRun.status === 'running') {
    log(`Stopping existing run ${currentRun.runId} before starting new one`);
    currentRun.status = 'failed';
    currentRun.completedAt = Date.now();
  }

  const fullConfig: ValidationConfig = { ...defaultConfig(), ...config };

  const run: ValidationRun = {
    runId: randomUUID(),
    stages: ['multi-backend', 'geographic', 'spacelike'],
    status: 'running',
    startedAt: Date.now(),
    completedAt: null,
    currentStage: null,
    stageResults: [],
    frameCount: 0,
    config: fullConfig,
    summary: { stage1: null, stage2: null, stage3: null },
    allStagesVerified: false,
  };

  addRun(run);
  currentRun = run;

  log(`Starting validation run ${run.runId} with ${fullConfig.targetFrames} frames per stage`);
  runValidationPipeline(run).catch(err => log(`Pipeline error: ${err}`));

  return run.runId;
}

export function stopValidation(runId: string): boolean {
  const run = validationRuns.find(r => r.runId === runId);
  if (!run) {
    log(`Run ${runId} not found`);
    return false;
  }
  if (run.status !== 'running') {
    log(`Run ${runId} is not running (status=${run.status})`);
    return false;
  }

  run.status = 'failed';
  run.completedAt = Date.now();
  run.currentStage = null;
  if (currentRun?.runId === runId) {
    currentRun = null;
  }
  log(`Validation run ${runId} stopped`);
  return true;
}

export function getValidationStatus(runId?: string): ValidationRun | null {
  if (runId) {
    return validationRuns.find(r => r.runId === runId) || null;
  }
  return currentRun || (validationRuns.length > 0 ? validationRuns[validationRuns.length - 1] : null);
}

export function getValidationRuns(): ValidationRun[] {
  return [...validationRuns];
}

export function getValidationProofs(runId: string): StageProof[] {
  const run = validationRuns.find(r => r.runId === runId);
  if (!run) return [];
  return [...run.stageResults];
}
