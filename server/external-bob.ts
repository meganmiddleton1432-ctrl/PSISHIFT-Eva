import { fork, ChildProcess } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

interface BobOutcomeBatch {
  frameId: string;
  bobLocalParams: { p0: number; p1: number; weinbergBias: number; pairIndex: number }[];
  pairCount: number;
  quantumArrivalTime: number;
}

interface BobDecodeProof {
  proofId: string;
  frameId: string;
  decodedMessage: string;
  inferredBasisChoices: ('Z' | 'X')[];
  localBiasEstimates: number[];
  decodedAt: number;
  proofHash: string;
  bitsDecoded: number;
  averageLocalBias: number;
  signalDetected: boolean;
  confidenceScore: number;
  bobSampledOutcomes: (0 | 1)[];
  isFallback?: boolean;
  processPid?: number;
  isolationProof?: {
    pid: number;
    parentPid: number;
    hasNoAliceImports: boolean;
    hasNoSharedMemory: boolean;
    workerStartedAt: number;
  };
}

let bobWorker: ChildProcess | null = null;
let bobWorkerPid: number | null = null;
let bobWorkerReady = false;
let workerStartedAt = 0;

const pendingRequests = new Map<string, {
  resolve: (proof: BobDecodeProof) => void;
  reject: (err: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
}>();

const bobDecodeProofs: BobDecodeProof[] = [];

function log(msg: string): void {
  console.log(`[ExternalBob-Bridge] ${msg}`);
}

async function spawnBobWorker(): Promise<void> {
  if (bobWorker) {
    bobWorker.kill();
    bobWorker = null;
  }

  const currentDir = typeof __dirname !== 'undefined' ? __dirname : path.dirname(fileURLToPath(import.meta.url));

  let workerPath: string;
  let execArgv: string[] = [];

  const jsPath = path.join(currentDir, 'bob-worker.js');
  const tsPath = path.join(currentDir, '..', 'server', 'bob-worker.ts');

  const fs = await import('fs');
  if (fs.existsSync(jsPath)) {
    workerPath = jsPath;
  } else {
    workerPath = tsPath;
    execArgv = ['--import', 'tsx'];
  }

  try {
    bobWorker = fork(workerPath, [], {
      stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
      execArgv,
      env: {
        NODE_ENV: process.env.NODE_ENV || 'development',
      },
    });

    bobWorker.on('message', (msg: any) => {
      if (msg.type === 'ready') {
        bobWorkerPid = msg.pid;
        bobWorkerReady = true;
        workerStartedAt = msg.startedAt;
        log(`Bob worker spawned as isolated process PID=${msg.pid} (parent PID=${process.pid})`);
      } else if (msg.type === 'proof') {
        const pending = pendingRequests.get(msg.frameId);
        if (pending) {
          clearTimeout(pending.timeout);
          pendingRequests.delete(msg.frameId);
          pending.resolve(msg as BobDecodeProof);
        }
      } else if (msg.type === 'error') {
        log(`Bob worker validation error: ${msg.error}`);
        const pending = pendingRequests.get(msg.frameId);
        if (pending) {
          clearTimeout(pending.timeout);
          pendingRequests.delete(msg.frameId);
          const fallback = fallbackInProcessDecode({
            frameId: msg.frameId,
            bobLocalParams: [],
            pairCount: 0,
            quantumArrivalTime: Date.now(),
          });
          fallback.signalDetected = false;
          fallback.confidenceScore = 0;
          pending.resolve(fallback);
        }
      }
    });

    bobWorker.on('error', (err) => {
      log(`Bob worker error: ${err.message}`);
      bobWorkerReady = false;
    });

    bobWorker.on('exit', (code) => {
      log(`Bob worker exited with code ${code}. Respawning...`);
      bobWorkerReady = false;
      bobWorker = null;
      setTimeout(spawnBobWorker, 1000);
    });

    if (bobWorker.stderr) {
      bobWorker.stderr.on('data', (data: Buffer) => {
        log(`Bob worker stderr: ${data.toString().trim()}`);
      });
    }
  } catch (err: any) {
    log(`Failed to spawn Bob worker: ${err.message}. Using fallback in-process mode.`);
    bobWorkerReady = false;
  }
}

function sendToBobWorker(batch: BobOutcomeBatch): Promise<BobDecodeProof> {
  return new Promise((resolve, reject) => {
    if (!bobWorker || !bobWorkerReady) {
      log(`ISOLATION VIOLATION PREVENTED: Bob worker not available, marking frame as non-isolated fallback`);
      const fallback = fallbackInProcessDecode(batch);
      fallback.signalDetected = false;
      fallback.confidenceScore = 0;
      resolve(fallback);
      return;
    }

    const timeout = setTimeout(() => {
      pendingRequests.delete(batch.frameId);
      log(`ISOLATION VIOLATION PREVENTED: Timeout on Bob worker for frame ${batch.frameId}, marking as non-isolated fallback`);
      const fallback = fallbackInProcessDecode(batch);
      fallback.signalDetected = false;
      fallback.confidenceScore = 0;
      resolve(fallback);
    }, 5000);

    pendingRequests.set(batch.frameId, { resolve, reject, timeout });

    bobWorker.send({
      type: 'measure',
      frameId: batch.frameId,
      bobLocalParams: batch.bobLocalParams.map(p => ({ p0: p.p0, p1: p.p1 })),
      pairCount: batch.pairCount,
      arrivalTime: batch.quantumArrivalTime,
    });
  });
}

function fallbackInProcessDecode(batch: BobOutcomeBatch): BobDecodeProof {
  log(`FALLBACK: Decoding in-process (Bob worker not available)`);
  const outcomes: (0 | 1)[] = batch.bobLocalParams.map(p => Math.random() < p.p0 ? 0 as 0|1 : 1 as 0|1);
  const inferredBasis: ('Z' | 'X')[] = [];
  const biasEstimates: number[] = [];
  const WINDOW = 12;
  const THRESHOLD = 0.52;

  for (let i = 0; i < outcomes.length; i++) {
    const start = Math.max(0, i - Math.floor(WINDOW / 2));
    const end = Math.min(outcomes.length, i + Math.ceil(WINDOW / 2));
    const window = outcomes.slice(start, end);
    const localRate = window.reduce((s: number, v) => s + v, 0) / window.length;
    biasEstimates.push(localRate);
    if (localRate > THRESHOLD) inferredBasis.push('X');
    else if (localRate < (1 - THRESHOLD)) inferredBasis.push('Z');
    else inferredBasis.push(outcomes[i] === 1 ? 'X' : 'Z');
  }

  const avgBias = biasEstimates.reduce((s, v) => s + Math.abs(v - 0.5), 0) / biasEstimates.length;
  const bits = inferredBasis.map(b => b === 'X' ? 1 : 0);
  const chars: string[] = [];
  for (let i = 0; i + 7 < bits.length; i += 8) {
    let code = 0;
    for (let b = 0; b < 8; b++) code = (code << 1) | bits[i + b];
    chars.push(String.fromCharCode(code >= 32 && code <= 126 ? code : (code % 95) + 32));
  }

  return {
    proofId: `BOB-FALLBACK-${Date.now().toString(36)}`,
    frameId: batch.frameId,
    decodedMessage: chars.join(''),
    inferredBasisChoices: inferredBasis,
    localBiasEstimates: biasEstimates,
    decodedAt: batch.quantumArrivalTime,
    proofHash: 'fallback-no-isolation',
    bitsDecoded: inferredBasis.length,
    averageLocalBias: avgBias,
    signalDetected: avgBias > 0.05,
    confidenceScore: Math.min(1, avgBias / 0.25),
    bobSampledOutcomes: outcomes,
    isFallback: true,
  };
}

export async function receiveBobOutcomes(batch: BobOutcomeBatch): Promise<BobDecodeProof> {
  const proof = await sendToBobWorker(batch);

  bobDecodeProofs.push(proof);
  if (bobDecodeProofs.length > 200) bobDecodeProofs.shift();

  log(`Decoded frame ${batch.frameId}: bias=${proof.averageLocalBias.toFixed(4)} signal=${proof.signalDetected} pid=${proof.processPid ?? 'fallback'}`);

  return proof;
}

export function getBobDecodeProofs(): BobDecodeProof[] {
  return [...bobDecodeProofs];
}

export function getLatestBobProof(): BobDecodeProof | null {
  return bobDecodeProofs.length > 0 ? bobDecodeProofs[bobDecodeProofs.length - 1] : null;
}

export function getBobProofByFrame(frameId: string): BobDecodeProof | null {
  return bobDecodeProofs.find(p => p.frameId === frameId) || null;
}

export function getBobSummary(): {
  totalDecodes: number;
  signalDetectionRate: number;
  averageBias: number;
  averageConfidence: number;
  workerIsolated: boolean;
  workerPid: number | null;
} {
  const detections = bobDecodeProofs.filter(p => p.signalDetected);
  const biases = bobDecodeProofs.map(p => p.averageLocalBias);
  const confs = bobDecodeProofs.map(p => p.confidenceScore);

  return {
    totalDecodes: bobDecodeProofs.length,
    signalDetectionRate: bobDecodeProofs.length > 0 ? detections.length / bobDecodeProofs.length : 0,
    averageBias: biases.length > 0 ? biases.reduce((s, v) => s + v, 0) / biases.length : 0,
    averageConfidence: confs.length > 0 ? confs.reduce((s, v) => s + v, 0) / confs.length : 0,
    workerIsolated: bobWorkerReady,
    workerPid: bobWorkerPid,
  };
}

export function getBobIsolationStatus(): {
  workerRunning: boolean;
  workerPid: number | null;
  parentPid: number;
  workerStartedAt: number;
  proofCount: number;
  isolatedProofCount: number;
} {
  const isolatedProofs = bobDecodeProofs.filter(p => p.isolationProof?.hasNoSharedMemory);
  return {
    workerRunning: bobWorkerReady,
    workerPid: bobWorkerPid,
    parentPid: process.pid,
    workerStartedAt,
    proofCount: bobDecodeProofs.length,
    isolatedProofCount: isolatedProofs.length,
  };
}

spawnBobWorker();
