import crypto from 'crypto';

interface BobOutcomeBatch {
  frameId: string;
  bobOutcomes: (0 | 1)[];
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
}

const WINDOW_SIZE = 12;
const BIAS_THRESHOLD = 0.52;

const bobDecodeProofs: BobDecodeProof[] = [];

function log(msg: string): void {
  console.log(`[ExternalBob] ${msg}`);
}

function hashProof(data: string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function inferBasisFromLocalStats(
  bobOutcomes: (0 | 1)[],
  windowSize: number = WINDOW_SIZE
): { inferredBasis: ('Z' | 'X')[]; biasEstimates: number[]; avgBias: number } {
  const inferredBasis: ('Z' | 'X')[] = [];
  const biasEstimates: number[] = [];

  for (let i = 0; i < bobOutcomes.length; i++) {
    const start = Math.max(0, i - Math.floor(windowSize / 2));
    const end = Math.min(bobOutcomes.length, i + Math.ceil(windowSize / 2));
    const window = bobOutcomes.slice(start, end);

    const onesCount = window.reduce((s: number, v) => s + v, 0);
    const localBias = onesCount / window.length;

    biasEstimates.push(localBias);

    if (localBias > BIAS_THRESHOLD) {
      inferredBasis.push('X');
    } else if (localBias < (1 - BIAS_THRESHOLD)) {
      inferredBasis.push('Z');
    } else {
      inferredBasis.push(bobOutcomes[i] === 1 ? 'X' : 'Z');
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

export function receiveBobOutcomes(batch: BobOutcomeBatch): BobDecodeProof {
  const quantumArrival = batch.quantumArrivalTime;

  const { inferredBasis, biasEstimates, avgBias } = inferBasisFromLocalStats(batch.bobOutcomes);

  const decodedMessage = basisSequenceToMessage(inferredBasis);

  const signalDetected = avgBias > 0.05;
  const confidenceScore = Math.min(1, avgBias / 0.25);

  const proofData = `${batch.frameId}|${decodedMessage}|${quantumArrival}|${inferredBasis.join('')}`;
  const proofHash = hashProof(proofData);

  const proof: BobDecodeProof = {
    proofId: `BOB-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    frameId: batch.frameId,
    decodedMessage,
    inferredBasisChoices: inferredBasis,
    localBiasEstimates: biasEstimates,
    decodedAt: quantumArrival,
    proofHash,
    bitsDecoded: inferredBasis.length,
    averageLocalBias: avgBias,
    signalDetected,
    confidenceScore,
  };

  bobDecodeProofs.push(proof);
  if (bobDecodeProofs.length > 200) bobDecodeProofs.shift();

  log(`Decoded frame ${batch.frameId}: "${decodedMessage.slice(0, 30)}..." bias=${avgBias.toFixed(4)} signal=${signalDetected} confidence=${confidenceScore.toFixed(3)}`);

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
} {
  const detections = bobDecodeProofs.filter(p => p.signalDetected);
  const biases = bobDecodeProofs.map(p => p.averageLocalBias);
  const confs = bobDecodeProofs.map(p => p.confidenceScore);

  return {
    totalDecodes: bobDecodeProofs.length,
    signalDetectionRate: bobDecodeProofs.length > 0 ? detections.length / bobDecodeProofs.length : 0,
    averageBias: biases.length > 0 ? biases.reduce((s, v) => s + v, 0) / biases.length : 0,
    averageConfidence: confs.length > 0 ? confs.reduce((s, v) => s + v, 0) / confs.length : 0,
  };
}
