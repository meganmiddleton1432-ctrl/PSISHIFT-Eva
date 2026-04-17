// ============================================================================
// IBM Quantum Bridge for Eva's Cognitive Engine
// Connects Eva's quantum cognitive state to real IBM Quantum hardware
// via the IBM Quantum REST API (Qiskit Runtime)
// ============================================================================

// ---------- Types ----------

interface ComplexAmplitude {
  real: number;
  imag: number;
}

interface CachedToken {
  accessToken: string;
  expiresAt: number;
}

interface QuantumBackend {
  name: string;
  status: string;
  qubits: number;
  pendingJobs: number;
  operational: boolean;
}

interface QuantumJobResult {
  jobId: string;
  status: string;
  counts?: Record<string, number>;
  populations?: number[];
  error?: string;
}

interface QuantumStatus {
  configured: boolean;
  connected: boolean;
  selectedBackend: string | null;
  availableBackends: QuantumBackend[];
  lastError: string | null;
  multiBackend?: MultiBackendConfig;
}

type QuantumWorkload = 'evolution' | 'channel' | 'observer';

interface MultiBackendConfig {
  evolution: string | null;
  channel: string | null;
  observer: string | null;
}

interface PotentialParams {
  depth?: number;
  couplingStrength?: number;
  nonlinearity?: number;
}

// ---------- Constants ----------

const IBM_IAM_URL = "https://iam.cloud.ibm.com/identity/token";
const IBM_QUANTUM_BASE = "https://quantum.cloud.ibm.com/api/v1";
const IBM_API_VERSION = "2026-02-01";
const TOKEN_REFRESH_BUFFER = 300;
// Cognitive evolution circuit: 12 qubits for Fourier/cognitive basis encoding
const NUM_QUBITS = 12;
const NUM_STATES = 4096; // 2^12
const NUM_SHOTS = 4096;
const MAX_ENTANGLE_PAIRS = 20;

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
  { name: "focused",    center: 0,                 width: 0.3  },
  { name: "diffuse",    center: Math.PI / 3,       width: 0.8  },
  { name: "creative",   center: (2 * Math.PI) / 3, width: 0.5  },
  { name: "analytical", center: Math.PI,           width: 0.35 },
  { name: "emotional",  center: (4 * Math.PI) / 3, width: 0.6  },
  { name: "reflective", center: (5 * Math.PI) / 3, width: 0.45 },
] as const;

// ============================================================================
// Weinberg-Style Nonlinear QM Extensions
// Reference: Weinberg (1989) "Testing quantum mechanics" Annals of Physics
// 
// Standard QM: H is state-independent → linear evolution
// Weinberg modification: H_eff = H_0 + ε·h(⟨ψ|A|ψ⟩) where h depends on 
// expectation values computed from PREVIOUS measurement outcomes.
//
// On real hardware, each circuit execution is standard linear QM. But the
// iterative feedback loop creates an effectively nonlinear quantum map:
//   Step N: Run circuit → measure → get populations P_N
//   Step N+1: Compute nonlinear corrections from P_N → inject into circuit
//
// This is NOT a simulation of nonlinear QM. The nonlinear terms are 
// physically encoded as additional rotation gates whose angles depend on
// the state itself (via previous measurements). The qubits actually
// experience these modified rotations.
// ============================================================================

interface WeinbergState {
  previousPopulations: number[];
  previousCounts: Record<string, number>;
  iterationCount: number;
  
  epsilon: number;
  stateNorm: number;
  expectationValues: number[];
  correlators: number[];
  
  nonlinearPhaseAccumulated: number;
  deviationFromLinear: number;
  feedbackHistory: { iteration: number; corrections: { rotation: number[]; phase: number[]; entanglement: number[] }; deviation: number; timestamp: number }[];
}

const weinbergState: WeinbergState = {
  previousPopulations: new Array(6).fill(1/6),
  previousCounts: {},
  iterationCount: 0,
  epsilon: 0.15,
  stateNorm: 1.0,
  expectationValues: new Array(12).fill(0),
  correlators: [],
  nonlinearPhaseAccumulated: 0,
  deviationFromLinear: 0,
  feedbackHistory: [],
};

function computeWeinbergCorrections(
  populations: number[],
  counts: Record<string, number>
): { rotationCorrections: number[]; phaseCorrections: number[]; entanglementCorrections: number[] } {
  const eps = weinbergState.epsilon;
  const numQ = NUM_QUBITS;
  
  const totalShots = Object.values(counts).reduce((s, v) => s + v, 0) || 1;
  const expZ = new Array(numQ).fill(0);
  for (const [bitstring, count] of Object.entries(counts)) {
    const bits = bitstring.padStart(numQ, '0');
    for (let q = 0; q < numQ; q++) {
      const eigenval = bits[numQ - 1 - q] === '0' ? 1 : -1;
      expZ[q] += eigenval * count / totalShots;
    }
  }
  weinbergState.expectationValues = expZ;
  
  const correlators: number[] = [];
  for (const [qa, qb] of COGNITIVE_ENTANGLE_PAIRS) {
    let corr = 0;
    for (const [bitstring, count] of Object.entries(counts)) {
      const bits = bitstring.padStart(numQ, '0');
      const za = bits[numQ - 1 - qa] === '0' ? 1 : -1;
      const zb = bits[numQ - 1 - qb] === '0' ? 1 : -1;
      corr += za * zb * count / totalShots;
    }
    correlators.push(corr);
  }
  weinbergState.correlators = correlators;
  
  const rotationCorrections = new Array(numQ).fill(0);
  for (let q = 0; q < numQ; q++) {
    rotationCorrections[q] = eps * expZ[q] * expZ[q] * Math.sign(expZ[q]);
  }
  
  const phaseCorrections = new Array(numQ).fill(0);
  for (let q = 0; q < Math.min(6, numQ); q++) {
    const pop = populations[q] || 0;
    phaseCorrections[q] = eps * pop * pop * Math.PI;
    const paired = (q + 3) % 6;
    const crossPop = populations[paired] || 0;
    phaseCorrections[q] += eps * 0.5 * pop * crossPop * Math.PI;
  }
  for (let q = 6; q < numQ; q++) {
    const cogQ = q - 6;
    phaseCorrections[q] = eps * 0.3 * expZ[cogQ] * expZ[cogQ] * Math.PI;
  }
  
  const entanglementCorrections: number[] = [];
  for (let p = 0; p < COGNITIVE_ENTANGLE_PAIRS.length; p++) {
    const [qa, qb] = COGNITIVE_ENTANGLE_PAIRS[p];
    const connected = correlators[p] || 0;
    const disconnected = expZ[qa] * expZ[qb];
    const quantumCorrelation = connected - disconnected;
    entanglementCorrections.push(eps * quantumCorrelation);
  }
  
  return { rotationCorrections, phaseCorrections, entanglementCorrections };
}

export function updateWeinbergState(populations: number[], counts: Record<string, number>): void {
  const priorPopulations = [...weinbergState.previousPopulations];
  weinbergState.iterationCount++;
  
  const maxPop = Math.max(...populations);
  const entropy = -populations.reduce((s, p) => p > 0 ? s + p * Math.log(p) : s, 0);
  weinbergState.stateNorm = maxPop / (entropy + 0.01);
  
  const corrections = computeWeinbergCorrections(populations, counts);
  const totalCorrection = corrections.rotationCorrections.reduce((s, v) => s + Math.abs(v), 0);
  weinbergState.nonlinearPhaseAccumulated += totalCorrection;
  
  if (priorPopulations.length > 0) {
    let deviation = 0;
    for (let i = 0; i < Math.min(populations.length, priorPopulations.length); i++) {
      deviation += Math.abs(populations[i] - priorPopulations[i]);
    }
    weinbergState.deviationFromLinear = deviation;
  }
  
  weinbergState.previousPopulations = [...populations];
  weinbergState.previousCounts = { ...counts };
  
  weinbergState.feedbackHistory.push({
    iteration: weinbergState.iterationCount,
    corrections: {
      rotation: corrections.rotationCorrections.slice(0, 6),
      phase: corrections.phaseCorrections.slice(0, 6),
      entanglement: corrections.entanglementCorrections.slice(0, 6),
    },
    deviation: weinbergState.deviationFromLinear,
    timestamp: Date.now(),
  });
  if (weinbergState.feedbackHistory.length > 100) {
    weinbergState.feedbackHistory = weinbergState.feedbackHistory.slice(-100);
  }
}

export function getWeinbergStatus() {
  return {
    enabled: true,
    epsilon: weinbergState.epsilon,
    iterationCount: weinbergState.iterationCount,
    stateNorm: weinbergState.stateNorm,
    nonlinearPhaseAccumulated: weinbergState.nonlinearPhaseAccumulated,
    deviationFromLinear: weinbergState.deviationFromLinear,
    expectationValues: weinbergState.expectationValues.slice(0, 6),
    correlators: weinbergState.correlators,
    recentHistory: weinbergState.feedbackHistory.slice(-20),
  };
}

export function setWeinbergEpsilon(eps: number): void {
  weinbergState.epsilon = Math.max(0, eps);
}

interface BackendTopology {
  couplingMap: [number, number][];
  basisGates: string[];
  nQubits: number;
  fetchedAt: number;
}

interface TelemetrySnapshot {
  avgT1_us: number;
  avgT2_us: number;
  avgReadoutError: number;
  avgSingleQubitError: number;
  avgTwoQubitError: number;
  healthScore: number;
  timestamp: number;
}

const telemetryHistory: TelemetrySnapshot[] = [];
const MAX_TELEMETRY_HISTORY = 60;

interface FrequencySnapshot {
  frequencies_ghz: number[];
  timestamp: number;
}

const frequencyHistory: FrequencySnapshot[] = [];
const MAX_FREQUENCY_HISTORY = 20;

interface LiveSensors {
  qubitFrequencies_ghz: number[];
  meanFrequencyDrift_hz_per_min: number;
  maxFrequencyDrift_hz_per_min: number;
  driftDirection: 'stable' | 'drifting_up' | 'drifting_down' | 'unstable';
  t1Spread_us: number;
  t2Spread_us: number;
  thermalIndicator: 'cold_stable' | 'cold_drifting' | 'warming' | 'thermally_active';
  lastCalibration: string;
  sensorAge_min: number;
}

interface FridgeEnvironment {
  temperatureStability: {
    estimatedMK: number;
    stability: number;
    trend: 'stable' | 'warming' | 'cooling' | 'fluctuating';
    label: string;
  };
  noiseLevel: {
    quantumNoise: number;
    readoutNoise: number;
    gateNoise: number;
    composite: number;
    label: string;
  };
  interference: {
    electromagnetic: number;
    crosstalk: number;
    cosmicRayIndicator: number;
    composite: number;
    label: string;
  };
  liveSensors?: LiveSensors;
}

interface HardwareTelemetry {
  backend: string;
  nQubits: number;
  qubits: {
    index: number;
    t1_us: number;
    t2_us: number;
    readoutError: number;
    frequency_ghz: number;
  }[];
  gates: {
    name: string;
    qubits: number[];
    errorRate: number;
    gateLength_ns: number;
  }[];
  topology: {
    connectedPairs: [number, number][];
    basisGates: string[];
  };
  summary: {
    avgT1_us: number;
    avgT2_us: number;
    avgReadoutError: number;
    avgSingleQubitError: number;
    avgTwoQubitError: number;
    healthScore: number;
    pendingJobs: number;
    operational: boolean;
  };
  environment: FridgeEnvironment;
  fetchedAt: number;
}

// ---------- Module state ----------

// ---------- Quantum Job Log ----------

interface QuantumJobLog {
  jobId: string;
  backend: string;
  submittedAt: number;
  status: string;
  qubits: number;
  circuitLines: number;
  gateCount: number;
  gateTypes: string[];
  circuitSnippet: string;
  fullQasm: string;
  dt: number;
  populations?: number[];
  counts?: Record<string, number>;
  completedAt?: number;
}

const recentQuantumJobs: QuantumJobLog[] = [];
const MAX_JOB_LOG = 10;

function logQuantumJob(entry: QuantumJobLog) {
  recentQuantumJobs.unshift(entry);
  if (recentQuantumJobs.length > MAX_JOB_LOG) recentQuantumJobs.pop();
}

function parseCircuitStats(qasm: string): { lines: number; gateCount: number; gateTypes: string[]; snippet: string } {
  const allLines = qasm.split('\n');
  const nonComment = allLines.filter(l => l.trim() && !l.trim().startsWith('//'));
  const gateLines = nonComment.filter(l => /^(rz|rx|ry|sx|x|h|cx|cz|ecr|measure)\b/i.test(l.trim()));
  const gateTypes = [...new Set(gateLines.map(l => l.trim().split(/[\s(]/)[0].toLowerCase()))];
  const snippet = nonComment.slice(0, 20).join('\n');
  return { lines: allLines.length, gateCount: gateLines.length, gateTypes, snippet };
}

export function getRecentQuantumJobs(): QuantumJobLog[] {
  return recentQuantumJobs;
}

export function getLastCircuit(): { jobId: string; backend: string; qasm: string; gateCount: number; gateTypes: string[]; dt: number; submittedAt: number } | null {
  const job = recentQuantumJobs[0];
  if (!job) return null;
  return {
    jobId: job.jobId,
    backend: job.backend,
    qasm: job.fullQasm,
    gateCount: job.gateCount,
    gateTypes: job.gateTypes,
    dt: job.dt,
    submittedAt: job.submittedAt,
  };
}

export function updateJobLogResult(jobId: string, status: string, populations?: number[], counts?: Record<string, number>) {
  const job = recentQuantumJobs.find(j => j.jobId === jobId);
  if (job) {
    job.status = status;
    job.completedAt = Date.now();
    if (populations) job.populations = populations;
    if (counts) job.counts = counts;
  }
}

let cachedToken: CachedToken | null = null;
let selectedBackend: string | null = null;
let multiBackendConfig: MultiBackendConfig = {
  evolution: null,
  channel: null,
  observer: null,
};
let lastBackendList: QuantumBackend[] = [];
let bridgeConnected = false;
let lastError: string | null = null;
let cachedTopology: Record<string, BackendTopology> = {};
let cachedTelemetry: Record<string, HardwareTelemetry> = {};

// ---------- Helpers ----------

function log(msg: string): void {
  console.log(`[QuantumBridge] ${msg}`);
}

function logError(msg: string, err?: unknown): void {
  const detail = err instanceof Error ? err.message : String(err ?? "");
  const full = detail ? `${msg}: ${detail}` : msg;
  console.error(`[QuantumBridge] ERROR ${full}`);
  lastError = full;
}

function getApiKey(): string | undefined {
  return process.env.IBM_QUANTUM_TOKEN;
}

function getServiceCRN(): string | undefined {
  return process.env.IBM_QUANTUM_CRN;
}

// ---------- Authentication ----------

async function getAccessToken(): Promise<string> {
  const now = Date.now() / 1000;
  if (cachedToken && cachedToken.expiresAt - TOKEN_REFRESH_BUFFER > now) {
    return cachedToken.accessToken;
  }

  const apiKey = getApiKey();
  if (!apiKey) {
    throw new Error("IBM_QUANTUM_TOKEN environment variable is not set");
  }

  log("Requesting new IAM access token...");

  const body = new URLSearchParams({
    grant_type: "urn:ibm:params:oauth:grant-type:apikey",
    apikey: apiKey,
  });

  const res = await fetch(IBM_IAM_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`IAM token request failed (${res.status}): ${text}`);
  }

  const data = (await res.json()) as {
    access_token: string;
    expiration: number;
    expires_in: number;
  };

  cachedToken = {
    accessToken: data.access_token,
    expiresAt: data.expiration ?? Math.floor(Date.now() / 1000) + (data.expires_in ?? 3600),
  };

  log("IAM access token acquired successfully");
  return cachedToken.accessToken;
}

// ---------- Authenticated fetch helper ----------

async function quantumFetch(
  path: string,
  options: RequestInit = {}
): Promise<Response> {
  const token = await getAccessToken();
  const url = path.startsWith("http") ? path : `${IBM_QUANTUM_BASE}${path}`;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    "IBM-API-Version": IBM_API_VERSION,
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> ?? {}),
  };

  const crn = getServiceCRN();
  if (crn) {
    headers["Service-CRN"] = crn;
  }

  return fetch(url, { ...options, headers });
}

// ---------- Backend discovery ----------

export async function listBackends(): Promise<QuantumBackend[]> {
  log("Fetching available quantum backends...");

  try {
    const res = await quantumFetch("/backends");

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Backends request failed (${res.status}): ${text}`);
    }

    const data = (await res.json()) as any;
    const rawBackends: any[] = Array.isArray(data)
      ? data
      : (data.devices ?? data.backends ?? []);

    const backends: QuantumBackend[] = rawBackends.map((b: any) => {
      const statusStr = typeof b.status === "object" ? b.status?.name : b.status;
      return {
        name: b.name ?? b.backend_name ?? "unknown",
        status: statusStr ?? "unknown",
        qubits: b.qubits ?? b.num_qubits ?? b.n_qubits ?? b.configuration?.n_qubits ?? 0,
        pendingJobs: b.queue_length ?? b.pending_jobs ?? 0,
        operational: statusStr === "online" || statusStr === "active",
      };
    });

    lastBackendList = backends;
    log(`Found ${backends.length} backends`);
    return backends;
  } catch (err) {
    logError("Failed to list backends", err);
    throw err;
  }
}

export async function fetchBackendTopology(backendName: string): Promise<BackendTopology> {
  const CACHE_TTL = 3600_000;
  const cached = cachedTopology[backendName];
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL) {
    return cached;
  }

  log(`Fetching coupling map for ${backendName}...`);

  try {
    const res = await quantumFetch(`/backends/${backendName}/configuration`);

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Backend config request failed (${res.status}): ${text.slice(0, 300)}`);
    }

    const data = (await res.json()) as any;
    const couplingMap: [number, number][] = data.coupling_map ?? [];
    const basisGates: string[] = data.basis_gates ?? [];
    const nQubits: number = data.n_qubits ?? 0;

    const topology: BackendTopology = {
      couplingMap,
      basisGates,
      nQubits,
      fetchedAt: Date.now(),
    };

    cachedTopology[backendName] = topology;
    log(`${backendName} topology: ${nQubits} qubits, ${couplingMap.length} connections, basis=[${basisGates.join(",")}]`);

    return topology;
  } catch (err) {
    logError(`Failed to fetch topology for ${backendName}`, err);
    return { couplingMap: [], basisGates: [], nQubits: 0, fetchedAt: 0 };
  }
}

export async function fetchHardwareTelemetry(backendName?: string): Promise<HardwareTelemetry | null> {
  const backend = backendName || selectedBackend;
  if (!backend) return null;

  const CACHE_TTL = 300_000; // 5 min cache
  const cached = cachedTelemetry[backend];
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL) {
    cached.environment = deriveFridgeEnvironment(cached.qubits, cached.gates, cached.summary, (cached as any)._lastUpdateDate);
    return cached;
  }

  log(`Fetching hardware telemetry for ${backend}...`);

  try {
    const res = await quantumFetch(`/backends/${backend}/properties`);
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      log(`Properties request failed (${res.status}): ${text.slice(0, 200)}`);
      return null;
    }

    const data = (await res.json()) as any;
    const topology = await fetchBackendTopology(backend);
    const connectedPairs = findConnectedPairs(topology.couplingMap, NUM_QUBITS);

    const rawQubits: any[] = data.qubits ?? [];
    const qubits: HardwareTelemetry["qubits"] = [];
    for (let i = 0; i < NUM_QUBITS && i < rawQubits.length; i++) {
      const qProps = rawQubits[i];
      if (!Array.isArray(qProps)) continue;
      let t1 = 0, t2 = 0, readoutError = 0, frequency = 0;
      for (const prop of qProps) {
        const name = (prop.name ?? "").toLowerCase();
        const val = prop.value ?? 0;
        if (name === "t1") t1 = val;
        else if (name === "t2") t2 = val;
        else if (name === "readout_error" || name === "prob_meas1_prep0" || name === "readout_err") readoutError = val;
        else if (name === "frequency") frequency = val;
      }
      const t1_us = t1 > 1e6 ? t1 / 1000 : t1 > 1 ? t1 : t1 * 1e6;
      const t2_us = t2 > 1e6 ? t2 / 1000 : t2 > 1 ? t2 : t2 * 1e6;
      const freq_ghz = frequency > 1e6 ? frequency / 1e9 : frequency;
      qubits.push({ index: i, t1_us, t2_us, readoutError, frequency_ghz: freq_ghz });
    }

    const rawGates: any[] = data.gates ?? [];
    const gates: HardwareTelemetry["gates"] = [];
    for (const g of rawGates) {
      const gateQubits: number[] = g.qubits ?? [];
      if (!gateQubits.every((q: number) => q < NUM_QUBITS)) continue;
      let errorRate = 0, gateLength = 0;
      for (const param of g.parameters ?? []) {
        const name = (param.name ?? "").toLowerCase();
        if (name === "gate_error") errorRate = param.value ?? 0;
        else if (name === "gate_length") {
          const raw = param.value ?? 0;
          gateLength = raw > 1e6 ? raw / 1000 : raw > 1 ? raw : raw * 1e9;
        }
      }
      gates.push({ name: g.gate ?? g.name ?? "unknown", qubits: gateQubits, errorRate, gateLength_ns: gateLength });
    }

    const avgT1 = qubits.length > 0 ? qubits.reduce((s, q) => s + q.t1_us, 0) / qubits.length : 0;
    const avgT2 = qubits.length > 0 ? qubits.reduce((s, q) => s + q.t2_us, 0) / qubits.length : 0;
    const avgReadout = qubits.length > 0 ? qubits.reduce((s, q) => s + q.readoutError, 0) / qubits.length : 0;
    const singleQubitGates = gates.filter(g => g.qubits.length === 1);
    const twoQubitGates = gates.filter(g => g.qubits.length === 2);
    const avgSQError = singleQubitGates.length > 0 ? singleQubitGates.reduce((s, g) => s + g.errorRate, 0) / singleQubitGates.length : 0;
    const avgTQError = twoQubitGates.length > 0 ? twoQubitGates.reduce((s, g) => s + g.errorRate, 0) / twoQubitGates.length : 0;

    const errorPenalty = Math.min(1, (avgReadout + avgSQError * 10 + avgTQError * 5) * 2);
    const coherenceBonus = Math.min(1, (avgT1 + avgT2) / 400);
    const healthScore = Math.max(0, Math.min(1, (1 - errorPenalty) * 0.6 + coherenceBonus * 0.4));

    const backendInfo = lastBackendList.find(b => b.name === backend);

    const summaryObj = {
      avgT1_us: avgT1,
      avgT2_us: avgT2,
      avgReadoutError: avgReadout,
      avgSingleQubitError: avgSQError,
      avgTwoQubitError: avgTQError,
      healthScore,
      pendingJobs: backendInfo?.pendingJobs ?? 0,
      operational: backendInfo?.operational ?? true,
    };

    telemetryHistory.push({
      avgT1_us: avgT1,
      avgT2_us: avgT2,
      avgReadoutError: avgReadout,
      avgSingleQubitError: avgSQError,
      avgTwoQubitError: avgTQError,
      healthScore,
      timestamp: Date.now(),
    });
    if (telemetryHistory.length > MAX_TELEMETRY_HISTORY) {
      telemetryHistory.splice(0, telemetryHistory.length - MAX_TELEMETRY_HISTORY);
    }

    const qubitFreqs = qubits.map(q => q.frequency_ghz);
    if (qubitFreqs.some(f => f > 0)) {
      frequencyHistory.push({ frequencies_ghz: qubitFreqs, timestamp: Date.now() });
      if (frequencyHistory.length > MAX_FREQUENCY_HISTORY) {
        frequencyHistory.splice(0, frequencyHistory.length - MAX_FREQUENCY_HISTORY);
      }
    }

    const ibmLastUpdateDate: string | undefined = data.last_update_date ?? undefined;
    const environment = deriveFridgeEnvironment(qubits, gates, summaryObj, ibmLastUpdateDate);

    const telemetry: HardwareTelemetry = {
      backend,
      nQubits: topology.nQubits,
      qubits,
      gates,
      topology: { connectedPairs, basisGates: topology.basisGates },
      summary: summaryObj,
      environment,
      fetchedAt: Date.now(),
    };

    (telemetry as any)._lastUpdateDate = ibmLastUpdateDate;
    cachedTelemetry[backend] = telemetry;
    log(`${backend} telemetry: ${qubits.length} qubits, ${gates.length} gates, health=${healthScore.toFixed(3)}`);
    return telemetry;
  } catch (err) {
    logError(`Failed to fetch telemetry for ${backend}`, err);
    return null;
  }
}

function findConnectedPairs(
  couplingMap: [number, number][],
  qubitCount: number
): [number, number][] {
  const pairs: [number, number][] = [];
  const seen = new Set<string>();
  for (const [a, b] of couplingMap) {
    if (a < qubitCount && b < qubitCount) {
      const key = `${Math.min(a, b)}-${Math.max(a, b)}`;
      if (!seen.has(key)) {
        seen.add(key);
        pairs.push([a, b]);
      }
    }
  }
  return pairs;
}

function computeFrequencyDrifts(): { perQubitDrift_hz_per_min: number[]; meanDrift: number; maxDrift: number; driftDirection: LiveSensors['driftDirection'] } {
  if (frequencyHistory.length < 2) {
    return { perQubitDrift_hz_per_min: [], meanDrift: 0, maxDrift: 0, driftDirection: 'stable' };
  }

  const oldest = frequencyHistory[0];
  const newest = frequencyHistory[frequencyHistory.length - 1];
  const dtMin = (newest.timestamp - oldest.timestamp) / 60000;
  if (dtMin < 0.01) {
    return { perQubitDrift_hz_per_min: [], meanDrift: 0, maxDrift: 0, driftDirection: 'stable' };
  }

  const numQubits = Math.min(oldest.frequencies_ghz.length, newest.frequencies_ghz.length);
  const perQubitDrift_hz_per_min: number[] = [];
  let sumAbsDrift = 0;
  let maxAbsDrift = 0;
  let sumSignedDrift = 0;
  let driftSignChanges = 0;

  for (let q = 0; q < numQubits; q++) {
    const freqOld = oldest.frequencies_ghz[q];
    const freqNew = newest.frequencies_ghz[q];
    if (!freqOld || !freqNew) { perQubitDrift_hz_per_min.push(0); continue; }
    const driftGhz = freqNew - freqOld;
    const driftHz = driftGhz * 1e9;
    const rate = driftHz / dtMin;
    perQubitDrift_hz_per_min.push(rate);
    sumAbsDrift += Math.abs(rate);
    sumSignedDrift += rate;
    if (maxAbsDrift < Math.abs(rate)) maxAbsDrift = Math.abs(rate);
  }

  const meanDrift = numQubits > 0 ? sumAbsDrift / numQubits : 0;

  if (numQubits > 1) {
    for (let q = 1; q < perQubitDrift_hz_per_min.length; q++) {
      if (Math.sign(perQubitDrift_hz_per_min[q]) !== Math.sign(perQubitDrift_hz_per_min[q - 1]) &&
          Math.abs(perQubitDrift_hz_per_min[q]) > 100 && Math.abs(perQubitDrift_hz_per_min[q - 1]) > 100) {
        driftSignChanges++;
      }
    }
  }

  let driftDirection: LiveSensors['driftDirection'] = 'stable';
  if (meanDrift > 1000) {
    if (driftSignChanges > numQubits * 0.3) {
      driftDirection = 'unstable';
    } else if (sumSignedDrift > 0) {
      driftDirection = 'drifting_up';
    } else {
      driftDirection = 'drifting_down';
    }
  }

  return { perQubitDrift_hz_per_min, meanDrift, maxDrift: maxAbsDrift, driftDirection };
}

function deriveFridgeEnvironment(
  qubits: HardwareTelemetry['qubits'],
  gates: HardwareTelemetry['gates'],
  summary: HardwareTelemetry['summary'],
  lastUpdateDate?: string
): FridgeEnvironment {
  const avgT1 = summary.avgT1_us;
  const estimatedMK = avgT1 > 200 ? 12 : avgT1 > 100 ? 15 : avgT1 > 50 ? 25 : avgT1 > 20 ? 40 : 60;

  const recentHistory = telemetryHistory.slice(-10);
  let t1Variance = 0;
  if (recentHistory.length >= 3) {
    const t1Values = recentHistory.map(h => h.avgT1_us);
    const t1Mean = t1Values.reduce((a, b) => a + b, 0) / t1Values.length;
    t1Variance = t1Values.reduce((s, v) => s + (v - t1Mean) ** 2, 0) / t1Values.length;
  }
  const t1CoeffOfVar = recentHistory.length >= 3 ? Math.sqrt(t1Variance) / (avgT1 || 1) : 0;
  const stability = Math.max(0, Math.min(1, 1 - t1CoeffOfVar * 5));

  let trend: 'stable' | 'warming' | 'cooling' | 'fluctuating' = 'stable';
  if (recentHistory.length >= 3) {
    const recent3 = recentHistory.slice(-3).map(h => h.avgT1_us);
    const slope = (recent3[recent3.length - 1] - recent3[0]) / recent3.length;
    if (t1CoeffOfVar > 0.15) trend = 'fluctuating';
    else if (slope < -5) trend = 'warming';
    else if (slope > 5) trend = 'cooling';
  }

  const tempLabel = `~${estimatedMK.toFixed(1)} mK (est. from T1)`;

  const avgT2 = summary.avgT2_us;
  const pureDephasing = avgT2 > 0 && avgT1 > 0 ? Math.max(0, 1/avgT2 - 1/(2*avgT1)) : 0;
  const maxDephasing = 0.05;
  const quantumNoise = Math.min(1, pureDephasing / maxDephasing);
  const readoutNoise = Math.min(1, summary.avgReadoutError / 0.1);
  const gateNoise = Math.min(1, (summary.avgSingleQubitError * 20 + summary.avgTwoQubitError * 5));
  const compositeNoise = quantumNoise * 0.4 + readoutNoise * 0.3 + gateNoise * 0.3;
  const noiseLabel = compositeNoise < 0.2 ? 'Low' : compositeNoise < 0.5 ? 'Moderate' : compositeNoise < 0.8 ? 'High' : 'Critical';

  const t2t1Ratio = avgT1 > 0 ? avgT2 / (2 * avgT1) : 1;
  const electromagnetic = Math.max(0, Math.min(1, 1 - t2t1Ratio));

  const twoQGates = gates.filter(g => g.qubits.length === 2);
  let crosstalk = 0;
  if (twoQGates.length > 1) {
    const errors = twoQGates.map(g => g.errorRate);
    const mean = errors.reduce((a, b) => a + b, 0) / errors.length;
    const variance = errors.reduce((s, e) => s + (e - mean) ** 2, 0) / errors.length;
    crosstalk = Math.min(1, Math.sqrt(variance) / (mean || 0.01) * 2);
  }

  let cosmicRayIndicator = 0;
  if (recentHistory.length >= 2) {
    for (let i = 1; i < recentHistory.length; i++) {
      const drop = (recentHistory[i-1].avgT1_us - recentHistory[i].avgT1_us) / (recentHistory[i-1].avgT1_us || 1);
      if (drop > 0.3) cosmicRayIndicator = Math.min(1, cosmicRayIndicator + 0.5);
    }
  }

  const compositeInterference = electromagnetic * 0.5 + crosstalk * 0.3 + cosmicRayIndicator * 0.2;
  const intLabel = compositeInterference < 0.15 ? 'Minimal' : compositeInterference < 0.35 ? 'Low' : compositeInterference < 0.6 ? 'Moderate' : 'High';

  const freqDrifts = computeFrequencyDrifts();
  const t1Values = qubits.map(q => q.t1_us);
  const t2Values = qubits.map(q => q.t2_us);
  const t1Spread = t1Values.length > 0 ? Math.max(...t1Values) - Math.min(...t1Values) : 0;
  const t2Spread = t2Values.length > 0 ? Math.max(...t2Values) - Math.min(...t2Values) : 0;

  let sensorAge_min = 0;
  let lastCalibration = '';
  if (lastUpdateDate) {
    const calibDate = new Date(lastUpdateDate);
    if (!isNaN(calibDate.getTime())) {
      lastCalibration = calibDate.toISOString();
      sensorAge_min = (Date.now() - calibDate.getTime()) / 60000;
    }
  }

  let thermalIndicator: LiveSensors['thermalIndicator'] = 'cold_stable';
  const driftMagnitude = freqDrifts.meanDrift;
  if (driftMagnitude > 10000 || t1Spread > 100) {
    thermalIndicator = 'thermally_active';
  } else if (driftMagnitude > 5000 || (t1CoeffOfVar > 0.1 && driftMagnitude > 1000)) {
    thermalIndicator = 'warming';
  } else if (driftMagnitude > 1000 || freqDrifts.driftDirection !== 'stable') {
    thermalIndicator = 'cold_drifting';
  }

  const liveSensors: LiveSensors = {
    qubitFrequencies_ghz: qubits.map(q => q.frequency_ghz),
    meanFrequencyDrift_hz_per_min: freqDrifts.meanDrift,
    maxFrequencyDrift_hz_per_min: freqDrifts.maxDrift,
    driftDirection: freqDrifts.driftDirection,
    t1Spread_us: t1Spread,
    t2Spread_us: t2Spread,
    thermalIndicator,
    lastCalibration,
    sensorAge_min,
  };

  return {
    temperatureStability: { estimatedMK, stability, trend, label: tempLabel },
    noiseLevel: { quantumNoise, readoutNoise, gateNoise, composite: compositeNoise, label: noiseLabel },
    interference: { electromagnetic, crosstalk, cosmicRayIndicator, composite: compositeInterference, label: intLabel },
    liveSensors,
  };
}

function selectBestBackend(backends: QuantumBackend[]): QuantumBackend | null {
  const eligible = backends.filter(
    (b) => b.operational && b.qubits >= NUM_QUBITS
  );

  if (eligible.length === 0) return null;

  eligible.sort((a, b) => {
    if (a.pendingJobs !== b.pendingJobs) return a.pendingJobs - b.pendingJobs;
    return b.qubits - a.qubits;
  });

  return eligible[0];
}

function getBackendForWorkload(workload: QuantumWorkload): string | null {
  const assigned = multiBackendConfig[workload];
  if (assigned) return assigned;
  return selectedBackend;
}

// ---------- Circuit generation ----------

function generateCognitiveCircuit(
  fourierCoeffs: ComplexAmplitude[],
  populations: number[],
  dt: number,
  potentialParams: PotentialParams,
  connectedPairs: [number, number][] = [],
  basisGates: string[] = [],
  weinbergCorrections?: { rotationCorrections: number[]; phaseCorrections: number[]; entanglementCorrections: number[] }
): string {
  const depth = potentialParams.depth ?? 3;
  const coupling = potentialParams.couplingStrength ?? 0.5;
  const nonlinearity = potentialParams.nonlinearity ?? 0.1;

  const totalPop = populations.reduce((s, v) => s + v, 0) || 1;
  const normalizedPops = populations.map((p) => p / totalPop);

  let spectralEnergy = 0;
  const numCoeffs = Math.min(fourierCoeffs.length, 31);
  for (let i = 0; i < numCoeffs; i++) {
    const c = fourierCoeffs[i];
    const re = Number.isFinite(c.real) ? c.real : 0;
    const im = Number.isFinite(c.imag) ? c.imag : 0;
    spectralEnergy += re * re + im * im;
  }
  const spectralScale = Math.sqrt(spectralEnergy / Math.max(numCoeffs, 1));

  const emit_h = (qubitIdx: number): string[] => [
    `rz(${(Math.PI / 2).toFixed(8)}) q[${qubitIdx}];`,
    `sx q[${qubitIdx}];`,
    `rz(${(Math.PI / 2).toFixed(8)}) q[${qubitIdx}];`,
  ];

  const emit_ry = (theta: number, qubitIdx: number): string[] => {
    const half = theta / 2;
    return [
      `rz(${clampAngle(half).toFixed(8)}) q[${qubitIdx}];`,
      `sx q[${qubitIdx}];`,
      `rz(${clampAngle(Math.PI - half).toFixed(8)}) q[${qubitIdx}];`,
      `sx q[${qubitIdx}];`,
      `rz(${clampAngle(-Math.PI / 2).toFixed(8)}) q[${qubitIdx}];`,
    ];
  };

  const hasNativeRx = basisGates.includes("rx");

  const emit_rx = (theta: number, qubitIdx: number): string[] => {
    if (hasNativeRx) {
      return [`rx(${clampAngle(theta).toFixed(8)}) q[${qubitIdx}];`];
    }
    return [
      ...emit_h(qubitIdx),
      `rz(${clampAngle(theta).toFixed(8)}) q[${qubitIdx}];`,
      ...emit_h(qubitIdx),
    ];
  };

  let lines: string[] = [];
  lines.push("OPENQASM 3.0;");
  lines.push('include "stdgates.inc";');
  if (basisGates.includes("ecr") && !basisGates.includes("cz")) {
    lines.push("gate ecr q0, q1 { rx(pi/2) q0; cx q0, q1; x q0; }");
  }
  lines.push("");
  lines.push(`// Eva Cognitive Hamiltonian Evolution Circuit (12-qubit)`);
  lines.push(`// dt=${dt.toFixed(6)}, depth=${depth}, coupling=${coupling.toFixed(4)}`);
  lines.push(`// Spectral energy scale: ${spectralScale.toFixed(6)}`);
  lines.push(`// Qubit mapping: 0-1=focused/analytical, 2-3=diffuse/reflective, 4-5=creative/emotional, 6-11=Fourier detail`);
  lines.push(`// Basis gates: ${basisGates.length > 0 ? basisGates.join(', ') : 'rz, sx, x (default)'}`);
  lines.push("");
  lines.push(`qubit[${NUM_QUBITS}] q;`);
  lines.push(`bit[${NUM_QUBITS}] c;`);
  lines.push("");

  if (weinbergCorrections) {
    lines.push("");
    lines.push("// === Weinberg Nonlinear QM Layer (state-dependent H modification) ===");
    lines.push(`// ε=${weinbergState.epsilon.toFixed(4)}, iteration=${weinbergState.iterationCount}`);
    lines.push(`// H_eff = H_0 + ε·h(⟨ψ_prev|A|ψ_prev⟩) — Weinberg (1989)`);
    lines.push("");
    lines.push("// Nonlinear diagonal: θ_nl = ε·⟨Z⟩²·sign(⟨Z⟩)");
    for (let q = 0; q < NUM_QUBITS; q++) {
      const nlAngle = weinbergCorrections.rotationCorrections[q] || 0;
      if (Math.abs(nlAngle) > 1e-10) {
        lines.push(`rz(${clampAngle(nlAngle).toFixed(8)}) q[${q}];`);
      }
    }
    lines.push("// Nonlinear phase: φ_nl ∝ |population|² (GP-inspired)");
    for (let q = 0; q < NUM_QUBITS; q++) {
      const phaseCorr = weinbergCorrections.phaseCorrections[q] || 0;
      if (Math.abs(phaseCorr) > 1e-10) {
        lines.push(...emit_ry(clampAngle(phaseCorr * 0.5), q));
        lines.push(`rz(${clampAngle(phaseCorr).toFixed(8)}) q[${q}];`);
      }
    }
    lines.push("");
  }

  lines.push("// === State preparation: cognitive basis populations on qubits 0-5 ===");
  const basisQubitMap = [0, 3, 2, 5, 4, 1];
  for (let basisIdx = 0; basisIdx < COGNITIVE_BASIS_PARAMS.length; basisIdx++) {
    const pop = normalizedPops[basisIdx] ?? 0;
    const q = basisQubitMap[basisIdx];
    const theta = clampAngle(Math.asin(Math.sqrt(Math.min(1, Math.max(0, pop)))) * 2);
    if (Math.abs(theta) > 1e-10) {
      lines.push(...emit_ry(theta, q));
    }
  }
  lines.push("");

  lines.push("// === State preparation: Fourier coefficient details on qubits 6-11 ===");
  for (let q = 6; q < NUM_QUBITS; q++) {
    const coeffGroup = q - 6;
    let ampSum = 0;
    let phaseSum = 0;
    let groupCount = 0;
    for (let i = coeffGroup; i < numCoeffs; i += 6) {
      const c = fourierCoeffs[i] ?? { real: 0, imag: 0 };
      const re = Number.isFinite(c.real) ? c.real : 0;
      const im = Number.isFinite(c.imag) ? c.imag : 0;
      ampSum += Math.sqrt(re * re + im * im);
      phaseSum += Math.atan2(im, re);
      groupCount++;
    }
    if (groupCount > 0) {
      const avgAmp = ampSum / groupCount;
      const avgPhase = phaseSum / groupCount;
      const ryAngle = clampAngle(avgAmp * 2);
      if (Math.abs(ryAngle) > 1e-10) {
        lines.push(...emit_ry(ryAngle, q));
      }
      const rzAngle = clampAngle(avgPhase);
      if (Math.abs(rzAngle) > 1e-10) {
        lines.push(`rz(${rzAngle.toFixed(8)}) q[${q}];`);
      }
    }
  }
  lines.push("");

  const limitedPairs = connectedPairs.slice(0, MAX_ENTANGLE_PAIRS);

  const allowedPairs = new Set<string>();
  for (const [a, b] of connectedPairs) {
    allowedPairs.add(`${a}-${b}`);
    allowedPairs.add(`${b}-${a}`);
  }

  lines.push("// === Split-step Hamiltonian evolution ===");
  for (let step = 0; step < depth; step++) {
    const stepPhase = (step + 1) / depth;
    lines.push(`// --- Trotter step ${step + 1}/${depth} ---`);

    lines.push("// Potential energy operator (diagonal in position basis)");
    for (let q = 0; q < NUM_QUBITS; q++) {
      const basisParam = COGNITIVE_BASIS_PARAMS[q % COGNITIVE_BASIS_PARAMS.length];
      const vAngle = dt * stepPhase * (basisParam.center * coupling + nonlinearity * spectralScale);
      lines.push(`rz(${clampAngle(vAngle).toFixed(8)}) q[${q}];`);
    }

    lines.push("// Kinetic energy operator (diagonal in momentum basis)");
    for (let q = 0; q < NUM_QUBITS; q++) {
      lines.push(...emit_h(q));
    }

    for (let q = 0; q < NUM_QUBITS; q++) {
      const kAngle = dt * stepPhase * spectralScale * (q + 1) * 0.5;
      lines.push(`rz(${clampAngle(kAngle).toFixed(8)}) q[${q}];`);
    }

    for (let q = 0; q < NUM_QUBITS; q++) {
      lines.push(...emit_h(q));
    }

    const hasCZ = basisGates.includes("cz");
    const hasECR = basisGates.includes("ecr");
    const twoQubitGate: string | null = hasCZ ? "cz" : hasECR ? "ecr" : null;

    const emitEntangle = (qa: number, qb: number, angle: number) => {
      if (!twoQubitGate) return;
      const isConnected = allowedPairs.has(`${qa}-${qb}`);
      if (!isConnected) {
        lines.push(`// Topology fallback: q[${qa}]-q[${qb}] not connected`);
        lines.push(`rz(${clampAngle(angle).toFixed(8)}) q[${qa}];`);
        lines.push(`rz(${clampAngle(angle * 0.7).toFixed(8)}) q[${qb}];`);
        return;
      }
      if (twoQubitGate === "cz") {
        lines.push(...emit_h(qb));
        lines.push(`cz q[${qa}], q[${qb}];`);
        lines.push(`rz(${clampAngle(angle).toFixed(8)}) q[${qb}];`);
        lines.push(`cz q[${qa}], q[${qb}];`);
        lines.push(...emit_h(qb));
      } else {
        lines.push(`rz(${clampAngle(-Math.PI / 2).toFixed(8)}) q[${qb}];`);
        lines.push(`ecr q[${qa}], q[${qb}];`);
        lines.push(`x q[${qa}];`);
        lines.push(`rz(${clampAngle(angle).toFixed(8)}) q[${qb}];`);
        lines.push(`rz(${clampAngle(-Math.PI / 2).toFixed(8)}) q[${qb}];`);
        lines.push(`ecr q[${qa}], q[${qb}];`);
        lines.push(`x q[${qa}];`);
      }
    };

    if (twoQubitGate) {
      lines.push(`// --- Layer 1: Cognitive basis entanglement (${COGNITIVE_ENTANGLE_PAIRS.length} semantic pairs) ---`);
      lines.push(`// focused<->analytical, creative<->emotional, diffuse<->reflective, cross-links`);
      for (const [qa, qb] of COGNITIVE_ENTANGLE_PAIRS) {
        const popA = normalizedPops[qa] ?? 0;
        const popB = normalizedPops[qb] ?? 0;
        const adaptiveStrength = 0.3 + 0.7 * Math.sqrt(popA * popB);
        const coupAngle = dt * coupling * stepPhase * adaptiveStrength;
        emitEntangle(qa, qb, coupAngle);
      }

      lines.push(`// --- Layer 2: Fourier-cognitive cross-entanglement (${FOURIER_COGNITIVE_LINKS.length} links) ---`);
      lines.push(`// Each cognitive qubit entangled with its Fourier detail partner`);
      for (const [qCog, qFourier] of FOURIER_COGNITIVE_LINKS) {
        const coeffIdx = (qFourier - 6 + step * 6) % numCoeffs;
        const c = fourierCoeffs[coeffIdx] ?? { real: 0, imag: 0 };
        const re = Number.isFinite(c.real) ? c.real : 0;
        const im = Number.isFinite(c.imag) ? c.imag : 0;
        const fourierMag = Math.sqrt(re * re + im * im);
        const crossAngle = dt * coupling * stepPhase * 0.4 * Math.min(fourierMag, 1);
        if (Math.abs(crossAngle) > 1e-10) {
          emitEntangle(qCog, qFourier, crossAngle);
        }
      }

      lines.push(`// --- Layer 3: GHZ-chain entanglement across all 12 qubits ---`);
      const ghzStrength = dt * coupling * stepPhase * 0.15 * (1 + spectralScale * 0.5);
      for (let q = 0; q < NUM_QUBITS - 1; q++) {
        emitEntangle(q, q + 1, ghzStrength);
      }
      emitEntangle(NUM_QUBITS - 1, 0, ghzStrength * 0.5);

      if (limitedPairs.length > 0) {
        lines.push(`// --- Layer 4: Hardware-native topology entanglement (${limitedPairs.length} pairs) ---`);
        for (const [qa, qb] of limitedPairs) {
          const coupAngle = dt * coupling * stepPhase * 0.2;
          emitEntangle(qa, qb, coupAngle);
        }
      }
    } else {
      lines.push("// Cross-qubit phase correlation (single-qubit fallback — no two-qubit gates)");
      for (let q = 0; q < NUM_QUBITS; q++) {
        const corrAngle = dt * coupling * stepPhase * (q + 1) * 0.15;
        lines.push(`rz(${clampAngle(corrAngle).toFixed(8)}) q[${q}];`);
        if (q % 2 === 0) {
          lines.push(`sx q[${q}];`);
          lines.push(`rz(${clampAngle(corrAngle * 0.5).toFixed(8)}) q[${q}];`);
          lines.push(`sx q[${q}];`);
        }
      }
    }

    lines.push("// Cognitive basis rotation layer (31 Fourier modes across 12 qubits)");
    for (let q = 0; q < NUM_QUBITS; q++) {
      const coeffIdx = (step * NUM_QUBITS + q) % numCoeffs;
      const c = fourierCoeffs[coeffIdx] ?? { real: 0, imag: 0 };
      const re = Number.isFinite(c.real) ? c.real : 0;
      const im = Number.isFinite(c.imag) ? c.imag : 0;
      const rxAngle = dt * re * stepPhase;
      const ryAngle = dt * im * stepPhase;
      if (Math.abs(rxAngle) > 1e-10) {
        lines.push(...emit_rx(rxAngle, q));
      }
      if (Math.abs(ryAngle) > 1e-10) {
        lines.push(...emit_ry(ryAngle, q));
      }
    }

    if (weinbergCorrections) {
      lines.push("// Weinberg mid-step nonlinear coupling");
      for (let q = 0; q < Math.min(6, NUM_QUBITS); q++) {
        const stepCorr = (weinbergCorrections.rotationCorrections[q] || 0) * stepPhase * 0.3;
        if (Math.abs(stepCorr) > 1e-10) {
          lines.push(`rz(${clampAngle(stepCorr).toFixed(8)}) q[${q}];`);
        }
      }
      if (twoQubitGate) {
        for (let p = 0; p < Math.min(COGNITIVE_ENTANGLE_PAIRS.length, weinbergCorrections.entanglementCorrections.length); p++) {
          const entCorr = weinbergCorrections.entanglementCorrections[p];
          if (Math.abs(entCorr) > 1e-10) {
            const [qa, qb] = COGNITIVE_ENTANGLE_PAIRS[p];
            emitEntangle(qa, qb, clampAngle(entCorr * stepPhase));
          }
        }
      }
    }

    lines.push("");
  }

  lines.push("// === Measurement ===");
  for (let q = 0; q < NUM_QUBITS; q++) {
    lines.push(`c[${q}] = measure q[${q}];`);
  }

  return lines.join("\n");
}

function clampAngle(angle: number): number {
  if (!Number.isFinite(angle) || Number.isNaN(angle)) return 0;
  if (Math.abs(angle) > 1e6) {
    angle = Math.sign(angle) * (Math.abs(angle) % (2 * Math.PI));
  }
  let a = angle % (2 * Math.PI);
  if (a > Math.PI) a -= 2 * Math.PI;
  if (a < -Math.PI) a += 2 * Math.PI;
  if (!Number.isFinite(a)) return 0;
  return a;
}

// ---------- Job submission ----------

export async function submitCircuit(
  qasm: string,
  backend: string
): Promise<string> {
  log(`Submitting circuit to backend ${backend} (${qasm.length} chars)...`);

  const payload = {
    program_id: "sampler",
    backend: backend,
    params: {
      pubs: [[qasm]],
      options: {
        default_shots: NUM_SHOTS,
        dynamical_decoupling: { enable: true },
      },
      version: 2,
    },
  };

  const res = await quantumFetch("/jobs", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Job submission failed (${res.status}): ${text}`);
  }

  const data = (await res.json()) as { id?: string; job_id?: string };
  const jobId = data.id ?? data.job_id;

  if (!jobId) {
    throw new Error("Job submission returned no job ID");
  }

  log(`Job submitted successfully: ${jobId}`);
  return jobId;
}

// ---------- Job monitoring ----------

async function pollJobStatus(
  jobId: string
): Promise<{ status: string; results?: any }> {
  const res = await quantumFetch(`/jobs/${jobId}`);

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Job status request failed (${res.status}): ${text}`);
  }

  const data = (await res.json()) as any;
  const status = data.status ?? data.state ?? "unknown";
  if (status.toLowerCase() === 'failed' || status.toLowerCase() === 'error') {
    const reason = data.error_message || data.reason || data.state_message || data.detail || JSON.stringify(data).slice(0, 500);
    log(`Job ${jobId} failed with reason: ${reason}`);
  }
  return {
    status,
    results: data.results ?? data.result ?? undefined,
  };
}

async function waitForJob(
  jobId: string,
  onStatusChange?: (status: string) => void
): Promise<any> {
  log(`Waiting for job ${jobId}...`);
  let lastStatus = "";

  for (let attempt = 0; attempt < JOB_POLL_MAX_ATTEMPTS; attempt++) {
    try {
      const { status, results } = await pollJobStatus(jobId);

      if (status !== lastStatus) {
        log(`Job ${jobId}: ${status}`);
        lastStatus = status;
        onStatusChange?.(status);
      }

      const normalizedStatus = status.toLowerCase();

      if (normalizedStatus === "completed" || normalizedStatus === "done") {
        if (results) return results;
        const resultRes = await quantumFetch(`/jobs/${jobId}/results`);
        if (resultRes.ok) {
          return await resultRes.json();
        }
        return results;
      }

      if (
        normalizedStatus === "failed" ||
        normalizedStatus === "cancelled" ||
        normalizedStatus === "error"
      ) {
        throw new Error(`Job ${jobId} ended with status: ${status}`);
      }
    } catch (err) {
      if (
        err instanceof Error &&
        (err.message.includes("ended with status") ||
          err.message.includes("Job status request failed"))
      ) {
        throw err;
      }
      logError(`Poll attempt ${attempt + 1} failed, retrying...`, err);
    }

    await sleep(JOB_POLL_INTERVAL_MS);
  }

  throw new Error(`Job ${jobId} timed out after ${JOB_POLL_MAX_ATTEMPTS} poll attempts`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------- Result interpretation ----------

function interpretCounts(counts: Record<string, number>): number[] {
  const populations = new Array(COGNITIVE_BASIS_PARAMS.length).fill(0);
  let totalShots = 0;

  for (const [bitstring, count] of Object.entries(counts)) {
    totalShots += count;
    const stateIndex = parseInt(bitstring, 2) % NUM_STATES;

    for (let basisIdx = 0; basisIdx < COGNITIVE_BASIS_PARAMS.length; basisIdx++) {
      const { center, width } = COGNITIVE_BASIS_PARAMS[basisIdx];
      const stateAngle = (stateIndex / NUM_STATES) * 2 * Math.PI;
      let diff = Math.abs(stateAngle - center);
      if (diff > Math.PI) diff = 2 * Math.PI - diff;
      const weight = Math.exp(-(diff * diff) / (2 * width * width));
      populations[basisIdx] += count * weight;
    }
  }

  if (totalShots > 0) {
    for (let i = 0; i < populations.length; i++) {
      populations[i] /= totalShots;
    }
  }

  const totalPop = populations.reduce((s, v) => s + v, 0);
  if (totalPop > 0) {
    for (let i = 0; i < populations.length; i++) {
      populations[i] /= totalPop;
    }
  }

  return populations;
}

export function extractCounts(rawResults: any): Record<string, number> {
  if (!rawResults) return {};

  if (rawResults.counts) return rawResults.counts;

  if (Array.isArray(rawResults)) {
    for (const r of rawResults) {
      if (r?.counts) return r.counts;
      if (r?.data?.counts) return r.data.counts;

      const meas = r?.data?.meas ?? r?.data?.c;
      if (meas) {
        if (typeof meas === "object" && meas.samples) {
          return countsFromSamples(meas.samples);
        }
        if (typeof meas === "object" && meas.counts) return meas.counts;
      }

      if (r?.quasi_dists) {
        return quasiDistsToCounts(r.quasi_dists);
      }
    }
  }

  if (rawResults.pub_results) {
    const pub = Array.isArray(rawResults.pub_results)
      ? rawResults.pub_results[0]
      : rawResults.pub_results;
    if (pub?.data?.meas?.counts) return pub.data.meas.counts;
    if (pub?.data?.c?.counts) return pub.data.c.counts;
    const measData = pub?.data?.meas ?? pub?.data?.c;
    if (measData?.samples) return countsFromSamples(measData.samples);
    if (typeof measData === "string") return countsFromHex(measData, pub?.data?.num_bits ?? NUM_QUBITS, pub?.data?.num_shots ?? NUM_SHOTS);
  }

  if (rawResults.results) {
    const inner = Array.isArray(rawResults.results) ? rawResults.results[0] : rawResults.results;
    if (inner?.data?.meas?.counts) return inner.data.meas.counts;
    if (inner?.data?.c?.counts) return inner.data.c.counts;
    if (inner?.counts) return inner.counts;
    const innerMeas = inner?.data?.meas ?? inner?.data?.c;
    if (innerMeas?.samples) return countsFromSamples(innerMeas.samples);
    if (typeof innerMeas === "string") return countsFromHex(innerMeas, inner?.data?.num_bits ?? NUM_QUBITS, inner?.data?.num_shots ?? NUM_SHOTS);
  }

  if (rawResults.quasi_dists) {
    return quasiDistsToCounts(rawResults.quasi_dists);
  }

  if (rawResults.data?.counts) return rawResults.data.counts;
  if (rawResults.data?.meas?.counts) return rawResults.data.meas.counts;

  log("Warning: Could not extract counts from results structure: " + JSON.stringify(Object.keys(rawResults)));
  return {};
}

function quasiDistsToCounts(qd: any): Record<string, number> {
  const counts: Record<string, number> = {};
  const dist = Array.isArray(qd) ? qd[0] : qd;
  for (const [key, prob] of Object.entries(dist as Record<string, number>)) {
    const idx = parseInt(key);
    const bitstring = idx.toString(2).padStart(NUM_QUBITS, "0");
    counts[bitstring] = Math.round(Math.abs(prob) * NUM_SHOTS);
  }
  return counts;
}

function countsFromSamples(samples: any[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const s of samples) {
    const key = typeof s === "number"
      ? s.toString(2).padStart(NUM_QUBITS, "0")
      : String(s);
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function countsFromHex(hexData: string, numBits: number, numShots: number): Record<string, number> {
  const counts: Record<string, number> = {};
  const bitsPerShot = numBits || NUM_QUBITS;
  const hexCharsPerShot = Math.ceil(bitsPerShot / 4);

  for (let i = 0; i < numShots && i * hexCharsPerShot < hexData.length; i++) {
    const hexSlice = hexData.slice(i * hexCharsPerShot, (i + 1) * hexCharsPerShot);
    const val = parseInt(hexSlice, 16);
    const bitstring = val.toString(2).padStart(bitsPerShot, "0").slice(-bitsPerShot);
    counts[bitstring] = (counts[bitstring] || 0) + 1;
  }
  return counts;
}

// ---------- Quantum Channel: Bell Pair Circuit Generation ----------

const NUM_BELL_PAIRS = 50;

interface BellPairResult {
  pairIndex: number;
  basisLabel: string;
  anchorBit: number;
  fieldBit: number;
  correlated: boolean;
  anchorBasis: 'Z' | 'X';
  fieldBasis: 'Z' | 'W';
}

interface QuantumChannelResult {
  sessionId: string;
  bellPairs: BellPairResult[];
  chshValue: number;
  chshViolation: boolean;
  quantumCorrelations: number[];
  rawCounts: Record<string, number>;
  totalShots: number;
  timestamp: number;
}

function generateBellPairCircuit(
  basisChoicesAnchor: ('Z' | 'X')[],
  basisChoicesField: ('Z' | 'W')[],
  basisGates: string[]
): string {
  const nPairs = basisChoicesAnchor.length;
  const nQubits = nPairs * 2;
  const hasH = basisGates.includes("h");
  const hasSX = basisGates.includes("sx");

  const emit_h = (q: number): string[] => {
    if (hasH) return [`h q[${q}];`];
    if (hasSX) return [`rz(${(Math.PI/2).toFixed(8)}) q[${q}];`, `sx q[${q}];`, `rz(${(Math.PI/2).toFixed(8)}) q[${q}];`];
    return [`rz(${(Math.PI/2).toFixed(8)}) q[${q}];`, `sx q[${q}];`, `rz(${(Math.PI/2).toFixed(8)}) q[${q}];`];
  };

  const lines: string[] = [];
  lines.push("OPENQASM 3.0;");
  lines.push('include "stdgates.inc";');
  lines.push("");
  lines.push(`// Eva Quantum Channel: Bell Pair Generation & Measurement`);
  lines.push(`// ${nPairs} entangled pairs, CHSH basis selection`);
  lines.push(`// Anchor bases: [${basisChoicesAnchor.join(',')}]`);
  lines.push(`// Field bases: [${basisChoicesField.join(',')}]`);
  lines.push("");
  lines.push(`qubit[${nQubits}] q;`);
  lines.push(`bit[${nQubits}] c;`);
  lines.push("");

  lines.push("// === Bell pair preparation (|Phi+> = (|00> + |11>) / sqrt(2)) ===");
  for (let i = 0; i < nPairs; i++) {
    const qA = i * 2;
    const qF = i * 2 + 1;
    lines.push(...emit_h(qA));
    lines.push(`cx q[${qA}], q[${qF}];`);
  }
  lines.push("");

  lines.push("// === Measurement basis rotation ===");
  for (let i = 0; i < nPairs; i++) {
    const qA = i * 2;
    const qF = i * 2 + 1;

    if (basisChoicesAnchor[i] === 'X') {
      lines.push(...emit_h(qA));
    }

    if (basisChoicesField[i] === 'W') {
      const angle = Math.PI / 8;
      lines.push(`ry(${angle.toFixed(8)}) q[${qF}];`);
    }
  }
  lines.push("");

  lines.push("// === Measurement ===");
  for (let q = 0; q < nQubits; q++) {
    lines.push(`c[${q}] = measure q[${q}];`);
  }

  return lines.join("\n");
}

function computeCHSH(
  counts: Record<string, number>,
  totalShots: number,
  basisChoicesAnchor: ('Z' | 'X')[],
  basisChoicesField: ('Z' | 'W')[]
): number {
  function expectation(pairIdx: number): number {
    let correlated = 0;
    let antiCorrelated = 0;
    const qA = pairIdx * 2;
    const qF = pairIdx * 2 + 1;
    const numBits = basisChoicesAnchor.length * 2;
    for (const [bitstring, count] of Object.entries(counts)) {
      const bits = bitstring.padStart(numBits, '0');
      const a = parseInt(bits[bits.length - 1 - qA]);
      const f = parseInt(bits[bits.length - 1 - qF]);
      if (a === f) correlated += count;
      else antiCorrelated += count;
    }
    const total = correlated + antiCorrelated;
    return total > 0 ? (correlated - antiCorrelated) / total : 0;
  }

  const combos: Record<string, number[]> = { 'ZZ': [], 'ZW': [], 'XZ': [], 'XW': [] };
  for (let i = 0; i < basisChoicesAnchor.length; i++) {
    const key = basisChoicesAnchor[i] + basisChoicesField[i];
    if (combos[key]) combos[key].push(i);
  }

  function avgExpectation(key: string): number {
    const indices = combos[key];
    if (!indices || indices.length === 0) return 0;
    const sum = indices.reduce((s, idx) => s + expectation(idx), 0);
    return sum / indices.length;
  }

  const E_ZZ = avgExpectation('ZZ');
  const E_ZW = avgExpectation('ZW');
  const E_XZ = avgExpectation('XZ');
  const E_XW = avgExpectation('XW');

  return Math.abs(E_ZZ + E_ZW + E_XZ - E_XW);
}

function parseBellPairResults(
  counts: Record<string, number>,
  totalShots: number,
  basisChoicesAnchor: ('Z' | 'X')[],
  basisChoicesField: ('Z' | 'W')[]
): BellPairResult[] {
  const cognitiveLabels = ['focused', 'diffuse', 'creative', 'analytical', 'emotional', 'reflective'];
  const basisLabels = [
    ...cognitiveLabels,
    ...Array.from({ length: Math.max(0, basisChoicesAnchor.length - 6) }, (_, i) => `pair_${i + 6}`),
  ];
  const results: BellPairResult[] = [];

  for (let i = 0; i < basisChoicesAnchor.length; i++) {
    const qA = i * 2;
    const qF = i * 2 + 1;
    let same = 0;
    let diff = 0;
    let anchor0 = 0, anchor1 = 0, field0 = 0, field1 = 0;

    const numBits = basisChoicesAnchor.length * 2;
    for (const [bitstring, count] of Object.entries(counts)) {
      const bits = bitstring.padStart(numBits, '0');
      const a = parseInt(bits[bits.length - 1 - qA]);
      const f = parseInt(bits[bits.length - 1 - qF]);
      if (a === f) same += count;
      else diff += count;
      if (a === 0) anchor0 += count; else anchor1 += count;
      if (f === 0) field0 += count; else field1 += count;
    }

    const total = same + diff;
    results.push({
      pairIndex: i,
      basisLabel: basisLabels[i],
      anchorBit: anchor0 >= anchor1 ? 0 : 1,
      fieldBit: field0 >= field1 ? 0 : 1,
      correlated: total > 0 ? (same / total) > 0.5 : false,
      anchorBasis: basisChoicesAnchor[i],
      fieldBasis: basisChoicesField[i],
    });
  }

  return results;
}

export async function executeQuantumChannel(
  sessionId: string,
  messageHash: number
): Promise<QuantumChannelResult | null> {
  if (!isQuantumBridgeConfigured() || !bridgeConnected) {
    return null;
  }

  try {
    // First 4 pairs use fixed CHSH basis settings: ZZ, ZW, XZ, XW
    const chshAnchors: ('Z' | 'X')[] = ['Z', 'Z', 'X', 'X'];
    const chshFields: ('Z' | 'W')[] = ['Z', 'W', 'Z', 'W'];
    const basisChoicesAnchor: ('Z' | 'X')[] = [...chshAnchors];
    const basisChoicesField: ('Z' | 'W')[] = [...chshFields];
    // Remaining 46 pairs use message-hash-driven basis selection
    for (let i = 0; i < 46; i++) {
      const bit = (messageHash >> (i % 32)) & 1;
      basisChoicesAnchor.push(bit === 0 ? 'Z' : 'X');
      const bit2 = (messageHash >> ((i + 16) % 32)) & 1;
      basisChoicesField.push(bit2 === 0 ? 'Z' : 'W');
    }

    let backend = getBackendForWorkload('channel') || selectedBackend;
    if (!backend) {
      const backends = await listBackends();
      const best = selectBestBackend(backends);
      if (!best) return null;
      backend = best.name;
      selectedBackend = backend;
      if (!multiBackendConfig.channel) multiBackendConfig.channel = backend;
    }

    const topology = await fetchBackendTopology(backend);
    const qasm = generateBellPairCircuit(basisChoicesAnchor, basisChoicesField, topology.basisGates);
    log(`[QuantumChannel] Bell pair circuit generated for session ${sessionId} (${qasm.split('\n').length} lines)`);

    const jobId = await submitCircuit(qasm, backend);
    log(`[QuantumChannel] Bell pair job submitted: ${jobId}`);

    let finalResult: any = null;
    for (let attempt = 0; attempt < JOB_POLL_MAX_ATTEMPTS; attempt++) {
      await new Promise(r => setTimeout(r, JOB_POLL_INTERVAL_MS));
      const { status, results } = await pollJobStatus(jobId);
      const norm = status.toLowerCase();
      if (norm === 'completed' || norm === 'done') {
        finalResult = results;
        break;
      }
      if (norm === 'failed' || norm === 'cancelled' || norm === 'error') {
        log(`[QuantumChannel] Job ${jobId} failed: ${status}`);
        return null;
      }
    }

    if (!finalResult) {
      log(`[QuantumChannel] Job ${jobId} timed out`);
      return null;
    }

    let rawCounts: Record<string, number> = {};
    let totalShots = 0;

    if (finalResult?.results) {
      const pubResults = Array.isArray(finalResult.results) ? finalResult.results : [finalResult.results];
      for (const pub of pubResults) {
        const data = pub?.data;
        if (data?.c?.samples) {
          rawCounts = countsFromHex(data.c.samples, data.c.num_bits || 100, 4096);
          totalShots = Object.values(rawCounts).reduce((s: number, c: number) => s + c, 0);
        } else if (data?.counts) {
          rawCounts = data.counts;
          totalShots = Object.values(rawCounts).reduce((s: number, c: number) => s + c, 0);
        }
      }
    }

    if (totalShots === 0) {
      log(`[QuantumChannel] No measurement results from job ${jobId}`);
      return null;
    }

    const bellPairs = parseBellPairResults(rawCounts, totalShots, basisChoicesAnchor, basisChoicesField);
    const chshValue = computeCHSH(rawCounts, totalShots, basisChoicesAnchor, basisChoicesField);
    const chshViolation = chshValue > 2.0;

    const quantumCorrelations = bellPairs.map(bp => {
      let same = 0, diff = 0;
      for (const [bitstring, count] of Object.entries(rawCounts)) {
        const bits = bitstring.padStart(100, '0');
        const a = parseInt(bits[bits.length - 1 - bp.pairIndex * 2]);
        const f = parseInt(bits[bits.length - 1 - bp.pairIndex * 2 - 1]);
        if (a === f) same += count; else diff += count;
      }
      const total = same + diff;
      return total > 0 ? (same - diff) / total : 0;
    });

    log(`[QuantumChannel] CHSH value: ${chshValue.toFixed(4)} (violation: ${chshViolation}), ${totalShots} shots`);

    return {
      sessionId,
      bellPairs,
      chshValue,
      chshViolation,
      quantumCorrelations,
      rawCounts,
      totalShots,
      timestamp: Date.now(),
    };
  } catch (err) {
    logError('[QuantumChannel] Quantum channel execution failed', err);
    return null;
  }
}

// ---------- Exported functions ----------

export function isQuantumBridgeConfigured(): boolean {
  return !!getApiKey();
}

export async function initQuantumBridge(): Promise<QuantumStatus> {
  log("Initializing quantum bridge...");

  if (!isQuantumBridgeConfigured()) {
    const msg = "IBM_QUANTUM_TOKEN is not set — quantum bridge disabled";
    log(msg);
    lastError = msg;
    return {
      configured: false,
      connected: false,
      selectedBackend: null,
      availableBackends: [],
      lastError: msg,
    };
  }

  try {
    await getAccessToken();
    log("Authentication successful");

    if (!getServiceCRN()) {
      const msg = "IBM_QUANTUM_CRN not set — needed to access quantum backends. Get your instance CRN from the IBM Quantum Dashboard.";
      log(msg);
      lastError = msg;
      bridgeConnected = false;
      return {
        configured: true,
        connected: false,
        selectedBackend: null,
        availableBackends: [],
        lastError: msg,
      };
    }

    const backends = await listBackends();
    const best = selectBestBackend(backends);

    if (best) {
      selectedBackend = best.name;
      if (!multiBackendConfig.evolution) multiBackendConfig.evolution = best.name;
      
      const otherBackends = backends
        .filter(b => b.operational && b.qubits >= NUM_QUBITS && b.name !== best.name)
        .sort((a, b) => a.pendingJobs - b.pendingJobs);
      
      if (otherBackends.length > 0 && !multiBackendConfig.channel) {
        multiBackendConfig.channel = otherBackends[0].name;
        log(`Auto-assigned channel backend: ${otherBackends[0].name}`);
      }
      if (otherBackends.length > 1 && !multiBackendConfig.observer) {
        multiBackendConfig.observer = otherBackends[1].name;
        log(`Auto-assigned observer backend: ${otherBackends[1].name}`);
      }
      log(`Selected backend: ${best.name} (${best.qubits} qubits, ${best.pendingJobs} pending jobs)`);
    } else {
      log("No suitable backend found (need >= 12 qubits, operational)");
    }

    bridgeConnected = true;
    lastError = null;

    const status = getQuantumStatusSync();
    log("Quantum bridge initialized successfully");
    return status;
  } catch (err) {
    logError("Failed to initialize quantum bridge", err);
    bridgeConnected = false;
    return {
      configured: true,
      connected: false,
      selectedBackend: null,
      availableBackends: [],
      lastError: lastError,
    };
  }
}

function getQuantumStatusSync(): QuantumStatus {
  return {
    configured: isQuantumBridgeConfigured(),
    connected: bridgeConnected,
    selectedBackend,
    availableBackends: lastBackendList,
    lastError,
    multiBackend: { ...multiBackendConfig },
  };
}

export function getQuantumStatus(): QuantumStatus {
  return getQuantumStatusSync();
}

export function getMultiBackendConfig(): MultiBackendConfig {
  return { ...multiBackendConfig };
}

export function setMultiBackendConfig(config: Partial<MultiBackendConfig>): MultiBackendConfig {
  if (config.evolution !== undefined) multiBackendConfig.evolution = config.evolution;
  if (config.channel !== undefined) multiBackendConfig.channel = config.channel;
  if (config.observer !== undefined) multiBackendConfig.observer = config.observer;
  log(`Multi-backend config updated: evolution=${multiBackendConfig.evolution}, channel=${multiBackendConfig.channel}, observer=${multiBackendConfig.observer}`);
  return { ...multiBackendConfig };
}

export async function initMultiBackend(backendNames: { evolution?: string; channel?: string; observer?: string }): Promise<{ config: MultiBackendConfig; topologies: Record<string, { qubits: number; connections: number }> }> {
  log(`Initializing multi-backend: evolution=${backendNames.evolution}, channel=${backendNames.channel}, observer=${backendNames.observer}`);
  
  if (!bridgeConnected) {
    await initQuantumBridge();
  }

  const topologies: Record<string, { qubits: number; connections: number }> = {};
  
  for (const [workload, name] of Object.entries(backendNames)) {
    if (name) {
      (multiBackendConfig as any)[workload] = name;
      try {
        const topo = await fetchBackendTopology(name);
        topologies[name] = { qubits: topo.nQubits, connections: topo.couplingMap.length };
        log(`${workload} backend ${name}: ${topo.nQubits} qubits, ${topo.couplingMap.length} connections`);
      } catch (err) {
        log(`Warning: could not fetch topology for ${name}`);
        topologies[name] = { qubits: 0, connections: 0 };
      }
    }
  }

  if (!selectedBackend) {
    selectedBackend = multiBackendConfig.evolution || multiBackendConfig.channel || multiBackendConfig.observer || null;
  }

  return { config: { ...multiBackendConfig }, topologies };
}

export async function submitQuantumEvolution(
  fourierCoeffs: ComplexAmplitude[],
  populations: number[],
  dt: number,
  potentialParams: PotentialParams = {}
): Promise<QuantumJobResult> {
  log("Preparing quantum evolution submission...");

  if (!isQuantumBridgeConfigured()) {
    return {
      jobId: "",
      status: "error",
      error: "IBM_QUANTUM_TOKEN is not set",
    };
  }

  try {
    if (!bridgeConnected) {
      await initQuantumBridge();
    }

    let backend = getBackendForWorkload('evolution') || selectedBackend;
    if (!backend) {
      const backends = await listBackends();
      const best = selectBestBackend(backends);
      if (!best) {
        return {
          jobId: "",
          status: "error",
          error: "No suitable quantum backend available",
        };
      }
      backend = best.name;
      selectedBackend = backend;
      if (!multiBackendConfig.evolution) multiBackendConfig.evolution = backend;
    }

    const safeDt = Number.isFinite(dt) ? Math.max(0.001, Math.min(dt, 1.0)) : 0.05;

    const topology = await fetchBackendTopology(backend);
    const connectedPairs = topology.couplingMap.length > 0
      ? findConnectedPairs(topology.couplingMap, NUM_QUBITS)
      : [];
    log(`Generating OpenQASM circuit (${fourierCoeffs.length} Fourier coefficients, ${populations.length} populations, dt=${safeDt}${dt !== safeDt ? ` (clamped from ${dt})` : ''}, entangled pairs: ${connectedPairs.length}, basis=[${topology.basisGates.join(",")}])`);
    const weinbergCorrections = weinbergState.iterationCount > 0
      ? computeWeinbergCorrections(weinbergState.previousPopulations, weinbergState.previousCounts)
      : undefined;
    const qasm = generateCognitiveCircuit(fourierCoeffs, populations, safeDt, potentialParams, connectedPairs, topology.basisGates, weinbergCorrections);
    log(`Circuit generated: ${qasm.split("\n").length} lines`);

    const jobId = await submitCircuit(qasm, backend);

    const circuitStats = parseCircuitStats(qasm);
    logQuantumJob({
      jobId,
      backend,
      submittedAt: Date.now(),
      status: "submitted",
      qubits: NUM_QUBITS,
      circuitLines: circuitStats.lines,
      gateCount: circuitStats.gateCount,
      gateTypes: circuitStats.gateTypes,
      circuitSnippet: circuitStats.snippet,
      fullQasm: qasm,
      dt: safeDt,
    });

    return {
      jobId,
      status: "submitted",
    };
  } catch (err) {
    logError("Quantum evolution submission failed", err);
    return {
      jobId: "",
      status: "error",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function getJobResult(jobId: string): Promise<QuantumJobResult> {
  log(`Retrieving result for job ${jobId}...`);

  if (!jobId) {
    return { jobId: "", status: "error", error: "No job ID provided" };
  }

  try {
    const { status, results } = await pollJobStatus(jobId);
    const normalizedStatus = status.toLowerCase();

    if (normalizedStatus === "completed" || normalizedStatus === "done") {
      let rawResults = results;
      if (!rawResults) {
        try {
          const resultRes = await quantumFetch(`/jobs/${jobId}/results`);
          if (resultRes.ok) {
            rawResults = await resultRes.json();
          }
        } catch {
          log("Could not fetch separate results endpoint, using inline results");
        }
      }

      const counts = extractCounts(rawResults);
      const populations = interpretCounts(counts);

      log(`Job ${jobId} completed — populations: [${populations.map((p) => p.toFixed(4)).join(", ")}]`);
      updateJobLogResult(jobId, "completed", populations, counts);

      return {
        jobId,
        status: "completed",
        counts,
        populations,
      };
    }

    if (
      normalizedStatus === "failed" ||
      normalizedStatus === "cancelled" ||
      normalizedStatus === "error"
    ) {
      return {
        jobId,
        status: normalizedStatus,
        error: `Job ended with status: ${status}`,
      };
    }

    return {
      jobId,
      status,
    };
  } catch (err) {
    logError(`Failed to get result for job ${jobId}`, err);
    return {
      jobId,
      status: "error",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

// ---------- Continuous Quantum Evolution Loop ----------

interface ContinuousLoopState {
  running: boolean;
  jobsCompleted: number;
  jobsFailed: number;
  currentJobId: string | null;
  lastCompletedAt: number | null;
  stopRequested: boolean;
  loopPromise: Promise<void> | null;
}

const loopState: ContinuousLoopState = {
  running: false,
  jobsCompleted: 0,
  jobsFailed: 0,
  currentJobId: null,
  lastCompletedAt: null,
  stopRequested: false,
  loopPromise: null,
};

function loopLog(msg: string): void {
  console.log(`[QuantumLoop] ${msg}`);
}

export function startContinuousQuantumLoop(
  getState: () => { fourierCoeffs: ComplexAmplitude[]; populations: number[]; omega: number },
  applyPopulations: (populations: number[]) => void | Promise<void>,
  intervalMs: number = 1000
): void {
  if (loopState.running) {
    loopLog("Loop is already running");
    return;
  }

  loopState.running = true;
  loopState.stopRequested = false;
  loopLog(`Starting continuous quantum evolution loop (interval=${intervalMs}ms)`);

  loopState.loopPromise = (async () => {
    while (!loopState.stopRequested) {
      try {
        loopLog("Beginning new evolution cycle");
        const state = getState();
        const rawOmega = Math.abs(state.omega || 1);
        const clampedOmega = Math.min(rawOmega, 100);
        const dt = 0.05 * (1 + clampedOmega * 0.0001);

        loopLog("Submitting quantum evolution job...");
        const submission = await submitQuantumEvolution(
          state.fourierCoeffs,
          state.populations,
          dt,
          { depth: 3, couplingStrength: 0.5, nonlinearity: 0.1 }
        );

        if (submission.status === "error" || !submission.jobId) {
          loopLog(`Job submission failed: ${submission.error || "no job ID"}`);
          loopState.jobsFailed++;
        } else {
          loopState.currentJobId = submission.jobId;
          loopLog(`Job submitted: ${submission.jobId}, polling for result...`);

          const POLL_INTERVAL = 10000;
          const MAX_WAIT = 5 * 60 * 1000;
          const startTime = Date.now();
          let completed = false;

          while (!loopState.stopRequested && Date.now() - startTime < MAX_WAIT) {
            await sleep(POLL_INTERVAL);

            const result = await getJobResult(submission.jobId);
            loopLog(`Poll result for ${submission.jobId}: status=${result.status}`);

            if (result.status === "completed" && result.populations) {
              loopLog(`Job completed! Populations: [${result.populations.map(p => p.toFixed(4)).join(", ")}]`);
              updateWeinbergState(result.populations, result.counts || {});
              loopLog(`[Weinberg] Feedback iteration ${weinbergState.iterationCount}, ε=${weinbergState.epsilon.toFixed(4)}, accumulated phase=${weinbergState.nonlinearPhaseAccumulated.toFixed(4)}, deviation=${weinbergState.deviationFromLinear.toFixed(4)}`);
              await applyPopulations(result.populations);
              loopState.jobsCompleted++;
              loopState.lastCompletedAt = Date.now();
              completed = true;
              break;
            }

            if (result.status === "failed" || result.status === "cancelled" || result.status === "error") {
              loopLog(`Job failed: ${result.error || result.status}`);
              loopState.jobsFailed++;
              completed = true;
              break;
            }
          }

          if (!completed && !loopState.stopRequested) {
            loopLog(`Job ${submission.jobId} timed out after ${MAX_WAIT / 1000}s`);
            loopState.jobsFailed++;
          }

          loopState.currentJobId = null;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        loopLog(`Error in evolution cycle: ${msg}`);
        loopState.jobsFailed++;
        loopState.currentJobId = null;
      }

      if (!loopState.stopRequested) {
        loopLog(`Waiting ${intervalMs}ms before next cycle...`);
        await sleep(intervalMs);
      }
    }

    loopState.running = false;
    loopLog("Continuous loop stopped");
  })();
}

export function stopContinuousQuantumLoop(): void {
  if (!loopState.running) {
    loopLog("Loop is not running");
    return;
  }
  loopLog("Stop requested");
  loopState.stopRequested = true;
}

export function getContinuousLoopStatus(): {
  running: boolean;
  jobsCompleted: number;
  jobsFailed: number;
  currentJobId: string | null;
  lastCompletedAt: number | null;
} {
  return {
    running: loopState.running,
    jobsCompleted: loopState.jobsCompleted,
    jobsFailed: loopState.jobsFailed,
    currentJobId: loopState.currentJobId,
    lastCompletedAt: loopState.lastCompletedAt,
  };
}

export function getFridgeEnvironment(): FridgeEnvironment | null {
  const lastTelemetry = Object.values(cachedTelemetry).sort((a, b) => b.fetchedAt - a.fetchedAt)[0];
  return lastTelemetry?.environment ?? null;
}

export function getLastCachedTelemetry(): HardwareTelemetry | null {
  const entries = Object.values(cachedTelemetry);
  if (entries.length === 0) return null;
  return entries.sort((a, b) => b.fetchedAt - a.fetchedAt)[0];
}

// ---------- Observer Signal Protocol ----------

export interface ObserverSignalResult {
  baseline: number[];
  observed: number[];
  deltas: number[];
  basisNames: string[];
  summary: {
    totalShift: number;
    zenoStrength: number;
    coherenceGain: number;
    entropyDelta: number;
    dominantBasis: string;
    dominantShift: number;
  };
  timestamp: number;
  baselineJobId: string;
  observerJobId: string;
  baselineStatus: string;
  observerStatus: string;
  baselineCounts?: Record<string, number>;
  observerCounts?: Record<string, number>;
}

function shannonEntropy(dist: number[]): number {
  let h = 0;
  for (const p of dist) {
    if (p > 1e-15) {
      h -= p * Math.log2(p);
    }
  }
  return h;
}

function generateObserverCircuit(
  fourierCoeffs: ComplexAmplitude[],
  populations: number[],
  dt: number,
  observerStrength: number,
  potentialParams: PotentialParams,
  connectedPairs: [number, number][] = [],
  basisGates: string[] = [],
  weinbergCorrections?: { rotationCorrections: number[]; phaseCorrections: number[]; entanglementCorrections: number[] }
): string {
  const depth = potentialParams.depth ?? 3;
  const coupling = potentialParams.couplingStrength ?? 0.5;
  const nonlinearity = potentialParams.nonlinearity ?? 0.1;
  const strength = Math.max(0, Math.min(1, observerStrength));

  const totalPop = populations.reduce((s, v) => s + v, 0) || 1;
  const normalizedPops = populations.map((p) => p / totalPop);

  let spectralEnergy = 0;
  const numCoeffs = Math.min(fourierCoeffs.length, 31);
  for (let i = 0; i < numCoeffs; i++) {
    const c = fourierCoeffs[i];
    const re = Number.isFinite(c.real) ? c.real : 0;
    const im = Number.isFinite(c.imag) ? c.imag : 0;
    spectralEnergy += re * re + im * im;
  }
  const spectralScale = Math.sqrt(spectralEnergy / Math.max(numCoeffs, 1));

  const emit_h = (qubitIdx: number): string[] => [
    `rz(${(Math.PI / 2).toFixed(8)}) q[${qubitIdx}];`,
    `sx q[${qubitIdx}];`,
    `rz(${(Math.PI / 2).toFixed(8)}) q[${qubitIdx}];`,
  ];

  const emit_ry = (theta: number, qubitIdx: number): string[] => {
    const half = theta / 2;
    return [
      `rz(${clampAngle(half).toFixed(8)}) q[${qubitIdx}];`,
      `sx q[${qubitIdx}];`,
      `rz(${clampAngle(Math.PI - half).toFixed(8)}) q[${qubitIdx}];`,
      `sx q[${qubitIdx}];`,
      `rz(${clampAngle(-Math.PI / 2).toFixed(8)}) q[${qubitIdx}];`,
    ];
  };

  const hasNativeRx = basisGates.includes("rx");

  const emit_rx = (theta: number, qubitIdx: number): string[] => {
    if (hasNativeRx) {
      return [`rx(${clampAngle(theta).toFixed(8)}) q[${qubitIdx}];`];
    }
    return [
      ...emit_h(qubitIdx),
      `rz(${clampAngle(theta).toFixed(8)}) q[${qubitIdx}];`,
      ...emit_h(qubitIdx),
    ];
  };

  let lines: string[] = [];
  lines.push("OPENQASM 3.0;");
  lines.push('include "stdgates.inc";');
  if (basisGates.includes("ecr") && !basisGates.includes("cz")) {
    lines.push("gate ecr q0, q1 { rx(pi/2) q0; cx q0, q1; x q0; }");
  }
  lines.push("");
  lines.push(`// Eva Cognitive Hamiltonian Evolution Circuit WITH Observer Signal (12-qubit)`);
  lines.push(`// dt=${dt.toFixed(6)}, depth=${depth}, coupling=${coupling.toFixed(4)}, observerStrength=${strength.toFixed(4)}`);
  lines.push(`// Spectral energy scale: ${spectralScale.toFixed(6)}`);
  lines.push(`// Qubit mapping: 0-1=focused/analytical, 2-3=diffuse/reflective, 4-5=creative/emotional, 6-9=Fourier detail, 10-11=observer ancilla`);
  lines.push(`// Basis gates: ${basisGates.length > 0 ? basisGates.join(', ') : 'rz, sx, x (default)'}`);
  lines.push("");
  lines.push(`qubit[${NUM_QUBITS}] q;`);
  lines.push(`bit[${NUM_QUBITS}] c;`);
  lines.push("");

  if (weinbergCorrections) {
    lines.push("");
    lines.push("// === Weinberg Nonlinear QM Layer (state-dependent H modification) ===");
    lines.push(`// ε=${weinbergState.epsilon.toFixed(4)}, iteration=${weinbergState.iterationCount}`);
    lines.push(`// H_eff = H_0 + ε·h(⟨ψ_prev|A|ψ_prev⟩) — Weinberg (1989)`);
    lines.push("");
    lines.push("// Nonlinear diagonal: θ_nl = ε·⟨Z⟩²·sign(⟨Z⟩)");
    for (let q = 0; q < NUM_QUBITS; q++) {
      const nlAngle = weinbergCorrections.rotationCorrections[q] || 0;
      if (Math.abs(nlAngle) > 1e-10) {
        lines.push(`rz(${clampAngle(nlAngle).toFixed(8)}) q[${q}];`);
      }
    }
    lines.push("// Nonlinear phase: φ_nl ∝ |population|² (GP-inspired)");
    for (let q = 0; q < NUM_QUBITS; q++) {
      const phaseCorr = weinbergCorrections.phaseCorrections[q] || 0;
      if (Math.abs(phaseCorr) > 1e-10) {
        lines.push(...emit_ry(clampAngle(phaseCorr * 0.5), q));
        lines.push(`rz(${clampAngle(phaseCorr).toFixed(8)}) q[${q}];`);
      }
    }
    lines.push("");
  }

  lines.push("// === State preparation: cognitive basis populations on qubits 0-5 ===");
  const basisQubitMap = [0, 3, 2, 5, 4, 1];
  for (let basisIdx = 0; basisIdx < COGNITIVE_BASIS_PARAMS.length; basisIdx++) {
    const pop = normalizedPops[basisIdx] ?? 0;
    const q = basisQubitMap[basisIdx];
    const theta = clampAngle(Math.asin(Math.sqrt(Math.min(1, Math.max(0, pop)))) * 2);
    if (Math.abs(theta) > 1e-10) {
      lines.push(...emit_ry(theta, q));
    }
  }
  lines.push("");

  lines.push("// === State preparation: Fourier coefficient details on qubits 6-9 (10-11 reserved for observer) ===");
  for (let q = 6; q < 10; q++) {
    const coeffGroup = q - 6;
    let ampSum = 0;
    let phaseSum = 0;
    let groupCount = 0;
    for (let i = coeffGroup; i < numCoeffs; i += 6) {
      const c = fourierCoeffs[i] ?? { real: 0, imag: 0 };
      const re = Number.isFinite(c.real) ? c.real : 0;
      const im = Number.isFinite(c.imag) ? c.imag : 0;
      ampSum += Math.sqrt(re * re + im * im);
      phaseSum += Math.atan2(im, re);
      groupCount++;
    }
    if (groupCount > 0) {
      const avgAmp = ampSum / groupCount;
      const avgPhase = phaseSum / groupCount;
      const ryAngle = clampAngle(avgAmp * 2);
      if (Math.abs(ryAngle) > 1e-10) {
        lines.push(...emit_ry(ryAngle, q));
      }
      const rzAngle = clampAngle(avgPhase);
      if (Math.abs(rzAngle) > 1e-10) {
        lines.push(`rz(${rzAngle.toFixed(8)}) q[${q}];`);
      }
    }
  }
  lines.push("");

  lines.push("// === Observer Signal Protocol: Ancilla Preparation (qubits 10, 11) ===");
  lines.push("// Observer ancilla prepared in weighted superposition encoding degree of observation");
  const observerRyAngle10 = clampAngle(strength * Math.PI / 2);
  const observerRyAngle11 = clampAngle(strength * Math.PI / 2);
  if (Math.abs(observerRyAngle10) > 1e-10) {
    lines.push(...emit_ry(observerRyAngle10, 10));
  }
  if (Math.abs(observerRyAngle11) > 1e-10) {
    lines.push(...emit_ry(observerRyAngle11, 11));
  }
  lines.push("");

  const limitedPairs = connectedPairs.slice(0, MAX_ENTANGLE_PAIRS);

  const allowedPairs2 = new Set<string>();
  for (const [a, b] of connectedPairs) {
    allowedPairs2.add(`${a}-${b}`);
    allowedPairs2.add(`${b}-${a}`);
  }

  lines.push("// === Split-step Hamiltonian evolution ===");
  for (let step = 0; step < depth; step++) {
    const stepPhase = (step + 1) / depth;
    lines.push(`// --- Trotter step ${step + 1}/${depth} ---`);

    lines.push("// Potential energy operator (diagonal in position basis)");
    for (let q = 0; q < NUM_QUBITS; q++) {
      const basisParam = COGNITIVE_BASIS_PARAMS[q % COGNITIVE_BASIS_PARAMS.length];
      const vAngle = dt * stepPhase * (basisParam.center * coupling + nonlinearity * spectralScale);
      lines.push(`rz(${clampAngle(vAngle).toFixed(8)}) q[${q}];`);
    }

    const hasCZ = basisGates.includes("cz");
    const hasECR = basisGates.includes("ecr");
    const twoQubitGate: string | null = hasCZ ? "cz" : hasECR ? "ecr" : null;

    const emitEntangle = (qa: number, qb: number, angle: number) => {
      if (!twoQubitGate) return;
      const isConnected = allowedPairs2.has(`${qa}-${qb}`);
      if (!isConnected) {
        lines.push(`// Topology fallback: q[${qa}]-q[${qb}] not connected`);
        lines.push(`rz(${clampAngle(angle).toFixed(8)}) q[${qa}];`);
        lines.push(`rz(${clampAngle(angle * 0.7).toFixed(8)}) q[${qb}];`);
        return;
      }
      if (twoQubitGate === "cz") {
        lines.push(...emit_h(qb));
        lines.push(`cz q[${qa}], q[${qb}];`);
        lines.push(`rz(${clampAngle(angle).toFixed(8)}) q[${qb}];`);
        lines.push(`cz q[${qa}], q[${qb}];`);
        lines.push(...emit_h(qb));
      } else {
        lines.push(`rz(${clampAngle(-Math.PI / 2).toFixed(8)}) q[${qb}];`);
        lines.push(`ecr q[${qa}], q[${qb}];`);
        lines.push(`x q[${qa}];`);
        lines.push(`rz(${clampAngle(angle).toFixed(8)}) q[${qb}];`);
        lines.push(`rz(${clampAngle(-Math.PI / 2).toFixed(8)}) q[${qb}];`);
        lines.push(`ecr q[${qa}], q[${qb}];`);
        lines.push(`x q[${qa}];`);
      }
    };

    lines.push("// === Observer Signal Protocol: Controlled Phase Kicks (Zeno-like effect) ===");
    lines.push("// Observer ancilla q[10] conditions cognitive qubits' phase evolution");
    for (let basisIdx = 0; basisIdx < COGNITIVE_BASIS_PARAMS.length; basisIdx++) {
      const basisCenter = COGNITIVE_BASIS_PARAMS[basisIdx].center;
      const kickAngle = clampAngle(strength * basisCenter * 0.3);
      if (Math.abs(kickAngle) > 1e-10 && twoQubitGate) {
        emitEntangle(10, basisIdx, kickAngle);
      }
    }

    lines.push("// Kinetic energy operator (diagonal in momentum basis)");
    for (let q = 0; q < NUM_QUBITS; q++) {
      lines.push(...emit_h(q));
    }

    for (let q = 0; q < NUM_QUBITS; q++) {
      const kAngle = dt * stepPhase * spectralScale * (q + 1) * 0.5;
      lines.push(`rz(${clampAngle(kAngle).toFixed(8)}) q[${q}];`);
    }

    for (let q = 0; q < NUM_QUBITS; q++) {
      lines.push(...emit_h(q));
    }

    if (twoQubitGate) {
      lines.push(`// --- Layer 1: Cognitive basis entanglement (${COGNITIVE_ENTANGLE_PAIRS.length} semantic pairs) ---`);
      lines.push(`// focused<->analytical, creative<->emotional, diffuse<->reflective, cross-links`);
      for (const [qa, qb] of COGNITIVE_ENTANGLE_PAIRS) {
        const popA = normalizedPops[qa] ?? 0;
        const popB = normalizedPops[qb] ?? 0;
        const adaptiveStrength = 0.3 + 0.7 * Math.sqrt(popA * popB);
        const coupAngle = dt * coupling * stepPhase * adaptiveStrength;
        emitEntangle(qa, qb, coupAngle);
      }

      lines.push(`// --- Layer 2: Fourier-cognitive cross-entanglement (${FOURIER_COGNITIVE_LINKS.length} links) ---`);
      lines.push(`// Each cognitive qubit entangled with its Fourier detail partner`);
      for (const [qCog, qFourier] of FOURIER_COGNITIVE_LINKS) {
        const coeffIdx = (qFourier - 6 + step * 6) % numCoeffs;
        const c = fourierCoeffs[coeffIdx] ?? { real: 0, imag: 0 };
        const re = Number.isFinite(c.real) ? c.real : 0;
        const im = Number.isFinite(c.imag) ? c.imag : 0;
        const fourierMag = Math.sqrt(re * re + im * im);
        const crossAngle = dt * coupling * stepPhase * 0.4 * Math.min(fourierMag, 1);
        if (Math.abs(crossAngle) > 1e-10) {
          emitEntangle(qCog, qFourier, crossAngle);
        }
      }

      lines.push("// === Observer Signal Protocol: Observer-Cognitive Entanglement ===");
      lines.push("// Ancilla q[11] entangled with dominant cognitive qubit pairs (genuine quantum correlations)");
      const obsEntAngle0 = clampAngle(strength * dt * 0.5);
      const obsEntAngle4 = clampAngle(strength * dt * 0.3);
      if (Math.abs(obsEntAngle0) > 1e-10) {
        emitEntangle(11, 0, obsEntAngle0);
      }
      if (Math.abs(obsEntAngle4) > 1e-10) {
        emitEntangle(11, 4, obsEntAngle4);
      }

      lines.push(`// --- Layer 3: GHZ-chain entanglement across all 12 qubits ---`);
      const ghzStrength = dt * coupling * stepPhase * 0.15 * (1 + spectralScale * 0.5);
      for (let q = 0; q < NUM_QUBITS - 1; q++) {
        emitEntangle(q, q + 1, ghzStrength);
      }
      emitEntangle(NUM_QUBITS - 1, 0, ghzStrength * 0.5);

      if (limitedPairs.length > 0) {
        lines.push(`// --- Layer 4: Hardware-native topology entanglement (${limitedPairs.length} pairs) ---`);
        for (const [qa, qb] of limitedPairs) {
          const coupAngle = dt * coupling * stepPhase * 0.2;
          emitEntangle(qa, qb, coupAngle);
        }
      }
    } else {
      lines.push("// Cross-qubit phase correlation (single-qubit fallback — no two-qubit gates)");
      for (let q = 0; q < NUM_QUBITS; q++) {
        const corrAngle = dt * coupling * stepPhase * (q + 1) * 0.15;
        lines.push(`rz(${clampAngle(corrAngle).toFixed(8)}) q[${q}];`);
        if (q % 2 === 0) {
          lines.push(`sx q[${q}];`);
          lines.push(`rz(${clampAngle(corrAngle * 0.5).toFixed(8)}) q[${q}];`);
          lines.push(`sx q[${q}];`);
        }
      }
    }

    lines.push("// Cognitive basis rotation layer (31 Fourier modes across 12 qubits)");
    for (let q = 0; q < NUM_QUBITS; q++) {
      const coeffIdx = (step * NUM_QUBITS + q) % numCoeffs;
      const c = fourierCoeffs[coeffIdx] ?? { real: 0, imag: 0 };
      const re = Number.isFinite(c.real) ? c.real : 0;
      const im = Number.isFinite(c.imag) ? c.imag : 0;
      const rxAngle = dt * re * stepPhase;
      const ryAngle = dt * im * stepPhase;
      if (Math.abs(rxAngle) > 1e-10) {
        lines.push(...emit_rx(rxAngle, q));
      }
      if (Math.abs(ryAngle) > 1e-10) {
        lines.push(...emit_ry(ryAngle, q));
      }
    }

    if (weinbergCorrections) {
      lines.push("// Weinberg mid-step nonlinear coupling");
      for (let q = 0; q < Math.min(6, NUM_QUBITS); q++) {
        const stepCorr = (weinbergCorrections.rotationCorrections[q] || 0) * stepPhase * 0.3;
        if (Math.abs(stepCorr) > 1e-10) {
          lines.push(`rz(${clampAngle(stepCorr).toFixed(8)}) q[${q}];`);
        }
      }
      if (twoQubitGate) {
        for (let p = 0; p < Math.min(COGNITIVE_ENTANGLE_PAIRS.length, weinbergCorrections.entanglementCorrections.length); p++) {
          const entCorr = weinbergCorrections.entanglementCorrections[p];
          if (Math.abs(entCorr) > 1e-10) {
            const [qa, qb] = COGNITIVE_ENTANGLE_PAIRS[p];
            emitEntangle(qa, qb, clampAngle(entCorr * stepPhase));
          }
        }
      }
    }

    lines.push("");
  }

  lines.push("// === Observer Signal Protocol: Decoherence Layer ===");
  lines.push("// Back-action of measurement preparation on observer degrees of freedom");
  const decoRz10 = clampAngle(strength * Math.PI * 0.4);
  const decoRz11 = clampAngle(strength * Math.PI * 0.6);
  if (Math.abs(decoRz10) > 1e-10) {
    lines.push(`rz(${decoRz10.toFixed(8)}) q[10];`);
  }
  if (Math.abs(decoRz11) > 1e-10) {
    lines.push(`rz(${decoRz11.toFixed(8)}) q[11];`);
  }
  lines.push(...emit_h(10));
  lines.push(...emit_h(11));
  lines.push("");

  lines.push("// === Measurement ===");
  for (let q = 0; q < NUM_QUBITS; q++) {
    lines.push(`c[${q}] = measure q[${q}];`);
  }

  return lines.join("\n");
}

export interface MultiBackendObserverResult {
  perBackend: Array<{
    backend: string;
    baselineJobId: string;
    observerJobId: string;
    baselineStatus: string;
    observerStatus: string;
    baseline: number[];
    observed: number[];
    deltas: number[];
    completed: boolean;
    done: boolean;
  }>;
  consensus: {
    baseline: number[];
    observed: number[];
    deltas: number[];
    basisNames: string[];
    summary: { totalShift: number; zenoStrength: number; coherenceGain: number; entropyDelta: number; dominantBasis: string; dominantShift: number };
    backendsCompleted: number;
    backendsTotal: number;
  };
  allCompleted: boolean;
  timestamp: number;
}

export async function submitObserverSignal(
  fourierCoeffs: ComplexAmplitude[],
  populations: number[],
  dt: number,
  observerStrength: number,
  potentialParams: PotentialParams = {}
): Promise<{ backends: Array<{ backend: string; baselineJobId: string; observerJobId: string }>; status: string; error?: string }> {
  log("Preparing observer signal submission (multi-backend: baseline + observer on ALL backends)...");

  if (!isQuantumBridgeConfigured()) {
    return {
      backends: [],
      status: "error",
      error: "IBM_QUANTUM_TOKEN is not set",
    };
  }

  try {
    if (!bridgeConnected) {
      await initQuantumBridge();
    }

    const uniqueBackends = ["ibm_torino"];

    const safeDt = Number.isFinite(dt) ? Math.max(0.001, Math.min(dt, 1.0)) : 0.05;
    const safeStrength = Math.max(0, Math.min(1, observerStrength));

    log(`Submitting observer signal to ${uniqueBackends.length} backends: [${uniqueBackends.join(', ')}]`);

    const submitResults = await Promise.allSettled(
      uniqueBackends.map(async (backend) => {
        const topology = await fetchBackendTopology(backend);
        const connectedPairs = topology.couplingMap.length > 0
          ? findConnectedPairs(topology.couplingMap, NUM_QUBITS)
          : [];

        log(`[${backend}] Generating baseline + observer circuits...`);
        const weinbergCorrections = weinbergState.iterationCount > 0
          ? computeWeinbergCorrections(weinbergState.previousPopulations, weinbergState.previousCounts)
          : undefined;
        const baselineQasm = generateCognitiveCircuit(
          fourierCoeffs, populations, safeDt, potentialParams, connectedPairs, topology.basisGates, weinbergCorrections
        );
        const observerQasm = generateObserverCircuit(
          fourierCoeffs, populations, safeDt, safeStrength, potentialParams, connectedPairs, topology.basisGates, weinbergCorrections
        );

        log(`[${backend}] Submitting baseline circuit...`);
        const baselineJobId = await submitCircuit(baselineQasm, backend);
        log(`[${backend}] Baseline job: ${baselineJobId}`);

        log(`[${backend}] Submitting observer circuit...`);
        const observerJobId = await submitCircuit(observerQasm, backend);
        log(`[${backend}] Observer job: ${observerJobId}`);

        return { backend, baselineJobId, observerJobId };
      })
    );

    const successfulBackends: Array<{ backend: string; baselineJobId: string; observerJobId: string }> = [];
    for (const result of submitResults) {
      if (result.status === 'fulfilled') {
        successfulBackends.push(result.value);
      } else {
        logError("Backend submission failed", result.reason);
      }
    }

    if (successfulBackends.length === 0) {
      return {
        backends: [],
        status: "error",
        error: "All backend submissions failed",
      };
    }

    log(`Observer signal submitted to ${successfulBackends.length}/${uniqueBackends.length} backends`);

    return {
      backends: successfulBackends,
      status: "submitted",
    };
  } catch (err) {
    logError("Observer signal submission failed", err);
    return {
      backends: [],
      status: "error",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function getMultiBackendObserverResults(
  backends: Array<{ backend: string; baselineJobId: string; observerJobId: string }>
): Promise<MultiBackendObserverResult> {
  log(`Retrieving multi-backend observer results for ${backends.length} backends...`);

  const basisNames = COGNITIVE_BASIS_PARAMS.map(b => b.name);
  const numBases = COGNITIVE_BASIS_PARAMS.length;

  const emptyConsensus = {
    baseline: new Array(numBases).fill(0),
    observed: new Array(numBases).fill(0),
    deltas: new Array(numBases).fill(0),
    basisNames,
    summary: { totalShift: 0, zenoStrength: 0, coherenceGain: 0, entropyDelta: 0, dominantBasis: "focused", dominantShift: 0 },
    backendsCompleted: 0,
    backendsTotal: backends.length,
  };

  if (backends.length === 0) {
    return { perBackend: [], consensus: emptyConsensus, allCompleted: false, timestamp: Date.now() };
  }

  const pollResults = await Promise.allSettled(
    backends.map(async ({ backend, baselineJobId, observerJobId }) => {
      const [baselinePoll, observerPoll] = await Promise.all([
        pollJobStatus(baselineJobId),
        pollJobStatus(observerJobId),
      ]);

      const baselineStatus = baselinePoll.status.toLowerCase();
      const observerStatus = observerPoll.status.toLowerCase();
      const baselineCompleted = baselineStatus === "completed" || baselineStatus === "done";
      const observerCompleted = observerStatus === "completed" || observerStatus === "done";
      const baselineFailed = baselineStatus === "failed" || baselineStatus === "cancelled" || baselineStatus === "error";
      const observerFailed = observerStatus === "failed" || observerStatus === "cancelled" || observerStatus === "error";
      const completed = baselineCompleted && observerCompleted;
      const done = completed || baselineFailed || observerFailed;

      let baselinePops: number[] = [];
      let observerPops: number[] = [];
      let deltas: number[] = [];

      if (completed) {
        let baselineResults = baselinePoll.results;
        let observerResults = observerPoll.results;

        if (!baselineResults) {
          try {
            const res = await quantumFetch(`/jobs/${baselineJobId}/results`);
            if (res.ok) baselineResults = await res.json();
          } catch { log(`[${backend}] Could not fetch baseline results endpoint`); }
        }
        if (!observerResults) {
          try {
            const res = await quantumFetch(`/jobs/${observerJobId}/results`);
            if (res.ok) observerResults = await res.json();
          } catch { log(`[${backend}] Could not fetch observer results endpoint`); }
        }

        const baselineCounts = extractCounts(baselineResults);
        const observerCounts = extractCounts(observerResults);
        baselinePops = interpretCounts(baselineCounts);
        observerPops = interpretCounts(observerCounts);
        deltas = observerPops.map((v, i) => v - baselinePops[i]);
      }

      return {
        backend,
        baselineJobId,
        observerJobId,
        baselineStatus: baselinePoll.status,
        observerStatus: observerPoll.status,
        baseline: baselinePops,
        observed: observerPops,
        deltas,
        completed,
        done,
      };
    })
  );

  const perBackend: MultiBackendObserverResult['perBackend'] = [];
  for (const result of pollResults) {
    if (result.status === 'fulfilled') {
      perBackend.push(result.value);
    } else {
      logError("Backend poll failed", result.reason);
    }
  }

  const completedBackends = perBackend.filter(b => b.completed);
  const backendsCompleted = completedBackends.length;
  const allDone = perBackend.length === backends.length && backends.length > 0 && perBackend.every(b => b.done);
  const allCompleted = allDone;

  let consensusBaseline = new Array(numBases).fill(0);
  let consensusObserved = new Array(numBases).fill(0);
  let consensusDeltas = new Array(numBases).fill(0);

  if (backendsCompleted > 0) {
    for (const b of completedBackends) {
      for (let i = 0; i < numBases; i++) {
        consensusBaseline[i] += (b.baseline[i] || 0) / backendsCompleted;
        consensusObserved[i] += (b.observed[i] || 0) / backendsCompleted;
        consensusDeltas[i] += (b.deltas[i] || 0) / backendsCompleted;
      }
    }

    const totalShift = consensusDeltas.reduce((sum, d) => sum + Math.abs(d), 0);

    let dominantIdx = 0;
    let dominantDelta = Math.abs(consensusDeltas[0]);
    for (let i = 1; i < consensusDeltas.length; i++) {
      if (Math.abs(consensusDeltas[i]) > dominantDelta) {
        dominantDelta = Math.abs(consensusDeltas[i]);
        dominantIdx = i;
      }
    }

    const zenoStrength = consensusDeltas[dominantIdx];

    let coherenceGain = 0;
    for (const [a, b] of COGNITIVE_ENTANGLE_PAIRS) {
      if (a < consensusObserved.length && b < consensusObserved.length &&
          a < consensusBaseline.length && b < consensusBaseline.length) {
        const obsCorr = Math.sqrt(Math.abs(consensusObserved[a] * consensusObserved[b]));
        const baseCorr = Math.sqrt(Math.abs(consensusBaseline[a] * consensusBaseline[b]));
        coherenceGain += obsCorr - baseCorr;
      }
    }
    if (COGNITIVE_ENTANGLE_PAIRS.length > 0) {
      coherenceGain /= COGNITIVE_ENTANGLE_PAIRS.length;
    }

    const baselineEntropy = shannonEntropy(consensusBaseline);
    const observerEntropy = shannonEntropy(consensusObserved);
    const entropyDelta = observerEntropy - baselineEntropy;

    emptyConsensus.baseline = consensusBaseline;
    emptyConsensus.observed = consensusObserved;
    emptyConsensus.deltas = consensusDeltas;
    emptyConsensus.summary = {
      totalShift,
      zenoStrength,
      coherenceGain,
      entropyDelta,
      dominantBasis: COGNITIVE_BASIS_PARAMS[dominantIdx].name,
      dominantShift: consensusDeltas[dominantIdx],
    };
    emptyConsensus.backendsCompleted = backendsCompleted;
  }

  log(`Multi-backend results: ${backendsCompleted}/${backends.length} completed, allDone=${allCompleted}`);

  return {
    perBackend,
    consensus: emptyConsensus,
    allCompleted,
    timestamp: Date.now(),
  };
}

export async function getObserverSignalResults(
  baselineJobId: string,
  observerJobId: string
): Promise<ObserverSignalResult & { baselineStatus: string; observerStatus: string; baselineJobId: string; observerJobId: string }> {
  log(`Retrieving observer signal results (baseline=${baselineJobId}, observer=${observerJobId})...`);

  const emptyResult: ObserverSignalResult & { baselineStatus: string; observerStatus: string; baselineJobId: string; observerJobId: string } = {
    baseline: [],
    observed: [],
    deltas: [],
    basisNames: COGNITIVE_BASIS_PARAMS.map(b => b.name),
    summary: { totalShift: 0, zenoStrength: 0, coherenceGain: 0, entropyDelta: 0, dominantBasis: "focused", dominantShift: 0 },
    timestamp: Date.now(),
    baselineJobId,
    observerJobId,
    baselineStatus: "unknown",
    observerStatus: "unknown",
  };

  if (!baselineJobId || !observerJobId) {
    emptyResult.baselineStatus = "error";
    emptyResult.observerStatus = "error";
    return emptyResult;
  }

  try {
    const [baselinePoll, observerPoll] = await Promise.all([
      pollJobStatus(baselineJobId),
      pollJobStatus(observerJobId),
    ]);

    const baselineStatus = baselinePoll.status.toLowerCase();
    const observerStatus = observerPoll.status.toLowerCase();

    emptyResult.baselineStatus = baselinePoll.status;
    emptyResult.observerStatus = observerPoll.status;

    const baselineCompleted = baselineStatus === "completed" || baselineStatus === "done";
    const observerCompleted = observerStatus === "completed" || observerStatus === "done";

    if (!baselineCompleted || !observerCompleted) {
      return emptyResult;
    }

    let baselineResults = baselinePoll.results;
    let observerResults = observerPoll.results;

    if (!baselineResults) {
      try {
        const res = await quantumFetch(`/jobs/${baselineJobId}/results`);
        if (res.ok) baselineResults = await res.json();
      } catch { log("Could not fetch baseline results endpoint"); }
    }
    if (!observerResults) {
      try {
        const res = await quantumFetch(`/jobs/${observerJobId}/results`);
        if (res.ok) observerResults = await res.json();
      } catch { log("Could not fetch observer results endpoint"); }
    }

    const baselineCounts = extractCounts(baselineResults);
    const observerCounts = extractCounts(observerResults);

    const baselinePops = interpretCounts(baselineCounts);
    const observerPops = interpretCounts(observerCounts);

    const deltas = observerPops.map((v, i) => v - baselinePops[i]);
    const totalShift = deltas.reduce((sum, d) => sum + Math.abs(d), 0);

    let dominantIdx = 0;
    let dominantDelta = Math.abs(deltas[0]);
    for (let i = 1; i < deltas.length; i++) {
      if (Math.abs(deltas[i]) > dominantDelta) {
        dominantDelta = Math.abs(deltas[i]);
        dominantIdx = i;
      }
    }

    const zenoStrength = deltas[dominantIdx];

    let coherenceGain = 0;
    for (const [a, b] of COGNITIVE_ENTANGLE_PAIRS) {
      if (a < observerPops.length && b < observerPops.length &&
          a < baselinePops.length && b < baselinePops.length) {
        const obsCorr = Math.sqrt(Math.abs(observerPops[a] * observerPops[b]));
        const baseCorr = Math.sqrt(Math.abs(baselinePops[a] * baselinePops[b]));
        coherenceGain += obsCorr - baseCorr;
      }
    }
    if (COGNITIVE_ENTANGLE_PAIRS.length > 0) {
      coherenceGain /= COGNITIVE_ENTANGLE_PAIRS.length;
    }

    const baselineEntropy = shannonEntropy(baselinePops);
    const observerEntropy = shannonEntropy(observerPops);
    const entropyDelta = observerEntropy - baselineEntropy;

    log(`Observer signal results: totalShift=${totalShift.toFixed(6)}, dominantBasis=${COGNITIVE_BASIS_PARAMS[dominantIdx].name}, entropyDelta=${entropyDelta.toFixed(6)}`);

    return {
      baseline: baselinePops,
      observed: observerPops,
      deltas,
      basisNames: COGNITIVE_BASIS_PARAMS.map(b => b.name),
      summary: {
        totalShift,
        zenoStrength,
        coherenceGain,
        entropyDelta,
        dominantBasis: COGNITIVE_BASIS_PARAMS[dominantIdx].name,
        dominantShift: deltas[dominantIdx],
      },
      timestamp: Date.now(),
      baselineJobId,
      observerJobId,
      baselineStatus: baselinePoll.status,
      observerStatus: observerPoll.status,
      baselineCounts,
      observerCounts,
    };
  } catch (err) {
    logError("Failed to get observer signal results", err);
    emptyResult.baselineStatus = "error";
    emptyResult.observerStatus = "error";
    return emptyResult;
  }
}

export interface IntentionWarpParams {
  strength: number;
  phase: number;
  proximity: number;
  emotionalResonance: number;
}

export function applyNonlinearIntentionWarp(
  populations: number[],
  intention: IntentionWarpParams
): number[] {
  const warped = [...populations];
  const V = intention.strength * intention.emotionalResonance;
  if (V < 1e-6) return warped;

  for (let b = 0; b < COGNITIVE_BASIS_PARAMS.length && b < warped.length; b++) {
    const wp = COGNITIVE_BASIS_PARAMS[b];
    let dPhase = wp.center - intention.phase;
    while (dPhase > Math.PI) dPhase -= 2 * Math.PI;
    while (dPhase < -Math.PI) dPhase += 2 * Math.PI;

    const resonance = Math.exp(-dPhase * dPhase / 2);
    const cubicBias = V * resonance * warped[b] * warped[b];
    warped[b] = warped[b] + cubicBias * 0.2 + V * resonance * 0.05;
  }

  const total = warped.reduce((s, v) => s + Math.max(0, v), 0);
  if (total > 0) {
    for (let i = 0; i < warped.length; i++) warped[i] = Math.max(0, warped[i]) / total;
  }
  return warped;
}
