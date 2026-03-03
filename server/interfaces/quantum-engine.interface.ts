export interface Complex {
  re: number;
  im: number;
}

export type Amplitudes = [Complex, Complex, Complex, Complex];

export interface EntangledState {
  amplitudes: Amplitudes;
  weinbergEpsilon: number;
  aliceMeasured: boolean;
  bobBiasShift: number;
}

export type NonlinearModel =
  | 'weinberg'
  | 'doebner-goldin'
  | 'psishift'
  | 'adaptive-psishift'
  | 'hybrid-psishift';

export type MeasurementBasis = 'Z' | 'X' | 'Y';

export interface MeasurementResult {
  aliceOutcome: 0 | 1;
  effectiveEpsilon: number;
  bobP0: number;
}

export interface BobLocalParams {
  p0: number;
  p1: number;
  weinbergBias: number;
  pairIndex: number;
}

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

export interface IQuantumEngine {
  createBellPhi(): EntangledState;

  createAsymmetricBell(asymmetry?: number): EntangledState;

  evolve(
    state: EntangledState,
    epsilon: number,
    model?: NonlinearModel,
    steps?: number,
  ): EntangledState;

  measure(
    state: EntangledState,
    basis: MeasurementBasis,
    epsilon: number,
    model?: NonlinearModel,
    steps?: number,
  ): MeasurementResult;

  computeBobP0(amplitudes: Amplitudes): number;

  computeBobLocalParams(state: EntangledState, pairIndex: number): BobLocalParams;

  getState(): {
    dynamicEpsilon: DynamicEpsilonState;
  };

  resetEpsilon(baseEpsilon?: number): void;
}
