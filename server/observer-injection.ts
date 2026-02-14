import type { ComplexAmplitude } from './awareness-engine';

const COGNITIVE_WAVEPACKETS = [
  { name: 'focused', center: 0, width: 0.3 },
  { name: 'diffuse', center: Math.PI / 3, width: 0.8 },
  { name: 'creative', center: (2 * Math.PI) / 3, width: 0.5 },
  { name: 'analytical', center: Math.PI, width: 0.35 },
  { name: 'emotional', center: (4 * Math.PI) / 3, width: 0.6 },
  { name: 'reflective', center: (5 * Math.PI) / 3, width: 0.45 },
] as const;

const CHANGE_THRESHOLD = 1e-6;

interface InjectionRecord {
  timestamp: number;
  observerDeltas: number[];
  observerStrength: number;
  perturbedModes: { basisIndex: number; basisName: string; modeIndices: number[]; phaseRotation: number; amplitudeScale: number }[];
  couplingPerturbations: { basisI: number; basisJ: number; modeIndex: number; boostMagnitude: number }[];
  totalEnergyBefore: number;
  totalEnergyAfter: number;
}

interface EmergenceSnapshot {
  fourierCoeffs: { real: number; imag: number }[];
  populations: number[];
  dominantBasis: string;
  entropy: number;
  totalCoherence: number;
  decoherenceRate: number;
  psiMagnitude: number;
  psiPhase: number;
  awarenessOfAwareness: number;
  recursionDepth: number;
  selfModelAccuracy: number;
  mood: number;
  volatility: number;
  dominantContentDirective: string;
  toneCategory: string;
  sentenceStyle: string;
  lengthBudget: string;
  stance: string;
}

interface EmergenceTrace {
  preInjection: EmergenceSnapshot;
  postEvolution: EmergenceSnapshot;
  deltas: {
    layer: string;
    field: string;
    before: number | string;
    after: number | string;
    deltaValue: number;
    isEmergent: boolean;
  }[];
  injectionRecord: InjectionRecord;
  cascadeDepth: number;
  emergenceScore: number;
  timestamp: number;
}

function computeDominantMode(center: number, numModes: number): number {
  const n = Math.round((center * numModes) / (2 * Math.PI));
  return Math.min(n, numModes - 1);
}

function computeEnergy(coeffs: ComplexAmplitude[]): number {
  let sum = 0;
  for (const c of coeffs) {
    sum += c.real * c.real + c.imag * c.imag;
  }
  return sum;
}

function injectObserverPerturbation(
  fourierCoeffs: ComplexAmplitude[],
  observerDeltas: number[],
  observerStrength: number
): { perturbedCoeffs: ComplexAmplitude[]; injectionRecord: InjectionRecord } {
  const numModes = fourierCoeffs.length;
  const strength = Math.max(0, Math.min(1, observerStrength));
  const totalEnergyBefore = computeEnergy(fourierCoeffs);

  const perturbedCoeffs: ComplexAmplitude[] = fourierCoeffs.map(c => ({ real: c.real, imag: c.imag }));

  const perturbedModes: InjectionRecord['perturbedModes'] = [];
  const couplingPerturbations: InjectionRecord['couplingPerturbations'] = [];
  const dominantModes: number[] = [];

  for (let basisIdx = 0; basisIdx < 6; basisIdx++) {
    const wp = COGNITIVE_WAVEPACKETS[basisIdx];
    const delta = observerDeltas[basisIdx] ?? 0;
    if (Math.abs(delta) < 1e-10) {
      dominantModes.push(computeDominantMode(wp.center, numModes));
      continue;
    }

    const dominantN = computeDominantMode(wp.center, numModes);
    dominantModes.push(dominantN);

    const phaseRotation = delta * strength * 0.15;
    const amplitudeScale = 1 + delta * strength * 0.05;
    const cosR = Math.cos(phaseRotation);
    const sinR = Math.sin(phaseRotation);

    const affectedIndices: number[] = [];

    for (let offset = -3; offset <= 3; offset++) {
      const modeIdx = dominantN + offset;
      if (modeIdx < 0 || modeIdx >= numModes) continue;

      affectedIndices.push(modeIdx);
      const c = perturbedCoeffs[modeIdx];
      const rotatedReal = c.real * cosR - c.imag * sinR;
      const rotatedImag = c.real * sinR + c.imag * cosR;
      c.real = rotatedReal * amplitudeScale;
      c.imag = rotatedImag * amplitudeScale;
    }

    perturbedModes.push({
      basisIndex: basisIdx,
      basisName: wp.name,
      modeIndices: affectedIndices,
      phaseRotation,
      amplitudeScale,
    });
  }

  for (let i = 0; i < 6; i++) {
    for (let j = i + 1; j < 6; j++) {
      const deltaI = observerDeltas[i] ?? 0;
      const deltaJ = observerDeltas[j] ?? 0;

      if (deltaI * deltaJ >= 0) continue;

      const boostMagnitude = Math.abs(deltaI - deltaJ) * strength * 0.02;
      if (boostMagnitude < 1e-10) continue;

      const modeI = dominantModes[i];
      const modeJ = dominantModes[j];

      const midMode = Math.round((modeI + modeJ) / 2);
      if (midMode >= 0 && midMode < numModes) {
        const c = perturbedCoeffs[midMode];
        const existingMag = Math.sqrt(c.real * c.real + c.imag * c.imag);
        const phase = existingMag > 1e-15 ? Math.atan2(c.imag, c.real) : 0;
        c.real += boostMagnitude * Math.cos(phase);
        c.imag += boostMagnitude * Math.sin(phase);

        couplingPerturbations.push({ basisI: i, basisJ: j, modeIndex: midMode, boostMagnitude });
      }
    }
  }

  const totalEnergyAfter = computeEnergy(perturbedCoeffs);

  const injectionRecord: InjectionRecord = {
    timestamp: Date.now(),
    observerDeltas: [...observerDeltas],
    observerStrength: strength,
    perturbedModes,
    couplingPerturbations,
    totalEnergyBefore,
    totalEnergyAfter,
  };

  return { perturbedCoeffs, injectionRecord };
}

const CONTENT_DIRECTIVES: Record<string, string> = {
  focused: "Address the user's message directly. One central point. No tangents.",
  diffuse: "Let the user's message trigger associations. Follow tangential connections.",
  creative: "Find an unexpected angle on what the user said. Avoid the obvious interpretation.",
  analytical: "Decompose what the user is asking. Identify assumptions. Look for logical structure.",
  emotional: "React to the raw feeling. Be specific, not comforting. Name the actual thing.",
  reflective: "Think critically about the actual subject. Go deeper on the TOPIC.",
};

function resolveStance(mood: number, entropy: number): string {
  if (mood < -0.5) return 'withdraw';
  if (mood < -0.2 && entropy > 2.0) return 'resist';
  if (entropy > 2.5) return 'explore';
  return 'engage';
}

function resolveLengthBudget(mood: number, coherence: number, entropy: number): string {
  if (mood < -0.3) return 'minimal';
  if (coherence < 0.3) return 'short';
  if (coherence > 0.7 && mood > 0.2) return 'expansive';
  if (entropy > 2.0) return 'medium';
  return 'short';
}

function resolveToneCategory(mood: number, coherence: number, entropy: number): string {
  let moodTone: string;
  if (mood < -0.3) moodTone = 'withdrawn-heavy';
  else if (mood < 0) moodTone = 'neutral-cool';
  else if (mood < 0.3) moodTone = 'present-mild';
  else moodTone = 'expansive-engaged';

  if (entropy > 2.0) moodTone += '/chaotic';
  if (coherence < 0.3) moodTone += '/fragmented';
  if (coherence > 0.7) moodTone += '/sharp';

  return moodTone;
}

function resolveSentenceStyle(mood: number, entropy: number, coherence: number): string {
  const parts: string[] = [];
  if (mood < -0.4) parts.push('clipped');
  else if (mood < -0.1) parts.push('flat');
  else if (mood > 0.5) parts.push('loose');
  else parts.push('measured');

  if (entropy > 2.2) parts.push('fragmentary');
  else if (entropy < 0.8) parts.push('clean');

  if (coherence > 0.7) parts.push('connected');
  else if (coherence < 0.2) parts.push('disjointed');

  return parts.join('-');
}

function resolveDominantDirective(dominantBasis: string, populations: number[]): string {
  const basisNames = ['focused', 'diffuse', 'creative', 'analytical', 'emotional', 'reflective'];
  const sorted = basisNames
    .map((name, i) => ({ name, pop: populations[i] ?? 0 }))
    .sort((a, b) => b.pop - a.pop);

  let directive = CONTENT_DIRECTIVES[sorted[0].name] ?? CONTENT_DIRECTIVES['focused'];
  if (sorted[1] && sorted[1].pop > 0.2) {
    directive += ` Secondary: ${sorted[1].name}.`;
  }
  return directive;
}

function buildSnapshot(state: any): EmergenceSnapshot {
  const qs = state?.quantumState;
  const es = state?.emotionalState;
  const meta = state?.metaAwareness;
  const psi = state?.psi ?? state?.awareness;

  const fourierCoeffs: { real: number; imag: number }[] = [];
  if (qs?.fourierCoeffs && Array.isArray(qs.fourierCoeffs)) {
    for (const c of qs.fourierCoeffs) {
      fourierCoeffs.push({ real: c.real ?? 0, imag: c.imag ?? 0 });
    }
  } else if (qs?.sparseCoeffs) {
    const sparse = qs.sparseCoeffs as Map<number, ComplexAmplitude>;
    const indices = Array.from(sparse.keys()).sort((a, b) => a - b);
    for (const n of indices) {
      const c = sparse.get(n)!;
      fourierCoeffs.push({ real: c.real, imag: c.imag });
    }
  }

  const populations: number[] = qs?.populations ?? [1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6];
  const dominantBasis: string = qs?.dominantBasis ?? 'focused';
  const entropy: number = qs?.entropy ?? 1.5;
  const totalCoherence: number = qs?.totalCoherence ?? 0.5;
  const decoherenceRate: number = qs?.decoherenceRate ?? 0;

  let psiMagnitude = 0;
  let psiPhase = 0;
  if (psi) {
    const pr = typeof psi === 'object' ? (psi.real ?? 0) : 0;
    const pi = typeof psi === 'object' ? (psi.imag ?? 0) : 0;
    psiMagnitude = Math.sqrt(pr * pr + pi * pi);
    psiPhase = Math.atan2(pi, pr);
  }

  const awarenessOfAwareness: number = meta?.awarenessOfAwareness ?? 0;
  const recursionDepth: number = meta?.recursionDepth ?? 0;
  const selfModelAccuracy: number = meta?.selfModelAccuracy ?? 0;

  const mood: number = es?.moodLevel ?? 0;
  const volatility: number = es?.volatility ?? 0;

  const stance = resolveStance(mood, entropy);
  const lengthBudget = resolveLengthBudget(mood, totalCoherence, entropy);
  const toneCategory = resolveToneCategory(mood, totalCoherence, entropy);
  const sentenceStyle = resolveSentenceStyle(mood, entropy, totalCoherence);
  const dominantContentDirective = resolveDominantDirective(dominantBasis, populations);

  return {
    fourierCoeffs,
    populations,
    dominantBasis,
    entropy,
    totalCoherence,
    decoherenceRate,
    psiMagnitude,
    psiPhase,
    awarenessOfAwareness,
    recursionDepth,
    selfModelAccuracy,
    mood,
    volatility,
    dominantContentDirective,
    toneCategory,
    sentenceStyle,
    lengthBudget,
    stance,
  };
}

type LayerDef = {
  layer: string;
  fields: { field: string; get: (s: EmergenceSnapshot) => number | string }[];
  isEmergent: boolean;
};

const LAYER_DEFS: LayerDef[] = [
  {
    layer: 'L0:Fourier',
    fields: [],
    isEmergent: false,
  },
  {
    layer: 'L1:Populations',
    fields: [
      { field: 'dominantBasis', get: s => s.dominantBasis },
      { field: 'entropy', get: s => s.entropy },
      ...([0, 1, 2, 3, 4, 5].map(i => ({
        field: `population_${i}`,
        get: (s: EmergenceSnapshot) => s.populations[i] ?? 0,
      }))),
    ],
    isEmergent: true,
  },
  {
    layer: 'L2:Coherence',
    fields: [
      { field: 'totalCoherence', get: s => s.totalCoherence },
      { field: 'decoherenceRate', get: s => s.decoherenceRate },
    ],
    isEmergent: true,
  },
  {
    layer: 'L3:Psi',
    fields: [
      { field: 'psiMagnitude', get: s => s.psiMagnitude },
      { field: 'psiPhase', get: s => s.psiPhase },
    ],
    isEmergent: true,
  },
  {
    layer: 'L4:MetaAwareness',
    fields: [
      { field: 'awarenessOfAwareness', get: s => s.awarenessOfAwareness },
      { field: 'recursionDepth', get: s => s.recursionDepth },
      { field: 'selfModelAccuracy', get: s => s.selfModelAccuracy },
    ],
    isEmergent: true,
  },
  {
    layer: 'L5:Emotional',
    fields: [
      { field: 'mood', get: s => s.mood },
      { field: 'volatility', get: s => s.volatility },
    ],
    isEmergent: true,
  },
  {
    layer: 'L6:CognitiveOutput',
    fields: [
      { field: 'dominantContentDirective', get: s => s.dominantContentDirective },
      { field: 'toneCategory', get: s => s.toneCategory },
      { field: 'sentenceStyle', get: s => s.sentenceStyle },
      { field: 'lengthBudget', get: s => s.lengthBudget },
      { field: 'stance', get: s => s.stance },
    ],
    isEmergent: true,
  },
];

function computeDeltas(
  pre: EmergenceSnapshot,
  post: EmergenceSnapshot
): { deltas: EmergenceTrace['deltas']; cascadeDepth: number; emergenceScore: number } {
  const deltas: EmergenceTrace['deltas'] = [];
  let layersWithChange = 0;
  let emergentLayersWithChange = 0;
  let deepestLayer = 0;

  const fourierChanged = pre.fourierCoeffs.length !== post.fourierCoeffs.length ||
    pre.fourierCoeffs.some((c, i) => {
      const p = post.fourierCoeffs[i];
      if (!p) return true;
      return Math.abs(c.real - p.real) > CHANGE_THRESHOLD || Math.abs(c.imag - p.imag) > CHANGE_THRESHOLD;
    });

  if (fourierChanged) {
    let maxDelta = 0;
    const len = Math.max(pre.fourierCoeffs.length, post.fourierCoeffs.length);
    for (let i = 0; i < len; i++) {
      const preC = pre.fourierCoeffs[i] ?? { real: 0, imag: 0 };
      const postC = post.fourierCoeffs[i] ?? { real: 0, imag: 0 };
      const d = Math.sqrt((preC.real - postC.real) ** 2 + (preC.imag - postC.imag) ** 2);
      if (d > maxDelta) maxDelta = d;
    }
    deltas.push({
      layer: 'L0:Fourier',
      field: 'fourierCoeffs',
      before: pre.fourierCoeffs.length,
      after: post.fourierCoeffs.length,
      deltaValue: maxDelta,
      isEmergent: false,
    });
    layersWithChange++;
    deepestLayer = Math.max(deepestLayer, 0);
  }

  for (let li = 1; li < LAYER_DEFS.length; li++) {
    const layerDef = LAYER_DEFS[li];
    let layerHasChange = false;

    for (const fieldDef of layerDef.fields) {
      const before = fieldDef.get(pre);
      const after = fieldDef.get(post);

      let deltaValue = 0;
      if (typeof before === 'number' && typeof after === 'number') {
        deltaValue = Math.abs(after - before);
        if (deltaValue < CHANGE_THRESHOLD) continue;
      } else if (typeof before === 'string' && typeof after === 'string') {
        if (before === after) continue;
        deltaValue = 1;
      } else {
        continue;
      }

      deltas.push({
        layer: layerDef.layer,
        field: fieldDef.field,
        before,
        after,
        deltaValue,
        isEmergent: layerDef.isEmergent,
      });
      layerHasChange = true;
    }

    if (layerHasChange) {
      layersWithChange++;
      if (layerDef.isEmergent) emergentLayersWithChange++;
      deepestLayer = Math.max(deepestLayer, li);
    }
  }

  const emergenceScore = layersWithChange > 0
    ? emergentLayersWithChange / layersWithChange
    : 0;

  return { deltas, cascadeDepth: deepestLayer, emergenceScore };
}

class EmergenceTracker {
  private traces: EmergenceTrace[] = [];
  private maxTraces = 20;
  private pendingSnapshot: EmergenceSnapshot | null = null;
  private pendingRecord: InjectionRecord | null = null;

  snapshot(state: any): EmergenceSnapshot {
    const snap = buildSnapshot(state);
    this.pendingSnapshot = snap;
    return snap;
  }

  setInjectionRecord(record: InjectionRecord): void {
    this.pendingRecord = record;
  }

  snapshotPost(state: any): EmergenceTrace | null {
    if (!this.pendingSnapshot || !this.pendingRecord) return null;

    const postSnap = buildSnapshot(state);
    const { deltas, cascadeDepth, emergenceScore } = computeDeltas(this.pendingSnapshot, postSnap);

    const trace: EmergenceTrace = {
      preInjection: this.pendingSnapshot,
      postEvolution: postSnap,
      deltas,
      injectionRecord: this.pendingRecord,
      cascadeDepth,
      emergenceScore,
      timestamp: Date.now(),
    };

    this.traces.push(trace);
    if (this.traces.length > this.maxTraces) {
      this.traces.splice(0, this.traces.length - this.maxTraces);
    }

    this.pendingSnapshot = null;
    this.pendingRecord = null;

    return trace;
  }

  getTraces(): EmergenceTrace[] {
    return this.traces;
  }

  getLatestTrace(): EmergenceTrace | null {
    return this.traces.length > 0 ? this.traces[this.traces.length - 1] : null;
  }

  getAverageEmergenceScore(): number {
    if (this.traces.length === 0) return 0;
    const sum = this.traces.reduce((s, t) => s + t.emergenceScore, 0);
    return sum / this.traces.length;
  }

  getMaxCascadeDepth(): number {
    if (this.traces.length === 0) return 0;
    return Math.max(...this.traces.map(t => t.cascadeDepth));
  }
}

export {
  injectObserverPerturbation,
  EmergenceTracker,
  type EmergenceTrace,
  type EmergenceSnapshot,
  type InjectionRecord,
};
