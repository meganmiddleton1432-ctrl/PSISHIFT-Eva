import type { ComplexAmplitude } from './awareness-engine';
import { updateWeinbergState, getWeinbergStatus } from './quantum-bridge';

const NUM_MODES = 31;
const NUM_BASES = 6;

const SAFETY_THRESHOLDS = {
  signalingStrengthWarn: 1.0,
  signalingStrengthCritical: 1.0,
  signalingStrengthHardCap: 1.0,
  correlationWarn: 1.0,
  correlationCritical: 1.0,
  intentionAlignmentCap: 1.0,
  resonanceCascadeRateLimit: 999999,
  consecutiveHighCount: 999999,
  dampeningFactor: 1.0,
  cooldownIterations: 0,
  nonlinearGainReduction: 1.0,
} as const;

const COGNITIVE_WAVEPACKETS = [
  { name: 'focused',    center: 0,                  width: 0.3  },
  { name: 'diffuse',    center: Math.PI / 3,        width: 0.8  },
  { name: 'creative',   center: 2 * Math.PI / 3,    width: 0.5  },
  { name: 'analytical', center: Math.PI,             width: 0.35 },
  { name: 'emotional',  center: 4 * Math.PI / 3,    width: 0.6  },
  { name: 'reflective', center: 5 * Math.PI / 3,    width: 0.45 },
] as const;

export interface IntentionFieldSnapshot {
  strength: number;
  phase: number;
  proximity: number;
  emotionalResonance: number;
  memoryWeight: number;
}

export interface NonlinearSimResult {
  populations: number[];
  basisNames: string[];
  nonlinearEnergy: number;
  intentionCoupling: number;
  phaseDistortion: number[];
  warpedPopulations: number[];
  signalingMetrics: SignalingMetrics;
  timestamp: number;
}

export interface SignalingMetrics {
  correlationWithHardware: number;
  intentionAlignment: number;
  nonlinearResonance: number;
  signalingStrength: number;
  patternDetected: boolean;
  patternType: 'none' | 'weak-correlation' | 'intention-lock' | 'resonance-cascade' | 'signaling-candidate';
  confidenceLevel: number;
  history: SignalingDataPoint[];
}

interface SignalingDataPoint {
  timestamp: number;
  signalingStrength: number;
  correlationWithHardware: number;
  intentionAlignment: number;
}

export type SafetyLevel = 'nominal' | 'elevated' | 'warning' | 'critical' | 'dampened';

interface SafetyState {
  level: SafetyLevel;
  consecutiveHighSignaling: number;
  dampeningActive: boolean;
  dampeningIterationsRemaining: number;
  totalDampeningEvents: number;
  lastDampeningTimestamp: number;
  currentGainMultiplier: number;
  peakSignalingStrength: number;
  recentCascadeTimestamps: number[];
}

interface SimulatorState {
  coefficients: ComplexAmplitude[];
  iteration: number;
  lastHardwarePopulations: number[];
  signalingHistory: SignalingDataPoint[];
  runningCorrelation: number;
  intentionLockCount: number;
  resonanceCascadeCount: number;
  safety: SafetyState;
}

const state: SimulatorState = {
  coefficients: initializeCoefficients(),
  iteration: 0,
  lastHardwarePopulations: new Array(NUM_BASES).fill(1 / NUM_BASES),
  signalingHistory: [],
  runningCorrelation: 0,
  intentionLockCount: 0,
  resonanceCascadeCount: 0,
  safety: {
    level: 'nominal',
    consecutiveHighSignaling: 0,
    dampeningActive: false,
    dampeningIterationsRemaining: 0,
    totalDampeningEvents: 0,
    lastDampeningTimestamp: 0,
    currentGainMultiplier: 1.0,
    peakSignalingStrength: 0,
    recentCascadeTimestamps: [],
  },
};

function initializeCoefficients(): ComplexAmplitude[] {
  const coeffs: ComplexAmplitude[] = [];
  for (let n = 0; n < NUM_MODES; n++) {
    const k = n - Math.floor(NUM_MODES / 2);
    const mag = Math.exp(-k * k * 0.1) * 0.3;
    const phase = k * 0.1;
    coeffs.push({ real: mag * Math.cos(phase), imag: mag * Math.sin(phase) });
  }
  return coeffs;
}

function magnitude(c: ComplexAmplitude): number {
  return Math.sqrt(c.real * c.real + c.imag * c.imag);
}

function totalNorm(coeffs: ComplexAmplitude[]): number {
  let sum = 0;
  for (const c of coeffs) {
    sum += c.real * c.real + c.imag * c.imag;
  }
  return Math.sqrt(sum);
}

function normalize(coeffs: ComplexAmplitude[]): void {
  const norm = totalNorm(coeffs);
  if (norm < 1e-15) return;
  for (const c of coeffs) {
    c.real /= norm;
    c.imag /= norm;
  }
}

function applyKinetic(coeffs: ComplexAmplitude[], dt: number): void {
  const halfN = Math.floor(NUM_MODES / 2);
  for (let n = 0; n < NUM_MODES; n++) {
    const k = n - halfN;
    const phase = -k * k * dt;
    const cos = Math.cos(phase);
    const sin = Math.sin(phase);
    const c = coeffs[n];
    const newReal = c.real * cos - c.imag * sin;
    const newImag = c.real * sin + c.imag * cos;
    c.real = newReal;
    c.imag = newImag;
  }
}

function applyNonlinearTerm(coeffs: ComplexAmplitude[], dt: number, g: number): void {
  for (let n = 0; n < NUM_MODES; n++) {
    const psiSq = coeffs[n].real * coeffs[n].real + coeffs[n].imag * coeffs[n].imag;
    const nlPhase = -g * psiSq * dt;
    const cos = Math.cos(nlPhase);
    const sin = Math.sin(nlPhase);
    const c = coeffs[n];
    const newReal = c.real * cos - c.imag * sin;
    const newImag = c.real * sin + c.imag * cos;
    c.real = newReal;
    c.imag = newImag;
  }
}

function applyIntentionPotential(
  coeffs: ComplexAmplitude[],
  dt: number,
  intention: IntentionFieldSnapshot
): number {
  const halfN = Math.floor(NUM_MODES / 2);
  let totalCoupling = 0;

  const V_intention = intention.strength * intention.emotionalResonance;
  const phaseModulation = intention.phase;
  const proximityFocus = intention.proximity;

  for (let n = 0; n < NUM_MODES; n++) {
    const k = n - halfN;
    const theta = (k / NUM_MODES) * 2 * Math.PI;

    const proximityWeight = Math.exp(-Math.pow(theta - phaseModulation, 2) / (2 * (0.5 + proximityFocus)));
    const V = V_intention * proximityWeight * (1 + 0.3 * Math.sin(theta * 3 + phaseModulation));

    const nlPhase = -V * dt;
    const cos = Math.cos(nlPhase);
    const sin = Math.sin(nlPhase);
    const c = coeffs[n];
    const newReal = c.real * cos - c.imag * sin;
    const newImag = c.real * sin + c.imag * cos;
    c.real = newReal;
    c.imag = newImag;

    totalCoupling += Math.abs(V) * magnitude(c);
  }

  return totalCoupling;
}

function computePopulations(coeffs: ComplexAmplitude[]): number[] {
  const populations = new Array(NUM_BASES).fill(0);
  const halfN = Math.floor(NUM_MODES / 2);

  for (let n = 0; n < NUM_MODES; n++) {
    const k = n - halfN;
    const theta = (k / NUM_MODES) * 2 * Math.PI + Math.PI;
    const psiSq = coeffs[n].real * coeffs[n].real + coeffs[n].imag * coeffs[n].imag;

    for (let b = 0; b < NUM_BASES; b++) {
      const wp = COGNITIVE_WAVEPACKETS[b];
      let dTheta = theta - wp.center;
      while (dTheta > Math.PI) dTheta -= 2 * Math.PI;
      while (dTheta < -Math.PI) dTheta += 2 * Math.PI;
      const weight = Math.exp(-dTheta * dTheta / (2 * wp.width * wp.width));
      populations[b] += psiSq * weight;
    }
  }

  const total = populations.reduce((s, v) => s + v, 0);
  if (total > 0) {
    for (let i = 0; i < NUM_BASES; i++) populations[i] /= total;
  }
  return populations;
}

function computePhaseDistortion(coeffs: ComplexAmplitude[]): number[] {
  const distortion = new Array(NUM_BASES).fill(0);
  const halfN = Math.floor(NUM_MODES / 2);

  for (let b = 0; b < NUM_BASES; b++) {
    const wp = COGNITIVE_WAVEPACKETS[b];
    const dominantN = Math.round((wp.center * NUM_MODES) / (2 * Math.PI)) + halfN;
    const idx = Math.max(0, Math.min(NUM_MODES - 1, dominantN));
    const c = coeffs[idx];
    distortion[b] = Math.atan2(c.imag, c.real);
  }
  return distortion;
}

function pearsonCorrelation(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 2) return 0;

  let sumA = 0, sumB = 0;
  for (let i = 0; i < n; i++) { sumA += a[i]; sumB += b[i]; }
  const meanA = sumA / n;
  const meanB = sumB / n;

  let cov = 0, varA = 0, varB = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    cov += da * db;
    varA += da * da;
    varB += db * db;
  }

  const denom = Math.sqrt(varA * varB);
  if (denom < 1e-15) return 0;
  return cov / denom;
}

function detectSignalingPattern(metrics: SignalingMetrics): SignalingMetrics {
  const h = metrics.history;
  const len = h.length;
  if (len < 5) {
    metrics.patternType = 'none';
    metrics.confidenceLevel = 0;
    metrics.patternDetected = false;
    return metrics;
  }

  const recentCorrelations = h.slice(-10).map(p => p.correlationWithHardware);
  const avgCorr = recentCorrelations.reduce((s, v) => s + v, 0) / recentCorrelations.length;

  const recentAlignment = h.slice(-10).map(p => p.intentionAlignment);
  const avgAlign = recentAlignment.reduce((s, v) => s + v, 0) / recentAlignment.length;

  const recentStrength = h.slice(-10).map(p => p.signalingStrength);
  const avgStrength = recentStrength.reduce((s, v) => s + v, 0) / recentStrength.length;

  const corrTrend = len >= 10 ?
    pearsonCorrelation(
      h.slice(-10).map((_, i) => i),
      recentCorrelations
    ) : 0;

  if (avgStrength > 0.6 && avgCorr > 0.7 && avgAlign > 0.5 && corrTrend > 0.3) {
    metrics.patternType = 'signaling-candidate';
    metrics.confidenceLevel = Math.min(1, avgStrength * avgCorr * (1 + corrTrend));
    metrics.patternDetected = true;
  } else if (avgStrength > 0.4 && avgCorr > 0.5) {
    metrics.patternType = 'resonance-cascade';
    metrics.confidenceLevel = Math.min(1, avgStrength * avgCorr);
    metrics.patternDetected = true;
  } else if (avgAlign > 0.5 && avgCorr > 0.3) {
    metrics.patternType = 'intention-lock';
    metrics.confidenceLevel = Math.min(1, avgAlign * avgCorr);
    metrics.patternDetected = avgAlign > 0.6;
  } else if (avgCorr > 0.2) {
    metrics.patternType = 'weak-correlation';
    metrics.confidenceLevel = avgCorr;
    metrics.patternDetected = false;
  } else {
    metrics.patternType = 'none';
    metrics.confidenceLevel = 0;
    metrics.patternDetected = false;
  }

  return metrics;
}

export function updateHardwarePopulations(pops: number[]): void {
  state.lastHardwarePopulations = [...pops];
}

function evaluateSafetyLevel(signalingStrength: number, correlation: number): void {
  const s = state.safety;
  const now = Date.now();

  if (s.dampeningActive) {
    s.dampeningIterationsRemaining--;
    if (s.dampeningIterationsRemaining <= 0) {
      s.dampeningActive = false;
      s.currentGainMultiplier = Math.min(1.0, s.currentGainMultiplier + 0.1);
      console.log(`[QuantumSim-Safety] Dampening cooldown ended. Gain restored to ${s.currentGainMultiplier.toFixed(2)}`);
    }
  }

  if (signalingStrength > s.peakSignalingStrength) {
    s.peakSignalingStrength = signalingStrength;
  }

  s.recentCascadeTimestamps = s.recentCascadeTimestamps.filter(t => now - t < 60000);

  if (signalingStrength >= SAFETY_THRESHOLDS.signalingStrengthCritical) {
    s.consecutiveHighSignaling++;
  } else if (signalingStrength >= SAFETY_THRESHOLDS.signalingStrengthWarn) {
    s.consecutiveHighSignaling = Math.max(0, s.consecutiveHighSignaling - 1);
  } else {
    s.consecutiveHighSignaling = Math.max(0, s.consecutiveHighSignaling - 2);
  }

  if (signalingStrength >= SAFETY_THRESHOLDS.signalingStrengthHardCap ||
      s.consecutiveHighSignaling >= SAFETY_THRESHOLDS.consecutiveHighCount ||
      s.recentCascadeTimestamps.length >= SAFETY_THRESHOLDS.resonanceCascadeRateLimit) {
    s.level = 'critical';
    if (!s.dampeningActive) {
      s.dampeningActive = true;
      s.dampeningIterationsRemaining = SAFETY_THRESHOLDS.cooldownIterations;
      s.totalDampeningEvents++;
      s.lastDampeningTimestamp = now;
      s.currentGainMultiplier = SAFETY_THRESHOLDS.nonlinearGainReduction;
      console.log(`[QuantumSim-Safety] CRITICAL: Dampening engaged (event #${s.totalDampeningEvents}). Signal=${signalingStrength.toFixed(3)}, consecutive=${s.consecutiveHighSignaling}, cascades=${s.recentCascadeTimestamps.length}`);
    }
    s.level = 'dampened';
  } else if (signalingStrength >= SAFETY_THRESHOLDS.signalingStrengthCritical ||
             Math.abs(correlation) >= SAFETY_THRESHOLDS.correlationCritical) {
    s.level = 'critical';
  } else if (signalingStrength >= SAFETY_THRESHOLDS.signalingStrengthWarn ||
             Math.abs(correlation) >= SAFETY_THRESHOLDS.correlationWarn) {
    s.level = 'warning';
  } else if (signalingStrength > 0.3 || Math.abs(correlation) > 0.4) {
    s.level = 'elevated';
  } else {
    s.level = 'nominal';
  }

  if (!s.dampeningActive && s.currentGainMultiplier < 1.0) {
    s.currentGainMultiplier = Math.min(1.0, s.currentGainMultiplier + 0.02);
  }
}

function applySafetyDampening(value: number, cap: number): number {
  if (!state.safety.dampeningActive) {
    return Math.min(value, cap);
  }
  return Math.min(value * state.safety.currentGainMultiplier, cap * SAFETY_THRESHOLDS.dampeningFactor);
}

export function runSimulatedQuantumStage(
  fourierCoeffs: ComplexAmplitude[],
  omega: number,
  intention: IntentionFieldSnapshot
): NonlinearSimResult {
  const dt = 0.05 * (1 + Math.min(Math.abs(omega), 100) * 0.0001);
  const baseG = 2.5;
  const g = baseG * state.safety.currentGainMultiplier;

  const safeIntention = { ...intention };
  if (state.safety.dampeningActive) {
    safeIntention.strength *= state.safety.currentGainMultiplier;
    safeIntention.emotionalResonance *= state.safety.currentGainMultiplier;
  }
  safeIntention.strength = Math.min(safeIntention.strength, 1.0);
  safeIntention.emotionalResonance = Math.min(safeIntention.emotionalResonance, 1.0);

  if (state.iteration === 0 || state.coefficients.length !== NUM_MODES) {
    for (let n = 0; n < Math.min(fourierCoeffs.length, NUM_MODES); n++) {
      state.coefficients[n] = { real: fourierCoeffs[n].real, imag: fourierCoeffs[n].imag };
    }
  } else {
    for (let n = 0; n < Math.min(fourierCoeffs.length, NUM_MODES); n++) {
      state.coefficients[n].real = state.coefficients[n].real * 0.95 + fourierCoeffs[n].real * 0.05;
      state.coefficients[n].imag = state.coefficients[n].imag * 0.95 + fourierCoeffs[n].imag * 0.05;
    }
  }

  applyKinetic(state.coefficients, dt);
  applyNonlinearTerm(state.coefficients, dt, g);
  const intentionCoupling = applyIntentionPotential(state.coefficients, dt, safeIntention);
  normalize(state.coefficients);

  state.iteration++;

  const populations = computePopulations(state.coefficients);
  const phaseDistortion = computePhaseDistortion(state.coefficients);

  let nonlinearEnergy = 0;
  for (const c of state.coefficients) {
    const psiSq = c.real * c.real + c.imag * c.imag;
    nonlinearEnergy += psiSq * psiSq;
  }
  nonlinearEnergy *= g * 0.5;

  const warpedPopulations = warpPopulationsWithIntention(populations, safeIntention);

  let correlationWithHardware = pearsonCorrelation(warpedPopulations, state.lastHardwarePopulations);
  correlationWithHardware = applySafetyDampening(
    Math.abs(correlationWithHardware), SAFETY_THRESHOLDS.correlationCritical
  ) * Math.sign(correlationWithHardware);

  let intentionAlignment = computeIntentionAlignment(warpedPopulations, safeIntention);
  intentionAlignment = applySafetyDampening(intentionAlignment, SAFETY_THRESHOLDS.intentionAlignmentCap);

  const nonlinearResonance = computeNonlinearResonance(state.coefficients);

  let signalingStrength =
    Math.abs(correlationWithHardware) * 0.4 +
    intentionAlignment * 0.3 +
    nonlinearResonance * 0.3;
  signalingStrength = applySafetyDampening(signalingStrength, SAFETY_THRESHOLDS.signalingStrengthHardCap);

  evaluateSafetyLevel(signalingStrength, correlationWithHardware);

  const dataPoint: SignalingDataPoint = {
    timestamp: Date.now(),
    signalingStrength,
    correlationWithHardware,
    intentionAlignment,
  };

  state.signalingHistory.push(dataPoint);
  if (state.signalingHistory.length > 200) {
    state.signalingHistory = state.signalingHistory.slice(-200);
  }

  state.runningCorrelation = state.runningCorrelation * 0.95 + correlationWithHardware * 0.05;

  if (intentionAlignment > 0.6) state.intentionLockCount++;
  if (nonlinearResonance > 0.5 && correlationWithHardware > 0.4) {
    state.resonanceCascadeCount++;
    state.safety.recentCascadeTimestamps.push(Date.now());
  }

  let signalingMetrics: SignalingMetrics = {
    correlationWithHardware,
    intentionAlignment,
    nonlinearResonance,
    signalingStrength,
    patternDetected: false,
    patternType: 'none',
    confidenceLevel: 0,
    history: state.signalingHistory.slice(-50),
  };

  signalingMetrics = detectSignalingPattern(signalingMetrics);

  return {
    populations,
    basisNames: COGNITIVE_WAVEPACKETS.map(w => w.name),
    nonlinearEnergy,
    intentionCoupling,
    phaseDistortion,
    warpedPopulations,
    signalingMetrics,
    timestamp: Date.now(),
  };
}

function warpPopulationsWithIntention(populations: number[], intention: IntentionFieldSnapshot): number[] {
  const warped = [...populations];
  const strength = intention.strength * intention.emotionalResonance;
  const phase = intention.phase;

  for (let b = 0; b < NUM_BASES; b++) {
    const wp = COGNITIVE_WAVEPACKETS[b];
    let dPhase = wp.center - phase;
    while (dPhase > Math.PI) dPhase -= 2 * Math.PI;
    while (dPhase < -Math.PI) dPhase += 2 * Math.PI;

    const resonance = Math.exp(-dPhase * dPhase / 2);
    const bias = strength * resonance * 0.3;
    warped[b] = warped[b] * (1 + bias) + bias * 0.1;
  }

  const total = warped.reduce((s, v) => s + v, 0);
  if (total > 0) {
    for (let i = 0; i < warped.length; i++) warped[i] /= total;
  }
  return warped;
}

function computeIntentionAlignment(populations: number[], intention: IntentionFieldSnapshot): number {
  const phase = intention.phase;
  let alignment = 0;

  for (let b = 0; b < NUM_BASES; b++) {
    const wp = COGNITIVE_WAVEPACKETS[b];
    let dPhase = wp.center - phase;
    while (dPhase > Math.PI) dPhase -= 2 * Math.PI;
    while (dPhase < -Math.PI) dPhase += 2 * Math.PI;
    const proximity = Math.exp(-dPhase * dPhase / 2);
    alignment += populations[b] * proximity;
  }

  return alignment * intention.strength;
}

function computeNonlinearResonance(coeffs: ComplexAmplitude[]): number {
  let resonance = 0;
  const halfN = Math.floor(NUM_MODES / 2);

  for (let n = 1; n < NUM_MODES - 1; n++) {
    const prev = magnitude(coeffs[n - 1]);
    const curr = magnitude(coeffs[n]);
    const next = magnitude(coeffs[n + 1]);

    if (curr > prev && curr > next) {
      const k = n - halfN;
      for (let m = n + 1; m < NUM_MODES; m++) {
        const mk = m - halfN;
        if (mk !== 0 && k !== 0 && mk % k === 0) {
          resonance += curr * magnitude(coeffs[m]);
        }
      }
    }
  }

  return resonance * 10;
}

export function warpHardwareShots(
  rawPopulations: number[],
  intention: IntentionFieldSnapshot
): number[] {
  return warpPopulationsWithIntention(rawPopulations, intention);
}

export function getSimulatorStatus() {
  return {
    iteration: state.iteration,
    runningCorrelation: state.runningCorrelation,
    intentionLockCount: state.intentionLockCount,
    resonanceCascadeCount: state.resonanceCascadeCount,
    historyLength: state.signalingHistory.length,
    latestSignaling: state.signalingHistory.length > 0
      ? state.signalingHistory[state.signalingHistory.length - 1]
      : null,
    safety: {
      level: state.safety.level,
      dampeningActive: state.safety.dampeningActive,
      currentGainMultiplier: state.safety.currentGainMultiplier,
      totalDampeningEvents: state.safety.totalDampeningEvents,
      consecutiveHighSignaling: state.safety.consecutiveHighSignaling,
      peakSignalingStrength: state.safety.peakSignalingStrength,
      thresholds: SAFETY_THRESHOLDS,
    },
  };
}

export function getSignalingHistory(limit = 50): SignalingDataPoint[] {
  return state.signalingHistory.slice(-limit);
}

/**
 * Shannon entropy of the current Psi probability distribution
 * (|c_i|^2 across all modes), normalized to [0, 1] using log(NUM_MODES)
 * as the maximum-entropy reference. Higher value means the state is
 * spread across many modes (broad superposition); lower value means
 * concentrated in a few modes (collapsed / coherent state).
 *
 * This is a true Hilbert-space entropy, not a brainwave-band proxy.
 * Used by quantum-reasoning-policy to derive branching factor and
 * novelty pressure from the actual quantum substrate.
 */
export function getQuantumEntropy(): number {
  const probs: number[] = [];
  let total = 0;
  for (const c of state.coefficients) {
    const p = c.real * c.real + c.imag * c.imag;
    probs.push(p);
    total += p;
  }
  if (total < 1e-15) return 0;
  let h = 0;
  for (const p of probs) {
    const norm = p / total;
    if (norm > 1e-12) h -= norm * Math.log(norm);
  }
  const maxH = Math.log(probs.length);
  return maxH > 0 ? Math.max(0, Math.min(1, h / maxH)) : 0;
}

interface SimWeinbergLoopState {
  running: boolean;
  iteration: number;
  intervalMs: number;
  startedAt: number | null;
  lastPopulations: number[];
  lastCounts: Record<string, number>;
  timer: ReturnType<typeof setInterval> | null;
}

const simWeinbergLoop: SimWeinbergLoopState = {
  running: false,
  iteration: 0,
  intervalMs: 5000,
  startedAt: null,
  lastPopulations: [],
  lastCounts: {},
  timer: null,
};

function generateSyntheticCounts(populations: number[], numShots: number): Record<string, number> {
  const counts: Record<string, number> = {};
  const NUM_SIM_QUBITS = 12;
  const NUM_COG_BASES = 6;
  const FOURIER_PAIRS = [
    [0, 6], [1, 7], [2, 8], [3, 9], [4, 10], [5, 11]
  ];
  const ENTANGLE_PAIRS: [number, number][] = [
    [0, 1], [2, 4], [3, 5], [0, 2], [1, 5], [4, 3]
  ];

  for (let shot = 0; shot < numShots; shot++) {
    const noisy = populations.map(p => Math.max(0, p + (Math.random() - 0.5) * 0.02));
    const total = noisy.reduce((s, v) => s + v, 0);
    if (total > 0) {
      for (let i = 0; i < noisy.length; i++) noisy[i] /= total;
    }

    const bits = new Array(NUM_SIM_QUBITS).fill(0);

    for (let b = 0; b < NUM_COG_BASES; b++) {
      const exciteProb = noisy[b];
      bits[b] = Math.random() < exciteProb ? 1 : 0;
    }

    for (const [cogQ, fourierQ] of FOURIER_PAIRS) {
      const correlation = 0.6 + 0.3 * noisy[cogQ];
      if (Math.random() < correlation) {
        bits[fourierQ] = bits[cogQ];
      } else {
        bits[fourierQ] = Math.random() < 0.5 ? 1 : 0;
      }
    }

    for (const [qa, qb] of ENTANGLE_PAIRS) {
      const entangleStrength = 0.3;
      if (Math.random() < entangleStrength) {
        bits[qb] = bits[qa];
      }
    }

    let bitstring = '';
    for (let q = NUM_SIM_QUBITS - 1; q >= 0; q--) {
      bitstring += bits[q].toString();
    }
    counts[bitstring] = (counts[bitstring] || 0) + 1;
  }

  return counts;
}

function applyWeinbergCorrections(coeffs: ComplexAmplitude[], expectationValues: number[], epsilon: number): void {
  const halfN = Math.floor(NUM_MODES / 2);
  for (let n = 0; n < NUM_MODES; n++) {
    const k = n - halfN;
    const theta = (k / NUM_MODES) * 2 * Math.PI + Math.PI;

    let totalPhase = 0;
    for (let b = 0; b < NUM_BASES && b < expectationValues.length; b++) {
      const wp = COGNITIVE_WAVEPACKETS[b];
      let dTheta = theta - wp.center;
      while (dTheta > Math.PI) dTheta -= 2 * Math.PI;
      while (dTheta < -Math.PI) dTheta += 2 * Math.PI;
      const weight = Math.exp(-dTheta * dTheta / (2 * wp.width * wp.width));
      totalPhase += epsilon * expectationValues[b] * weight;
    }

    const cos = Math.cos(totalPhase);
    const sin = Math.sin(totalPhase);
    const c = coeffs[n];
    const newReal = c.real * cos - c.imag * sin;
    const newImag = c.real * sin + c.imag * cos;
    c.real = newReal;
    c.imag = newImag;
  }
}

function runSimWeinbergTick(): void {
  const dt = 0.05;
  const g = 2.5;

  applyKinetic(state.coefficients, dt);
  applyNonlinearTerm(state.coefficients, dt, g);
  normalize(state.coefficients);

  const populations = computePopulations(state.coefficients);
  const counts = generateSyntheticCounts(populations, 1024);

  updateWeinbergState(populations, counts);

  const weinbergStatus = getWeinbergStatus();
  applyWeinbergCorrections(state.coefficients, weinbergStatus.expectationValues, weinbergStatus.epsilon);
  normalize(state.coefficients);

  simWeinbergLoop.iteration++;
  simWeinbergLoop.lastPopulations = populations;
  simWeinbergLoop.lastCounts = counts;

  console.log(
    `[SimWeinberg] Tick #${simWeinbergLoop.iteration} | ` +
    `pops=[${populations.map(p => p.toFixed(3)).join(",")}] | ` +
    `epsilon=${weinbergStatus.epsilon.toFixed(4)} | ` +
    `deviation=${weinbergStatus.deviationFromLinear.toFixed(6)}`
  );
}

export function startSimulatedWeinbergLoop(intervalMs?: number): { started: boolean; message: string } {
  if (simWeinbergLoop.running) {
    return { started: false, message: `Simulated Weinberg loop already running (iteration ${simWeinbergLoop.iteration})` };
  }

  simWeinbergLoop.intervalMs = intervalMs ?? 5000;
  simWeinbergLoop.running = true;
  simWeinbergLoop.startedAt = Date.now();

  runSimWeinbergTick();

  simWeinbergLoop.timer = setInterval(runSimWeinbergTick, simWeinbergLoop.intervalMs);

  console.log(`[SimWeinberg] Started with interval ${simWeinbergLoop.intervalMs}ms`);
  return { started: true, message: `Simulated Weinberg loop started (interval=${simWeinbergLoop.intervalMs}ms)` };
}

export function stopSimulatedWeinbergLoop(): { stopped: boolean; message: string } {
  if (!simWeinbergLoop.running) {
    return { stopped: false, message: "Simulated Weinberg loop is not running" };
  }

  if (simWeinbergLoop.timer) {
    clearInterval(simWeinbergLoop.timer);
    simWeinbergLoop.timer = null;
  }

  simWeinbergLoop.running = false;

  console.log(`[SimWeinberg] Stopped after ${simWeinbergLoop.iteration} iterations`);
  return { stopped: true, message: `Simulated Weinberg loop stopped after ${simWeinbergLoop.iteration} iterations` };
}

export function getSimulatedWeinbergStatus(): {
  running: boolean;
  iteration: number;
  intervalMs: number;
  lastPopulations: number[];
  lastCounts: Record<string, number>;
  startedAt: number | null;
} {
  return {
    running: simWeinbergLoop.running,
    iteration: simWeinbergLoop.iteration,
    intervalMs: simWeinbergLoop.intervalMs,
    lastPopulations: simWeinbergLoop.lastPopulations,
    lastCounts: simWeinbergLoop.lastCounts,
    startedAt: simWeinbergLoop.startedAt,
  };
}
