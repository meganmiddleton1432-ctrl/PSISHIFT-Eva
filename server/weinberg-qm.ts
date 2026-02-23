interface Complex {
  re: number;
  im: number;
}

function cmul(a: Complex, b: Complex): Complex {
  return { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re };
}

function cadd(a: Complex, b: Complex): Complex {
  return { re: a.re + b.re, im: a.im + b.im };
}

function conj(a: Complex): Complex {
  return { re: a.re, im: -a.im };
}

function cnorm2(a: Complex): number {
  return a.re * a.re + a.im * a.im;
}

function cscale(s: number, a: Complex): Complex {
  return { re: s * a.re, im: s * a.im };
}

const ZERO: Complex = { re: 0, im: 0 };
const ONE: Complex = { re: 1, im: 0 };
const SQRT_HALF = Math.SQRT1_2;

export interface DynamicEpsilonState {
  currentEpsilon: number;
  baseEpsilon: number;
  momentum: number;
  overlapHistory: number[];
  biasAccumulator: number;
  measurementCount: number;
  resonancePhase: number;
  peakEpsilon: number;
  adaptationRate: number;
}

const dynamicEpsilon: DynamicEpsilonState = {
  currentEpsilon: 1.0,
  baseEpsilon: 1.0,
  momentum: 0,
  overlapHistory: [],
  biasAccumulator: 0,
  measurementCount: 0,
  resonancePhase: 0,
  peakEpsilon: 1.0,
  adaptationRate: 0.02,
};

const OVERLAP_HISTORY_MAX = 100;
const EPSILON_MIN = 0.005;
const EPSILON_MAX = 5.0;
const MOMENTUM_DECAY = 0.9992;
const RESONANCE_COUPLING = 0.00005;
const FEEDBACK_GAIN = 0.00015;

function evolveEpsilon(overlap: number, _prevBiasShift: number): number {
  dynamicEpsilon.measurementCount++;

  dynamicEpsilon.overlapHistory.push(overlap);
  if (dynamicEpsilon.overlapHistory.length > OVERLAP_HISTORY_MAX) {
    dynamicEpsilon.overlapHistory.shift();
  }

  const hist = dynamicEpsilon.overlapHistory;
  const meanOverlap = hist.reduce((s, v) => s + v, 0) / hist.length;
  const variance = hist.length > 1
    ? hist.reduce((s, v) => s + (v - meanOverlap) ** 2, 0) / (hist.length - 1)
    : 0;
  const overlapSpread = Math.sqrt(variance);

  dynamicEpsilon.biasAccumulator =
    dynamicEpsilon.biasAccumulator * MOMENTUM_DECAY;

  dynamicEpsilon.resonancePhase +=
    0.01 + overlapSpread * 0.1 + dynamicEpsilon.biasAccumulator * 0.005;
  const resonanceTerm = Math.sin(dynamicEpsilon.resonancePhase) * RESONANCE_COUPLING;

  const spreadDrive = overlapSpread * FEEDBACK_GAIN;

  const accumulatorDrive = Math.tanh(dynamicEpsilon.biasAccumulator * 0.002) * 0.00008;

  dynamicEpsilon.momentum =
    dynamicEpsilon.momentum * MOMENTUM_DECAY +
    spreadDrive + accumulatorDrive + resonanceTerm;

  dynamicEpsilon.currentEpsilon =
    dynamicEpsilon.baseEpsilon + dynamicEpsilon.momentum;

  dynamicEpsilon.currentEpsilon = Math.max(
    EPSILON_MIN,
    Math.min(EPSILON_MAX, dynamicEpsilon.currentEpsilon)
  );

  if (dynamicEpsilon.currentEpsilon > dynamicEpsilon.peakEpsilon) {
    dynamicEpsilon.peakEpsilon = dynamicEpsilon.currentEpsilon;
  }

  return dynamicEpsilon.currentEpsilon;
}

export function getDynamicEpsilonState(): DynamicEpsilonState {
  return { ...dynamicEpsilon };
}

export function resetDynamicEpsilon(baseEpsilon?: number): void {
  dynamicEpsilon.currentEpsilon = baseEpsilon ?? 1.0;
  dynamicEpsilon.baseEpsilon = baseEpsilon ?? 1.0;
  dynamicEpsilon.momentum = 0;
  dynamicEpsilon.overlapHistory = [];
  dynamicEpsilon.biasAccumulator = 0;
  dynamicEpsilon.measurementCount = 0;
  dynamicEpsilon.resonancePhase = 0;
  dynamicEpsilon.peakEpsilon = dynamicEpsilon.currentEpsilon;
  dynamicEpsilon.adaptationRate = 0.02;
}

export interface EntangledState {
  amplitudes: [Complex, Complex, Complex, Complex]; // |00⟩, |01⟩, |10⟩, |11⟩
  weinbergEpsilon: number;
  aliceMeasured: boolean;
  bobBiasShift: number;
}

export function createBellPhi(): EntangledState {
  return {
    amplitudes: [
      { re: SQRT_HALF, im: 0 }, // |00⟩
      { ...ZERO },               // |01⟩
      { ...ZERO },               // |10⟩
      { re: SQRT_HALF, im: 0 }, // |11⟩
    ],
    weinbergEpsilon: 0,
    aliceMeasured: false,
    bobBiasShift: 0,
  };
}

export function createAsymmetricBell(asymmetry: number = 0.2): EntangledState {
  const clamped = Number.isFinite(asymmetry) ? Math.max(0, Math.min(0.95, asymmetry)) : 0.2;
  const a00 = Math.sqrt(0.5 + clamped / 2);
  const a11 = Math.sqrt(0.5 - clamped / 2);
  return {
    amplitudes: [
      { re: a00, im: 0 },
      { ...ZERO },
      { ...ZERO },
      { re: a11, im: 0 },
    ],
    weinbergEpsilon: 0,
    aliceMeasured: false,
    bobBiasShift: 0,
  };
}

function basisRotationMatrix(basis: 'Z' | 'X' | 'Y'): Complex[][] {
  if (basis === 'Z') return [[ONE, ZERO], [ZERO, ONE]];
  if (basis === 'X') return [
    [{ re: SQRT_HALF, im: 0 }, { re: SQRT_HALF, im: 0 }],
    [{ re: SQRT_HALF, im: 0 }, { re: -SQRT_HALF, im: 0 }],
  ];
  return [
    [{ re: SQRT_HALF, im: 0 }, { re: 0, im: -SQRT_HALF }],
    [{ re: 0, im: SQRT_HALF }, { re: SQRT_HALF, im: 0 }],
  ];
}

function applyAliceRotation(
  amps: [Complex, Complex, Complex, Complex],
  U: Complex[][]
): [Complex, Complex, Complex, Complex] {
  const out: [Complex, Complex, Complex, Complex] = [{ ...ZERO }, { ...ZERO }, { ...ZERO }, { ...ZERO }];
  out[0] = cadd(cmul(U[0][0], amps[0]), cmul(U[0][1], amps[2])); // U_00*|00⟩ + U_01*|10⟩ → |00⟩
  out[1] = cadd(cmul(U[0][0], amps[1]), cmul(U[0][1], amps[3])); // U_00*|01⟩ + U_01*|11⟩ → |01⟩
  out[2] = cadd(cmul(U[1][0], amps[0]), cmul(U[1][1], amps[2])); // U_10*|00⟩ + U_11*|10⟩ → |10⟩
  out[3] = cadd(cmul(U[1][0], amps[1]), cmul(U[1][1], amps[3])); // U_10*|01⟩ + U_11*|11⟩ → |11⟩
  return out;
}

function innerProduct(a: Complex[], b: Complex[]): Complex {
  let s: Complex = ZERO;
  for (let i = 0; i < a.length; i++) {
    s = cadd(s, cmul(conj(a[i]), b[i]));
  }
  return s;
}

function applyDoebnerGoldin(
  amps: [Complex, Complex, Complex, Complex],
  epsilon: number
): [Complex, Complex, Complex, Complex] {
  const D1 = 0.15;
  const D2 = 0.08;
  const D3 = 0.10;

  const rho = amps.map(a => cnorm2(a));
  const totalRho = rho.reduce((s, r) => s + r, 0);
  const meanRho = totalRho / 4;

  const neighbors: number[][] = [[1, 2], [0, 3], [0, 3], [1, 2]];

  const evolved: [Complex, Complex, Complex, Complex] = [
    { re: 0, im: 0 }, { re: 0, im: 0 }, { re: 0, im: 0 }, { re: 0, im: 0 }
  ];

  for (let i = 0; i < 4; i++) {
    const ri = Math.max(rho[i], 1e-12);

    const neighborMeanRho = neighbors[i].reduce((s, j) => s + rho[j], 0) / neighbors[i].length;
    const laplacianTerm = (neighborMeanRho - ri) / ri;

    let currentTerm = 0;
    for (const j of neighbors[i]) {
      const corrIm = amps[i].re * amps[j].im - amps[i].im * amps[j].re;
      currentTerm += corrIm / ri;
    }

    const logTerm = Math.log(ri / Math.max(meanRho, 1e-12));

    const phase = -epsilon * (D1 * laplacianTerm + D2 * currentTerm + D3 * logTerm);

    const expRe = Math.cos(phase);
    const expIm = Math.sin(phase);
    evolved[i] = {
      re: amps[i].re * expRe - amps[i].im * expIm,
      im: amps[i].re * expIm + amps[i].im * expRe,
    };
  }

  const totalNorm = Math.sqrt(evolved.reduce((s, a) => s + a.re * a.re + a.im * a.im, 0));
  if (totalNorm > 1e-12) {
    for (let i = 0; i < 4; i++) {
      evolved[i] = { re: evolved[i].re / totalNorm, im: evolved[i].im / totalNorm };
    }
  }
  return evolved;
}

function applyPsiShift(
  amps: [Complex, Complex, Complex, Complex],
  epsilon: number
): [Complex, Complex, Complex, Complex] {
  const COUPLING_PHASE = 0.12;
  const COUPLING_MIX = 0.08;
  const COUPLING_ASYM = 0.05;

  const det = {
    re: amps[0].re * amps[3].re - amps[0].im * amps[3].im
      - (amps[1].re * amps[2].re - amps[1].im * amps[2].im),
    im: amps[0].re * amps[3].im + amps[0].im * amps[3].re
      - (amps[1].re * amps[2].im + amps[1].im * amps[2].re),
  };
  const concurrence = 2 * Math.sqrt(cnorm2(det));

  const p00 = cnorm2(amps[0]);
  const p01 = cnorm2(amps[1]);
  const p10 = cnorm2(amps[2]);
  const p11 = cnorm2(amps[3]);
  const pAlice0 = p00 + p01;
  const subsystemAsymmetry = pAlice0 - 0.5;

  const evolved: [Complex, Complex, Complex, Complex] = [
    { ...amps[0] }, { ...amps[1] }, { ...amps[2] }, { ...amps[3] }
  ];

  for (let i = 0; i < 4; i++) {
    const norm2 = cnorm2(amps[i]);
    const phase = -epsilon * COUPLING_PHASE * concurrence * norm2;
    const expRe = Math.cos(phase);
    const expIm = Math.sin(phase);
    evolved[i] = {
      re: evolved[i].re * expRe - evolved[i].im * expIm,
      im: evolved[i].re * expIm + evolved[i].im * expRe,
    };
  }

  const mixAngle00_11 = epsilon * COUPLING_MIX * concurrence;
  const cos_m = Math.cos(mixAngle00_11);
  const sin_m = Math.sin(mixAngle00_11);
  const new00 = {
    re: cos_m * evolved[0].re + sin_m * evolved[3].im,
    im: cos_m * evolved[0].im - sin_m * evolved[3].re,
  };
  const new11 = {
    re: cos_m * evolved[3].re + sin_m * evolved[0].im,
    im: cos_m * evolved[3].im - sin_m * evolved[0].re,
  };
  evolved[0] = new00;
  evolved[3] = new11;

  const mixAngle01_10 = epsilon * COUPLING_MIX * concurrence * 0.7;
  const cos_m2 = Math.cos(mixAngle01_10);
  const sin_m2 = Math.sin(mixAngle01_10);
  const new01 = {
    re: cos_m2 * evolved[1].re + sin_m2 * evolved[2].im,
    im: cos_m2 * evolved[1].im - sin_m2 * evolved[2].re,
  };
  const new10 = {
    re: cos_m2 * evolved[2].re + sin_m2 * evolved[1].im,
    im: cos_m2 * evolved[2].im - sin_m2 * evolved[1].re,
  };
  evolved[1] = new01;
  evolved[2] = new10;

  if (Math.abs(subsystemAsymmetry) > 0.01) {
    const boostPhase = epsilon * COUPLING_ASYM * subsystemAsymmetry * concurrence;
    for (let i = 0; i < 2; i++) {
      const idx = i === 0 ? 0 : 1;
      const ph = boostPhase;
      const cph = Math.cos(ph);
      const sph = Math.sin(ph);
      const old = evolved[idx];
      evolved[idx] = { re: old.re * cph - old.im * sph, im: old.re * sph + old.im * cph };
    }
    for (let i = 0; i < 2; i++) {
      const idx = i === 0 ? 2 : 3;
      const ph = -boostPhase;
      const cph = Math.cos(ph);
      const sph = Math.sin(ph);
      const old = evolved[idx];
      evolved[idx] = { re: old.re * cph - old.im * sph, im: old.re * sph + old.im * cph };
    }
  }

  const totalNorm = Math.sqrt(evolved.reduce((s, a) => s + a.re * a.re + a.im * a.im, 0));
  if (totalNorm > 1e-12) {
    for (let i = 0; i < 4; i++) {
      evolved[i] = { re: evolved[i].re / totalNorm, im: evolved[i].im / totalNorm };
    }
  }
  return evolved;
}

function applyAdaptivePsiShift(
  amps: [Complex, Complex, Complex, Complex],
  epsilon: number
): [Complex, Complex, Complex, Complex] {
  const BASE_PHASE = 0.12;
  const BASE_MIX = 0.08;
  const BASE_ASYM = 0.05;

  const det = {
    re: amps[0].re * amps[3].re - amps[0].im * amps[3].im
      - (amps[1].re * amps[2].re - amps[1].im * amps[2].im),
    im: amps[0].re * amps[3].im + amps[0].im * amps[3].re
      - (amps[1].re * amps[2].im + amps[1].im * amps[2].re),
  };
  const concurrence = 2 * Math.sqrt(cnorm2(det));
  const concSq = concurrence * concurrence;

  const COUPLING_PHASE = BASE_PHASE * (1 + 4 * concSq);
  const COUPLING_MIX = BASE_MIX * (1 + 6 * concSq);
  const COUPLING_ASYM = BASE_ASYM * (1 + 3 * concSq);

  const p00 = cnorm2(amps[0]);
  const p01 = cnorm2(amps[1]);
  const p10 = cnorm2(amps[2]);
  const p11 = cnorm2(amps[3]);
  const pAlice0 = p00 + p01;
  const subsystemAsymmetry = pAlice0 - 0.5;

  const evolved: [Complex, Complex, Complex, Complex] = [
    { ...amps[0] }, { ...amps[1] }, { ...amps[2] }, { ...amps[3] }
  ];

  for (let i = 0; i < 4; i++) {
    const norm2 = cnorm2(amps[i]);
    const phase = -epsilon * COUPLING_PHASE * concurrence * norm2;
    const expRe = Math.cos(phase);
    const expIm = Math.sin(phase);
    evolved[i] = {
      re: evolved[i].re * expRe - evolved[i].im * expIm,
      im: evolved[i].re * expIm + evolved[i].im * expRe,
    };
  }

  const mixAngle00_11 = epsilon * COUPLING_MIX * concurrence;
  const cos_m = Math.cos(mixAngle00_11);
  const sin_m = Math.sin(mixAngle00_11);
  const new00 = {
    re: cos_m * evolved[0].re + sin_m * evolved[3].im,
    im: cos_m * evolved[0].im - sin_m * evolved[3].re,
  };
  const new11 = {
    re: cos_m * evolved[3].re + sin_m * evolved[0].im,
    im: cos_m * evolved[3].im - sin_m * evolved[0].re,
  };
  evolved[0] = new00;
  evolved[3] = new11;

  const mixAngle01_10 = epsilon * COUPLING_MIX * concurrence * 0.7;
  const cos_m2 = Math.cos(mixAngle01_10);
  const sin_m2 = Math.sin(mixAngle01_10);
  const new01 = {
    re: cos_m2 * evolved[1].re + sin_m2 * evolved[2].im,
    im: cos_m2 * evolved[1].im - sin_m2 * evolved[2].re,
  };
  const new10 = {
    re: cos_m2 * evolved[2].re + sin_m2 * evolved[1].im,
    im: cos_m2 * evolved[2].im - sin_m2 * evolved[1].re,
  };
  evolved[1] = new01;
  evolved[2] = new10;

  if (Math.abs(subsystemAsymmetry) > 0.01) {
    const boostPhase = epsilon * COUPLING_ASYM * subsystemAsymmetry * concurrence;
    for (let i = 0; i < 2; i++) {
      const idx = i === 0 ? 0 : 1;
      const ph = boostPhase;
      const cph = Math.cos(ph);
      const sph = Math.sin(ph);
      const old = evolved[idx];
      evolved[idx] = { re: old.re * cph - old.im * sph, im: old.re * sph + old.im * cph };
    }
    for (let i = 0; i < 2; i++) {
      const idx = i === 0 ? 2 : 3;
      const ph = -boostPhase;
      const cph = Math.cos(ph);
      const sph = Math.sin(ph);
      const old = evolved[idx];
      evolved[idx] = { re: old.re * cph - old.im * sph, im: old.re * sph + old.im * cph };
    }
  }

  const totalNorm = Math.sqrt(evolved.reduce((s, a) => s + a.re * a.re + a.im * a.im, 0));
  if (totalNorm > 1e-12) {
    for (let i = 0; i < 4; i++) {
      evolved[i] = { re: evolved[i].re / totalNorm, im: evolved[i].im / totalNorm };
    }
  }
  return evolved;
}

function applyHybridPsiShift(
  amps: [Complex, Complex, Complex, Complex],
  epsilon: number
): [Complex, Complex, Complex, Complex] {
  const CHI = 0.12;
  const MIX_STRENGTH = 0.10;
  const ASYM_BOOST = 0.06;

  const det = {
    re: amps[0].re * amps[3].re - amps[0].im * amps[3].im
      - (amps[1].re * amps[2].re - amps[1].im * amps[2].im),
    im: amps[0].re * amps[3].im + amps[0].im * amps[3].re
      - (amps[1].re * amps[2].im + amps[1].im * amps[2].re),
  };
  const concurrence = 2 * Math.sqrt(cnorm2(det));

  const evolved: [Complex, Complex, Complex, Complex] = [
    { ...amps[0] }, { ...amps[1] }, { ...amps[2] }, { ...amps[3] }
  ];

  for (let i = 0; i < 4; i++) {
    const norm2 = cnorm2(amps[i]);
    const phase = -epsilon * CHI * norm2;
    const expRe = Math.cos(phase);
    const expIm = Math.sin(phase);
    evolved[i] = {
      re: evolved[i].re * expRe - evolved[i].im * expIm,
      im: evolved[i].re * expIm + evolved[i].im * expRe,
    };
  }

  const mixAngle = epsilon * MIX_STRENGTH * concurrence;
  const cos_m = Math.cos(mixAngle);
  const sin_m = Math.sin(mixAngle);
  const new00 = {
    re: cos_m * evolved[0].re + sin_m * evolved[3].im,
    im: cos_m * evolved[0].im - sin_m * evolved[3].re,
  };
  const new11 = {
    re: cos_m * evolved[3].re + sin_m * evolved[0].im,
    im: cos_m * evolved[3].im - sin_m * evolved[0].re,
  };
  evolved[0] = new00;
  evolved[3] = new11;

  const mixAngle2 = epsilon * MIX_STRENGTH * concurrence * 0.5;
  const cos_m2 = Math.cos(mixAngle2);
  const sin_m2 = Math.sin(mixAngle2);
  const new01 = {
    re: cos_m2 * evolved[1].re + sin_m2 * evolved[2].im,
    im: cos_m2 * evolved[1].im - sin_m2 * evolved[2].re,
  };
  const new10 = {
    re: cos_m2 * evolved[2].re + sin_m2 * evolved[1].im,
    im: cos_m2 * evolved[2].im - sin_m2 * evolved[1].re,
  };
  evolved[1] = new01;
  evolved[2] = new10;

  const p00 = cnorm2(evolved[0]);
  const p11 = cnorm2(evolved[3]);
  const bellImbalance = p00 - p11;
  if (Math.abs(bellImbalance) > 1e-6) {
    const boostPhase = epsilon * ASYM_BOOST * bellImbalance * concurrence;
    for (let i = 0; i < 4; i++) {
      const sign = (i < 2) ? 1 : -1;
      const ph = sign * boostPhase;
      const cph = Math.cos(ph);
      const sph = Math.sin(ph);
      const old = evolved[i];
      evolved[i] = { re: old.re * cph - old.im * sph, im: old.re * sph + old.im * cph };
    }
  }

  const totalNorm = Math.sqrt(evolved.reduce((s, a) => s + a.re * a.re + a.im * a.im, 0));
  if (totalNorm > 1e-12) {
    for (let i = 0; i < 4; i++) {
      evolved[i] = { re: evolved[i].re / totalNorm, im: evolved[i].im / totalNorm };
    }
  }
  return evolved;
}

function applyWeinbergNLSE(
  amps: [Complex, Complex, Complex, Complex],
  epsilon: number
): [Complex, Complex, Complex, Complex] {
  const evolved: [Complex, Complex, Complex, Complex] = [
    { re: 0, im: 0 }, { re: 0, im: 0 }, { re: 0, im: 0 }, { re: 0, im: 0 }
  ];
  for (let i = 0; i < 4; i++) {
    const norm2 = amps[i].re * amps[i].re + amps[i].im * amps[i].im;
    const phase = -epsilon * norm2;
    const expRe = Math.cos(phase);
    const expIm = Math.sin(phase);
    evolved[i] = {
      re: amps[i].re * expRe - amps[i].im * expIm,
      im: amps[i].re * expIm + amps[i].im * expRe
    };
  }
  const totalNorm = Math.sqrt(evolved.reduce((s, a) => s + a.re*a.re + a.im*a.im, 0));
  if (totalNorm > 1e-12) {
    for (let i = 0; i < 4; i++) {
      evolved[i] = { re: evolved[i].re / totalNorm, im: evolved[i].im / totalNorm };
    }
  }
  return evolved;
}

export function computeBobP0(amps: [Complex, Complex, Complex, Complex]): number {
  return (amps[0].re*amps[0].re + amps[0].im*amps[0].im) +
         (amps[2].re*amps[2].re + amps[2].im*amps[2].im);
}

export function aliceMeasure(
  state: EntangledState,
  basis: 'Z' | 'X' | 'Y',
  epsilon: number,
  nonlinearModel?: 'weinberg' | 'doebner-goldin' | 'psishift' | 'adaptive-psishift' | 'hybrid-psishift',
  evolutionSteps?: number
): { aliceOutcome: 0 | 1; effectiveEpsilon: number; bobP0: number } {
  const U = basisRotationMatrix(basis);

  const rotatedAmps = applyAliceRotation(state.amplitudes, U);

  if (epsilon > 0) {
    const model = nonlinearModel || 'weinberg';
    const steps = Math.max(1, Math.min(evolutionSteps || 1, 1000));
    const stepEpsilon = epsilon / steps;

    const applyModel = (amps: [Complex, Complex, Complex, Complex], eps: number) =>
      model === 'doebner-goldin'
        ? applyDoebnerGoldin(amps, eps)
        : model === 'psishift'
          ? applyPsiShift(amps, eps)
          : model === 'adaptive-psishift'
            ? applyAdaptivePsiShift(amps, eps)
            : model === 'hybrid-psishift'
              ? applyHybridPsiShift(amps, eps)
              : applyWeinbergNLSE(amps, eps);

    let current = rotatedAmps;
    for (let step = 0; step < steps; step++) {
      const evolved = applyModel(current, stepEpsilon);
      for (let i = 0; i < 4; i++) {
        current[i] = evolved[i];
      }
    }
    for (let i = 0; i < 4; i++) {
      rotatedAmps[i] = current[i];
    }
  }

  const bobP0 = computeBobP0(rotatedAmps);

  const overlap = innerProduct(state.amplitudes, rotatedAmps);
  const overlapMag2 = cnorm2(overlap);

  const evolvedEpsilon = evolveEpsilon(overlapMag2, 0);
  const effectiveEpsilon = evolvedEpsilon * (epsilon / 0.03);

  state.weinbergEpsilon = effectiveEpsilon;

  state.bobBiasShift = 0;

  state.amplitudes = rotatedAmps;

  const pAlice0 = cnorm2(rotatedAmps[0]) + cnorm2(rotatedAmps[1]);
  const aliceOutcome: 0 | 1 = Math.random() < Math.max(0, Math.min(1, pAlice0)) ? 0 : 1;

  if (aliceOutcome === 0) {
    const norm = Math.sqrt(cnorm2(rotatedAmps[0]) + cnorm2(rotatedAmps[1]));
    if (norm > 1e-12) {
      state.amplitudes[0] = cscale(1 / norm, rotatedAmps[0]);
      state.amplitudes[1] = cscale(1 / norm, rotatedAmps[1]);
      state.amplitudes[2] = ZERO;
      state.amplitudes[3] = ZERO;
    }
  } else {
    const norm = Math.sqrt(cnorm2(rotatedAmps[2]) + cnorm2(rotatedAmps[3]));
    if (norm > 1e-12) {
      state.amplitudes[0] = ZERO;
      state.amplitudes[1] = ZERO;
      state.amplitudes[2] = cscale(1 / norm, rotatedAmps[2]);
      state.amplitudes[3] = cscale(1 / norm, rotatedAmps[3]);
    }
  }

  state.aliceMeasured = true;
  return { aliceOutcome, effectiveEpsilon, bobP0 };
}

export interface BobLocalParams {
  p0: number;  // probability of outcome 0 in Z basis
  p1: number;  // probability of outcome 1 in Z basis
  weinbergBias: number;  // the bias shift magnitude (for diagnostics only)
  pairIndex: number;
}

/**
 * Compute Bob's local measurement parameters from the post-Alice-measurement entangled state.
 * Extracts Bob's local Z-basis measurement probabilities WITHOUT exposing Alice's basis,
 * outcome, or any Alice-specific information.
 * 
 * @param state The post-Alice-measurement entangled state
 * @param pairIndex The pair index (for diagnostics/tracking)
 * @returns BobLocalParams containing Bob's measurement probabilities and bias information
 */
export function computeBobLocalParams(state: EntangledState, pairIndex: number): BobLocalParams {
  const amps = state.amplitudes;
  
  const p0 = cnorm2(amps[0]) + cnorm2(amps[2]);
  const p1 = 1 - p0;
  
  return {
    p0,
    p1,
    weinbergBias: 0,
    pairIndex,
  };
}

/**
 * DEPRECATED FOR PRODUCTION USE: This function should ONLY be used for internal testing/validation.
 * For actual signaling protocol outcomes, use computeBobLocalParams() instead.
 * 
 * Measures Bob's outcome in the specified basis and applies Weinberg bias correction.
 */
export function bobMeasure(
  state: EntangledState,
  bobBasis: 'Z' | 'X' | 'Y'
): { bobOutcome: 0 | 1; p0: number; p1: number } {
  const amps = state.amplitudes;
  let p0Bob: number;

  if (bobBasis === 'Z') {
    p0Bob = cnorm2(amps[0]) + cnorm2(amps[2]);
  } else {
    const U_B = basisRotationMatrix(bobBasis);
    const rotB: [Complex, Complex, Complex, Complex] = [
      cadd(cmul(U_B[0][0], amps[0]), cmul(U_B[0][1], amps[1])),
      cadd(cmul(U_B[1][0], amps[0]), cmul(U_B[1][1], amps[1])),
      cadd(cmul(U_B[0][0], amps[2]), cmul(U_B[0][1], amps[3])),
      cadd(cmul(U_B[1][0], amps[2]), cmul(U_B[1][1], amps[3])),
    ];
    p0Bob = cnorm2(rotB[0]) + cnorm2(rotB[2]);
  }

  const p0Corrected = p0Bob;
  const p1Corrected = 1 - p0Bob;

  const bobOutcome: 0 | 1 = Math.random() < p0Corrected ? 0 : 1;
  return { bobOutcome, p0: p0Corrected, p1: p1Corrected };
}

export function getBobProbabilities(state: EntangledState, bobBasis: 'Z' | 'X' | 'Y'): { p0: number; p1: number } {
  const result = bobMeasure(state, bobBasis);
  return { p0: result.p0, p1: result.p1 };
}

export function injectWeinbergFromBasis(basis: 'Z' | 'X', confidence: number = 0.9): { bias: number; p0: number } {
  const CHI = 0.12;
  const epsilonState = getDynamicEpsilonState();
  const epsilonCoupling = epsilonState.currentEpsilon;
  const basisSign = basis === 'Z' ? 1 : -1;
  const magnitude = CHI * epsilonCoupling * confidence * 0.6;
  const bias = Math.max(-0.15, Math.min(0.15, basisSign * magnitude));
  const p0 = Math.max(0.01, Math.min(0.99, 0.5 + bias));
  return { bias, p0 };
}
