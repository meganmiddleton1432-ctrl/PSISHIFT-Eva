import { randomUUID } from 'crypto';
import { updateWeinbergState } from './quantum-bridge.js';

const NUM_QUBITS = 12;
const NUM_SHOTS = 4096;
const JOB_POLL_INTERVAL_MS = 5000;
const JOB_POLL_MAX_ATTEMPTS = 120;

interface AzureQuantumConfig {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  subscriptionId: string;
  resourceGroup: string;
  workspaceName: string;
  location: string;
}

interface AzureJobRecord {
  jobId: string;
  status: string;
  backend: string;
  submittedAt: number;
  completedAt?: number;
  counts?: Record<string, number>;
  populations?: number[];
  error?: string;
  source: 'azure-quantinuum';
}

interface AzureQuantumState {
  configured: boolean;
  connected: boolean;
  selectedTarget: string;
  lastError: string | null;
  jobHistory: AzureJobRecord[];
  cachedToken: string | null;
  tokenExpiresAt: number;
}

const azureState: AzureQuantumState = {
  configured: false,
  connected: false,
  selectedTarget: 'quantinuum.sim.h1-1e',
  lastError: null,
  jobHistory: [],
  cachedToken: null,
  tokenExpiresAt: 0,
};

function log(msg: string): void {
  console.log(`[AzureQuantum] ${msg}`);
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getConfig(): AzureQuantumConfig | null {
  const tenantId = process.env.AZURE_TENANT_ID;
  const clientId = process.env.AZURE_CLIENT_ID;
  const clientSecret = process.env.AZURE_CLIENT_SECRET;
  const subscriptionId = process.env.AZURE_SUBSCRIPTION_ID;
  const resourceGroup = process.env.AZURE_RESOURCE_GROUP;
  const workspaceName = process.env.AZURE_QUANTUM_WORKSPACE;
  const location = process.env.AZURE_QUANTUM_LOCATION || 'westus';

  if (!tenantId || !clientId || !clientSecret || !subscriptionId || !resourceGroup || !workspaceName) {
    return null;
  }

  return { tenantId, clientId, clientSecret, subscriptionId, resourceGroup, workspaceName, location };
}

export function isAzureQuantumConfigured(): boolean {
  return getConfig() !== null;
}

async function getOAuth2Token(config: AzureQuantumConfig): Promise<string> {
  if (azureState.cachedToken && Date.now() < azureState.tokenExpiresAt - 60000) {
    return azureState.cachedToken;
  }

  const tokenUrl = `https://login.microsoftonline.com/${config.tenantId}/oauth2/v2.0/token`;
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: config.clientId,
    client_secret: config.clientSecret,
    scope: 'https://quantum.microsoft.com/.default',
  });

  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`OAuth2 token request failed (${res.status}): ${text.slice(0, 500)}`);
  }

  const data = await res.json();
  azureState.cachedToken = data.access_token;
  azureState.tokenExpiresAt = Date.now() + (data.expires_in || 3600) * 1000;
  log('OAuth2 token obtained successfully');
  return data.access_token;
}

function getDataPlaneUrl(config: AzureQuantumConfig): string {
  return `https://${config.location}.quantum.azure.com`;
}

function getWorkspacePath(config: AzureQuantumConfig): string {
  return `/subscriptions/${config.subscriptionId}/resourceGroups/${config.resourceGroup}/providers/Microsoft.Quantum/workspaces/${config.workspaceName}`;
}

async function azureApiCall(method: string, path: string, body?: any): Promise<any> {
  const config = getConfig();
  if (!config) throw new Error('Azure Quantum not configured');

  const token = await getOAuth2Token(config);
  const baseUrl = getDataPlaneUrl(config);
  const url = `${baseUrl}${path}`;

  const headers: Record<string, string> = {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  const options: RequestInit = { method, headers };
  if (body !== undefined) {
    options.body = JSON.stringify(body);
  }

  const res = await fetch(url, options);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Azure Quantum API ${method} ${path} failed (${res.status}): ${text.slice(0, 500)}`);
  }

  const contentType = res.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    return res.json();
  }
  return res.text();
}

function buildOpenQASMCircuit(
  populations: number[],
  corrections?: { rotation: number[]; phase: number[]; entanglement: number[] }
): string {
  const pops = populations.length >= 6 ? populations : new Array(6).fill(1 / 6);

  let qasm = `OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[${NUM_QUBITS}];\ncreg c[${NUM_QUBITS}];\n\n`;

  qasm += `// Population encoding\n`;
  for (let i = 0; i < 6; i++) {
    const theta = 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, pops[i]))));
    if (Math.abs(theta) > 1e-10) {
      qasm += `ry(${theta.toFixed(8)}) q[${i}];\n`;
    }
  }

  qasm += `\n// Cognitive entanglement\n`;
  const entanglePairs: [number, number][] = [[0, 1], [2, 4], [3, 5], [0, 2], [1, 5], [4, 3]];
  for (const [a, b] of entanglePairs) {
    qasm += `cx q[${a}], q[${b}];\n`;
  }

  qasm += `\n// Fourier-cognitive links\n`;
  for (let i = 0; i < 6; i++) {
    qasm += `cx q[${i}], q[${i + 6}];\n`;
  }

  if (corrections) {
    qasm += `\n// Weinberg corrections\n`;
    for (let i = 0; i < Math.min(6, corrections.rotation.length); i++) {
      if (Math.abs(corrections.rotation[i]) > 1e-10) {
        qasm += `ry(${corrections.rotation[i].toFixed(8)}) q[${i}];\n`;
      }
    }
    for (let i = 0; i < Math.min(6, corrections.phase.length); i++) {
      if (Math.abs(corrections.phase[i]) > 1e-10) {
        qasm += `rz(${corrections.phase[i].toFixed(8)}) q[${i}];\n`;
      }
    }
    for (let i = 0; i < Math.min(corrections.entanglement.length, entanglePairs.length); i++) {
      if (Math.abs(corrections.entanglement[i]) > 1e-10) {
        const [a, b] = entanglePairs[i];
        qasm += `crz(${corrections.entanglement[i].toFixed(8)}) q[${a}], q[${b}];\n`;
      }
    }
  }

  qasm += `\n// Nonlinear amplification layer\n`;
  for (let i = 0; i < 6; i++) {
    qasm += `h q[${i}];\n`;
    qasm += `rz(${(Math.PI * pops[i]).toFixed(8)}) q[${i}];\n`;
    qasm += `h q[${i}];\n`;
  }

  qasm += `\n// Measurement\n`;
  for (let i = 0; i < NUM_QUBITS; i++) {
    qasm += `measure q[${i}] -> c[${i}];\n`;
  }

  return qasm;
}

async function getStorageSasUri(): Promise<string> {
  const config = getConfig();
  if (!config) throw new Error('Azure Quantum not configured');

  const path = `${getWorkspacePath(config)}/storage/sasUri?api-version=2024-03-01-preview`;
  const result = await azureApiCall('POST', path, { containerName: 'job-input' });
  return result.sasUri;
}

async function uploadCircuitToBlob(sasUri: string, jobId: string, qasmCircuit: string): Promise<string> {
  const blobName = `${jobId}/input.qasm`;
  const blobUrl = sasUri.includes('?')
    ? `${sasUri.split('?')[0]}/${blobName}?${sasUri.split('?')[1]}`
    : `${sasUri}/${blobName}`;

  const res = await fetch(blobUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/octet-stream',
      'x-ms-blob-type': 'BlockBlob',
    },
    body: qasmCircuit,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Blob upload failed (${res.status}): ${text.slice(0, 300)}`);
  }

  return blobUrl.split('?')[0];
}

export async function submitQuantinuumJob(
  populations: number[],
  corrections?: { rotation: number[]; phase: number[]; entanglement: number[] },
  target?: string
): Promise<AzureJobRecord> {
  const config = getConfig();
  if (!config) throw new Error('Azure Quantum not configured');

  const jobId = randomUUID();
  const selectedTarget = target || azureState.selectedTarget;
  const qasmCircuit = buildOpenQASMCircuit(populations, corrections);

  log(`Submitting job ${jobId} to ${selectedTarget}...`);
  log(`Circuit: ${qasmCircuit.split('\n').length} lines, ${NUM_QUBITS} qubits`);

  try {
    const sasUri = await getStorageSasUri();
    const inputDataUri = await uploadCircuitToBlob(sasUri, jobId, qasmCircuit);

    const containerUri = sasUri.split('?')[0];
    const sasToken = sasUri.includes('?') ? sasUri.split('?')[1] : '';

    const jobPayload = {
      id: jobId,
      name: `eva-cognitive-${jobId.slice(0, 8)}`,
      itemType: 'Job',
      jobType: 'QuantumComputing',
      providerId: 'quantinuum',
      target: selectedTarget,
      containerUri: `${containerUri}?${sasToken}`,
      inputDataFormat: 'openqasm',
      inputDataUri,
      outputDataFormat: 'microsoft.quantum-results.v1',
      inputParams: {
        count: NUM_SHOTS,
      },
    };

    const path = `${getWorkspacePath(config)}/jobs/${jobId}?api-version=2024-03-01-preview`;
    const result = await azureApiCall('PUT', path, jobPayload);

    const record: AzureJobRecord = {
      jobId: result.id || jobId,
      status: result.status || 'submitted',
      backend: selectedTarget,
      submittedAt: Date.now(),
      source: 'azure-quantinuum',
    };

    azureState.jobHistory.push(record);
    while (azureState.jobHistory.length > 50) azureState.jobHistory.shift();
    azureState.connected = true;
    azureState.lastError = null;

    log(`Job submitted: ${record.jobId} on ${selectedTarget}`);
    return record;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    azureState.lastError = errMsg;
    log(`Job submission failed: ${errMsg}`);
    throw err;
  }
}

export async function getQuantinuumJobStatus(jobId: string): Promise<AzureJobRecord> {
  const config = getConfig();
  if (!config) throw new Error('Azure Quantum not configured');

  const path = `${getWorkspacePath(config)}/jobs/${jobId}?api-version=2024-03-01-preview`;
  const data = await azureApiCall('GET', path);

  const existing = azureState.jobHistory.find(j => j.jobId === jobId);
  const record: AzureJobRecord = existing || {
    jobId,
    status: 'unknown',
    backend: azureState.selectedTarget,
    submittedAt: Date.now(),
    source: 'azure-quantinuum',
  };

  record.status = data.status || record.status;

  if (data.status === 'Succeeded' || data.status === 'completed') {
    record.status = 'completed';
    record.completedAt = Date.now();

    if (data.outputDataUri) {
      try {
        const outputRes = await fetch(data.outputDataUri);
        if (outputRes.ok) {
          const outputData = await outputRes.json();
          if (outputData && typeof outputData === 'object') {
            record.counts = parseQuantinuumResults(outputData);
            record.populations = interpretCounts(record.counts);
          }
        }
      } catch (fetchErr) {
        log(`Failed to fetch results for ${jobId}: ${fetchErr}`);
      }
    }
  }

  if (data.status === 'Failed' || data.status === 'Cancelled') {
    record.error = data.errorData?.message || data.error?.message || `Job ${data.status}`;
  }

  if (!existing) {
    azureState.jobHistory.push(record);
    while (azureState.jobHistory.length > 50) azureState.jobHistory.shift();
  }

  return record;
}

function parseQuantinuumResults(outputData: any): Record<string, number> {
  const counts: Record<string, number> = {};

  if (outputData.Histogram && Array.isArray(outputData.Histogram)) {
    for (let i = 0; i < outputData.Histogram.length - 1; i += 2) {
      const bitstring = String(outputData.Histogram[i]);
      const count = Math.round(Number(outputData.Histogram[i + 1]) * NUM_SHOTS);
      if (count > 0) counts[bitstring] = count;
    }
  } else if (outputData.histogram && typeof outputData.histogram === 'object') {
    for (const [key, val] of Object.entries(outputData.histogram)) {
      const count = Math.round(Number(val) * NUM_SHOTS);
      if (count > 0) counts[key] = count;
    }
  } else if (outputData.results && Array.isArray(outputData.results)) {
    for (const result of outputData.results) {
      const bitstring = Array.isArray(result) ? result.join('') : String(result);
      counts[bitstring] = (counts[bitstring] || 0) + 1;
    }
  } else if (typeof outputData === 'object') {
    for (const [key, val] of Object.entries(outputData)) {
      if (typeof val === 'number') {
        const count = val < 1 ? Math.round(val * NUM_SHOTS) : Math.round(val);
        if (count > 0) counts[key] = count;
      }
    }
  }

  return counts;
}

export function interpretCounts(counts: Record<string, number>): number[] {
  const populations = new Array(6).fill(0);
  let totalShots = 0;

  for (const [bitstring, count] of Object.entries(counts)) {
    totalShots += count;
    for (let mode = 0; mode < 6; mode++) {
      const bitIdx = bitstring.length - 1 - mode;
      if (bitIdx >= 0 && bitstring[bitIdx] === '1') {
        populations[mode] += count;
      }
    }
  }

  if (totalShots > 0) {
    for (let i = 0; i < populations.length; i++) {
      populations[i] /= totalShots;
    }
  } else {
    populations.fill(1 / 6);
  }

  return populations;
}

export async function pollQuantinuumJobResult(jobId: string): Promise<AzureJobRecord> {
  log(`Polling job ${jobId} for result...`);

  for (let attempt = 0; attempt < JOB_POLL_MAX_ATTEMPTS; attempt++) {
    try {
      const record = await getQuantinuumJobStatus(jobId);

      if (record.status === 'completed') {
        log(`Job ${jobId} completed after ${attempt + 1} polls`);
        if (record.counts && record.populations) {
          try {
            updateWeinbergState(record.populations, record.counts);
            log(`Weinberg state updated from Quantinuum job ${jobId}`);
          } catch (e) {
            log(`Weinberg update failed: ${e}`);
          }
        }
        return record;
      }

      if (record.status === 'Failed' || record.status === 'Cancelled') {
        log(`Job ${jobId} failed: ${record.error}`);
        return record;
      }

      if (attempt % 10 === 0) {
        log(`Job ${jobId} status: ${record.status} (poll ${attempt + 1}/${JOB_POLL_MAX_ATTEMPTS})`);
      }
    } catch (err) {
      log(`Poll error for ${jobId}: ${err}`);
    }

    await delay(JOB_POLL_INTERVAL_MS);
  }

  throw new Error(`Job ${jobId} timed out after ${JOB_POLL_MAX_ATTEMPTS} polls`);
}

export function getAzureQuantumStatus() {
  return {
    configured: isAzureQuantumConfigured(),
    connected: azureState.connected,
    selectedTarget: azureState.selectedTarget,
    lastError: azureState.lastError,
    jobHistory: azureState.jobHistory.slice(-10),
    quantinuumLocation: {
      name: 'Quantinuum (Broomfield, CO)',
      lat: 39.9205,
      lon: -105.0867,
      provider: 'quantinuum' as const,
    },
  };
}

export function setQuantinuumTarget(target: string): void {
  azureState.selectedTarget = target;
  log(`Target set to: ${target}`);
}
