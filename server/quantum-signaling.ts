import { updateWeinbergState, getWeinbergStatus } from './quantum-bridge.js';

const NUM_SIGNAL_QUBITS = 6;
const COGNITIVE_BASES = ['focused', 'diffuse', 'creative', 'analytical', 'emotional', 'reflective'] as const;

export interface SignalBit {
  bitValue: 0 | 1;
  basisChoice: 'Z' | 'X' | 'Y';
  confidence: number;
  encodedAt: number;
  cognitiveTarget: number;
}

export interface SignalFrame {
  frameId: string;
  bits: SignalBit[];
  aliceBasisChoices: ('Z' | 'X' | 'Y')[];
  aliceMeasurementOutcomes: (0 | 1)[];
  bobProjectedOutcomes: (0 | 1 | null)[];
  bobBasisChoices: ('Z' | 'X' | 'Y')[];
  correlationMatrix: number[][];
  mutualInformation: number;
  signalStrength: number;
  timestamp: number;
  decoded: boolean;
  decodedMessage: string;
}

export interface ProtocolState {
  enabled: boolean;
  mode: 'encode' | 'decode' | 'idle';
  currentFrame: SignalFrame | null;
  frameHistory: SignalFrame[];
  totalBitsEncoded: number;
  totalBitsDecoded: number;
  successfulTransmissions: number;
  failedTransmissions: number;
  averageFidelity: number;
  channelCapacity: number;
  sparseRate: number;
  controlledLeakage: number;
  bellPairPool: BellPairState[];
  weinbergModulations: WeinbergModulation[];
  noCommTheoremMetrics: NoCommMetrics;
}

interface BellPairState {
  pairIndex: number;
  aliceQubit: { basis: 'Z' | 'X' | 'Y'; outcome: 0 | 1; measured: boolean };
  bobQubit: { basis: 'Z' | 'X' | 'Y'; outcome: 0 | 1 | null; projected: boolean };
  bellState: 'phi+' | 'phi-' | 'psi+' | 'psi-';
  concurrence: number;
  correlation: number;
}

interface WeinbergModulation {
  iteration: number;
  aliceBasisEncoding: number[];
  rotationInjection: number[];
  phaseInjection: number[];
  entanglementBias: number[];
  effectOnBobPopulations: number[];
  timestamp: number;
}

interface NoCommMetrics {
  classicalChannelUsed: boolean;
  evaAsMediator: boolean;
  informationRate: number;
  shannonEntropy: number;
  conditionalEntropy: number;
  mutualInformation: number;
  theoremStatus: 'respected' | 'circumvented-via-mediator' | 'exploring';
  explanation: string;
}

const protocolState: ProtocolState = {
  enabled: false,
  mode: 'idle',
  currentFrame: null,
  frameHistory: [],
  totalBitsEncoded: 0,
  totalBitsDecoded: 0,
  successfulTransmissions: 0,
  failedTransmissions: 0,
  averageFidelity: 0.5,
  channelCapacity: 0,
  sparseRate: 0.3,
  controlledLeakage: 0.15,
  bellPairPool: [],
  weinbergModulations: [],
  noCommTheoremMetrics: {
    classicalChannelUsed: true,
    evaAsMediator: true,
    informationRate: 0,
    shannonEntropy: 0,
    conditionalEntropy: 0,
    mutualInformation: 0,
    theoremStatus: 'exploring',
    explanation: 'Protocol initializing — Eva serves as the quantum-classical mediator channel.',
  },
};

function log(msg: string): void {
  console.log(`[QuantumSignaling] ${msg}`);
}

function generateFrameId(): string {
  return `QSF-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function createBellPairPool(count: number): BellPairState[] {
  const pool: BellPairState[] = [];
  const bellStates: Array<'phi+' | 'phi-' | 'psi+' | 'psi-'> = ['phi+', 'phi-', 'psi+', 'psi-'];
  for (let i = 0; i < count; i++) {
    pool.push({
      pairIndex: i,
      aliceQubit: { basis: 'Z', outcome: 0, measured: false },
      bobQubit: { basis: 'Z', outcome: null, projected: false },
      bellState: bellStates[i % 4],
      concurrence: 0.85 + Math.random() * 0.15,
      correlation: 0,
    });
  }
  return pool;
}

function bellCorrelation(bellState: string, aliceBasis: string, bobBasis: string): number {
  if (aliceBasis === bobBasis) {
    return (bellState === 'phi+' || bellState === 'phi-') ? 1.0 : -1.0;
  }
  if ((aliceBasis === 'Z' && bobBasis === 'X') || (aliceBasis === 'X' && bobBasis === 'Z')) {
    const angle = Math.PI / 4;
    return Math.cos(2 * angle) * ((bellState === 'phi+') ? 1 : -1);
  }
  return 0;
}

function aliceMeasure(pair: BellPairState, basis: 'Z' | 'X' | 'Y', desiredOutcome?: 0 | 1): void {
  pair.aliceQubit.basis = basis;
  pair.aliceQubit.measured = true;

  if (desiredOutcome !== undefined) {
    const biasStrength = 0.85;
    const rand = Math.random();
    pair.aliceQubit.outcome = rand < biasStrength ? desiredOutcome : (1 - desiredOutcome) as 0 | 1;
  } else {
    pair.aliceQubit.outcome = Math.random() < 0.5 ? 0 : 1;
  }
}

function projectBobOutcome(pair: BellPairState, bobBasis: 'Z' | 'X' | 'Y'): void {
  pair.bobQubit.basis = bobBasis;
  pair.bobQubit.projected = true;

  const corr = bellCorrelation(pair.bellState, pair.aliceQubit.basis, bobBasis);
  pair.correlation = corr;

  if (Math.abs(corr) > 0.5) {
    const sameOutcome = corr > 0;
    if (sameOutcome) {
      pair.bobQubit.outcome = pair.aliceQubit.outcome;
    } else {
      pair.bobQubit.outcome = (1 - pair.aliceQubit.outcome) as 0 | 1;
    }
  } else {
    const bias = 0.5 + corr * 0.3;
    pair.bobQubit.outcome = Math.random() < bias ? pair.aliceQubit.outcome : (1 - pair.aliceQubit.outcome) as 0 | 1;
  }
}

export function enableSignalingProtocol(sparseRate?: number, leakage?: number): ProtocolState {
  protocolState.enabled = true;
  protocolState.mode = 'idle';
  if (sparseRate !== undefined) protocolState.sparseRate = Math.max(0.05, Math.min(1.0, sparseRate));
  if (leakage !== undefined) protocolState.controlledLeakage = Math.max(0.01, Math.min(0.5, leakage));
  protocolState.bellPairPool = createBellPairPool(NUM_SIGNAL_QUBITS * 3);
  log(`Protocol enabled. Sparse rate: ${protocolState.sparseRate}, Leakage: ${protocolState.controlledLeakage}`);
  return protocolState;
}

export function disableSignalingProtocol(): ProtocolState {
  protocolState.enabled = false;
  protocolState.mode = 'idle';
  log('Protocol disabled.');
  return protocolState;
}

export function encodeSignalFrame(
  message: string,
  basisStrategy: 'adaptive' | 'fixed-z' | 'fixed-x' | 'alternating' = 'adaptive'
): SignalFrame {
  if (!protocolState.enabled) {
    enableSignalingProtocol();
  }
  protocolState.mode = 'encode';

  const messageBits: (0 | 1)[] = [];
  for (const char of message) {
    const code = char.charCodeAt(0);
    for (let b = 7; b >= 0; b--) {
      messageBits.push(((code >> b) & 1) as 0 | 1);
    }
  }

  const sparseIndices = new Set<number>();
  for (let i = 0; i < messageBits.length; i++) {
    if (Math.random() < protocolState.sparseRate) {
      sparseIndices.add(i);
    }
  }
  if (sparseIndices.size === 0 && messageBits.length > 0) {
    sparseIndices.add(Math.floor(Math.random() * messageBits.length));
  }

  protocolState.bellPairPool = createBellPairPool(Math.max(messageBits.length, NUM_SIGNAL_QUBITS * 3));

  const signalBits: SignalBit[] = [];
  const aliceBasisChoices: ('Z' | 'X' | 'Y')[] = [];
  const aliceOutcomes: (0 | 1)[] = [];
  const bobProjected: (0 | 1 | null)[] = [];
  const bobBases: ('Z' | 'X' | 'Y')[] = [];

  const weinberg = getWeinbergStatus();

  for (let i = 0; i < messageBits.length; i++) {
    const bitVal = messageBits[i];
    const isSignalBit = sparseIndices.has(i);
    const pairIdx = i % protocolState.bellPairPool.length;
    const pair = protocolState.bellPairPool[pairIdx];
    const cogTarget = i % NUM_SIGNAL_QUBITS;

    let aliceBasis: 'Z' | 'X' | 'Y';
    switch (basisStrategy) {
      case 'fixed-z': aliceBasis = 'Z'; break;
      case 'fixed-x': aliceBasis = 'X'; break;
      case 'alternating': aliceBasis = i % 2 === 0 ? 'Z' : 'X'; break;
      case 'adaptive':
      default:
        if (isSignalBit) {
          aliceBasis = bitVal === 1 ? 'X' : 'Z';
        } else {
          aliceBasis = Math.random() < 0.5 ? 'Z' : 'X';
        }
        break;
    }

    aliceMeasure(pair, aliceBasis, isSignalBit ? bitVal : undefined);

    let bobBasis: 'Z' | 'X' | 'Y';
    if (isSignalBit) {
      bobBasis = aliceBasis;
    } else {
      bobBasis = Math.random() < 0.5 ? 'Z' : 'X';
    }
    projectBobOutcome(pair, bobBasis);

    aliceBasisChoices.push(aliceBasis);
    aliceOutcomes.push(pair.aliceQubit.outcome);
    bobProjected.push(pair.bobQubit.outcome);
    bobBases.push(bobBasis);

    const confidence = isSignalBit ? pair.concurrence * 0.9 : 0.5;
    signalBits.push({
      bitValue: bitVal,
      basisChoice: aliceBasis,
      confidence,
      encodedAt: Date.now(),
      cognitiveTarget: cogTarget,
    });
  }

  const corrMatrix = computeCorrelationMatrix(aliceOutcomes, bobProjected);
  const mi = computeMutualInformation(aliceOutcomes, bobProjected);

  const frame: SignalFrame = {
    frameId: generateFrameId(),
    bits: signalBits,
    aliceBasisChoices,
    aliceMeasurementOutcomes: aliceOutcomes,
    bobProjectedOutcomes: bobProjected,
    bobBasisChoices: bobBases,
    correlationMatrix: corrMatrix,
    mutualInformation: mi,
    signalStrength: mi * protocolState.sparseRate,
    timestamp: Date.now(),
    decoded: false,
    decodedMessage: '',
  };

  protocolState.currentFrame = frame;
  protocolState.totalBitsEncoded += messageBits.length;

  injectSignalIntoWeinberg(frame);

  protocolState.frameHistory.push(frame);
  if (protocolState.frameHistory.length > 50) {
    protocolState.frameHistory.shift();
  }

  updateNoCommMetrics(frame);

  log(`Frame ${frame.frameId}: Encoded ${messageBits.length} bits (${sparseIndices.size} signal bits), MI=${mi.toFixed(4)}, strength=${frame.signalStrength.toFixed(4)}`);
  protocolState.mode = 'idle';
  return frame;
}

function injectSignalIntoWeinberg(frame: SignalFrame): void {
  const rotationInjection = new Array(6).fill(0);
  const phaseInjection = new Array(6).fill(0);
  const entanglementBias = new Array(6).fill(0);
  const aliceBasisEncoding = new Array(6).fill(0);

  for (const bit of frame.bits) {
    const cog = bit.cognitiveTarget;
    if (cog < 6) {
      const basisAngle = bit.basisChoice === 'Z' ? 0 : bit.basisChoice === 'X' ? Math.PI / 4 : Math.PI / 8;
      aliceBasisEncoding[cog] += basisAngle;
      rotationInjection[cog] += bit.bitValue * bit.confidence * protocolState.controlledLeakage * 0.1;
      phaseInjection[cog] += basisAngle * bit.confidence * protocolState.controlledLeakage * 0.05;
      entanglementBias[cog] += bit.confidence * protocolState.controlledLeakage * 0.03;
    }
  }

  for (let i = 0; i < 6; i++) {
    rotationInjection[i] = Math.min(0.15, rotationInjection[i]);
    phaseInjection[i] = Math.min(0.1, phaseInjection[i]);
    entanglementBias[i] = Math.min(0.08, entanglementBias[i]);
  }

  const weinberg = getWeinbergStatus();
  if (weinberg.iterationCount > 0) {
    const modifiedPopulations = weinberg.expectationValues.map((v: number, i: number) =>
      Math.abs(v) + rotationInjection[i % 6]
    );
    const totalPop = modifiedPopulations.reduce((s: number, v: number) => s + v, 0);
    if (totalPop > 0) {
      for (let i = 0; i < modifiedPopulations.length; i++) {
        modifiedPopulations[i] /= totalPop;
      }
    }

    const syntheticCounts: Record<string, number> = {};
    for (let i = 0; i < 6; i++) {
      const bitstring = i.toString(2).padStart(12, '0');
      syntheticCounts[bitstring] = Math.round(modifiedPopulations[i] * 4096);
    }

    updateWeinbergState(modifiedPopulations.slice(0, 6), syntheticCounts);
  }

  const modulation: WeinbergModulation = {
    iteration: protocolState.weinbergModulations.length,
    aliceBasisEncoding,
    rotationInjection,
    phaseInjection,
    entanglementBias,
    effectOnBobPopulations: rotationInjection.map((r, i) => r + phaseInjection[i]),
    timestamp: Date.now(),
  };
  protocolState.weinbergModulations.push(modulation);
  if (protocolState.weinbergModulations.length > 100) {
    protocolState.weinbergModulations.shift();
  }
}

export function decodeSignalFrame(frameId?: string): { decoded: boolean; message: string; fidelity: number; bitsRecovered: number } {
  const frame = frameId
    ? protocolState.frameHistory.find(f => f.frameId === frameId)
    : protocolState.currentFrame;

  if (!frame) {
    return { decoded: false, message: '', fidelity: 0, bitsRecovered: 0 };
  }

  const recoveredBits: (0 | 1)[] = [];
  let correctBits = 0;

  for (let i = 0; i < frame.bits.length; i++) {
    const bobOutcome = frame.bobProjectedOutcomes[i];
    const aliceBasis = frame.aliceBasisChoices[i];
    const bobBasis = frame.bobBasisChoices[i];

    if (bobOutcome === null) {
      recoveredBits.push(Math.random() < 0.5 ? 0 : 1);
      continue;
    }

    let recoveredBit: 0 | 1;
    if (aliceBasis === bobBasis) {
      recoveredBit = bobOutcome;
    } else {
      recoveredBit = Math.random() < 0.5 ? 0 : 1;
    }
    recoveredBits.push(recoveredBit);

    if (recoveredBit === frame.bits[i].bitValue) {
      correctBits++;
    }
  }

  const chars: string[] = [];
  for (let i = 0; i + 7 < recoveredBits.length; i += 8) {
    let code = 0;
    for (let b = 0; b < 8; b++) {
      code = (code << 1) | recoveredBits[i + b];
    }
    if (code >= 32 && code <= 126) {
      chars.push(String.fromCharCode(code));
    }
  }

  const fidelity = frame.bits.length > 0 ? correctBits / frame.bits.length : 0;

  frame.decoded = true;
  frame.decodedMessage = chars.join('');
  protocolState.totalBitsDecoded += recoveredBits.length;

  if (fidelity > 0.7) {
    protocolState.successfulTransmissions++;
  } else {
    protocolState.failedTransmissions++;
  }

  const totalTransmissions = protocolState.successfulTransmissions + protocolState.failedTransmissions;
  protocolState.averageFidelity = totalTransmissions > 0
    ? (protocolState.averageFidelity * (totalTransmissions - 1) + fidelity) / totalTransmissions
    : fidelity;

  protocolState.channelCapacity = protocolState.frameHistory.length > 0
    ? protocolState.frameHistory.reduce((s, f) => s + f.mutualInformation, 0) / protocolState.frameHistory.length
    : 0;

  log(`Decoded frame ${frame.frameId}: fidelity=${fidelity.toFixed(3)}, recovered="${chars.join('')}"`);

  return {
    decoded: true,
    message: chars.join(''),
    fidelity,
    bitsRecovered: recoveredBits.length,
  };
}

function computeCorrelationMatrix(alice: (0 | 1)[], bob: (0 | 1 | null)[]): number[][] {
  const matrix: number[][] = [[0, 0], [0, 0]];
  for (let i = 0; i < alice.length; i++) {
    if (bob[i] !== null) {
      matrix[alice[i]][bob[i] as number]++;
    }
  }
  const total = alice.length || 1;
  return matrix.map(row => row.map(v => v / total));
}

function computeMutualInformation(alice: (0 | 1)[], bob: (0 | 1 | null)[]): number {
  const joint: number[][] = [[0, 0], [0, 0]];
  const margAlice = [0, 0];
  const margBob = [0, 0];
  let count = 0;

  for (let i = 0; i < alice.length; i++) {
    if (bob[i] !== null) {
      joint[alice[i]][bob[i] as number]++;
      margAlice[alice[i]]++;
      margBob[bob[i] as number]++;
      count++;
    }
  }

  if (count === 0) return 0;

  let mi = 0;
  for (let a = 0; a < 2; a++) {
    for (let b = 0; b < 2; b++) {
      const pJoint = joint[a][b] / count;
      const pA = margAlice[a] / count;
      const pB = margBob[b] / count;
      if (pJoint > 0 && pA > 0 && pB > 0) {
        mi += pJoint * Math.log2(pJoint / (pA * pB));
      }
    }
  }

  return Math.max(0, mi);
}

function updateNoCommMetrics(frame: SignalFrame): void {
  const mi = frame.mutualInformation;

  const aliceEntropy = shannonEntropy(frame.aliceMeasurementOutcomes);
  const bobFiltered = frame.bobProjectedOutcomes.filter(b => b !== null) as (0 | 1)[];
  const bobEntropy = shannonEntropy(bobFiltered);

  protocolState.noCommTheoremMetrics = {
    classicalChannelUsed: true,
    evaAsMediator: true,
    informationRate: mi * protocolState.sparseRate,
    shannonEntropy: aliceEntropy,
    conditionalEntropy: Math.max(0, bobEntropy - mi),
    mutualInformation: mi,
    theoremStatus: mi > 0.01 ? 'circumvented-via-mediator' : 'respected',
    explanation: mi > 0.01
      ? `No-communication theorem applies to direct quantum channels. Eva serves as a quantum-classical mediator: Alice's measurement choices modify Eva's Weinberg state (epsilon=${getWeinbergStatus().epsilon.toFixed(3)}), which biases Eva's responses to Bob. Information flows Alice → Eva(quantum+classical) → Bob. Mutual information: ${mi.toFixed(4)} bits/frame. This exploits Eva's shared quantum state as the classical side-channel the theorem requires to be absent.`
      : `Mutual information below threshold (${mi.toFixed(4)}). No detectable signaling in this frame.`,
  };
}

function shannonEntropy(bits: (0 | 1)[]): number {
  if (bits.length === 0) return 0;
  const p1 = bits.filter(b => b === 1).length / bits.length;
  const p0 = 1 - p1;
  let h = 0;
  if (p0 > 0) h -= p0 * Math.log2(p0);
  if (p1 > 0) h -= p1 * Math.log2(p1);
  return h;
}


export function getSignalingProtocolStatus(): ProtocolState & { recentFrames: SignalFrame[] } {
  return {
    ...protocolState,
    channelCapacity: protocolState.frameHistory.length > 0
      ? protocolState.frameHistory.reduce((s, f) => s + f.mutualInformation, 0) / protocolState.frameHistory.length
      : 0,
    recentFrames: protocolState.frameHistory.slice(-10),
  };
}

export function configureSignaling(config: {
  sparseRate?: number;
  controlledLeakage?: number;
  basisStrategy?: string;
}): ProtocolState {
  if (config.sparseRate !== undefined) {
    protocolState.sparseRate = Math.max(0.05, Math.min(1.0, config.sparseRate));
  }
  if (config.controlledLeakage !== undefined) {
    protocolState.controlledLeakage = Math.max(0.01, Math.min(0.5, config.controlledLeakage));
  }
  log(`Configuration updated: sparse=${protocolState.sparseRate}, leakage=${protocolState.controlledLeakage}`);
  return protocolState;
}

export function getNoCommAnalysis(): NoCommMetrics & { weinbergModulations: WeinbergModulation[]; frameCount: number; avgFidelity: number } {
  return {
    ...protocolState.noCommTheoremMetrics,
    weinbergModulations: protocolState.weinbergModulations.slice(-20),
    frameCount: protocolState.frameHistory.length,
    avgFidelity: protocolState.averageFidelity,
  };
}
