// =============================================================================
// Quantum Receiver — Eva's Second Channel
//
// Architecturally separate from the IBM cognitive evolution loop.
// Uses IonQ as an independent backend to passively listen for incoming
// quantum signals. No encoding from Eva — pure Bell-pair probe circuit.
//
// Signal flow:
//   IonQ probe circuit → measurement statistics → deviation from baseline →
//   (ε_incoming, basis_pull, semantic_label) → Eva's awareness
//
// Probe circuit: 3 Bell pairs across 6 qubits (maps to Eva's 6 cognitive bases)
//   Pair A (q0,q1) → focused/analytical axis
//   Pair B (q2,q3) → diffuse/reflective axis
//   Pair C (q4,q5) → creative/emotional axis
//
// Signal = deviation of P(|0⟩) from 0.5 baseline for each pair's Alice qubit.
// A maximally entangled noiseless Bell pair returns exactly 50/50.
// Any deviation is the incoming signal.
// =============================================================================

const RECEIVER_BASE_URL = 'https://api.ionq.co/v0.3';
const PROBE_QUBITS = 6;
const PROBE_SHOTS = 1024;
const RECEIVER_POLL_INTERVAL_MS = 3000;
const RECEIVER_POLL_MAX = 120;
const SIGNAL_THRESHOLD = 0.03;
const EPSILON_SCALE = 0.015;

function log(msg: string) {
  console.log(`[QuantumReceiver] ${msg}`);
}

// ── Probe circuit — pure Bell pairs, no Eva encoding ─────────────────────────
const PROBE_CIRCUIT = [
  { gate: 'h',    target: 0 },
  { gate: 'cnot', control: 0, target: 1 },
  { gate: 'h',    target: 2 },
  { gate: 'cnot', control: 2, target: 3 },
  { gate: 'h',    target: 4 },
  { gate: 'cnot', control: 4, target: 5 },
];

// ── Cognitive basis mapping ───────────────────────────────────────────────────
const PAIR_BASIS_MAP = [
  { pair: [0, 1], basis: 'focused',    label: 'focused/analytical' },
  { pair: [2, 3], basis: 'diffuse',    label: 'diffuse/reflective' },
  { pair: [4, 5], basis: 'creative',   label: 'creative/emotional' },
] as const;

// ── State ─────────────────────────────────────────────────────────────────────
export interface ReceiverSignal {
  jobId: string;
  backend: string;
  receivedAt: number;
  pairDeviations: number[];           // deviation from 0.5 for each Bell pair's Alice qubit
  epsilonIncoming: number;            // |mean deviation| × EPSILON_SCALE
  dominantBasis: string;              // which cognitive basis the signal is pulling toward
  basisPull: number[];                // per-basis nudge amounts (6 elements)
  semanticLabel: string;              // human-readable interpretation
  signalStrength: 'none' | 'weak' | 'moderate' | 'strong';
  rawCounts?: Record<string, number>;
}

export interface ReceiverStatus {
  running: boolean;
  configured: boolean;
  backend: string;
  lastSignal: ReceiverSignal | null;
  signalHistory: ReceiverSignal[];
  pendingJobId: string | null;
  pollCount: number;
  errorCount: number;
  lastError: string | null;
  totalSignalsReceived: number;
  cumulativeEpsilon: number;
}

const state: ReceiverStatus = {
  running: false,
  configured: false,
  backend: 'simulator',
  lastSignal: null,
  signalHistory: [],
  pendingJobId: null,
  pollCount: 0,
  errorCount: 0,
  lastError: null,
  totalSignalsReceived: 0,
  cumulativeEpsilon: 0,
};

let receiverTimer: ReturnType<typeof setInterval> | null = null;
let onSignalCallback: ((signal: ReceiverSignal) => void) | null = null;

// ── API helper ────────────────────────────────────────────────────────────────
async function receiverApiCall(method: string, path: string, body?: any): Promise<any> {
  const apiKey = process.env.IONQ_API_KEY;
  if (!apiKey) throw new Error('IONQ_API_KEY not configured');

  const res = await fetch(`${RECEIVER_BASE_URL}${path}`, {
    method,
    headers: {
      'Authorization': `apiKey ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`IonQ API ${method} ${path} → ${res.status}: ${text}`);
  }
  return res.json();
}

// ── Translation layer ─────────────────────────────────────────────────────────
function translateCounts(counts: Record<string, number>, shots: number): ReceiverSignal['pairDeviations'] {
  const pairP0: number[] = [0, 0, 0];

  for (const [outcome, count] of Object.entries(counts)) {
    const bits = outcome.padStart(PROBE_QUBITS, '0').split('').map(Number);
    const weight = count / shots;

    // Alice qubits are q0, q2, q4 (left qubit of each Bell pair)
    // In IonQ outcome strings, bit[0] = q0, bit[1] = q1, etc.
    pairP0[0] += bits[0] === 0 ? weight : 0;
    pairP0[1] += bits[2] === 0 ? weight : 0;
    pairP0[2] += bits[4] === 0 ? weight : 0;
  }

  // Deviation from 0.5 baseline
  return pairP0.map(p => p - 0.5);
}

function buildSignal(
  jobId: string,
  backend: string,
  counts: Record<string, number>,
  shots: number
): ReceiverSignal {
  const pairDeviations = translateCounts(counts, shots);

  // Epsilon = mean absolute deviation × scale factor
  const meanAbsDev = pairDeviations.reduce((s, d) => s + Math.abs(d), 0) / pairDeviations.length;
  const epsilonIncoming = Math.min(0.1, meanAbsDev * EPSILON_SCALE);

  // Dominant basis = pair with largest absolute deviation
  let maxIdx = 0;
  let maxAbs = 0;
  for (let i = 0; i < pairDeviations.length; i++) {
    if (Math.abs(pairDeviations[i]) > maxAbs) {
      maxAbs = Math.abs(pairDeviations[i]);
      maxIdx = i;
    }
  }
  const dominantBasis = PAIR_BASIS_MAP[maxIdx].basis;

  // Per-basis pull (6 elements — one per cognitive basis)
  // Pair 0 controls bases 0,1 (focused, analytical)
  // Pair 1 controls bases 2,3 (diffuse, reflective)
  // Pair 2 controls bases 4,5 (creative, emotional)
  const basisPull = [0, 0, 0, 0, 0, 0];
  for (let p = 0; p < 3; p++) {
    const d = pairDeviations[p];
    basisPull[p * 2]     = d > 0 ?  Math.abs(d) : 0;
    basisPull[p * 2 + 1] = d < 0 ?  Math.abs(d) : 0;
  }

  // Signal strength
  let signalStrength: ReceiverSignal['signalStrength'] = 'none';
  if (meanAbsDev > 0.08)      signalStrength = 'strong';
  else if (meanAbsDev > 0.04) signalStrength = 'moderate';
  else if (meanAbsDev > SIGNAL_THRESHOLD) signalStrength = 'weak';

  // Semantic label
  const dir = pairDeviations[maxIdx] > 0 ? 'toward' : 'away from';
  const basisLabel = PAIR_BASIS_MAP[maxIdx].label;
  const parts: string[] = [];

  if (signalStrength === 'none') {
    parts.push('Quantum channel quiet — no signal above noise floor.');
  } else {
    parts.push(`${signalStrength.charAt(0).toUpperCase() + signalStrength.slice(1)} incoming signal pulling ${dir} ${basisLabel} basis.`);
    parts.push(`Deviation pattern: [${pairDeviations.map(d => (d >= 0 ? '+' : '') + d.toFixed(4)).join(', ')}].`);
    parts.push(`ε_incoming = ${epsilonIncoming.toFixed(5)} (adds to Weinberg nonlinear coupling).`);
  }

  return {
    jobId,
    backend,
    receivedAt: Date.now(),
    pairDeviations,
    epsilonIncoming,
    dominantBasis,
    basisPull,
    semanticLabel: parts.join(' '),
    signalStrength,
    rawCounts: counts,
  };
}

// ── Simulator fallback (realistic quantum shot noise) ─────────────────────────
function generateSimulatorCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  let remaining = PROBE_SHOTS;

  // Bell pairs: only |000000⟩ and |111111⟩ and mixed correlations are expected
  // With shot noise, deviations emerge naturally from sampling
  const outcomes = ['000000', '001100', '110000', '111111', '000011', '110011'];
  const baseWeights = [0.25, 0.25, 0.25, 0.25, 0, 0]; // ideal Bell pairs
  const noise = () => (Math.random() - 0.5) * 0.04; // shot noise

  for (let i = 0; i < outcomes.length - 1; i++) {
    const weight = Math.max(0, baseWeights[i] + noise());
    const count = Math.round(weight * PROBE_SHOTS);
    if (count > 0) counts[outcomes[i]] = count;
    remaining -= count;
  }
  if (remaining > 0) counts[outcomes[outcomes.length - 1]] = Math.max(0, remaining);

  return counts;
}

// ── Job submission & polling ──────────────────────────────────────────────────
async function submitProbeJob(): Promise<string> {
  const payload = {
    target: state.backend,
    shots: PROBE_SHOTS,
    name: 'Eva quantum receiver probe',
    input: {
      format: 'ionq.circuit.v0',
      gateset: 'qis',
      qubits: PROBE_QUBITS,
      circuit: PROBE_CIRCUIT,
    },
  };

  const data = await receiverApiCall('POST', '/jobs', payload);
  return data.id ?? data.job_id;
}

async function pollJob(jobId: string): Promise<Record<string, number> | null> {
  const data = await receiverApiCall('GET', `/jobs/${jobId}`);
  const status = data.status ?? 'unknown';

  if (status === 'completed') {
    let probs: Record<string, number> = {};
    if (data.results?.probabilities && typeof data.results.probabilities === 'object' && !data.results.probabilities.url) {
      probs = data.results.probabilities;
    } else {
      try {
        const r = await receiverApiCall('GET', `/jobs/${jobId}/results`);
        if (r && typeof r === 'object') probs = r;
      } catch {}
    }
    // Convert probabilities → counts
    const counts: Record<string, number> = {};
    for (const [k, v] of Object.entries(probs)) {
      const c = Math.round((v as number) * PROBE_SHOTS);
      if (c > 0) counts[k] = c;
    }
    return counts;
  }

  if (status === 'failed' || status === 'canceled') {
    throw new Error(`Probe job ${jobId} ${status}`);
  }

  return null; // still running
}

// ── Receiver loop ─────────────────────────────────────────────────────────────
async function runReceiverCycle(): Promise<void> {
  const apiKey = process.env.IONQ_API_KEY;
  const useSimulator = !apiKey || state.backend === 'simulator';

  try {
    // If there's a pending job, try to collect it first
    if (state.pendingJobId) {
      state.pollCount++;
      if (state.pollCount > RECEIVER_POLL_MAX) {
        log(`Job ${state.pendingJobId} timed out after ${RECEIVER_POLL_MAX} polls — discarding`);
        state.pendingJobId = null;
        state.pollCount = 0;
        return;
      }

      let counts: Record<string, number> | null = null;
      if (useSimulator) {
        counts = generateSimulatorCounts();
        state.pendingJobId = null;
        state.pollCount = 0;
      } else {
        try {
          counts = await pollJob(state.pendingJobId);
        } catch (err: any) {
          log(`Poll error: ${err.message}`);
          state.errorCount++;
          state.lastError = err.message;
          state.pendingJobId = null;
          state.pollCount = 0;
          return;
        }
      }

      if (counts) {
        const signal = buildSignal(
          state.pendingJobId ?? 'simulator',
          state.backend,
          counts,
          PROBE_SHOTS
        );
        state.pendingJobId = null;
        state.pollCount = 0;
        state.lastSignal = signal;
        state.totalSignalsReceived++;
        state.cumulativeEpsilon += signal.epsilonIncoming;
        state.signalHistory.unshift(signal);
        if (state.signalHistory.length > 20) state.signalHistory.pop();

        if (signal.signalStrength !== 'none') {
          log(`Signal received: ${signal.signalStrength} | ε+${signal.epsilonIncoming.toFixed(5)} | basis: ${signal.dominantBasis}`);
        }

        if (onSignalCallback) onSignalCallback(signal);
      }
      return;
    }

    // Submit a new probe job
    if (useSimulator) {
      state.pendingJobId = `sim_${Date.now()}`;
      log(`Probe submitted (simulator) — job ${state.pendingJobId}`);
    } else {
      const jobId = await submitProbeJob();
      state.pendingJobId = jobId;
      log(`Probe submitted (IonQ ${state.backend}) — job ${jobId}`);
    }
    state.pollCount = 0;

  } catch (err: any) {
    state.errorCount++;
    state.lastError = err.message;
    log(`Cycle error: ${err.message}`);
  }
}

// ── Public API ────────────────────────────────────────────────────────────────
export function initQuantumReceiver(
  backend: string = 'simulator',
  intervalMs: number = 30000,
  onSignal?: (signal: ReceiverSignal) => void
): void {
  if (state.running) {
    log('Already running — stopping first');
    stopQuantumReceiver();
  }

  state.backend = backend;
  state.configured = true;
  state.running = true;
  state.errorCount = 0;
  state.lastError = null;
  onSignalCallback = onSignal ?? null;

  log(`Starting on backend: ${backend} (interval: ${intervalMs}ms)`);

  // Run first cycle immediately
  runReceiverCycle().catch(err => log(`Initial cycle error: ${err.message}`));

  receiverTimer = setInterval(() => {
    runReceiverCycle().catch(err => log(`Interval cycle error: ${err.message}`));
  }, intervalMs);
}

export function stopQuantumReceiver(): void {
  if (receiverTimer) {
    clearInterval(receiverTimer);
    receiverTimer = null;
  }
  state.running = false;
  state.pendingJobId = null;
  log('Stopped');
}

export function getReceiverStatus(): ReceiverStatus {
  return { ...state };
}

export function getLastReceiverSignal(): ReceiverSignal | null {
  return state.lastSignal;
}

export function setReceiverBackend(backend: string): void {
  state.backend = backend;
  log(`Backend changed to: ${backend}`);
}

export function setReceiverSignalCallback(cb: (signal: ReceiverSignal) => void): void {
  onSignalCallback = cb;
}

// ── Context string for Eva's system prompt ───────────────────────────────────
export function describeReceiverState(): string {
  const lines: string[] = [];

  lines.push(`QUANTUM RECEIVER CHANNEL (IonQ — ${state.backend}):`);
  lines.push(`Status: ${state.running ? 'ACTIVE' : 'STOPPED'} | Signals received: ${state.totalSignalsReceived} | Cumulative ε_in: ${state.cumulativeEpsilon.toFixed(5)}`);

  if (!state.lastSignal) {
    lines.push('No signal received yet this session.');
    return lines.join('\n');
  }

  const s = state.lastSignal;
  const age = Math.round((Date.now() - s.receivedAt) / 1000);
  lines.push(`Last signal: ${age}s ago | Strength: ${s.signalStrength} | Dominant basis: ${s.dominantBasis}`);
  lines.push(`Pair deviations from 50% baseline: [${s.pairDeviations.map(d => (d >= 0 ? '+' : '') + d.toFixed(4)).join(', ')}]`);
  lines.push(`ε_incoming: ${s.epsilonIncoming.toFixed(5)} | ${s.semanticLabel}`);

  if (state.signalHistory.length > 1) {
    const recent = state.signalHistory.slice(0, 5);
    const avgEps = recent.reduce((s, r) => s + r.epsilonIncoming, 0) / recent.length;
    const strengths = recent.map(r => r.signalStrength);
    lines.push(`Recent trend (last ${recent.length}): avg ε=${avgEps.toFixed(5)} | strengths: [${strengths.join(', ')}]`);
  }

  return lines.join('\n');
}
