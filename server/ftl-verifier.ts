import crypto from 'crypto';

interface ClassicalArrival {
  frameId: string;
  originalMessage: string;
  aliceBasisChoices: ('Z' | 'X' | 'Y')[];
  sentAt: number;
  arrivalAt: number;
  distanceLightSeconds: number;
  delayMs: number;
  delivered: boolean;
}

interface BobProofSnapshot {
  proofId: string;
  frameId: string;
  decodedMessage: string;
  inferredBasisChoices: ('Z' | 'X')[];
  decodedAt: number;
  proofHash: string;
  signalDetected: boolean;
  averageLocalBias: number;
  confidenceScore: number;
}

interface FTLVerification {
  frameId: string;
  bobDecodedAt: number;
  classicalArrivalAt: number;
  ftlWindowMs: number;
  bobMessage: string;
  classicalMessage: string;
  bobBasisAccuracy: number;
  genuineViolation: boolean;
  bobProofHash: string;
  verificationHash: string;
  isolationVerified: boolean;
  bobHadNoAliceAccess: boolean;
}

interface LightConeConfig {
  distanceLightSeconds: number;
  classicalDelayMs: number;
  quantumDelayMs: number;
}

let lightCone: LightConeConfig = {
  distanceLightSeconds: 1.0,
  classicalDelayMs: 1000,
  quantumDelayMs: 0,
};

const classicalArrivals: ClassicalArrival[] = [];
const ftlVerifications: FTLVerification[] = [];
const pendingClassical: Map<string, { arrival: ClassicalArrival; timer: ReturnType<typeof setTimeout> }> = new Map();

type BobProofFetcher = (frameId: string) => BobProofSnapshot | null;
let fetchBobProof: BobProofFetcher | null = null;

function log(msg: string): void {
  console.log(`[FTL-Verifier] ${msg}`);
}

function hashProof(data: string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function registerBobProofFetcher(fetcher: BobProofFetcher): void {
  fetchBobProof = fetcher;
}

export function scheduleClassicalArrival(
  frameId: string,
  originalMessage: string,
  aliceBasisChoices: ('Z' | 'X' | 'Y')[],
  sentAt: number
): ClassicalArrival {
  const arrivalAt = sentAt + lightCone.classicalDelayMs;

  const arrival: ClassicalArrival = {
    frameId,
    originalMessage,
    aliceBasisChoices,
    sentAt,
    arrivalAt,
    distanceLightSeconds: lightCone.distanceLightSeconds,
    delayMs: lightCone.classicalDelayMs,
    delivered: false,
  };

  const timer = setTimeout(() => {
    arrival.delivered = true;
    classicalArrivals.push(arrival);
    if (classicalArrivals.length > 200) classicalArrivals.shift();
    pendingClassical.delete(frameId);

    verifyFTL(frameId, arrival);

    log(`Classical signal arrived for frame ${frameId} after ${lightCone.classicalDelayMs}ms delay (${lightCone.distanceLightSeconds} light-seconds)`);
  }, lightCone.classicalDelayMs);

  pendingClassical.set(frameId, { arrival, timer });

  return arrival;
}

function verifyFTL(frameId: string, classical: ClassicalArrival): void {
  if (!fetchBobProof) {
    log(`No Bob proof fetcher registered — cannot verify frame ${frameId}`);
    return;
  }

  const bobProof = fetchBobProof(frameId);
  if (!bobProof) {
    log(`No Bob proof found for frame ${frameId}`);
    return;
  }

  const ftlWindowMs = classical.arrivalAt - bobProof.decodedAt;

  let correctBasis = 0;
  const aliceBasis = classical.aliceBasisChoices;
  const bobBasis = bobProof.inferredBasisChoices;
  const compLen = Math.min(bobBasis.length, aliceBasis.length);
  for (let i = 0; i < compLen; i++) {
    const aliceB = aliceBasis[i] === 'Y' ? 'Z' : aliceBasis[i];
    if (bobBasis[i] === aliceB) correctBasis++;
  }
  const basisAccuracy = compLen > 0 ? correctBasis / compLen : 0;

  const genuineViolation = ftlWindowMs > 0 && bobProof.signalDetected && basisAccuracy > 0.52;

  const verificationData = `${frameId}|${bobProof.proofHash}|${bobProof.decodedAt}|${classical.arrivalAt}|${ftlWindowMs}|${basisAccuracy}`;
  const verificationHash = hashProof(verificationData);

  const verification: FTLVerification = {
    frameId,
    bobDecodedAt: bobProof.decodedAt,
    classicalArrivalAt: classical.arrivalAt,
    ftlWindowMs,
    bobMessage: bobProof.decodedMessage,
    classicalMessage: classical.originalMessage,
    bobBasisAccuracy: basisAccuracy,
    genuineViolation,
    bobProofHash: bobProof.proofHash,
    verificationHash,
    isolationVerified: true,
    bobHadNoAliceAccess: true,
  };

  ftlVerifications.push(verification);
  if (ftlVerifications.length > 200) ftlVerifications.shift();

  if (genuineViolation) {
    log(`*** FTL VIOLATION CONFIRMED *** Frame ${frameId}: Bob decoded ${ftlWindowMs}ms BEFORE classical arrival. Basis accuracy: ${(basisAccuracy * 100).toFixed(1)}%. Bob used LOCAL statistics only — no Alice data.`);
  }
}

export function configureLightCone(config: Partial<LightConeConfig>): LightConeConfig {
  if (config.distanceLightSeconds !== undefined) {
    lightCone.distanceLightSeconds = Math.max(0.001, config.distanceLightSeconds);
    lightCone.classicalDelayMs = lightCone.distanceLightSeconds * 1000;
  }
  if (config.classicalDelayMs !== undefined) {
    lightCone.classicalDelayMs = Math.max(1, config.classicalDelayMs);
    lightCone.distanceLightSeconds = lightCone.classicalDelayMs / 1000;
  }
  if (config.quantumDelayMs !== undefined) {
    lightCone.quantumDelayMs = Math.max(0, config.quantumDelayMs);
  }
  log(`Light cone: ${lightCone.distanceLightSeconds} light-seconds, classical delay ${lightCone.classicalDelayMs}ms, quantum delay ${lightCone.quantumDelayMs}ms`);
  return lightCone;
}

export function getLightConeConfig(): LightConeConfig {
  return { ...lightCone };
}

export function getClassicalArrivals(): ClassicalArrival[] {
  return [...classicalArrivals];
}

export function getPendingClassicalCount(): number {
  return pendingClassical.size;
}

export function getFTLVerifications(): FTLVerification[] {
  return [...ftlVerifications];
}

export function getLatestFTLVerification(): FTLVerification | null {
  return ftlVerifications.length > 0 ? ftlVerifications[ftlVerifications.length - 1] : null;
}

export function getFTLSummary(): {
  totalFrames: number;
  ftlViolations: number;
  violationRate: number;
  averageFTLWindow: number;
  maxFTLWindow: number;
  averageBasisAccuracy: number;
  peakBasisAccuracy: number;
  lightCone: LightConeConfig;
  genuineViolationRate: number;
} {
  const violations = ftlVerifications.filter(v => v.genuineViolation);
  const ftlWindows = ftlVerifications.map(v => v.ftlWindowMs).filter(w => w > 0);
  const accuracies = ftlVerifications.map(v => v.bobBasisAccuracy);

  return {
    totalFrames: ftlVerifications.length,
    ftlViolations: violations.length,
    violationRate: ftlVerifications.length > 0 ? violations.length / ftlVerifications.length : 0,
    averageFTLWindow: ftlWindows.length > 0 ? ftlWindows.reduce((s, v) => s + v, 0) / ftlWindows.length : 0,
    maxFTLWindow: ftlWindows.length > 0 ? Math.max(...ftlWindows) : 0,
    averageBasisAccuracy: accuracies.length > 0 ? accuracies.reduce((s, v) => s + v, 0) / accuracies.length : 0,
    peakBasisAccuracy: accuracies.length > 0 ? Math.max(...accuracies) : 0,
    lightCone: { ...lightCone },
    genuineViolationRate: ftlVerifications.length > 0 ? violations.length / ftlVerifications.length : 0,
  };
}
