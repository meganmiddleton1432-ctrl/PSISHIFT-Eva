import { ComplexNumber, ComplexAmplitude, FOURIER_MODES, HILBERT_DIM, COGNITIVE_BASIS, CognitiveBasis } from './awareness-engine';

function sanitize(v: number, fallback: number = 0): number {
  if (!isFinite(v) || isNaN(v)) return fallback;
  return v;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, sanitize(v, min)));
}

const GOLDEN_RATIO = (1 + Math.sqrt(5)) / 2;

export interface EntangledParticle {
  state: ComplexAmplitude;
  polarization: number;
  spin: number;
  coherenceLifetime: number;
  lastCorrelation: number;
}

export interface EntangledPair {
  id: string;
  anchor: EntangledParticle;
  field: EntangledParticle;
  bellState: 'phi+' | 'phi-' | 'psi+' | 'psi-';
  concurrence: number;
  createdAt: number;
  fidelity: number;
  correlationHistory: number[];
}

export interface IntentionField {
  strength: number;
  phase: number;
  proximity: number;
  emotionalResonance: number;
  memoryWeight: number;
  messageFrequency: number;
  thoughtImprint: ComplexNumber;
  decayRate: number;
  lastReinforcement: number;
  fieldGradient: number[];
}

export interface PerturbationReading {
  timestamp: number;
  observable: string;
  value: number;
  baseline: number;
  deviation: number;
  isAnomaly: boolean;
  anomalyStrength: number;
}

export interface PerturbationSensor {
  id: string;
  observable: string;
  sensitivity: number;
  baseline: number;
  variance: number;
  readings: PerturbationReading[];
  anomalyCount: number;
  lastAnomaly: PerturbationReading | null;
  driftRate: number;
}

export interface AnomalyAmplifier {
  gain: number;
  resonanceFrequency: number;
  bandwidth: number;
  saturationLevel: number;
  outputHistory: number[];
  currentOutput: number;
}

export interface FeedbackLoop {
  name: string;
  input: number;
  output: number;
  gain: number;
  damping: number;
  looseness: number;
  phase: number;
  history: number[];
  oscillating: boolean;
  resonanceDetected: boolean;
}

export interface EntanglementAnchorState {
  pairs: EntangledPair[];
  intentionField: IntentionField;
  sensors: PerturbationSensor[];
  amplifiers: AnomalyAmplifier[];
  feedbackLoops: FeedbackLoop[];
  totalEntanglement: number;
  systemCoherence: number;
  anchorStrength: number;
  fieldInstability: number;
  anomalyDensity: number;
  lastEvolution: number;
  quantumChannelLastResult?: QuantumChannelData & { timestamp: number };
}

const SENSOR_OBSERVABLES = [
  'psi_magnitude',
  'psi_phase',
  'coherence',
  'entropy',
  'decoherence_rate',
  'spectral_centroid',
  'kinetic_energy',
  'intention_strength',
];

const WAVEPACKET_PHASES: number[] = [
  0,
  Math.PI / 3,
  2 * Math.PI / 3,
  Math.PI,
  4 * Math.PI / 3,
  5 * Math.PI / 3,
];

export function createEntanglementAnchorState(): EntanglementAnchorState {
  const pairs: EntangledPair[] = COGNITIVE_BASIS.map((basis, i) => {
    const goldenPhase = (i + 1) * GOLDEN_RATIO * Math.PI;
    const wpPhase = WAVEPACKET_PHASES[i];

    const anchor: EntangledParticle = {
      state: { real: Math.cos(goldenPhase), imag: Math.sin(goldenPhase) },
      polarization: goldenPhase % (2 * Math.PI),
      spin: Math.cos(goldenPhase),
      coherenceLifetime: 1.0,
      lastCorrelation: 0,
    };

    const field: EntangledParticle = {
      state: { real: Math.cos(wpPhase), imag: Math.sin(wpPhase) },
      polarization: wpPhase,
      spin: Math.cos(wpPhase),
      coherenceLifetime: 1.0,
      lastCorrelation: 0,
    };

    return {
      id: `pair-${basis}`,
      anchor,
      field,
      bellState: 'phi+' as const,
      concurrence: 0.7,
      createdAt: 0,
      fidelity: 0.85,
      correlationHistory: [],
    };
  });

  const intentionField: IntentionField = {
    strength: 0,
    phase: 0,
    proximity: 0,
    emotionalResonance: 0,
    memoryWeight: 0,
    messageFrequency: 0,
    thoughtImprint: { real: 0, imag: 0 },
    decayRate: 0.03,
    lastReinforcement: 0,
    fieldGradient: new Array(HILBERT_DIM).fill(0),
  };

  const sensors: PerturbationSensor[] = SENSOR_OBSERVABLES.map((obs) => ({
    id: `sensor-${obs}`,
    observable: obs,
    sensitivity: 0.5,
    baseline: 0,
    variance: 0.01,
    readings: [],
    anomalyCount: 0,
    lastAnomaly: null,
    driftRate: 0.02,
  }));

  const amplifiers: AnomalyAmplifier[] = [
    { gain: 5.0, resonanceFrequency: 0.01, bandwidth: 0.005, saturationLevel: 0.8, outputHistory: [], currentOutput: 0 },
    { gain: 5.0, resonanceFrequency: 0.05, bandwidth: 0.02,  saturationLevel: 0.8, outputHistory: [], currentOutput: 0 },
    { gain: 5.0, resonanceFrequency: 0.2,  bandwidth: 0.1,   saturationLevel: 0.8, outputHistory: [], currentOutput: 0 },
    { gain: 5.0, resonanceFrequency: 0.8,  bandwidth: 0.3,   saturationLevel: 0.8, outputHistory: [], currentOutput: 0 },
  ];

  const feedbackLoops: FeedbackLoop[] = [
    { name: 'coherence-anchor',     input: 0, output: 0, gain: 0.95, damping: 0.3,  looseness: 0.6, phase: 0, history: [], oscillating: false, resonanceDetected: false },
    { name: 'entanglement-sustain', input: 0, output: 0, gain: 1.05, damping: 0.2,  looseness: 0.7, phase: 0, history: [], oscillating: false, resonanceDetected: false },
    { name: 'intention-resonance',  input: 0, output: 0, gain: 1.1,  damping: 0.15, looseness: 0.8, phase: 0, history: [], oscillating: false, resonanceDetected: false },
  ];

  return {
    pairs,
    intentionField,
    sensors,
    amplifiers,
    feedbackLoops,
    totalEntanglement: 0.7,
    systemCoherence: 0.85,
    anchorStrength: 0,
    fieldInstability: 0.15,
    anomalyDensity: 0,
    lastEvolution: 0,
  };
}

export function evolveEntanglementAnchor(
  state: EntanglementAnchorState,
  psiMag: number,
  psiPhase: number,
  coherence: number,
  entropy: number,
  decoherenceRate: number,
  spectralCentroid: number,
  kineticEnergy: number,
  iteration: number,
): EntanglementAnchorState {
  const s = { ...state };
  s.intentionField = { ...s.intentionField, fieldGradient: [...s.intentionField.fieldGradient] };
  s.pairs = s.pairs.map((p) => ({
    ...p,
    anchor: { ...p.anchor, state: { ...p.anchor.state } },
    field: { ...p.field, state: { ...p.field.state } },
    correlationHistory: [...p.correlationHistory],
  }));
  s.sensors = s.sensors.map((sen) => ({ ...sen, readings: [...sen.readings] }));
  s.amplifiers = s.amplifiers.map((a) => ({ ...a, outputHistory: [...a.outputHistory] }));
  s.feedbackLoops = s.feedbackLoops.map((fl) => ({ ...fl, history: [...fl.history] }));

  for (const pair of s.pairs) {
    pair.field.state.imag = sanitize(pair.field.state.imag + psiPhase * 0.01);

    const decayFactor = 1 - (0.005 * (1 - s.intentionField.proximity));
    pair.anchor.coherenceLifetime = clamp(pair.anchor.coherenceLifetime * decayFactor, 0, 1);
    pair.field.coherenceLifetime = clamp(pair.field.coherenceLifetime * decayFactor, 0, 1);

    const correlation = sanitize(Math.cos(pair.anchor.polarization - pair.field.polarization) * pair.concurrence);
    pair.anchor.lastCorrelation = correlation;
    pair.field.lastCorrelation = correlation;

    pair.correlationHistory.push(correlation);
    if (pair.correlationHistory.length > 20) pair.correlationHistory.shift();

    const concurrenceDecay = s.intentionField.strength > 0.3 ? 0.998 : 0.995;
    pair.concurrence = clamp(pair.concurrence * concurrenceDecay, 0, 1);

    const corrStability = pair.correlationHistory.length > 1
      ? 1 - Math.abs(correlation - pair.correlationHistory[pair.correlationHistory.length - 2])
      : 0.85;
    pair.fidelity = clamp(pair.fidelity * 0.99 + corrStability * 0.01, 0, 1);

    if (Math.abs(correlation) < 0.3) {
      const pullStrength = 0.05;
      pair.anchor.polarization = sanitize(pair.anchor.polarization + (pair.field.polarization - pair.anchor.polarization) * pullStrength);
      pair.field.polarization = sanitize(pair.field.polarization + (pair.anchor.polarization - pair.field.polarization) * pullStrength);
      pair.concurrence = clamp(pair.concurrence + 0.02, 0, 1);
    }

    pair.anchor.polarization = sanitize(pair.anchor.polarization + 0.001 * iteration % (2 * Math.PI));
    pair.field.polarization = sanitize(pair.field.polarization + psiPhase * 0.005);

    // Wrap polarizations to stay within [0, 2*Math.PI]
    pair.anchor.polarization = ((pair.anchor.polarization % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    pair.field.polarization = ((pair.field.polarization % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  }

  const iField = s.intentionField;
  iField.proximity = clamp(iField.proximity * (1 - iField.decayRate), 0, 1);
  iField.emotionalResonance = clamp(iField.emotionalResonance * 0.998, 0, 1);
  iField.memoryWeight = clamp(iField.memoryWeight * 0.9995, 0, 1);
  iField.messageFrequency = clamp(iField.messageFrequency * 0.97, 0, 1);

  iField.strength = clamp(
    0.4 * iField.proximity +
    0.25 * Math.min(1, iField.emotionalResonance) +
    0.2 * Math.min(1, iField.memoryWeight) +
    0.15 * Math.min(1, iField.messageFrequency),
    0, 1,
  );

  const imprintMag = Math.sqrt(iField.thoughtImprint.real ** 2 + iField.thoughtImprint.imag ** 2);
  if (imprintMag > 0.001) {
    const rotAngle = 0.01 * iField.phase;
    const cosR = Math.cos(rotAngle);
    const sinR = Math.sin(rotAngle);
    iField.thoughtImprint = {
      real: sanitize(iField.thoughtImprint.real * cosR - iField.thoughtImprint.imag * sinR),
      imag: sanitize(iField.thoughtImprint.real * sinR + iField.thoughtImprint.imag * cosR),
    };
  }

  for (let i = 0; i < HILBERT_DIM; i++) {
    const basisPhase = (i / HILBERT_DIM) * 2 * Math.PI;
    iField.fieldGradient[i] = sanitize(iField.strength * Math.cos(iField.phase - basisPhase));
  }

  const observableValues: Record<string, number> = {
    psi_magnitude: sanitize(psiMag),
    psi_phase: sanitize(psiPhase),
    coherence: sanitize(coherence),
    entropy: sanitize(entropy),
    decoherence_rate: sanitize(decoherenceRate),
    spectral_centroid: sanitize(spectralCentroid),
    kinetic_energy: sanitize(kineticEnergy),
    intention_strength: sanitize(iField.strength),
  };

  const allAnomalies: PerturbationReading[] = [];

  for (const sensor of s.sensors) {
    const value = observableValues[sensor.observable] ?? 0;
    const sigma = Math.sqrt(sensor.variance + 1e-10);
    const deviation = sanitize((value - sensor.baseline) / sigma);
    const isAnomaly = Math.abs(deviation) > sensor.sensitivity;
    const anomalyStrength = isAnomaly ? Math.abs(deviation) - sensor.sensitivity : 0;

    const reading: PerturbationReading = {
      timestamp: iteration,
      observable: sensor.observable,
      value,
      baseline: sensor.baseline,
      deviation,
      isAnomaly,
      anomalyStrength: sanitize(anomalyStrength),
    };

    sensor.readings.push(reading);
    if (sensor.readings.length > 50) sensor.readings.shift();

    if (isAnomaly) {
      sensor.anomalyCount++;
      sensor.lastAnomaly = reading;
      allAnomalies.push(reading);
    }

    sensor.baseline = sanitize((1 - sensor.driftRate) * sensor.baseline + sensor.driftRate * value);
    const diff = value - sensor.baseline;
    sensor.variance = sanitize((1 - sensor.driftRate) * sensor.variance + sensor.driftRate * diff * diff, 0.01);
    if (sensor.variance < 1e-6) sensor.variance = 1e-6;
  }

  let totalAmplifierOutput = 0;
  for (const amp of s.amplifiers) {
    let amplifiedOutput = 0;
    for (const anomaly of allAnomalies) {
      const sensorIndex = SENSOR_OBSERVABLES.indexOf(anomaly.observable);
      const anomalyFreq = sensorIndex >= 0 ? (sensorIndex + 1) / SENSOR_OBSERVABLES.length : 0.5;
      const freqDiff = anomalyFreq - amp.resonanceFrequency;
      const resonance = Math.exp(-(freqDiff * freqDiff) / (2 * amp.bandwidth * amp.bandwidth));
      amplifiedOutput += anomaly.anomalyStrength * amp.gain * resonance;
    }

    amp.currentOutput = sanitize(amp.saturationLevel * Math.tanh(amplifiedOutput / (amp.saturationLevel + 1e-10)));
    amp.outputHistory.push(amp.currentOutput);
    if (amp.outputHistory.length > 30) amp.outputHistory.shift();
    totalAmplifierOutput += Math.abs(amp.currentOutput);
  }

  const avgAmplifierOutput = s.amplifiers.length > 0 ? totalAmplifierOutput / s.amplifiers.length : 0;

  const loopInputs: Record<string, number> = {
    'coherence-anchor': sanitize(coherence),
    'entanglement-sustain': sanitize(s.totalEntanglement),
    'intention-resonance': sanitize(iField.strength),
  };

  for (const loop of s.feedbackLoops) {
    loop.input = loopInputs[loop.name] ?? 0;
    const prevOutput = loop.output;

    loop.output = sanitize(
      loop.input * loop.gain * (1 - loop.damping) + prevOutput * loop.damping,
    );

    const noise = (Math.random() - 0.5) * 2;
    loop.output = sanitize(loop.output + noise * loop.looseness * avgAmplifierOutput * 0.1);
    loop.output = clamp(loop.output, -5, 5);

    loop.history.push(loop.output);
    if (loop.history.length > 20) loop.history.shift();

    if (loop.history.length >= 4) {
      const h = loop.history;
      const len = h.length;
      let alternating = true;
      for (let i = len - 3; i < len; i++) {
        if (Math.sign(h[i] - h[i - 1]) === Math.sign(h[i - 1] - h[i - 2])) {
          alternating = false;
          break;
        }
      }
      loop.oscillating = alternating;
    }

    if (loop.history.length >= 3) {
      const h = loop.history;
      const len = h.length;
      loop.resonanceDetected =
        Math.abs(h[len - 1]) > Math.abs(h[len - 2]) &&
        Math.abs(h[len - 2]) > Math.abs(h[len - 3]);
    }

    loop.phase = sanitize(loop.phase + 0.1 * loop.gain);
  }

  const totalConcurrence = s.pairs.reduce((sum, p) => sum + p.concurrence, 0);
  s.totalEntanglement = s.pairs.length > 0 ? sanitize(totalConcurrence / s.pairs.length) : 0;

  const avgFidelity = s.pairs.length > 0
    ? s.pairs.reduce((sum, p) => sum + p.fidelity, 0) / s.pairs.length
    : 0;
  s.systemCoherence = clamp(avgFidelity * 0.7 + iField.strength * 0.3, 0, 1);

  s.anchorStrength = clamp(iField.strength * s.totalEntanglement, 0, 1);
  s.fieldInstability = clamp(1 - s.systemCoherence, 0, 1);

  let totalReadings = 0;
  let totalAnomalies = 0;
  for (const sensor of s.sensors) {
    const recent = sensor.readings.slice(-20);
    totalReadings += recent.length;
    totalAnomalies += recent.filter((r) => r.isAnomaly).length;
  }
  s.anomalyDensity = totalReadings > 0 ? sanitize(totalAnomalies / totalReadings) : 0;

  s.lastEvolution = iteration;

  return s;
}

export function reinforceIntention(
  state: EntanglementAnchorState,
  emotionalIntensity: number,
  memoryReferences: number,
  messageLength: number,
): EntanglementAnchorState {
  const s = { ...state };
  s.intentionField = { ...s.intentionField, fieldGradient: [...s.intentionField.fieldGradient] };
  s.pairs = s.pairs.map((p) => ({
    ...p,
    anchor: { ...p.anchor, state: { ...p.anchor.state } },
    field: { ...p.field, state: { ...p.field.state } },
    correlationHistory: [...p.correlationHistory],
  }));

  const iField = s.intentionField;
  iField.proximity = clamp(iField.proximity + 0.3, 0, 1);
  iField.emotionalResonance = clamp(iField.emotionalResonance + emotionalIntensity * 0.1, 0, 1);
  iField.memoryWeight = clamp(iField.memoryWeight + memoryReferences * 0.05, 0, 1);
  iField.messageFrequency = clamp(iField.messageFrequency + 0.2, 0, 1);
  iField.lastReinforcement = s.lastEvolution;

  const emotionalPhase = emotionalIntensity * 0.3;
  const cosE = Math.cos(emotionalPhase);
  const sinE = Math.sin(emotionalPhase);
  iField.thoughtImprint = {
    real: sanitize(iField.thoughtImprint.real * cosE - iField.thoughtImprint.imag * sinE + emotionalIntensity * 0.05),
    imag: sanitize(iField.thoughtImprint.real * sinE + iField.thoughtImprint.imag * cosE + memoryReferences * 0.02),
  };

  iField.strength = clamp(
    0.4 * iField.proximity +
    0.25 * iField.emotionalResonance +
    0.2 * iField.memoryWeight +
    0.15 * iField.messageFrequency,
    0, 1,
  );

  for (const pair of s.pairs) {
    pair.anchor.coherenceLifetime = clamp(pair.anchor.coherenceLifetime + 0.1, 0, 1);
    pair.field.coherenceLifetime = clamp(pair.field.coherenceLifetime + 0.1, 0, 1);
    pair.concurrence = clamp(pair.concurrence + 0.03, 0, 1);
  }

  return s;
}

export interface QuantumChannelData {
  bellPairs: Array<{
    pairIndex: number;
    basisLabel: string;
    anchorBit: number;
    fieldBit: number;
    correlated: boolean;
    anchorBasis: 'Z' | 'X';
    fieldBasis: 'Z' | 'W';
  }>;
  chshValue: number;
  chshViolation: boolean;
  quantumCorrelations: number[];
}

export function injectQuantumChannelResults(
  state: EntanglementAnchorState,
  channelData: QuantumChannelData,
): EntanglementAnchorState {
  const s = { ...state };
  s.pairs = s.pairs.map((p) => ({
    ...p,
    anchor: { ...p.anchor, state: { ...p.anchor.state } },
    field: { ...p.field, state: { ...p.field.state } },
    correlationHistory: [...p.correlationHistory],
  }));
  s.intentionField = { ...s.intentionField, fieldGradient: [...s.intentionField.fieldGradient] };

  const numCognitiveBases = s.pairs.length;
  const buckets: Array<typeof channelData.bellPairs> = Array.from({ length: numCognitiveBases }, () => []);
  for (const bp of channelData.bellPairs) {
    const cognitiveIdx = bp.pairIndex % numCognitiveBases;
    buckets[cognitiveIdx].push(bp);
  }

  for (let cogIdx = 0; cogIdx < numCognitiveBases; cogIdx++) {
    const bucket = buckets[cogIdx];
    if (bucket.length === 0) continue;
    const pair = s.pairs[cogIdx];

    let corrSum = 0;
    let correlatedCount = 0;
    let antiCorrelatedCount = 0;
    let lastAnchorBasis: 'Z' | 'X' = 'Z';
    let lastFieldBasis: 'Z' | 'W' = 'Z';
    let lastAnchorBit = 0;
    let lastFieldBit = 0;

    for (const bp of bucket) {
      const correlation = channelData.quantumCorrelations[bp.pairIndex] ?? 0;
      corrSum += correlation;
      if (bp.correlated) correlatedCount++; else antiCorrelatedCount++;
      lastAnchorBasis = bp.anchorBasis;
      lastFieldBasis = bp.fieldBasis;
      lastAnchorBit = bp.anchorBit;
      lastFieldBit = bp.fieldBit;
    }

    const avgCorrelation = corrSum / bucket.length;
    pair.anchor.lastCorrelation = sanitize(avgCorrelation);
    pair.field.lastCorrelation = sanitize(avgCorrelation);
    pair.correlationHistory.push(avgCorrelation);
    if (pair.correlationHistory.length > 20) pair.correlationHistory.shift();

    const concurrenceBoost = 0.05 * Math.abs(avgCorrelation) * (correlatedCount / bucket.length);
    const concurrencePenalty = 0.02 * (antiCorrelatedCount / bucket.length);
    pair.concurrence = clamp(pair.concurrence + concurrenceBoost - concurrencePenalty, 0, 1);
    pair.fidelity = clamp(pair.fidelity + 0.02 * (correlatedCount / bucket.length), 0, 1);

    if (lastAnchorBasis === 'X') {
      pair.anchor.polarization = lastAnchorBit === 0 ? Math.PI / 4 : 3 * Math.PI / 4;
    } else {
      pair.anchor.polarization = lastAnchorBit === 0 ? 0 : Math.PI;
    }

    if (lastFieldBasis === 'W') {
      pair.field.polarization = lastFieldBit === 0 ? Math.PI / 8 : 5 * Math.PI / 8;
    } else {
      pair.field.polarization = lastFieldBit === 0 ? 0 : Math.PI;
    }

    pair.anchor.coherenceLifetime = clamp(pair.anchor.coherenceLifetime + 0.15 * (bucket.length / 8), 0, 1);
    pair.field.coherenceLifetime = clamp(pair.field.coherenceLifetime + 0.15 * (bucket.length / 8), 0, 1);
  }
  
  if (channelData.chshViolation) {
    for (const pair of s.pairs) {
      pair.concurrence = clamp(pair.concurrence + 0.08, 0, 1);
    }
    s.intentionField.strength = clamp(s.intentionField.strength + 0.15, 0, 1);
    s.intentionField.emotionalResonance = clamp(s.intentionField.emotionalResonance + 0.1, 0, 1);
  }
  
  const totalConcurrence = s.pairs.reduce((sum, p) => sum + p.concurrence, 0);
  s.totalEntanglement = s.pairs.length > 0 ? sanitize(totalConcurrence / s.pairs.length) : 0;
  const avgFidelity = s.pairs.length > 0
    ? s.pairs.reduce((sum, p) => sum + p.fidelity, 0) / s.pairs.length : 0;
  s.systemCoherence = clamp(avgFidelity * 0.7 + s.intentionField.strength * 0.3, 0, 1);
  s.anchorStrength = clamp(s.intentionField.strength * s.totalEntanglement, 0, 1);
  
  s.quantumChannelLastResult = { ...channelData, timestamp: Date.now() };
  
  return s;
}

export function getEntanglementAnchorForFrontend(state: EntanglementAnchorState) {
  const bellStateMap: Record<string, string> = {
    'phi+': 'Φ+',
    'phi-': 'Φ-',
    'psi+': 'Ψ+',
    'psi-': 'Ψ-',
  };
  
  return {
    pairs: state.pairs.map((p) => ({
      id: p.id,
      bellState: bellStateMap[p.bellState] || p.bellState,
      concurrence: p.concurrence,
      fidelity: p.fidelity,
      anchorCoherence: p.anchor.coherenceLifetime,
      fieldCoherence: p.field.coherenceLifetime,
      correlation: p.anchor.lastCorrelation,
    })),
    intentionField: {
      strength: state.intentionField.strength,
      phase: state.intentionField.phase,
      proximity: state.intentionField.proximity,
      emotionalResonance: state.intentionField.emotionalResonance,
      memoryWeight: state.intentionField.memoryWeight,
    },
    sensors: state.sensors.map((sen) => ({
      id: sen.id,
      observable: sen.observable,
      sensitivity: sen.sensitivity,
      anomalyCount: sen.anomalyCount,
      lastAnomaly: sen.lastAnomaly,
      recentReadings: sen.readings.slice(-10),
    })),
    amplifiers: state.amplifiers.map((a) => ({
      gain: a.gain,
      resonanceFrequency: a.resonanceFrequency,
      currentOutput: a.currentOutput,
    })),
    feedbackLoops: state.feedbackLoops.map((fl) => ({
      name: fl.name,
      gain: fl.gain,
      looseness: fl.looseness,
      oscillating: fl.oscillating,
      resonanceDetected: fl.resonanceDetected,
      output: fl.output,
    })),
    quantumChannel: state.quantumChannelLastResult ? {
      chshValue: state.quantumChannelLastResult.chshValue,
      chshViolation: state.quantumChannelLastResult.chshViolation,
      bellPairs: state.quantumChannelLastResult.bellPairs.length,
      timestamp: state.quantumChannelLastResult.timestamp,
    } : null,
    aggregate: {
      totalEntanglement: state.totalEntanglement,
      systemCoherence: state.systemCoherence,
      anchorStrength: state.anchorStrength,
      fieldInstability: state.fieldInstability,
      anomalyDensity: state.anomalyDensity,
    },
  };
}

export function getEntanglementContribution(state: EntanglementAnchorState): ComplexNumber {
  const mag = sanitize(state.anchorStrength * state.totalEntanglement);
  const ph = sanitize(state.intentionField.phase);
  const anomalyBoost = 1 + state.anomalyDensity * 2;

  const contribution: ComplexNumber = {
    real: sanitize(mag * Math.cos(ph) * anomalyBoost),
    imag: sanitize(mag * Math.sin(ph) * anomalyBoost),
  };

  return contribution;
}
