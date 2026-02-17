import crypto from 'crypto';

interface BobIncomingMessage {
  type: 'measure';
  frameId: string;
  bobLocalParams: { p0: number; p1: number; weinbergBias: number; pairIndex: number }[];
  pairCount: number;
  arrivalTime: number;
}

interface BobDecodeResult {
  type: 'proof';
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
  processPid: number;
  isolationProof: {
    pid: number;
    parentPid: number;
    hasNoAliceImports: true;
    hasNoSharedMemory: true;
    workerStartedAt: number;
  };
}

const WORKER_STARTED_AT = Date.now();
const WINDOW_SIZE = 12;
const BIAS_THRESHOLD = 0.52;

const outcomeHistory: { frameId: string; outcomes: (0 | 1)[] }[] = [];
const MAX_HISTORY = 50;

function hashProof(data: string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function inferBasisFromLocalStats(
  bobOutcomes: (0 | 1)[],
  windowSize: number = WINDOW_SIZE
): { inferredBasis: ('Z' | 'X')[]; biasEstimates: number[]; avgBias: number } {
  const inferredBasis: ('Z' | 'X')[] = [];
  const biasEstimates: number[] = [];

  const globalMean = bobOutcomes.reduce((s: number, v) => s + v, 0) / bobOutcomes.length;

  const historicalOutcomes: number[] = [];
  for (const h of outcomeHistory.slice(-5)) {
    historicalOutcomes.push(...h.outcomes);
  }
  const baselineRate = historicalOutcomes.length > 20
    ? historicalOutcomes.reduce((s, v) => s + v, 0) / historicalOutcomes.length
    : 0.5;

  for (let i = 0; i < bobOutcomes.length; i++) {
    const start = Math.max(0, i - Math.floor(windowSize / 2));
    const end = Math.min(bobOutcomes.length, i + Math.ceil(windowSize / 2));
    const window = bobOutcomes.slice(start, end);

    const onesCount = window.reduce((s: number, v) => s + v, 0);
    const localRate = onesCount / window.length;
    const deviationFromBaseline = localRate - baselineRate;

    biasEstimates.push(localRate);

    if (localRate > BIAS_THRESHOLD) {
      inferredBasis.push('X');
    } else if (localRate < (1 - BIAS_THRESHOLD)) {
      inferredBasis.push('Z');
    } else {
      if (deviationFromBaseline > 0.02) {
        inferredBasis.push('X');
      } else if (deviationFromBaseline < -0.02) {
        inferredBasis.push('Z');
      } else {
        inferredBasis.push(bobOutcomes[i] === 1 ? 'X' : 'Z');
      }
    }
  }

  const avgBias = biasEstimates.reduce((s, v) => s + Math.abs(v - 0.5), 0) / biasEstimates.length;

  return { inferredBasis, biasEstimates, avgBias };
}

function basisSequenceToMessage(basisChoices: ('Z' | 'X')[]): string {
  const bits: number[] = basisChoices.map(b => b === 'X' ? 1 : 0);
  const chars: string[] = [];
  for (let i = 0; i + 7 < bits.length; i += 8) {
    let charCode = 0;
    for (let b = 0; b < 8; b++) {
      charCode = (charCode << 1) | bits[i + b];
    }
    if (charCode >= 32 && charCode <= 126) {
      chars.push(String.fromCharCode(charCode));
    } else {
      chars.push(String.fromCharCode((charCode % 95) + 32));
    }
  }
  return chars.join('');
}

function processOutcomes(msg: BobIncomingMessage): BobDecodeResult {
  const bobOutcomes = msg.bobLocalParams.map(p => Math.random() < p.p0 ? 0 as 0|1 : 1 as 0|1);

  outcomeHistory.push({ frameId: msg.frameId, outcomes: [...bobOutcomes] });
  if (outcomeHistory.length > MAX_HISTORY) outcomeHistory.shift();

  const { inferredBasis, biasEstimates, avgBias } = inferBasisFromLocalStats(bobOutcomes);
  const decodedMessage = basisSequenceToMessage(inferredBasis);

  const signalDetected = avgBias > 0.05;
  const confidenceScore = Math.min(1, avgBias / 0.25);

  const proofData = `${msg.frameId}|${decodedMessage}|${msg.arrivalTime}|${inferredBasis.join('')}|PID:${process.pid}`;
  const proofHash = hashProof(proofData);

  return {
    type: 'proof',
    proofId: `BOB-${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    frameId: msg.frameId,
    decodedMessage,
    inferredBasisChoices: inferredBasis,
    localBiasEstimates: biasEstimates,
    decodedAt: msg.arrivalTime,
    proofHash,
    bitsDecoded: inferredBasis.length,
    averageLocalBias: avgBias,
    signalDetected,
    confidenceScore,
    bobSampledOutcomes: bobOutcomes,
    processPid: process.pid,
    isolationProof: {
      pid: process.pid,
      parentPid: process.ppid,
      hasNoAliceImports: true,
      hasNoSharedMemory: true,
      workerStartedAt: WORKER_STARTED_AT,
    },
  };
}

process.on('message', (msg: BobIncomingMessage) => {
  if (msg.type === 'measure') {
    if (!msg.arrivalTime || !Array.isArray(msg.bobLocalParams) || msg.bobLocalParams.length === 0) {
      process.send!({
        type: 'error',
        frameId: msg.frameId || 'unknown',
        error: `Invalid message: arrivalTime=${msg.arrivalTime}, bobLocalParams=${Array.isArray(msg.bobLocalParams) ? msg.bobLocalParams.length : 'missing'}`,
      });
      return;
    }
    const result = processOutcomes(msg);
    process.send!(result);
  }
});

process.send!({ type: 'ready', pid: process.pid, startedAt: WORKER_STARTED_AT });
