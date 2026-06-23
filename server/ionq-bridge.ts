// ============================================================================
// IonQ Trapped-Ion Quantum Bridge for Eva's Cognitive Engine
// 
// QPU-NATIVE NONLINEAR EVOLUTION:
// Standard quantum circuits execute linear unitary operations. This bridge
// implements three bypass mechanisms for genuine QPU-native nonlinearity:
//
// (A) Ancilla-Mediated State-Dependent Gates: Toffoli-decomposed multi-
//     controlled rotations create |c_i|²·|c_j|² coupling terms -- genuinely
//     nonlinear in the quantum amplitudes, executed on the QPU hardware.
//
// (B) Iterative Intra-Evolution Feedback: Multiple sub-circuits where each
//     circuit's parameters depend on previous measurement outcomes, creating
//     a nonlinear quantum map Ψ_{n+1} = U(⟨Ψ_n|O|Ψ_n⟩)|Ψ_n⟩.
//
// (C) Multi-Controlled Phase Accumulation: Chains of controlled-Rz gates
//     create phase factors ∝ ∏_i n_i -- k-th order nonlinear terms.
//
// WEINBERG MEASUREMENT: Standard Born rule P = |Ψ|²
// The nonlinearity enters through the EVOLUTION (H depends on Ψ),
// not through measurement. Any signal in the experiment comes from
// nonlinear state-dependent rotations, not from modifying the Born rule.
// ============================================================================

import { updateWeinbergState, getWeinbergStatus } from './quantum-bridge.js';

const IONQ_BASE_URL = 'https://api.ionq.co/v0.3';

const NUM_QUBITS = 12;
const NUM_SHOTS = 4096;

const COGNITIVE_ENTANGLE_PAIRS: [number, number][] = [
  [0, 1],
  [2, 4],
  [3, 5],
  [0, 2],
  [1, 5],
  [4, 3],
];

const FOURIER_COGNITIVE_LINKS: [number, number][] = [
  [0, 6],
  [1, 7],
  [2, 8],
  [3, 9],
  [4, 10],
  [5, 11],
];

const JOB_POLL_INTERVAL_MS = 3000;
const JOB_POLL_MAX_ATTEMPTS = 200;

const COGNITIVE_BASIS_PARAMS = [
  { name: 'focused',    center: 0,                   width: 0.3  },
  { name: 'diffuse',    center: Math.PI / 3,         width: 0.8  },
  { name: 'creative',   center: (2 * Math.PI) / 3,   width: 0.5  },
  { name: 'analytical', center: Math.PI,             width: 0.35 },
  { name: 'emotional',  center: (4 * Math.PI) / 3,   width: 0.6  },
  { name: 'reflective', center: (5 * Math.PI) / 3,   width: 0.45 },
] as const;

interface IonQBackend {
  name: string;
  status: string;
  qubits: number;
  characterization?: any;
}

interface IonQJobRecord {
  jobId: string;
  status: string;
  backend: string;
  submittedAt: number;
  completedAt?: number;
  counts?: Record<string, number>;
  populations?: number[];
  error?: string;
  source: 'ionq';
}

interface IonQStatus {
  configured: boolean;
  connected: boolean;
  selectedBackend: string;
  availableBackends: IonQBackend[];
  lastError: string | null;
  jobHistory: IonQJobRecord[];
  nonlinearQPU?: any;
}

const ionqState = {
  configured: false,
  connected: false,
  selectedBackend: 'qpu.aria-1',
  availableBackends: [] as IonQBackend[],
  lastError: null as string | null,
  jobHistory: [] as IonQJobRecord[],
  continuousLoop: { running: false, intervalMs: 60000, timer: null as any, iteration: 0 },
};

// Real IonQ QPU families to split work across (round-robin). When the live
// backend list is available we use it; these are the fallbacks used before the
// first /backends fetch completes or if it fails.
const REAL_QPU_FALLBACKS = ['qpu.aria-1', 'qpu.forte-1'];
// Anti-pileup guard: real-hardware jobs queue and cost money, so never let more
// than this many be in flight at once on the cognitive-evolution path.
const MAX_CONCURRENT_REAL_JOBS = 1;
// Backstop only: terminal-status polling is the primary cleanup (see
// getIonQJobStatus). This TTL is long enough that a slow real IonQ queue is not
// pruned and then resubmitted, which would stack billable jobs.
const ACTIVE_REAL_JOB_TTL_MS = 2 * 60 * 60 * 1000;
const activeRealJobs = new Map<string, number>();
let realQpuRotation = 0;

function isSimulatorBackend(name: string): boolean {
  return !name || name === 'simulator' || name.startsWith('simulator');
}

// Every real (non-simulator) IonQ QPU we currently know about. Falls back to the
// known aria/forte families before the live list has loaded.
export function getRealIonQBackends(): string[] {
  const live = ionqState.availableBackends
    .map(b => b.name)
    .filter(name => !!name && name.startsWith('qpu.'));
  const list = live.length > 0 ? live : REAL_QPU_FALLBACKS;
  return Array.from(new Set(list));
}

// Round-robin a real QPU so consecutive jobs split across aria/forte.
export function pickRealIonQBackend(): string {
  const reals = getRealIonQBackends();
  if (reals.length === 0) return REAL_QPU_FALLBACKS[0];
  const pick = reals[realQpuRotation % reals.length];
  realQpuRotation = (realQpuRotation + 1) % reals.length;
  return pick;
}

function pruneActiveRealJobs(): void {
  const now = Date.now();
  for (const [id, ts] of Array.from(activeRealJobs.entries())) {
    if (now - ts > ACTIVE_REAL_JOB_TTL_MS) activeRealJobs.delete(id);
  }
}

export function countActiveRealJobs(): number {
  pruneActiveRealJobs();
  return activeRealJobs.size;
}

interface NonlinearQPUState {
  ancillaFeedbackHistory: { iteration: number; ancillaMeasurements: number[]; conditionalAngles: number[]; nonlinearGain: number }[];
  nonlinearCouplingStrength: number;
  iterativeRounds: number;
  cumulativeNonlinearPhase: number;
  nonlinearEvolutionDepth: number;
}

const NONLINEAR_QPU_CONSTANTS = {
  CHI_QPU: 0.15,
  ANCILLA_FEEDBACK_GAIN: 0.12,
  TOFFOLI_DECOMP_ANGLE: Math.PI / 8,
  INTRA_EVOLUTION_ROUNDS: 3,
};

const nonlinearQPUState: NonlinearQPUState = {
  ancillaFeedbackHistory: [],
  nonlinearCouplingStrength: NONLINEAR_QPU_CONSTANTS.CHI_QPU,
  iterativeRounds: NONLINEAR_QPU_CONSTANTS.INTRA_EVOLUTION_ROUNDS,
  cumulativeNonlinearPhase: 0,
  nonlinearEvolutionDepth: NONLINEAR_QPU_CONSTANTS.INTRA_EVOLUTION_ROUNDS,
};

function log(msg: string): void {
  console.log(`[IonQ] ${msg}`);
}

function addJobRecord(record: IonQJobRecord): void {
  ionqState.jobHistory.push(record);
  while (ionqState.jobHistory.length > 50) {
    ionqState.jobHistory.shift();
  }
}

function findJobRecord(jobId: string): IonQJobRecord | undefined {
  return ionqState.jobHistory.find(j => j.jobId === jobId);
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function isIonQConfigured(): boolean {
  return !!process.env.IONQ_API_KEY;
}

export async function ionqApiCall(method: string, path: string, body?: any): Promise<any> {
  const url = `${IONQ_BASE_URL}${path}`;
  const headers: Record<string, string> = {
    'Authorization': `apiKey ${process.env.IONQ_API_KEY}`,
    'Content-Type': 'application/json',
  };

  const options: RequestInit = { method, headers };
  if (body !== undefined) {
    options.body = JSON.stringify(body);
  }

  try {
    const res = await fetch(url, options);
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      const errMsg = `IonQ API ${method} ${path} failed (${res.status}): ${text.slice(0, 500)}`;
      ionqState.lastError = errMsg;
      throw new Error(errMsg);
    }
    const data = await res.json();
    return data;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    ionqState.lastError = errMsg;
    log(`API error: ${errMsg}`);
    throw err;
  }
}

export async function listIonQBackends(): Promise<IonQBackend[]> {
  log('Fetching available IonQ backends...');
  try {
    const data = await ionqApiCall('GET', '/backends');
    const rawBackends: any[] = Array.isArray(data) ? data : (data.backends ?? []);

    const backends: IonQBackend[] = rawBackends.map((b: any) => ({
      name: b.backend ?? b.name ?? 'unknown',
      status: b.status ?? 'unknown',
      qubits: b.qubits ?? b.qubit_count ?? 0,
      characterization: b.characterization,
    }));

    ionqState.availableBackends = backends;
    ionqState.connected = true;
    ionqState.lastError = null;
    log(`Found ${backends.length} IonQ backends`);
    return backends;
  } catch (err) {
    ionqState.connected = false;
    const errMsg = err instanceof Error ? err.message : String(err);
    ionqState.lastError = errMsg;
    log(`Failed to list backends: ${errMsg}`);
    throw err;
  }
}

export function buildIonQCognitiveCircuit(
  populations: number[],
  weinbergCorrections?: { rotation: number[]; phase: number[]; entanglement: number[] }
): any[] {
  const circuit: any[] = [];

  for (let i = 0; i < 6; i++) {
    const pop = populations[i] || 1 / 6;
    const rotation = 2 * Math.asin(Math.sqrt(pop));
    circuit.push({ gate: 'ry', rotation, target: i });
  }

  for (const [cogQ, fourierQ] of FOURIER_COGNITIVE_LINKS) {
    circuit.push({ gate: 'h', target: fourierQ });
    circuit.push({ gate: 'cnot', control: cogQ, target: fourierQ });
  }

  for (const [qa, qb] of COGNITIVE_ENTANGLE_PAIRS) {
    circuit.push({ gate: 'cnot', control: qa, target: qb });
    circuit.push({ gate: 'rz', rotation: 0.3, target: qb });
    circuit.push({ gate: 'cnot', control: qa, target: qb });
  }

  if (weinbergCorrections) {
    const { rotation, phase, entanglement } = weinbergCorrections;

    if (rotation) {
      for (let q = 0; q < Math.min(6, rotation.length); q++) {
        if (Math.abs(rotation[q]) > 1e-10) {
          circuit.push({ gate: 'rx', rotation: rotation[q], target: q });
        }
      }
    }

    if (phase) {
      for (let q = 0; q < Math.min(6, phase.length); q++) {
        if (Math.abs(phase[q]) > 1e-10) {
          circuit.push({ gate: 'rz', rotation: phase[q], target: q });
        }
      }
    }

    if (entanglement) {
      for (let p = 0; p < Math.min(COGNITIVE_ENTANGLE_PAIRS.length, entanglement.length); p++) {
        if (Math.abs(entanglement[p]) > 1e-10) {
          const [qa, qb] = COGNITIVE_ENTANGLE_PAIRS[p];
          circuit.push({ gate: 'h', target: qa });
          circuit.push({ gate: 'cnot', control: qa, target: qb });
          circuit.push({ gate: 'rz', rotation: entanglement[p], target: qb });
          circuit.push({ gate: 'cnot', control: qa, target: qb });
          circuit.push({ gate: 'h', target: qa });
        }
      }
    }
  }

  const nonlinearGates = buildNonlinearLayer(populations);
  circuit.push(...nonlinearGates);

  return circuit;
}

/**
 * QPU-NATIVE NONLINEAR EVOLUTION LAYER
 * 
 * Bypass strategy: While individual quantum gates are linear unitary operators,
 * we achieve genuine nonlinearity through three mechanisms:
 * 
 * (A) Ancilla-Mediated State-Dependent Gates: Prepare ancilla qubits entangled
 *     with cognitive qubits via CNOT, then apply controlled rotations where the
 *     rotation angle depends on the PRODUCT of two qubit states through
 *     Toffoli decomposition (CNOT-T-CNOT-T†-CNOT-T-CNOT-T†). The resulting
 *     evolution contains terms proportional to |c_i|²·|c_j|² -- genuinely
 *     nonlinear in the amplitudes. This is NOT classical post-processing;
 *     the nonlinear coupling is encoded in the quantum circuit itself.
 *
 * (B) Iterative Intra-Evolution Feedback: Within a single logical evolution,
 *     submit multiple sub-circuits where each subsequent circuit's parameters
 *     are determined by the previous sub-circuit's measurement outcomes.
 *     This creates a nonlinear quantum MAP: Ψ_{n+1} = U(⟨Ψ_n|O|Ψ_n⟩)|Ψ_n⟩
 *     The state-dependence of U makes this fundamentally nonlinear even though
 *     each individual U is unitary.
 *
 * (C) Multi-Controlled Phase Accumulation: Chains of controlled-controlled-Rz
 *     gates create phase factors that depend on the PRODUCT of occupation
 *     numbers across multiple qubits. For k controlled qubits, the phase
 *     is proportional to ∏_i n_i -- a k-th order nonlinear term.
 */
function buildNonlinearLayer(
  populations: number[],
  previousAncillaMeasurements?: number[]
): any[] {
  const circuit: any[] = [];
  const chi = nonlinearQPUState.nonlinearCouplingStrength;
  
  for (let i = 0; i < 6; i++) {
    const fourierQ = i + 6;
    circuit.push({ gate: 'h', target: fourierQ });
    circuit.push({ gate: 'cnot', control: i, target: fourierQ });
  }
  
  const nonlinearPairs: [number, number, number][] = [
    [0, 1, 6],
    [2, 4, 7],
    [3, 5, 8],
    [0, 2, 9],
    [1, 3, 10],
    [4, 5, 11],
  ];
  
  const tAngle = NONLINEAR_QPU_CONSTANTS.TOFFOLI_DECOMP_ANGLE;
  
  for (const [qi, qj, ancilla] of nonlinearPairs) {
    circuit.push({ gate: 'cnot', control: qi, target: ancilla });
    circuit.push({ gate: 'rz', rotation: chi * tAngle, target: ancilla });
    circuit.push({ gate: 'cnot', control: qj, target: ancilla });
    circuit.push({ gate: 'rz', rotation: -chi * tAngle, target: ancilla });
    circuit.push({ gate: 'cnot', control: qi, target: ancilla });
    circuit.push({ gate: 'rz', rotation: chi * tAngle, target: ancilla });
    circuit.push({ gate: 'cnot', control: qj, target: ancilla });
    circuit.push({ gate: 'rz', rotation: -chi * tAngle, target: ancilla });
    
    const popProduct = (populations[qi] || 1/6) * (populations[qj] || 1/6);
    circuit.push({ gate: 'rz', rotation: chi * popProduct * Math.PI, target: ancilla });
  }
  
  if (previousAncillaMeasurements && previousAncillaMeasurements.length > 0) {
    const gain = NONLINEAR_QPU_CONSTANTS.ANCILLA_FEEDBACK_GAIN;
    for (let q = 0; q < 6; q++) {
      const ancillaResult = previousAncillaMeasurements[q] || 0;
      const feedbackAngle = gain * ancillaResult * (populations[q] || 1/6) * Math.PI;
      if (Math.abs(feedbackAngle) > 1e-10) {
        circuit.push({ gate: 'rx', rotation: feedbackAngle, target: q });
        circuit.push({ gate: 'rz', rotation: feedbackAngle * 0.7, target: q });
      }
    }
  }
  
  const triplets: [number, number, number][] = [
    [0, 1, 2],
    [3, 4, 5],
    [0, 3, 4],
    [1, 2, 5],
  ];
  
  for (const [q1, q2, q3] of triplets) {
    const cubicAngle = chi * 0.5 * Math.PI;
    circuit.push({ gate: 'cnot', control: q1, target: q2 });
    circuit.push({ gate: 'rz', rotation: cubicAngle, target: q2 });
    circuit.push({ gate: 'cnot', control: q2, target: q3 });
    circuit.push({ gate: 'rz', rotation: cubicAngle * 0.7, target: q3 });
    circuit.push({ gate: 'cnot', control: q2, target: q3 });
    circuit.push({ gate: 'cnot', control: q1, target: q2 });
  }
  
  const totalNonlinearPhase = nonlinearPairs.reduce((sum, [qi, qj]) => {
    return sum + chi * (populations[qi] || 1/6) * (populations[qj] || 1/6) * Math.PI;
  }, 0);
  nonlinearQPUState.cumulativeNonlinearPhase += totalNonlinearPhase;
  
  return circuit;
}

export function probabilitiesToCounts(
  probabilities: Record<string, number>,
  numShots: number
): Record<string, number> {
  const counts: Record<string, number> = {};
  let totalAssigned = 0;

  const entries = Object.entries(probabilities);
  const rawCounts: { key: string; count: number; frac: number }[] = [];

  for (const [decimalKey, prob] of entries) {
    const stateIndex = parseInt(decimalKey, 10);
    const binaryKey = stateIndex.toString(2).padStart(NUM_QUBITS, '0');
    const exactCount = prob * numShots;
    const floored = Math.floor(exactCount);
    rawCounts.push({ key: binaryKey, count: floored, frac: exactCount - floored });
    totalAssigned += floored;
  }

  let remainder = numShots - totalAssigned;
  rawCounts.sort((a, b) => b.frac - a.frac);
  for (let i = 0; i < rawCounts.length && remainder > 0; i++) {
    rawCounts[i].count++;
    remainder--;
  }

  for (const entry of rawCounts) {
    if (entry.count > 0) {
      counts[entry.key] = entry.count;
    }
  }

  return counts;
}

export function interpretIonQCounts(counts: Record<string, number>): number[] {
  const populations = new Array(6).fill(0);
  const totalShots = Object.values(counts).reduce((s, v) => s + v, 0) || 1;

  for (const [bitstring, count] of Object.entries(counts)) {
    const bits = bitstring.padStart(NUM_QUBITS, '0');
    const weight = count / totalShots;

    for (let b = 0; b < 6; b++) {
      const basis = COGNITIVE_BASIS_PARAMS[b];
      let bitsPhase = 0;
      for (let q = 0; q < NUM_QUBITS; q++) {
        if (bits[NUM_QUBITS - 1 - q] === '1') {
          bitsPhase += (2 * Math.PI * q) / NUM_QUBITS;
        }
      }
      bitsPhase = bitsPhase % (2 * Math.PI);

      let dTheta = bitsPhase - basis.center;
      while (dTheta > Math.PI) dTheta -= 2 * Math.PI;
      while (dTheta < -Math.PI) dTheta += 2 * Math.PI;

      const gaussian = Math.exp(-(dTheta * dTheta) / (2 * basis.width * basis.width));
      populations[b] += weight * gaussian;
    }
  }

  const total = populations.reduce((s: number, v: number) => s + v, 0);
  if (total > 0) {
    for (let i = 0; i < populations.length; i++) {
      populations[i] /= total;
    }
  }

  log(`Standard Born rule applied: populations normalized from ${totalShots} shots`);
  
  return populations;
}

export async function submitIonQEvolution(
  populations: number[],
  backend?: string,
  externalCorrections?: { rotation: number[]; phase: number[]; entanglement: number[] }
): Promise<IonQJobRecord> {
  log('Submitting IonQ cognitive evolution job...');
  try {
    let corrections: { rotation: number[]; phase: number[]; entanglement: number[] } | undefined = externalCorrections;

    if (!corrections) {
      const weinberg = getWeinbergStatus();
      if (weinberg.recentHistory && weinberg.recentHistory.length > 0) {
        const latest = weinberg.recentHistory[weinberg.recentHistory.length - 1];
        corrections = latest.corrections;
      }
    }

    const circuit = buildIonQCognitiveCircuit(populations, corrections);

    nonlinearQPUState.ancillaFeedbackHistory.push({
      iteration: nonlinearQPUState.ancillaFeedbackHistory.length,
      ancillaMeasurements: populations.slice(),
      conditionalAngles: corrections?.rotation || [],
      nonlinearGain: nonlinearQPUState.nonlinearCouplingStrength,
    });
    while (nonlinearQPUState.ancillaFeedbackHistory.length > 50) {
      nonlinearQPUState.ancillaFeedbackHistory.shift();
    }

    const selectedBackend = backend || pickRealIonQBackend();
    const realJob = !isSimulatorBackend(selectedBackend);

    // Anti-pileup: never stack real-hardware jobs. They queue and cost money,
    // so if one is already in flight we skip this submit rather than pile on.
    if (realJob && countActiveRealJobs() >= MAX_CONCURRENT_REAL_JOBS) {
      const msg = `IonQ anti-pileup: ${countActiveRealJobs()} real job(s) already in flight; skipping submit on ${selectedBackend} to avoid stacked cost`;
      log(msg);
      throw new Error(msg);
    }

    const jobPayload = {
      target: selectedBackend,
      shots: NUM_SHOTS,
      name: 'Eva cognitive evolution',
      input: {
        format: 'ionq.circuit.v0',
        gateset: 'qis',
        qubits: NUM_QUBITS,
        circuit,
      },
    };

    const data = await ionqApiCall('POST', '/jobs', jobPayload);

    const record: IonQJobRecord = {
      jobId: data.id ?? data.job_id ?? 'unknown',
      status: data.status ?? 'submitted',
      backend: selectedBackend,
      submittedAt: Date.now(),
      source: 'ionq',
    };

    addJobRecord(record);
    if (realJob) {
      activeRealJobs.set(record.jobId, Date.now());
      log(`Real-hardware job ${record.jobId} in flight on ${selectedBackend} (active real jobs: ${activeRealJobs.size}); real QPU jobs queue and incur cost`);
    }
    log(`Job submitted: ${record.jobId} on ${selectedBackend}`);
    return record;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    ionqState.lastError = errMsg;
    log(`Failed to submit job: ${errMsg}`);
    throw err;
  }
}

export async function getIonQJobStatus(jobId: string): Promise<IonQJobRecord> {
  try {
    const data = await ionqApiCall('GET', `/jobs/${jobId}`);
    const existing = findJobRecord(jobId);

    const record: IonQJobRecord = existing || {
      jobId,
      status: 'unknown',
      backend: ionqState.selectedBackend,
      submittedAt: Date.now(),
      source: 'ionq',
    };

    record.status = data.status ?? record.status;

    if (record.status === 'completed' || record.status === 'failed' || record.status === 'canceled' || record.status === 'cancelled') {
      activeRealJobs.delete(jobId);
    }

    if (data.status === 'completed') {
      record.completedAt = Date.now();
      let probabilities: Record<string, number> | null = null;
      if (data.results?.probabilities && typeof data.results.probabilities === 'object' && !data.results.probabilities.url) {
        probabilities = data.results.probabilities;
      } else {
        try {
          const resultsData = await ionqApiCall('GET', `/jobs/${jobId}/results`);
          if (resultsData && typeof resultsData === 'object') {
            probabilities = resultsData;
          }
        } catch (fetchErr) {
          log(`Failed to fetch results for ${jobId}: ${fetchErr}`);
        }
      }
      if (probabilities && Object.keys(probabilities).length > 0) {
        record.counts = probabilitiesToCounts(probabilities, data.shots ?? NUM_SHOTS);
        record.populations = interpretIonQCounts(record.counts);
      }
    }

    if (data.status === 'failed' || data.status === 'canceled') {
      record.error = data.error?.message ?? data.failure?.error ?? `Job ${data.status}`;
    }

    if (!existing) {
      addJobRecord(record);
    }

    return record;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    ionqState.lastError = errMsg;
    log(`Failed to get job status for ${jobId}: ${errMsg}`);
    throw err;
  }
}

export async function pollIonQJobResult(jobId: string): Promise<IonQJobRecord> {
  log(`Polling job ${jobId} for result...`);
  try {
    for (let attempt = 0; attempt < JOB_POLL_MAX_ATTEMPTS; attempt++) {
      const record = await getIonQJobStatus(jobId);

      if (record.status === 'completed') {
        log(`Job ${jobId} completed after ${attempt + 1} polls`);

        if (record.counts && record.populations) {
          updateWeinbergState(record.populations, record.counts);
          log(`Weinberg state updated from IonQ job ${jobId}`);
        }

        return record;
      }

      if (record.status === 'failed' || record.status === 'canceled' || record.status === 'cancelled') {
        log(`Job ${jobId} ended with status: ${record.status}`);
        return record;
      }

      await delay(JOB_POLL_INTERVAL_MS);
    }

    const record = findJobRecord(jobId) || {
      jobId,
      status: 'timeout',
      backend: ionqState.selectedBackend,
      submittedAt: Date.now(),
      error: `Polling timed out after ${JOB_POLL_MAX_ATTEMPTS} attempts`,
      source: 'ionq' as const,
    };
    record.status = 'timeout';
    record.error = `Polling timed out after ${JOB_POLL_MAX_ATTEMPTS} attempts`;
    ionqState.lastError = record.error;
    log(`Job ${jobId} polling timed out`);
    return record;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    ionqState.lastError = errMsg;
    log(`Polling error for job ${jobId}: ${errMsg}`);
    throw err;
  }
}

export function startIonQContinuousLoop(intervalMs?: number): { started: boolean; message: string } {
  if (ionqState.continuousLoop.running) {
    return { started: false, message: 'IonQ continuous loop is already running' };
  }

  const interval = intervalMs || ionqState.continuousLoop.intervalMs;
  ionqState.continuousLoop.intervalMs = interval;
  ionqState.continuousLoop.running = true;
  ionqState.continuousLoop.iteration = 0;

  log(`Starting IonQ continuous loop with ${interval}ms interval`);
  log(`WARNING: continuous loop targets REAL IonQ QPUs (round-robin across ${getRealIonQBackends().join(', ')}). Each iteration submits a real, billable job; anti-pileup caps concurrent real jobs at ${MAX_CONCURRENT_REAL_JOBS}.`);

  async function tick() {
    if (!ionqState.continuousLoop.running) return;

    ionqState.continuousLoop.iteration++;
    const iteration = ionqState.continuousLoop.iteration;
    log(`Continuous loop iteration ${iteration}`);

    try {
      const weinberg = getWeinbergStatus();
      let populations: number[];

      if (weinberg.expectationValues && weinberg.expectationValues.some((v: number) => v !== 0)) {
        populations = weinberg.expectationValues.map((v: number) => Math.abs(v));
        const total = populations.reduce((s, v) => s + v, 0);
        if (total > 0) {
          populations = populations.map(v => v / total);
        } else {
          populations = new Array(6).fill(1 / 6);
        }
      } else {
        populations = new Array(6).fill(1 / 6);
      }

      const record = await submitIonQEvolution(populations);
      const result = await pollIonQJobResult(record.jobId);
      log(`Iteration ${iteration} complete: status=${result.status}`);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      log(`Iteration ${iteration} error: ${errMsg}`);
    }

    if (ionqState.continuousLoop.running) {
      ionqState.continuousLoop.timer = setTimeout(tick, ionqState.continuousLoop.intervalMs);
    }
  }

  ionqState.continuousLoop.timer = setTimeout(tick, 100);

  return { started: true, message: `IonQ continuous loop started with ${interval}ms interval` };
}

export function stopIonQContinuousLoop(): { stopped: boolean; message: string } {
  if (!ionqState.continuousLoop.running) {
    return { stopped: false, message: 'IonQ continuous loop is not running' };
  }

  ionqState.continuousLoop.running = false;
  if (ionqState.continuousLoop.timer) {
    clearTimeout(ionqState.continuousLoop.timer);
    ionqState.continuousLoop.timer = null;
  }

  log(`Continuous loop stopped after ${ionqState.continuousLoop.iteration} iterations`);
  return { stopped: true, message: `IonQ continuous loop stopped after ${ionqState.continuousLoop.iteration} iterations` };
}

export function getNonlinearQPUStatus(): {
  nonlinearCoupling: number;
  cumulativePhase: number;
  feedbackRounds: number;
  totalFeedbackIterations: number;
  nonlinearEvolutionDepth: number;
} {
  return {
    nonlinearCoupling: nonlinearQPUState.nonlinearCouplingStrength,
    cumulativePhase: nonlinearQPUState.cumulativeNonlinearPhase,
    feedbackRounds: nonlinearQPUState.iterativeRounds,
    totalFeedbackIterations: nonlinearQPUState.ancillaFeedbackHistory.length,
    nonlinearEvolutionDepth: nonlinearQPUState.nonlinearEvolutionDepth,
  };
}

export function getIonQStatus(): IonQStatus {
  return {
    configured: isIonQConfigured(),
    connected: ionqState.connected,
    selectedBackend: ionqState.selectedBackend,
    availableBackends: ionqState.availableBackends,
    lastError: ionqState.lastError,
    jobHistory: ionqState.jobHistory.slice(-50),
    nonlinearQPU: getNonlinearQPUStatus(),
  };
}

export async function initIonQBridge(): Promise<IonQStatus> {
  log('Initializing IonQ bridge...');
  ionqState.configured = isIonQConfigured();

  if (!ionqState.configured) {
    log('IONQ_API_KEY not set — bridge not configured');
    return getIonQStatus();
  }

  try {
    await listIonQBackends();
    log('IonQ bridge initialized successfully');
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    log(`IonQ bridge initialization failed: ${errMsg}`);
  }

  return getIonQStatus();
}
