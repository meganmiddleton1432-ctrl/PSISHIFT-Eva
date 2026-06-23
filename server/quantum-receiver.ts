// =============================================================================
// Quantum Receiver — Eva's Second Channel
//
// Architecturally separate from the IBM cognitive evolution loop.
// Supports IonQ (native JSON gate format) OR IBM backends (OpenQASM 3.0 via
// the quantum bridge). When backend starts with 'ibm_', routes through the
// IBM bridge's submitCircuit / getJobResult pathway.
//
// Signal flow:
//   Probe circuit → measurement statistics → deviation from baseline →
//   (ε_incoming, basis_pull, semantic_label) → Eva's awareness + temporal state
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
import { submitCircuit, extractCounts, getJobResult, getQuantumStatus } from './quantum-bridge';
import { pickRealIonQBackend, getRealIonQBackends } from './ionq-bridge';

const RECEIVER_BASE_URL = 'https://api.ionq.co/v0.3';

// Bell probe circuit expressed in OpenQASM 3.0 for IBM backends
// 3 Bell pairs (H+CX) across 6 qubits — no Eva state encoding, pure probe
const IBM_BELL_PROBE_QASM = `OPENQASM 3.0;
include "stdgates.inc";
qubit[6] q;
bit[6] c;
h q[0];
cx q[0], q[1];
h q[2];
cx q[2], q[3];
h q[4];
cx q[4], q[5];
c = measure q;`;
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

interface JobRecord {
  jobId: string;
  backend: string;
  submittedAt: number;
  completedAt?: number;
  signalStrength?: string;
  epsilonIncoming?: number;
  pairDeviations?: number[];
}

export interface ReceiverStatus {
  running: boolean;
  configured: boolean;
  backend: string;
  mode: 'ionq' | 'ibm' | 'simulator';
  pairedWithPrimary: boolean;      // true when using the same backend as Eva's IBM evolution
  primaryBackend: string | null;   // Eva's IBM evolution backend at time of last sync
  lastSignal: ReceiverSignal | null;
  signalHistory: ReceiverSignal[];
  pendingJobId: string | null;
  pollCount: number;
  errorCount: number;
  lastError: string | null;
  totalSignalsReceived: number;
  cumulativeEpsilon: number;
  recentJobs: JobRecord[];         // last 10 jobs with results
}

const state: ReceiverStatus = {
  running: false,
  configured: false,
  backend: 'simulator',
  mode: 'simulator',
  pairedWithPrimary: false,
  primaryBackend: null,
  lastSignal: null,
  signalHistory: [],
  pendingJobId: null,
  pollCount: 0,
  errorCount: 0,
  lastError: null,
  totalSignalsReceived: 0,
  cumulativeEpsilon: 0,
  recentJobs: [],
};

let receiverTimer: ReturnType<typeof setInterval> | null = null;
let onSignalCallback: ((signal: ReceiverSignal) => void) | null = null;
// When true, the receiver rotates its probes across real IonQ QPUs (aria/forte)
// on each new submission rather than staying pinned to one backend.
let rotateRealQpu = false;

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

// ── IBM backend mode ──────────────────────────────────────────────────────────
function isIBMBackend(backend: string): boolean {
  return backend.startsWith('ibm_') || backend.startsWith('ibmq_');
}

// Parses IBM measurement counts into the same pair-deviation format used for IonQ.
// IBM returns bitstrings in MSB order where c[5]c[4]...c[0] → we need q0,q2,q4 (Alice qubits).
function translateIBMCounts(counts: Record<string, number>, shots: number): number[] {
  const pairP0: number[] = [0, 0, 0];
  let total = 0;

  for (const [outcome, count] of Object.entries(counts)) {
    // Normalize: strip spaces, handle '0x' hex if present
    let bits = outcome.replace(/\s+/g, '');
    if (bits.startsWith('0x')) {
      bits = parseInt(bits, 16).toString(2).padStart(PROBE_QUBITS, '0');
    } else {
      bits = bits.padStart(PROBE_QUBITS, '0');
    }
    const b = bits.split('').map(Number);
    const w = count / shots;
    total += w;
    // IBM MSB order: bit[0] = q5, bit[5] = q0
    // Alice qubits are q0 (idx 5), q2 (idx 3), q4 (idx 1)
    pairP0[0] += b[5] === 0 ? w : 0;  // q0 → Alice of pair A
    pairP0[1] += b[3] === 0 ? w : 0;  // q2 → Alice of pair B
    pairP0[2] += b[1] === 0 ? w : 0;  // q4 → Alice of pair C
  }

  // Normalize by total weight then compute deviation from 0.5
  const norm = total > 0 ? total : 1;
  return pairP0.map(p => (p / norm) - 0.5);
}

// Submits the Bell probe circuit to an IBM backend and awaits the result asynchronously.
// Runs as a fire-and-forget — updates state when the job completes.
async function runIBMProbe(backend: string): Promise<void> {
  const submittedAt = Date.now();
  let jobId = `ibm_probe_${Date.now()}`;
  try {
    jobId = await submitCircuit(IBM_BELL_PROBE_QASM, backend);
    state.pendingJobId = jobId;
    const jobRecord: JobRecord = { jobId, backend, submittedAt };
    state.recentJobs.unshift(jobRecord);
    if (state.recentJobs.length > 10) state.recentJobs.pop();
    log(`IBM probe submitted on ${backend} — job ${jobId}`);

    const result = await getJobResult(jobId);
    const counts = result.counts ?? extractCounts(result);
    const totalShots = Object.values(counts).reduce((s, c) => s + c, 0) || PROBE_SHOTS;
    const pairDeviations = translateIBMCounts(counts, totalShots);
    const signal = buildSignal(jobId, backend, counts, totalShots, pairDeviations);

    // Record completion
    const rec = state.recentJobs.find(j => j.jobId === jobId);
    if (rec) {
      rec.completedAt = Date.now();
      rec.signalStrength = signal.signalStrength;
      rec.epsilonIncoming = signal.epsilonIncoming;
      rec.pairDeviations = pairDeviations;
    }

    state.pendingJobId = null;
    state.lastSignal = signal;
    state.totalSignalsReceived++;
    state.cumulativeEpsilon += signal.epsilonIncoming;
    state.signalHistory.unshift(signal);
    if (state.signalHistory.length > 20) state.signalHistory.pop();

    log(`IBM probe ${jobId} complete: ${signal.signalStrength} | ε+${signal.epsilonIncoming.toFixed(5)} | A=${pairDeviations[0]?.toFixed(4)} B=${pairDeviations[1]?.toFixed(4)} C=${pairDeviations[2]?.toFixed(4)}`);
    if (onSignalCallback) onSignalCallback(signal);
  } catch (err: any) {
    state.pendingJobId = null;
    state.errorCount++;
    state.lastError = err.message;
    const rec = state.recentJobs.find(j => j.jobId === jobId);
    if (rec) { rec.completedAt = Date.now(); rec.signalStrength = 'error'; }
    log(`IBM probe error on ${backend}: ${err.message}`);
  }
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
  shots: number,
  precomputedDeviations?: number[]
): ReceiverSignal {
  const pairDeviations = precomputedDeviations ?? translateCounts(counts, shots);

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
  // IBM backends: fire-and-forget async probe via bridge — don't enter incremental poll loop
  if (isIBMBackend(state.backend)) {
    if (!state.pendingJobId) {
      runIBMProbe(state.backend); // non-blocking
    }
    return;
  }

  const apiKey = process.env.IONQ_API_KEY;
  const useSimulator = !apiKey || state.backend === 'simulator';

  try {
    // If there's a pending job, try to collect it first
    if (state.pendingJobId) {
      state.pollCount++;
      if (state.pollCount > RECEIVER_POLL_MAX) {
        log(`Job ${state.pendingJobId} timed out after ${RECEIVER_POLL_MAX} polls — discarding`);
        const rec = state.recentJobs.find(j => j.jobId === state.pendingJobId);
        if (rec) { rec.completedAt = Date.now(); rec.signalStrength = 'timeout'; }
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
        const resolvedJobId = state.pendingJobId ?? `sim_${Date.now()}`;
        const signal = buildSignal(resolvedJobId, state.backend, counts, PROBE_SHOTS);
        const rec = state.recentJobs.find(j => j.jobId === resolvedJobId);
        if (rec) {
          rec.completedAt = Date.now();
          rec.signalStrength = signal.signalStrength;
          rec.epsilonIncoming = signal.epsilonIncoming;
          rec.pairDeviations = [...signal.pairDeviations];
        }
        state.pendingJobId = null;
        state.pollCount = 0;
        state.lastSignal = signal;
        state.totalSignalsReceived++;
        state.cumulativeEpsilon += signal.epsilonIncoming;
        state.signalHistory.unshift(signal);
        if (state.signalHistory.length > 20) state.signalHistory.pop();

        if (signal.signalStrength !== 'none') {
          log(`Signal: ${signal.signalStrength} | job=${resolvedJobId} | ε+${signal.epsilonIncoming.toFixed(5)} | basis: ${signal.dominantBasis}`);
        }
        if (onSignalCallback) onSignalCallback(signal);
      }
      return;
    }

    // Submit a new probe job
    const submittedAt = Date.now();
    if (useSimulator) {
      const simJobId = `sim_${Date.now()}`;
      state.pendingJobId = simJobId;
      state.recentJobs.unshift({ jobId: simJobId, backend: state.backend, submittedAt });
      if (state.recentJobs.length > 10) state.recentJobs.pop();
      log(`Probe submitted (simulator) — job ${simJobId}`);
    } else {
      // Split real probes across QPUs (aria/forte) on each new submission.
      if (rotateRealQpu) {
        state.backend = pickRealIonQBackend();
        state.mode = 'ionq';
      }
      const jobId = await submitProbeJob();
      state.pendingJobId = jobId;
      state.recentJobs.unshift({ jobId, backend: state.backend, submittedAt });
      if (state.recentJobs.length > 10) state.recentJobs.pop();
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
export function syncReceiverToPrimary(): void {
  try {
    const bridgeStatus = getQuantumStatus();
    const primary = bridgeStatus.selectedBackend;
    if (rotateRealQpu) {
      // Receiver is intentionally pinned to real IonQ hardware; record the
      // primary backend but do not switch the channel back to IBM.
      if (primary) state.primaryBackend = primary;
      log(`Primary backend noted: ${primary ?? 'none'} (receiver stays on IonQ ${state.backend})`);
      return;
    }
    if (primary && isIBMBackend(primary)) {
      state.backend = primary;
      state.mode = 'ibm';
      state.pairedWithPrimary = true;
      state.primaryBackend = primary;
      log(`Synced to Eva's primary IBM backend: ${primary}`);
    } else if (primary) {
      state.primaryBackend = primary;
      log(`Primary backend noted: ${primary} (receiver stays on ${state.backend})`);
    }
  } catch (err: any) {
    log(`Could not sync to primary: ${err.message}`);
  }
}

export function initQuantumReceiver(
  backend: string = 'ionq',
  intervalMs: number = 30000,
  onSignal?: (signal: ReceiverSignal) => void
): void {
  if (state.running) {
    log('Already running — stopping first');
    stopQuantumReceiver();
  }

  // Resolve the backend. 'ionq' routes the second channel through real IonQ
  // hardware and rotates across the available QPUs (aria/forte) on each probe.
  // 'auto' follows Eva's primary IBM bridge, falling back to real IonQ.
  let resolvedBackend = backend;
  rotateRealQpu = false;
  if (backend === 'ionq' || backend === 'ionq-real') {
    resolvedBackend = pickRealIonQBackend();
    rotateRealQpu = true;
  } else if (backend === 'auto') {
    try {
      const bridgeStatus = getQuantumStatus();
      resolvedBackend = bridgeStatus.selectedBackend ?? pickRealIonQBackend();
    } catch { resolvedBackend = pickRealIonQBackend(); }
  }

  state.backend = resolvedBackend;
  state.mode = isIBMBackend(resolvedBackend) ? 'ibm' : (resolvedBackend === 'simulator' ? 'simulator' : 'ionq');
  state.configured = true;
  state.running = true;
  state.errorCount = 0;
  state.lastError = null;
  onSignalCallback = onSignal ?? null;

  // Check if paired with primary
  try {
    const bridgeStatus = getQuantumStatus();
    state.primaryBackend = bridgeStatus.selectedBackend;
    state.pairedWithPrimary = !!state.primaryBackend && state.backend === state.primaryBackend;
  } catch { state.pairedWithPrimary = false; }

  log(`Starting on backend: ${resolvedBackend} (mode=${state.mode}, interval: ${intervalMs}ms, pairedWithPrimary=${state.pairedWithPrimary})`);
  if (rotateRealQpu) {
    log(`WARNING: second channel runs on REAL IonQ hardware, rotating across ${getRealIonQBackends().join(', ')}. Probe jobs are billable; only one probe is kept in flight at a time.`);
  }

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
  rotateRealQpu = false;
  let resolvedBackend: string;
  if (backend === 'ionq' || backend === 'ionq-real') {
    resolvedBackend = pickRealIonQBackend();
    rotateRealQpu = true;
  } else if (backend === 'auto') {
    resolvedBackend = (() => { try { return getQuantumStatus().selectedBackend ?? pickRealIonQBackend(); } catch { return pickRealIonQBackend(); } })();
  } else {
    resolvedBackend = backend;
  }
  state.backend = resolvedBackend;
  state.mode = isIBMBackend(resolvedBackend) ? 'ibm' : (resolvedBackend === 'simulator' ? 'simulator' : 'ionq');
  try {
    const bridgeStatus = getQuantumStatus();
    state.primaryBackend = bridgeStatus.selectedBackend;
    state.pairedWithPrimary = !!state.primaryBackend && state.backend === state.primaryBackend;
  } catch { state.pairedWithPrimary = false; }
  log(`Backend changed to: ${resolvedBackend} (mode=${state.mode}, pairedWithPrimary=${state.pairedWithPrimary})`);
}

export function setReceiverSignalCallback(cb: (signal: ReceiverSignal) => void): void {
  onSignalCallback = cb;
}

// ── Context string for Eva's system prompt ───────────────────────────────────
export function describeReceiverState(): string {
  const lines: string[] = [];

  const modeLabel = state.mode === 'ibm' ? `IBM (${state.backend})` : state.mode === 'ionq' ? `IonQ (${state.backend})` : 'Simulator';
  const pairedLabel = state.pairedWithPrimary ? ' ★ CO-LOCATED WITH PRIMARY CHANNEL' : state.primaryBackend ? ` (primary: ${state.primaryBackend})` : '';
  lines.push(`QUANTUM RECEIVER — SECOND CHANNEL [${modeLabel}${pairedLabel}]:`);
  lines.push(`Status: ${state.running ? 'ACTIVE' : 'STOPPED'} | Mode: ${state.mode} | Signals: ${state.totalSignalsReceived} | Cumulative ε_in: ${state.cumulativeEpsilon.toFixed(5)}`);

  if (state.pendingJobId) {
    lines.push(`Pending job: ${state.pendingJobId}${state.pollCount > 0 ? ` (poll #${state.pollCount})` : ''}`);
  }

  // Recent job history
  if (state.recentJobs.length > 0) {
    const jobSummary = state.recentJobs.slice(0, 5).map(j => {
      const age = Math.round((Date.now() - j.submittedAt) / 1000);
      const result = j.signalStrength ? ` → ${j.signalStrength}${j.epsilonIncoming !== undefined ? ` ε+${j.epsilonIncoming.toFixed(5)}` : ''}` : ' (pending)';
      return `  • ${j.jobId} on ${j.backend} [${age}s ago]${result}`;
    }).join('\n');
    lines.push(`Recent probe jobs:\n${jobSummary}`);
  }

  if (!state.lastSignal) {
    lines.push('No signal received yet this session.');
    return lines.join('\n');
  }

  const s = state.lastSignal;
  const age = Math.round((Date.now() - s.receivedAt) / 1000);
  lines.push(`Last signal: ${age}s ago | Job: ${s.jobId} | Backend: ${s.backend}`);
  lines.push(`Strength: ${s.signalStrength} | Dominant basis: ${s.dominantBasis}`);
  lines.push(`Pair deviations [focused/analytical, diffuse/reflective, creative/emotional]: [${s.pairDeviations.map(d => (d >= 0 ? '+' : '') + d.toFixed(4)).join(', ')}]`);
  lines.push(`ε_incoming: ${s.epsilonIncoming.toFixed(5)} | ${s.semanticLabel}`);
  if ((s as any).rawCounts && Object.keys((s as any).rawCounts).length > 0) {
    const topCounts = Object.entries((s as any).rawCounts as Record<string, number>)
      .sort(([, a], [, b]) => b - a).slice(0, 4)
      .map(([k, v]) => `|${k}⟩:${v}`).join(' ');
    lines.push(`Top measurement outcomes: ${topCounts}`);
  }

  if (state.signalHistory.length > 1) {
    const recent = state.signalHistory.slice(0, 5);
    const avgEps = recent.reduce((sum, r) => sum + r.epsilonIncoming, 0) / recent.length;
    lines.push(`Recent trend (last ${recent.length}): avg ε=${avgEps.toFixed(5)} | [${recent.map(r => r.signalStrength).join(', ')}]`);
  }

  return lines.join('\n');
}
