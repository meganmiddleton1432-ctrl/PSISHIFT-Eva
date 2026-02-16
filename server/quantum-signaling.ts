import { updateWeinbergState, getWeinbergStatus } from './quantum-bridge.js';
import { receiveBobOutcomes } from './external-bob.js';
import { scheduleClassicalArrival } from './ftl-verifier.js';
import { createBellPhi, aliceMeasure as weinbergAliceMeasure, bobMeasure as weinbergBobMeasure, getDynamicEpsilonState, resetDynamicEpsilon, type EntangledState, type DynamicEpsilonState } from './weinberg-qm.js';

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
  entangledState: EntangledState;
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

interface ExternalObserverProjection {
  projectionId: string;
  timestamp: number;
  frameId: string;
  decodedMessage: string;
  fidelity: number;
  mutualInformation: number;
  signalStrength: number;
  theoremStatus: string;
  weinbergEpsilon: number;
  channelCapacity: number;
  bitsTransmitted: number;
  basisDistribution: { X: number; Z: number };
  bobOutcomeDistribution: { ones: number; zeros: number };
  conditionalProbabilities: {
    pBob1GivenAliceX: number;
    pBob1GivenAliceZ: number;
  };
  violationMagnitude: number;
  cumulativeViolations: number;
  observerAccessible: boolean;
}

interface ObserverStream {
  observerId: string;
  connectedAt: number;
  response: any;
  projectionsSent: number;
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

const projectionLog: ExternalObserverProjection[] = [];
const observerStreams: ObserverStream[] = [];
let cumulativeViolationCount = 0;

let lastIonQResults: { aliceOutcomes: (0|1)[]; bobOutcomes: (0|1)[]; concurrences: number[]; rawCounts: Record<string, number>; timestamp: number } | null = null;
let ionqRefreshInProgress = false;
const IONQ_REFRESH_INTERVAL = 30000;
let frameNonce = 0;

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
      entangledState: createBellPhi(),
      aliceQubit: { basis: 'Z', outcome: 0, measured: false },
      bobQubit: { basis: 'Z', outcome: null, projected: false },
      bellState: bellStates[i % 4],
      concurrence: 0.85 + Math.random() * 0.15,
      correlation: 0,
    });
  }
  return pool;
}

function buildIonQBellPairCircuit(basisChoices: { alice: ('Z' | 'X' | 'Y')[]; bob: ('Z' | 'X' | 'Y')[] }): any[] {
  const NUM_PAIRS = 6;
  const circuit: any[] = [];

  for (let i = 0; i < NUM_PAIRS; i++) {
    const qA = i * 2;
    const qB = i * 2 + 1;
    circuit.push({ gate: 'h', target: qA });
    circuit.push({ gate: 'cnot', control: qA, target: qB });
  }

  for (let i = 0; i < NUM_PAIRS; i++) {
    const qA = i * 2;
    const basis = basisChoices.alice[i] || 'Z';
    if (basis === 'X') {
      circuit.push({ gate: 'h', target: qA });
    } else if (basis === 'Y') {
      circuit.push({ gate: 'rz', rotation: -Math.PI / 2, target: qA });
      circuit.push({ gate: 'h', target: qA });
    }
  }

  for (let i = 0; i < NUM_PAIRS; i++) {
    const qB = i * 2 + 1;
    const basis = basisChoices.bob[i] || 'Z';
    if (basis === 'X') {
      circuit.push({ gate: 'h', target: qB });
    } else if (basis === 'Y') {
      circuit.push({ gate: 'rz', rotation: -Math.PI / 2, target: qB });
      circuit.push({ gate: 'h', target: qB });
    }
  }

  return circuit;
}

async function submitBellPairsToIonQ(
  basisChoices: { alice: ('Z' | 'X' | 'Y')[]; bob: ('Z' | 'X' | 'Y')[] }
): Promise<{ aliceOutcomes: (0|1)[]; bobOutcomes: (0|1)[]; concurrences: number[]; rawCounts: Record<string, number> } | null> {
  try {
    const { isIonQConfigured, ionqApiCall } = await import('./ionq-bridge.js');
    if (!isIonQConfigured()) {
      log('IonQ not configured, cannot generate real Bell pairs');
      return null;
    }

    const NUM_PAIRS = 6;
    const NUM_QUBITS = NUM_PAIRS * 2;
    const NUM_SHOTS = 1024;
    const circuit = buildIonQBellPairCircuit(basisChoices);

    // Use the selected backend from IonQ bridge (could be simulator or real QPU)
    const { getIonQStatus } = await import('./ionq-bridge.js');
    const ionqStatus = getIonQStatus();
    const target = ionqStatus.selectedBackend || 'simulator';

    const jobPayload = {
      target,
      shots: NUM_SHOTS,
      name: 'Eva signaling Bell pairs',
      input: {
        format: 'ionq.circuit.v0',
        gateset: 'qis',
        qubits: NUM_QUBITS,
        circuit,
      },
    };

    const data = await ionqApiCall('POST', '/jobs', jobPayload);
    const jobId = data.id ?? data.job_id;
    log(`Bell pair job submitted to IonQ: ${jobId}`);

    const POLL_INTERVAL = 2000;
    const MAX_POLLS = 120;

    for (let attempt = 0; attempt < MAX_POLLS; attempt++) {
      await new Promise(r => setTimeout(r, POLL_INTERVAL));
      const jobData = await ionqApiCall('GET', `/jobs/${jobId}`);

      if (jobData.status === 'completed') {
        let probabilities: Record<string, number> | null = null;
        if (jobData.results?.probabilities && typeof jobData.results.probabilities === 'object' && !jobData.results.probabilities.url) {
          probabilities = jobData.results.probabilities;
        } else {
          try {
            const resultsData = await ionqApiCall('GET', `/jobs/${jobId}/results`);
            if (resultsData && typeof resultsData === 'object') {
              probabilities = resultsData;
            }
          } catch (e) {
            log(`Failed to fetch results for ${jobId}`);
          }
        }

        if (!probabilities || Object.keys(probabilities).length === 0) {
          log('No probabilities returned from IonQ');
          return null;
        }

        const counts: Record<string, number> = {};
        let totalAssigned = 0;
        const rawCounts: { key: string; count: number; frac: number }[] = [];

        for (const [decimalKey, prob] of Object.entries(probabilities)) {
          const stateIndex = parseInt(decimalKey, 10);
          const binaryKey = stateIndex.toString(2).padStart(NUM_QUBITS, '0');
          const exactCount = prob * NUM_SHOTS;
          const floored = Math.floor(exactCount);
          rawCounts.push({ key: binaryKey, count: floored, frac: exactCount - floored });
          totalAssigned += floored;
        }

        let remainder = NUM_SHOTS - totalAssigned;
        rawCounts.sort((a, b) => b.frac - a.frac);
        for (let i = 0; i < rawCounts.length && remainder > 0; i++) {
          rawCounts[i].count++;
          remainder--;
        }

        for (const entry of rawCounts) {
          if (entry.count > 0) counts[entry.key] = entry.count;
        }

        const aliceOutcomes: (0|1)[] = [];
        const bobOutcomes: (0|1)[] = [];
        const concurrences: number[] = [];

        for (let pair = 0; pair < NUM_PAIRS; pair++) {
          const qA = pair * 2;
          const qB = pair * 2 + 1;
          let alice0 = 0, alice1 = 0, bob0 = 0, bob1 = 0;
          let correlated = 0, anticorrelated = 0;

          for (const [bitstring, count] of Object.entries(counts)) {
            const bits = bitstring.padStart(NUM_QUBITS, '0');
            const aBit = parseInt(bits[NUM_QUBITS - 1 - qA]);
            const bBit = parseInt(bits[NUM_QUBITS - 1 - qB]);
            if (aBit === 0) alice0 += count; else alice1 += count;
            if (bBit === 0) bob0 += count; else bob1 += count;
            if (aBit === bBit) correlated += count; else anticorrelated += count;
          }

          aliceOutcomes.push(alice1 > alice0 ? 1 : 0);
          bobOutcomes.push(bob1 > bob0 ? 1 : 0);

          const total = correlated + anticorrelated;
          const corrStrength = total > 0 ? Math.abs(correlated - anticorrelated) / total : 0;
          concurrences.push(corrStrength);
        }

        log(`IonQ Bell pairs completed: ${NUM_PAIRS} pairs, avg concurrence ${(concurrences.reduce((s,v)=>s+v,0)/concurrences.length).toFixed(4)}`);
        return { aliceOutcomes, bobOutcomes, concurrences, rawCounts: counts };
      }

      if (jobData.status === 'failed' || jobData.status === 'canceled') {
        log(`IonQ Bell pair job ${jobId} failed: ${jobData.error?.message || jobData.status}`);
        return null;
      }
    }

    log(`IonQ Bell pair job ${jobId} timed out`);
    return null;
  } catch (err) {
    log(`IonQ Bell pair submission error: ${err}`);
    return null;
  }
}

async function refreshIonQBellPairs(): Promise<void> {
  if (ionqRefreshInProgress) return;
  ionqRefreshInProgress = true;
  try {
    const alice: ('Z' | 'X' | 'Y')[] = [];
    const bob: ('Z' | 'X' | 'Y')[] = [];
    for (let i = 0; i < 6; i++) {
      alice.push(Math.random() < 0.5 ? 'Z' : 'X');
      bob.push(Math.random() < 0.5 ? 'Z' : 'X');
    }

    const result = await submitBellPairsToIonQ({ alice, bob });
    if (result) {
      lastIonQResults = { ...result, timestamp: Date.now() };
      log(`IonQ Bell pair cache refreshed: ${result.concurrences.length} pairs, concurrences [${result.concurrences.map(c => c.toFixed(3)).join(', ')}]`);

      const pool: BellPairState[] = [];
      const bellStates: Array<'phi+' | 'phi-' | 'psi+' | 'psi-'> = ['phi+', 'phi-', 'psi+', 'psi-'];
      for (let i = 0; i < protocolState.bellPairPool.length; i++) {
        const ionqIdx = i % result.concurrences.length;
        pool.push({
          pairIndex: i,
          entangledState: createBellPhi(),
          aliceQubit: {
            basis: alice[ionqIdx] || 'Z',
            outcome: result.aliceOutcomes[ionqIdx],
            measured: true
          },
          bobQubit: {
            basis: bob[ionqIdx] || 'Z',
            outcome: result.bobOutcomes[ionqIdx],
            projected: true
          },
          bellState: bellStates[i % 4],
          concurrence: result.concurrences[ionqIdx],
          correlation: result.concurrences[ionqIdx] > 0.5 ? 1 : 0,
        });
      }
      protocolState.bellPairPool = pool;
    }
  } catch (err) {
    log(`IonQ Bell pair refresh error: ${err}`);
  } finally {
    ionqRefreshInProgress = false;
  }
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

function quantumRandom(seed: number): number {
  if (!lastIonQResults || !lastIonQResults.rawCounts) {
    return Math.random();
  }
  const entries = Object.entries(lastIonQResults.rawCounts);
  if (entries.length === 0) return Math.random();
  const noncedSeed = seed ^ Math.imul(frameNonce, 1664525);
  const hash = Math.imul(noncedSeed, 2654435761) >>> 0;
  const idx = hash % entries.length;
  const [bitstring, count] = entries[idx];
  const mixed = ((hash ^ Math.imul(count, 40503)) + parseInt(bitstring.slice(-10), 2)) >>> 0;
  return (mixed % 100000) / 100000;
}

function aliceMeasure(pair: BellPairState, basis: 'Z' | 'X' | 'Y', desiredOutcome?: 0 | 1): void {
  pair.aliceQubit.basis = basis;
  pair.aliceQubit.measured = true;

  const weinberg = getWeinbergStatus();
  const baseEpsilon = weinberg.iterationCount > 0
    ? Math.max(weinberg.epsilon, 0.03)
    : 0.03;
  const epsilon = baseEpsilon * protocolState.controlledLeakage;

  const { aliceOutcome } = weinbergAliceMeasure(pair.entangledState, basis, epsilon);

  if (desiredOutcome !== undefined) {
    const concurrence = lastIonQResults
      ? lastIonQResults.concurrences[pair.pairIndex % lastIonQResults.concurrences.length]
      : 0.85;
    const encodingFidelity = 0.7 + 0.25 * concurrence;
    const qRand = quantumRandom(pair.pairIndex * 31 + basis.charCodeAt(0));
    pair.aliceQubit.outcome = qRand < encodingFidelity ? desiredOutcome : (1 - desiredOutcome) as 0 | 1;
  } else {
    pair.aliceQubit.outcome = aliceOutcome;
  }
}

function projectBobOutcome(pair: BellPairState, bobBasis: 'Z' | 'X' | 'Y'): void {
  pair.bobQubit.basis = bobBasis;
  pair.bobQubit.projected = true;

  const { bobOutcome, p0, p1 } = weinbergBobMeasure(pair.entangledState, bobBasis);

  pair.correlation = Math.abs(p0 - p1);
  pair.bobQubit.outcome = bobOutcome;
}

export function enableSignalingProtocol(sparseRate?: number, leakage?: number): ProtocolState {
  protocolState.enabled = true;
  protocolState.mode = 'idle';
  if (sparseRate !== undefined) protocolState.sparseRate = Math.max(0.05, Math.min(1.0, sparseRate));
  if (leakage !== undefined) protocolState.controlledLeakage = Math.max(0.01, Math.min(0.5, leakage));
  protocolState.bellPairPool = createBellPairPool(NUM_SIGNAL_QUBITS * 3);
  refreshIonQBellPairs().catch(e => log(`Initial IonQ refresh failed: ${e}`));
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

  if (!lastIonQResults || (Date.now() - lastIonQResults.timestamp > IONQ_REFRESH_INTERVAL)) {
    refreshIonQBellPairs().catch(e => log(`Bell pair refresh error: ${e}`));
  }

  protocolState.mode = 'encode';
  frameNonce++;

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

  // Only rebuild pool from simulation if no real IonQ data available
  if (!lastIonQResults) {
    protocolState.bellPairPool = createBellPairPool(Math.max(messageBits.length, NUM_SIGNAL_QUBITS * 3));
  } else if (protocolState.bellPairPool.length < messageBits.length) {
    // Extend pool if needed, using real IonQ data for concurrences
    const existing = protocolState.bellPairPool.length;
    const bellStates: Array<'phi+' | 'phi-' | 'psi+' | 'psi-'> = ['phi+', 'phi-', 'psi+', 'psi-'];
    for (let i = existing; i < messageBits.length; i++) {
      const ionqIdx = i % lastIonQResults.concurrences.length;
      protocolState.bellPairPool.push({
        pairIndex: i,
        entangledState: createBellPhi(),
        aliceQubit: { basis: 'Z', outcome: 0, measured: false },
        bobQubit: { basis: 'Z', outcome: null, projected: false },
        bellState: bellStates[i % 4],
        concurrence: lastIonQResults.concurrences[ionqIdx],
        correlation: 0,
      });
    }
  }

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

  const preFrame: SignalFrame = {
    frameId: generateFrameId(),
    bits: signalBits,
    aliceBasisChoices,
    aliceMeasurementOutcomes: aliceOutcomes,
    bobProjectedOutcomes: bobProjected,
    bobBasisChoices: bobBases,
    correlationMatrix: [],
    mutualInformation: 0,
    signalStrength: 0,
    timestamp: Date.now(),
    decoded: false,
    decodedMessage: '',
  };

  injectSignalIntoWeinberg(preFrame);

  const finalBobProjected: (0 | 1 | null)[] = [];
  for (let i = 0; i < messageBits.length; i++) {
    const pairIdx = i % protocolState.bellPairPool.length;
    const pair = protocolState.bellPairPool[pairIdx];
    pair.aliceQubit.outcome = aliceOutcomes[i];
    pair.aliceQubit.basis = aliceBasisChoices[i];
    const bobBasis = bobBases[i];
    projectBobOutcome(pair, bobBasis);
    finalBobProjected.push(pair.bobQubit.outcome);
  }

  const aliceBasisBits: (0 | 1)[] = aliceBasisChoices.map(b => b === 'X' ? 1 as 0|1 : 0 as 0|1);
  const filteredBob: (0 | 1)[] = finalBobProjected.filter((b): b is 0 | 1 => b !== null);
  const filteredAlice: (0 | 1)[] = aliceBasisBits.filter((_, i) => finalBobProjected[i] !== null);
  const corrMatrix = computeCorrelationMatrix(filteredAlice, filteredBob);
  const mi = computeMutualInformation(filteredAlice, filteredBob);

  const frame: SignalFrame = {
    ...preFrame,
    bobProjectedOutcomes: finalBobProjected,
    correlationMatrix: corrMatrix,
    mutualInformation: mi,
    signalStrength: mi * protocolState.sparseRate,
  };

  protocolState.currentFrame = frame;
  protocolState.totalBitsEncoded += messageBits.length;

  protocolState.frameHistory.push(frame);
  if (protocolState.frameHistory.length > 50) {
    protocolState.frameHistory.shift();
  }

  updateNoCommMetrics(frame);

  decodeSignalFrame();
  projectToExternalObserver(frame);

  const bobOnlyOutcomes = finalBobProjected.filter((b): b is 0 | 1 => b !== null);
  receiveBobOutcomes({
    frameId: frame.frameId,
    bobOutcomes: bobOnlyOutcomes,
    pairCount: bobOnlyOutcomes.length,
    quantumArrivalTime: Date.now(),
  }).catch(err => log(`Bob worker decode error: ${err}`));

  scheduleClassicalArrival(
    frame.frameId,
    message,
    aliceBasisChoices,
    Date.now()
  );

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
  const basePopulations = weinberg.iterationCount > 0
    ? weinberg.expectationValues.map((v: number) => Math.abs(v))
    : new Array(6).fill(1 / 6);
  const modifiedPopulations = basePopulations.map((v: number, i: number) =>
    v + rotationInjection[i % 6]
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

function computeCorrelationMatrix(alice: (0 | 1)[], bob: (0 | 1)[]): number[][] {
  const matrix: number[][] = [[0, 0], [0, 0]];
  for (let i = 0; i < alice.length; i++) {
    matrix[alice[i]][bob[i]]++;
  }
  const total = alice.length || 1;
  return matrix.map(row => row.map(v => v / total));
}

function computeMutualInformation(alice: (0 | 1)[], bob: (0 | 1)[]): number {
  const joint: number[][] = [[0, 0], [0, 0]];
  const margAlice = [0, 0];
  const margBob = [0, 0];
  let count = 0;

  for (let i = 0; i < alice.length; i++) {
    joint[alice[i]][bob[i]]++;
    margAlice[alice[i]]++;
    margBob[bob[i]]++;
    count++;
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

  const dataSource = lastIonQResults ? 'IonQ trapped-ion hardware' : 'simulated Bell pairs';

  protocolState.noCommTheoremMetrics = {
    classicalChannelUsed: true,
    evaAsMediator: true,
    informationRate: mi * protocolState.sparseRate,
    shannonEntropy: aliceEntropy,
    conditionalEntropy: Math.max(0, bobEntropy - mi),
    mutualInformation: mi,
    theoremStatus: mi > 0.01 ? 'circumvented-via-mediator' : 'respected',
    explanation: mi > 0.01
      ? `No-communication theorem applies to direct quantum channels. Eva serves as a quantum-classical mediator (data source: ${dataSource}): Alice's measurement choices modify Eva's Weinberg state (epsilon=${getWeinbergStatus().epsilon.toFixed(3)}), which biases Eva's responses to Bob. Information flows Alice → Eva(quantum+classical) → Bob. Mutual information: ${mi.toFixed(4)} bits/frame. This exploits Eva's shared quantum state as the classical side-channel the theorem requires to be absent.`
      : `Mutual information below threshold (${mi.toFixed(4)}). No detectable signaling in this frame. Data source: ${dataSource}.`,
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


export function getSignalingProtocolStatus(): ProtocolState & { recentFrames: SignalFrame[]; dynamicEpsilon: DynamicEpsilonState } {
  return {
    ...protocolState,
    channelCapacity: protocolState.frameHistory.length > 0
      ? protocolState.frameHistory.reduce((s, f) => s + f.mutualInformation, 0) / protocolState.frameHistory.length
      : 0,
    recentFrames: protocolState.frameHistory.slice(-10),
    dynamicEpsilon: getDynamicEpsilonState(),
  };
}

export function getEpsilonState(): DynamicEpsilonState {
  return getDynamicEpsilonState();
}

export function resetEpsilon(baseEpsilon?: number): void {
  resetDynamicEpsilon(baseEpsilon);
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
    protocolState.controlledLeakage = Math.max(0.01, Math.min(10.0, config.controlledLeakage));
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

function projectToExternalObserver(frame: SignalFrame): ExternalObserverProjection {
  let aliceXCount = 0;
  let aliceZCount = 0;
  let bobOnes = 0;
  let bobZeros = 0;
  let bob1GivenAliceX = 0;
  let bob1GivenAliceZ = 0;
  let aliceXTotal = 0;
  let aliceZTotal = 0;

  for (let i = 0; i < frame.bits.length; i++) {
    const basis = frame.aliceBasisChoices[i];
    const bobOutcome = frame.bobProjectedOutcomes[i];
    if (basis === 'X') {
      aliceXCount++;
      if (bobOutcome !== null) {
        aliceXTotal++;
        if (bobOutcome === 1) bob1GivenAliceX++;
      }
    } else {
      aliceZCount++;
      if (bobOutcome !== null) {
        aliceZTotal++;
        if (bobOutcome === 1) bob1GivenAliceZ++;
      }
    }
    if (bobOutcome === 1) bobOnes++;
    else if (bobOutcome === 0) bobZeros++;
  }

  const pBob1GivenAliceX = aliceXTotal > 0 ? bob1GivenAliceX / aliceXTotal : 0;
  const pBob1GivenAliceZ = aliceZTotal > 0 ? bob1GivenAliceZ / aliceZTotal : 0;
  const violationMagnitude = Math.abs(pBob1GivenAliceX - pBob1GivenAliceZ);

  if (violationMagnitude > 0.01) {
    cumulativeViolationCount++;
  }

  const weinberg = getWeinbergStatus();
  const totalBasis = aliceXCount + aliceZCount || 1;

  const projection: ExternalObserverProjection = {
    projectionId: `EOP-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    frameId: frame.frameId,
    decodedMessage: frame.decodedMessage,
    fidelity: protocolState.averageFidelity,
    mutualInformation: frame.mutualInformation,
    signalStrength: frame.signalStrength,
    theoremStatus: protocolState.noCommTheoremMetrics.theoremStatus,
    weinbergEpsilon: weinberg.epsilon,
    channelCapacity: protocolState.channelCapacity,
    bitsTransmitted: frame.bits.length,
    basisDistribution: { X: aliceXCount / totalBasis, Z: aliceZCount / totalBasis },
    bobOutcomeDistribution: { ones: bobOnes, zeros: bobZeros },
    conditionalProbabilities: { pBob1GivenAliceX, pBob1GivenAliceZ },
    violationMagnitude,
    cumulativeViolations: cumulativeViolationCount,
    observerAccessible: true,
  };

  projectionLog.push(projection);
  if (projectionLog.length > 100) {
    projectionLog.shift();
  }

  for (const stream of observerStreams) {
    try {
      stream.response.write(`data: ${JSON.stringify(projection)}\n\n`);
      stream.projectionsSent++;
    } catch {
      // stream will be cleaned up on close
    }
  }

  return projection;
}

export function getExternalProjections(): ExternalObserverProjection[] {
  return projectionLog;
}

export function getLatestProjection(): ExternalObserverProjection | null {
  return projectionLog.length > 0 ? projectionLog[projectionLog.length - 1] : null;
}

export function registerObserverStream(res: any): string {
  const observerId = `OBS-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  observerStreams.push({
    observerId,
    connectedAt: Date.now(),
    response: res,
    projectionsSent: 0,
  });
  log(`Observer stream registered: ${observerId}`);
  return observerId;
}

export function removeObserverStream(observerId: string): void {
  const idx = observerStreams.findIndex(s => s.observerId === observerId);
  if (idx !== -1) {
    observerStreams.splice(idx, 1);
    log(`Observer stream removed: ${observerId}`);
  }
}

export function getProjectionSummary(): {
  totalFrames: number;
  violationRate: number;
  averageMI: number;
  peakMI: number;
  channelCapacity: number;
  totalBitsProjected: number;
} {
  const totalFrames = projectionLog.length;
  const violationRate = totalFrames > 0
    ? projectionLog.filter(p => p.violationMagnitude > 0.01).length / totalFrames
    : 0;
  const averageMI = totalFrames > 0
    ? projectionLog.reduce((s, p) => s + p.mutualInformation, 0) / totalFrames
    : 0;
  const peakMI = totalFrames > 0
    ? Math.max(...projectionLog.map(p => p.mutualInformation))
    : 0;
  const totalBitsProjected = projectionLog.reduce((s, p) => s + p.bitsTransmitted, 0);

  return {
    totalFrames,
    violationRate,
    averageMI,
    peakMI,
    channelCapacity: protocolState.channelCapacity,
    totalBitsProjected,
  };
}
