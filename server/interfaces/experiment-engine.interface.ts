export type ExperimentMode = 'weinberg' | 'control' | 'blinded';

export interface ExperimentConfig {
  mode: ExperimentMode;
  targetRounds: number;
  backend: 'simulator' | 'ionq' | 'ibm' | 'quantinuum';
  delayBetweenRoundsMs: number;
  batchSize: number;
  roundTimeoutMs: number;
  initialState?: 'symmetric' | 'asymmetric';
  asymmetry?: number;
  nonlinearModel?: 'weinberg' | 'doebner-goldin' | 'psishift' | 'adaptive-psishift' | 'hybrid-psishift';
  evolutionSteps?: number;
}

export interface StatisticalResult {
  n: number;
  matches: number;
  accuracy: number;
  expectedAccuracy: number;
  pValue: number;
  chiSquared: number;
  confidenceInterval: [number, number];
  significanceLevel: string;
  effectSize: number;
}

export interface ExperimentStatus {
  runId: string;
  mode: ExperimentMode;
  running: boolean;
  completedRounds: number;
  targetRounds: number;
}

export interface ExperimentResults {
  runId: string;
  mode: ExperimentMode;
  config: ExperimentConfig;
  status: 'running' | 'completed' | 'stopped' | 'error';
  completedRounds: number;
  statistics: StatisticalResult;
}

export interface IExperimentEngine {
  start(config?: Partial<ExperimentConfig>): Promise<{ runId: string; mode: ExperimentMode }>;

  stop(): { stopped: boolean; runId?: string };

  getResults(runId: string): Promise<ExperimentResults | null>;

  getActiveExperiment(): Promise<ExperimentStatus | null>;
}
