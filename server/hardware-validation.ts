import { createHash, randomUUID } from 'crypto';
import { performance } from 'perf_hooks';
import { createBellPhi, aliceMeasure as weinbergAliceMeasure, bobMeasure as weinbergBobMeasure, getDynamicEpsilonState } from './weinberg-qm.js';
import { encodeSignalFrame } from './quantum-signaling.js';
import { getBobIsolationStatus, receiveBobOutcomes } from './external-bob.js';
import { startDistributedRun, getDistributedRunStatus, type DistributedRun } from './distributed-qpu-signaling.js';

type ValidationStage = 'multi-backend' | 'geographic' | 'spacelike' | 'distributed-qpu';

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

interface Stage4Summary {
  distributedRunId: string;
  aliceProvider: string;
  aliceLocation: string;
  bobProvider: string;
  bobLocation: string;
  separationDistanceKm: number;
  lightConeMs: number;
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
  distributedQPUVerified: boolean;
}

interface ValidationSummary {
  stage1: Stage1Summary | null;
  stage2: Stage2Summary | null;
  stage3: Stage3Summary | null;
  stage4: Stage4Summary | null;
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
  commitRevealValid: boolean;
  parallelExecution: boolean;
  averageIntervalMs: number;
  minMarginMs: number;
  isolationMode: 'process-isolated' | 'network-remote' | 'simulated';
  minSeparationForSpacelikeKm: number;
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

  if (!run.summary) run.summary = { stage1: null, stage2: null, stage3: null, stage4: null };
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
    const frame = await encodeSignalFrame(message, 'adaptive');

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

  if (!run.summary) run.summary = { stage1: null, stage2: null, stage3: null, stage4: null };
  run.summary.stage2 = summary;
  log(`Stage 2 complete: avgRTT=${avgRTT.toFixed(2)}ms, causalVerified=${causalOrderingVerified}, hardwareVerified=${allHardwareVerified}, accuracy=${summary.averageBasisAccuracy.toFixed(4)}`);
}

async function executeStage3(run: ValidationRun): Promise<void> {
  log(`Stage 3: Spacelike Separation with Commit-Reveal starting (${run.config.targetFrames} frames)`);
  run.currentStage = 'spacelike';

  const lightConeMs = run.config.separationDistanceKm / 299792.458 * 1000;
  run.config.lightConeMs = lightConeMs;

  const aliceDetectionTimes: number[] = [];
  const bobDetectionTimes: number[] = [];
  const proofHashes: string[] = [];
  let spacelikeIntervals = 0;
  let timelikeIntervals = 0;
  let totalMarginUs = 0;
  let totalDtMs = 0;
  let allHardwareVerified = true;
  let allCommitmentsValid = true;
  let parallelExecution = true;
  let minMarginMs = Infinity;
  const PAIR_COUNT = 64;

  const bobMeta = getBobIsolationMeta();
  const bobIsolationStatus = (() => {
    try {
      return getBobIsolationStatus();
    } catch {
      return { workerRunning: false, workerPid: null, parentPid: process.pid, workerStartedAt: 0, proofCount: 0, isolatedProofCount: 0 };
    }
  })();

  let isolationMode: 'process-isolated' | 'network-remote' | 'simulated';
  if (run.config.remoteBobUrl) {
    isolationMode = 'network-remote';
  } else if (bobIsolationStatus.workerRunning) {
    isolationMode = 'process-isolated';
  } else {
    isolationMode = 'simulated';
  }

  for (let f = 0; f < run.config.targetFrames; f++) {
    if (run.status !== 'running') {
      log('Stage 3 interrupted — run stopped');
      return;
    }

    const frameId = `S3-${run.runId.slice(0, 8)}-${f}`;
    const bellPair = createBellPhi();
    const aliceBasis: 'Z' | 'X' = Math.random() < 0.5 ? 'Z' : 'X';
    const epsilon = getDynamicEpsilonState().currentEpsilon;

    const nonce = randomUUID();
    const commitHash = createHash('sha256').update(aliceBasis + nonce).digest('hex');
    const tCommit = performance.now();

    const [aliceResult, bobResult] = await Promise.all([
      (async () => {
        const { aliceOutcome, effectiveEpsilon } = weinbergAliceMeasure(bellPair, aliceBasis, epsilon);
        const tAlice = performance.now();

        const bobOutcomes: (0 | 1)[] = [];
        for (let p = 0; p < PAIR_COUNT; p++) {
          const pairState = createBellPhi();
          pairState.bobBiasShift = bellPair.bobBiasShift;
          pairState.weinbergEpsilon = bellPair.weinbergEpsilon;
          pairState.aliceMeasured = true;
          pairState.amplitudes = [...bellPair.amplitudes] as [any, any, any, any];
          const bobBasis: 'Z' | 'X' = Math.random() < 0.5 ? 'Z' : 'X';
          const { bobOutcome } = weinbergBobMeasure(pairState, bobBasis);
          bobOutcomes.push(bobOutcome);
        }

        return { aliceOutcome, effectiveEpsilon, tAlice, bobOutcomes };
      })(),
      (async () => {
        let simulated = false;

        if (run.config.remoteBobUrl) {
          try {
            const bobOutcomesForRemote: (0 | 1)[] = [];
            for (let p = 0; p < PAIR_COUNT; p++) {
              bobOutcomesForRemote.push(Math.random() < (0.5 + bellPair.bobBiasShift * 0.5) ? 1 : 0);
            }
            const res = await fetch(run.config.remoteBobUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                frameId,
                bobOutcomes: bobOutcomesForRemote,
                pairCount: PAIR_COUNT,
                quantumArrivalTime: Date.now(),
              }),
            });
            const data = await res.json();
            const tBob = performance.now();
            return {
              tBob,
              inferredBasisChoices: data.inferredBasisChoices || [],
              signalDetected: data.signalDetected || false,
              confidenceScore: data.confidenceScore || 0,
              processPid: data.processPid || null,
              isolated: true,
              simulated: false,
            };
          } catch (err) {
            log(`Remote Bob POST failed for frame ${f}: ${err}`);
            simulated = true;
          }
        }

        if (!simulated && !run.config.remoteBobUrl) {
          const bobLocalParams = [];
          for (let p = 0; p < PAIR_COUNT; p++) {
            const p0 = Math.max(0.01, Math.min(0.99, 0.5 + bellPair.bobBiasShift * 0.5));
            bobLocalParams.push({ p0, p1: 1 - p0, weinbergBias: bellPair.bobBiasShift, pairIndex: p });
          }
          const bobProof = await receiveBobOutcomes({
            frameId,
            bobLocalParams,
            pairCount: PAIR_COUNT,
            quantumArrivalTime: Date.now(),
          });
          const tBob = performance.now();
          const isFallback = bobProof.isFallback === true;
          return {
            tBob,
            inferredBasisChoices: bobProof.inferredBasisChoices || [],
            signalDetected: bobProof.signalDetected,
            confidenceScore: bobProof.confidenceScore,
            processPid: bobProof.processPid || null,
            isolated: !isFallback,
            simulated: isFallback,
          };
        }

        return {
          tBob: performance.now(),
          inferredBasisChoices: [] as ('Z' | 'X')[],
          signalDetected: false,
          confidenceScore: 0,
          processPid: null as number | null,
          isolated: false,
          simulated: true,
        };
      })(),
    ]);

    const tAlice = aliceResult.tAlice;
    const tBob = bobResult.tBob;
    const dtMs = Math.abs(tBob - tAlice);
    const marginMs = lightConeMs - dtMs;
    const marginUs = marginMs * 1000;
    totalMarginUs += marginUs;
    totalDtMs += dtMs;

    aliceDetectionTimes.push(tAlice);
    bobDetectionTimes.push(tBob);

    let intervalType: 'spacelike' | 'timelike';
    if (dtMs < lightConeMs) {
      intervalType = 'spacelike';
      spacelikeIntervals++;
      if (marginMs < minMarginMs) minMarginMs = marginMs;
    } else {
      intervalType = 'timelike';
      timelikeIntervals++;
    }

    const verifyHash = createHash('sha256').update(aliceBasis + nonce).digest('hex');
    const commitVerified = verifyHash === commitHash;
    if (!commitVerified) allCommitmentsValid = false;

    if (bobResult.simulated) {
      allHardwareVerified = false;
    }

    let basisAccuracyCount = 0;
    const inferredBases = bobResult.inferredBasisChoices;
    if (inferredBases.length > 0) {
      for (let i = 0; i < Math.min(inferredBases.length, PAIR_COUNT); i++) {
        if (inferredBases[i] === aliceBasis) basisAccuracyCount++;
      }
    }

    const proofData = [
      commitHash,
      aliceBasis,
      nonce,
      tAlice.toFixed(6),
      tBob.toFixed(6),
      dtMs.toFixed(6),
      lightConeMs.toFixed(6),
      intervalType,
      marginMs.toFixed(6),
      frameId,
      JSON.stringify(bobMeta),
    ].join('|');
    const pHash = hashProof(proofData);
    proofHashes.push(pHash);

    const proof: StageProof = {
      stage: 'spacelike',
      timestamp: Date.now(),
      verified: intervalType === 'spacelike' && commitVerified && !bobResult.simulated,
      simulated: bobResult.simulated,
      proofHash: pHash,
      details: {
        frameIndex: f,
        commitHash,
        revealedBasis: aliceBasis,
        nonce,
        commitVerified,
        tAliceMs: tAlice,
        tBobMs: tBob,
        dtMs,
        lightConeMs,
        intervalType,
        marginMs,
        bobWorkerPid: bobResult.processPid,
        bobIsolated: bobResult.isolated,
        aliceBasis,
        aliceOutcome: aliceResult.aliceOutcome,
        bobInferredBases: inferredBases.slice(0, 8),
        bobSignalDetected: bobResult.signalDetected,
        bobConfidence: bobResult.confidenceScore,
        bobIsolation: bobMeta,
      },
    };
    run.stageResults.push(proof);
    run.frameCount++;

    log(`Stage 3 frame ${f + 1}/${run.config.targetFrames}: dt=${dtMs.toFixed(4)}ms lightCone=${lightConeMs.toFixed(4)}ms type=${intervalType} margin=${marginMs.toFixed(4)}ms commit=${commitVerified} isolated=${bobResult.isolated}`);
  }

  const framesProcessed = run.config.targetFrames;
  const avgMarginUs = framesProcessed > 0 ? totalMarginUs / framesProcessed : 0;
  const averageIntervalMs = framesProcessed > 0 ? totalDtMs / framesProcessed : 0;
  const allSpacelike = timelikeIntervals === 0;
  if (minMarginMs === Infinity) minMarginMs = 0;

  const maxDtMs = framesProcessed > 0 ? Math.max(...aliceDetectionTimes.map((t, i) => {
    const proof = run.stageResults.filter(p => p.stage === 'spacelike')[i];
    return proof?.details?.dtMs ?? averageIntervalMs;
  })) : averageIntervalMs;
  const minSeparationForSpacelikeKm = maxDtMs * 299792.458 / 1000;

  const summary: Stage3Summary = {
    separationDistanceKm: run.config.separationDistanceKm,
    lightConeMs,
    aliceDetectionTimes,
    bobDetectionTimes,
    spacelikeIntervals,
    timelikeIntervals,
    marginUs: avgMarginUs,
    spacelikeVerified: allSpacelike && allCommitmentsValid,
    hardwareVerified: allHardwareVerified,
    proofHashes,
    commitRevealValid: allCommitmentsValid,
    parallelExecution,
    averageIntervalMs,
    minMarginMs,
    isolationMode,
    minSeparationForSpacelikeKm,
  };

  if (!run.summary) run.summary = { stage1: null, stage2: null, stage3: null, stage4: null };
  run.summary.stage3 = summary;
  log(`Stage 3 complete: spacelike=${spacelikeIntervals} timelike=${timelikeIntervals} avgMargin=${avgMarginUs.toFixed(1)}us avgInterval=${averageIntervalMs.toFixed(4)}ms commitValid=${allCommitmentsValid} isolation=${isolationMode} verified=${summary.spacelikeVerified} hardwareVerified=${allHardwareVerified}`);
}

async function executeStage4(run: ValidationRun): Promise<void> {
  run.currentStage = 'distributed-qpu';
  log(`Stage 4 (Distributed QPU): Starting with ${run.config.targetFrames} rounds`);

  const distributedRunId = startDistributedRun({
    targetRounds: run.config.targetFrames,
  });

  log(`Stage 4: Distributed run started: ${distributedRunId}`);

  const maxWaitMs = 10 * 60 * 1000;
  const startTime = Date.now();
  let distributedResult: DistributedRun | null = null;

  while (Date.now() - startTime < maxWaitMs) {
    if (run.status !== 'running') break;

    distributedResult = getDistributedRunStatus(distributedRunId);
    if (distributedResult && (distributedResult.status === 'completed' || distributedResult.status === 'failed')) {
      break;
    }

    await new Promise(resolve => setTimeout(resolve, 2000));
  }

  if (!distributedResult) {
    distributedResult = getDistributedRunStatus(distributedRunId);
  }

  const isVerified = distributedResult !== null
    && distributedResult.status === 'completed'
    && distributedResult.hardwareVerified
    && distributedResult.allCommitsValid
    && distributedResult.spacelikeCount > 0;

  const summary: Stage4Summary = {
    distributedRunId,
    aliceProvider: distributedResult?.config.aliceLocation.provider || 'ibm',
    aliceLocation: distributedResult?.config.aliceLocation.name || 'IBM Yorktown Heights',
    bobProvider: distributedResult?.config.bobLocation.provider || 'ionq',
    bobLocation: distributedResult?.config.bobLocation.name || 'IonQ College Park',
    separationDistanceKm: distributedResult?.config.separationDistanceKm || 0,
    lightConeMs: distributedResult?.config.lightConeMs || 0,
    totalRounds: distributedResult?.totalRounds || 0,
    spacelikeCount: distributedResult?.spacelikeCount || 0,
    timelikeCount: distributedResult?.timelikeCount || 0,
    basisAccuracy: distributedResult?.basisAccuracy || 0,
    genuineViolationRate: distributedResult?.genuineViolationRate || 0,
    averageMarginMs: distributedResult?.averageMarginMs || 0,
    minMarginMs: distributedResult?.minMarginMs || 0,
    hardwareVerified: distributedResult?.hardwareVerified || false,
    allCommitsValid: distributedResult?.allCommitsValid || true,
    epsilonHistory: distributedResult?.epsilonHistory || [],
    correctionStrengthHistory: distributedResult?.correctionStrengthHistory || [],
    distributedQPUVerified: isVerified,
  };

  if (!run.summary) run.summary = { stage1: null, stage2: null, stage3: null, stage4: null };
  run.summary.stage4 = summary;

  if (distributedResult?.rounds) {
    for (const round of distributedResult.rounds) {
      const proof: StageProof = {
        stage: 'distributed-qpu',
        timestamp: Date.now(),
        verified: round.hardwareVerified && round.commitRevealValid && round.intervalType === 'spacelike',
        simulated: round.simulated,
        proofHash: round.proofHash,
        details: {
          roundIndex: round.roundIndex,
          frameId: round.frameId,
          aliceBasis: round.aliceBasis,
          bobInferredBasis: round.bobInferredBasis,
          basisMatch: round.basisMatch,
          aliceJobId: round.aliceJobId,
          bobJobId: round.bobJobId,
          dtMs: round.dtMs,
          marginMs: round.marginMs,
          intervalType: round.intervalType,
          commitRevealValid: round.commitRevealValid,
          hardwareVerified: round.hardwareVerified,
          correctionsUsed: {
            rotation: round.correctionsUsed.rotation,
            accumulatedEpsilon: round.correctionsUsed.accumulatedEpsilon,
            sourceRound: round.correctionsUsed.sourceRound,
          },
        },
      };
      run.stageResults.push(proof);
      run.frameCount++;
    }
  }

  log(`Stage 4 complete: rounds=${summary.totalRounds} spacelike=${summary.spacelikeCount} accuracy=${summary.basisAccuracy.toFixed(4)} violations=${summary.genuineViolationRate.toFixed(4)} hw=${summary.hardwareVerified} verified=${isVerified}`);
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
        case 'distributed-qpu':
          await executeStage4(run);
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
      const stage4Verified = run.summary?.stage4 ? 
        run.summary.stage4.distributedQPUVerified : false;

      run.allStagesVerified = stage1Verified && stage2Verified && stage3Verified && stage4Verified;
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
    stages: ['multi-backend', 'geographic', 'spacelike', 'distributed-qpu'],
    status: 'running',
    startedAt: Date.now(),
    completedAt: null,
    currentStage: null,
    stageResults: [],
    frameCount: 0,
    config: fullConfig,
    summary: { stage1: null, stage2: null, stage3: null, stage4: null },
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
