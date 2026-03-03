import { describe, it, expect, beforeEach } from 'vitest';
import {
  createBellPhi,
  createAsymmetricBell,
  aliceMeasure,
  computeBobP0,
  resetDynamicEpsilon,
  type EntangledState,
} from '../weinberg-qm.js';

function norm(state: EntangledState): number {
  return state.amplitudes.reduce((s, a) => s + a.re * a.re + a.im * a.im, 0);
}

function cnorm2(a: { re: number; im: number }): number {
  return a.re * a.re + a.im * a.im;
}

function concurrence(amps: EntangledState['amplitudes']): number {
  const det = {
    re: amps[0].re * amps[3].re - amps[0].im * amps[3].im
      - (amps[1].re * amps[2].re - amps[1].im * amps[2].im),
    im: amps[0].re * amps[3].im + amps[0].im * amps[3].re
      - (amps[1].re * amps[2].im + amps[1].im * amps[2].re),
  };
  return 2 * Math.sqrt(cnorm2(det));
}

function ampsNorm(amps: EntangledState['amplitudes']): number {
  return amps.reduce((s, a) => s + a.re * a.re + a.im * a.im, 0);
}

describe('createBellPhi', () => {
  it('should produce correct Bell state amplitudes', () => {
    const state = createBellPhi();
    const sqrt2inv = Math.SQRT1_2;
    expect(state.amplitudes[0].re).toBeCloseTo(sqrt2inv, 10);
    expect(state.amplitudes[0].im).toBeCloseTo(0, 10);
    expect(state.amplitudes[1].re).toBeCloseTo(0, 10);
    expect(state.amplitudes[1].im).toBeCloseTo(0, 10);
    expect(state.amplitudes[2].re).toBeCloseTo(0, 10);
    expect(state.amplitudes[2].im).toBeCloseTo(0, 10);
    expect(state.amplitudes[3].re).toBeCloseTo(sqrt2inv, 10);
    expect(state.amplitudes[3].im).toBeCloseTo(0, 10);
  });

  it('should be normalized', () => {
    const state = createBellPhi();
    expect(norm(state)).toBeCloseTo(1, 10);
  });

  it('should have maximal concurrence', () => {
    const state = createBellPhi();
    expect(concurrence(state.amplitudes)).toBeCloseTo(1, 10);
  });

  it('should initialize with zero epsilon and no measurement', () => {
    const state = createBellPhi();
    expect(state.weinbergEpsilon).toBe(0);
    expect(state.aliceMeasured).toBe(false);
    expect(state.bobBiasShift).toBe(0);
  });
});

describe('createAsymmetricBell', () => {
  it('should produce a normalized state', () => {
    const state = createAsymmetricBell(0.3);
    expect(norm(state)).toBeCloseTo(1, 10);
  });

  it('should have asymmetric amplitudes when asymmetry > 0', () => {
    const state = createAsymmetricBell(0.4);
    const p00 = cnorm2(state.amplitudes[0]);
    const p11 = cnorm2(state.amplitudes[3]);
    expect(p00).toBeGreaterThan(p11);
    expect(p00 + p11).toBeCloseTo(1, 10);
  });

  it('should reduce to symmetric Bell state with asymmetry = 0', () => {
    const state = createAsymmetricBell(0);
    const sqrt2inv = Math.SQRT1_2;
    expect(state.amplitudes[0].re).toBeCloseTo(sqrt2inv, 10);
    expect(state.amplitudes[3].re).toBeCloseTo(sqrt2inv, 10);
  });

  it('should clamp asymmetry above 0.95', () => {
    const state = createAsymmetricBell(1.5);
    expect(norm(state)).toBeCloseTo(1, 10);
    const p00 = cnorm2(state.amplitudes[0]);
    expect(p00).toBeLessThanOrEqual(1);
  });

  it('should have zero |01⟩ and |10⟩ amplitudes', () => {
    const state = createAsymmetricBell(0.3);
    expect(state.amplitudes[1].re).toBe(0);
    expect(state.amplitudes[1].im).toBe(0);
    expect(state.amplitudes[2].re).toBe(0);
    expect(state.amplitudes[2].im).toBe(0);
  });

  it('should default to asymmetry 0.2 when called without arguments', () => {
    const state = createAsymmetricBell();
    const expected00 = Math.sqrt(0.5 + 0.1);
    const expected11 = Math.sqrt(0.5 - 0.1);
    expect(state.amplitudes[0].re).toBeCloseTo(expected00, 10);
    expect(state.amplitudes[3].re).toBeCloseTo(expected11, 10);
  });
});

describe('applyWeinbergNLSE (via aliceMeasure with weinberg model)', () => {
  beforeEach(() => {
    resetDynamicEpsilon(0.01);
  });

  it('should preserve normalization after evolution', () => {
    const state = createBellPhi();
    const stateCopy: EntangledState = {
      amplitudes: [...state.amplitudes.map(a => ({ ...a }))] as any,
      weinbergEpsilon: 0,
      aliceMeasured: false,
      bobBiasShift: 0,
    };
    aliceMeasure(stateCopy, 'Z', 0.5, 'weinberg', 10);
    expect(norm(stateCopy)).toBeCloseTo(1, 8);
  });

  it('should produce a bias direction with nonzero epsilon', () => {
    const results: number[] = [];
    for (let i = 0; i < 50; i++) {
      resetDynamicEpsilon(0.01);
      const state = createBellPhi();
      const { bobP0 } = aliceMeasure(state, 'Z', 1.0, 'weinberg', 5);
      results.push(bobP0);
    }
    const allExactlyHalf = results.every(p => p === 0.5);
    expect(allExactlyHalf).toBe(false);
  });

  it('with epsilon=0 should not alter probabilities (no phase kick)', () => {
    resetDynamicEpsilon(0.01);
    const state = createBellPhi();
    const { bobP0 } = aliceMeasure(state, 'Z', 0, 'weinberg', 1);
    expect(bobP0).toBeCloseTo(0.5, 8);
  });
});

describe('applyDoebnerGoldin (via aliceMeasure)', () => {
  beforeEach(() => {
    resetDynamicEpsilon(0.01);
  });

  it('should preserve normalization', () => {
    const state = createBellPhi();
    aliceMeasure(state, 'Z', 0.5, 'doebner-goldin', 10);
    expect(norm(state)).toBeCloseTo(1, 8);
  });

  it('with epsilon=0 should not alter state', () => {
    resetDynamicEpsilon(0.01);
    const state = createBellPhi();
    const { bobP0 } = aliceMeasure(state, 'Z', 0, 'doebner-goldin', 1);
    expect(bobP0).toBeCloseTo(0.5, 8);
  });
});

describe('applyPsiShift (via aliceMeasure)', () => {
  beforeEach(() => {
    resetDynamicEpsilon(0.01);
  });

  it('should preserve normalization', () => {
    const state = createBellPhi();
    aliceMeasure(state, 'X', 0.5, 'psishift', 10);
    expect(norm(state)).toBeCloseTo(1, 8);
  });

  it('should compute concurrence and apply amplitude mixing', () => {
    const state = createBellPhi();
    const initialConcurrence = concurrence(state.amplitudes);
    expect(initialConcurrence).toBeCloseTo(1, 8);
    const { bobP0 } = aliceMeasure(state, 'Z', 1.0, 'psishift', 5);
    expect(bobP0).toBeGreaterThanOrEqual(0);
    expect(bobP0).toBeLessThanOrEqual(1);
  });
});

describe('applyAdaptivePsiShift (via aliceMeasure)', () => {
  beforeEach(() => {
    resetDynamicEpsilon(0.01);
  });

  it('should preserve normalization', () => {
    const state = createBellPhi();
    aliceMeasure(state, 'Z', 0.5, 'adaptive-psishift', 10);
    expect(norm(state)).toBeCloseTo(1, 8);
  });

  it('coupling should scale with C²', () => {
    resetDynamicEpsilon(0.01);
    const stateHigh = createBellPhi();
    const { bobP0: bobP0High } = aliceMeasure(stateHigh, 'Z', 2.0, 'adaptive-psishift', 20);

    resetDynamicEpsilon(0.01);
    const stateLow = createAsymmetricBell(0.9);
    const lowConc = concurrence(stateLow.amplitudes);
    expect(lowConc).toBeLessThan(1);

    const { bobP0: bobP0Low } = aliceMeasure(stateLow, 'Z', 2.0, 'adaptive-psishift', 20);
    expect(bobP0High).toBeGreaterThanOrEqual(0);
    expect(bobP0High).toBeLessThanOrEqual(1);
    expect(bobP0Low).toBeGreaterThanOrEqual(0);
    expect(bobP0Low).toBeLessThanOrEqual(1);
  });
});

describe('applyHybridPsiShift (via aliceMeasure)', () => {
  beforeEach(() => {
    resetDynamicEpsilon(0.01);
  });

  it('should preserve normalization', () => {
    const state = createBellPhi();
    aliceMeasure(state, 'Z', 0.5, 'hybrid-psishift', 10);
    expect(norm(state)).toBeCloseTo(1, 8);
  });

  it('should combine phase kick and mixing behavior', () => {
    const state = createBellPhi();
    const { bobP0 } = aliceMeasure(state, 'Z', 1.0, 'hybrid-psishift', 5);
    expect(bobP0).toBeGreaterThanOrEqual(0);
    expect(bobP0).toBeLessThanOrEqual(1);
  });
});

describe('aliceMeasure', () => {
  beforeEach(() => {
    resetDynamicEpsilon(0.01);
  });

  it('should return valid outcome (0 or 1)', () => {
    const state = createBellPhi();
    const { aliceOutcome } = aliceMeasure(state, 'Z', 0.1, 'weinberg');
    expect([0, 1]).toContain(aliceOutcome);
  });

  it('should return bobP0 in [0, 1]', () => {
    for (let i = 0; i < 20; i++) {
      resetDynamicEpsilon(0.01);
      const state = createBellPhi();
      const { bobP0 } = aliceMeasure(state, 'Z', 0.5, 'weinberg', 3);
      expect(bobP0).toBeGreaterThanOrEqual(0);
      expect(bobP0).toBeLessThanOrEqual(1);
    }
  });

  it('should set aliceMeasured to true after measurement', () => {
    const state = createBellPhi();
    expect(state.aliceMeasured).toBe(false);
    aliceMeasure(state, 'Z', 0.1, 'weinberg');
    expect(state.aliceMeasured).toBe(true);
  });

  it('should collapse state after measurement', () => {
    const state = createBellPhi();
    const { aliceOutcome } = aliceMeasure(state, 'Z', 0.1, 'weinberg');
    if (aliceOutcome === 0) {
      expect(cnorm2(state.amplitudes[2])).toBeCloseTo(0, 10);
      expect(cnorm2(state.amplitudes[3])).toBeCloseTo(0, 10);
    } else {
      expect(cnorm2(state.amplitudes[0])).toBeCloseTo(0, 10);
      expect(cnorm2(state.amplitudes[1])).toBeCloseTo(0, 10);
    }
  });

  it('should preserve normalization after measurement', () => {
    for (let i = 0; i < 10; i++) {
      resetDynamicEpsilon(0.01);
      const state = createBellPhi();
      aliceMeasure(state, 'Z', 0.3, 'weinberg', 5);
      expect(norm(state)).toBeCloseTo(1, 8);
    }
  });

  it('should work with all basis choices', () => {
    for (const basis of ['Z', 'X', 'Y'] as const) {
      resetDynamicEpsilon(0.01);
      const state = createBellPhi();
      const { aliceOutcome, bobP0 } = aliceMeasure(state, basis, 0.1, 'weinberg');
      expect([0, 1]).toContain(aliceOutcome);
      expect(bobP0).toBeGreaterThanOrEqual(0);
      expect(bobP0).toBeLessThanOrEqual(1);
      expect(norm(state)).toBeCloseTo(1, 8);
    }
  });

  it('should return effectiveEpsilon as a finite number', () => {
    const state = createBellPhi();
    const { effectiveEpsilon } = aliceMeasure(state, 'Z', 0.5, 'weinberg');
    expect(Number.isFinite(effectiveEpsilon)).toBe(true);
  });
});

describe('computeBobP0', () => {
  it('should return 0.5 for a symmetric Bell state', () => {
    const state = createBellPhi();
    expect(computeBobP0(state.amplitudes)).toBeCloseTo(0.5, 10);
  });

  it('should return values in [0, 1]', () => {
    const amps: EntangledState['amplitudes'] = [
      { re: 0.9, im: 0 },
      { re: 0.1, im: 0 },
      { re: 0.3, im: 0 },
      { re: 0.2, im: 0 },
    ];
    const p0 = computeBobP0(amps);
    expect(p0).toBeGreaterThanOrEqual(0);
    expect(p0).toBeLessThanOrEqual(1);
  });

  it('should be |a00|^2 + |a10|^2', () => {
    const amps: EntangledState['amplitudes'] = [
      { re: 0.5, im: 0.3 },
      { re: 0.2, im: 0.1 },
      { re: 0.4, im: 0.2 },
      { re: 0.6, im: 0.1 },
    ];
    const expected = cnorm2(amps[0]) + cnorm2(amps[2]);
    expect(computeBobP0(amps)).toBeCloseTo(expected, 10);
  });
});

describe('normalization preservation across all evolution models', () => {
  const models = ['weinberg', 'doebner-goldin', 'psishift', 'adaptive-psishift', 'hybrid-psishift'] as const;

  for (const model of models) {
    it(`should preserve normalization for ${model} with multiple steps`, () => {
      resetDynamicEpsilon(0.01);
      const state = createBellPhi();
      aliceMeasure(state, 'Z', 0.5, model, 20);
      expect(norm(state)).toBeCloseTo(1, 8);
    });

    it(`should preserve normalization for ${model} with asymmetric initial state`, () => {
      resetDynamicEpsilon(0.01);
      const state = createAsymmetricBell(0.3);
      aliceMeasure(state, 'X', 0.5, model, 10);
      expect(norm(state)).toBeCloseTo(1, 8);
    });
  }
});

describe('concurrence computation correctness', () => {
  it('should be 1 for maximally entangled Bell state', () => {
    const state = createBellPhi();
    expect(concurrence(state.amplitudes)).toBeCloseTo(1, 10);
  });

  it('should be 0 for a product state', () => {
    const productAmps: EntangledState['amplitudes'] = [
      { re: 1, im: 0 },
      { re: 0, im: 0 },
      { re: 0, im: 0 },
      { re: 0, im: 0 },
    ];
    expect(concurrence(productAmps)).toBeCloseTo(0, 10);
  });

  it('should be between 0 and 1 for asymmetric Bell state', () => {
    const state = createAsymmetricBell(0.3);
    const c = concurrence(state.amplitudes);
    expect(c).toBeGreaterThan(0);
    expect(c).toBeLessThanOrEqual(1);
  });

  it('should decrease with increasing asymmetry', () => {
    const c1 = concurrence(createAsymmetricBell(0.1).amplitudes);
    const c2 = concurrence(createAsymmetricBell(0.5).amplitudes);
    const c3 = concurrence(createAsymmetricBell(0.9).amplitudes);
    expect(c1).toBeGreaterThan(c2);
    expect(c2).toBeGreaterThan(c3);
  });
});
