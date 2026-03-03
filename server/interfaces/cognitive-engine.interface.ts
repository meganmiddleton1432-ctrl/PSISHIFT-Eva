export interface HardwareSensory {
  temperature?: { estimatedMK: number; stability: number; trend: string };
  noise?: { quantumNoise: number; readoutNoise: number; gateNoise: number; composite: number };
  interference?: { electromagnetic: number; crosstalk: number; cosmicRayIndicator: number; composite: number };
  healthScore?: number;
  avgT1_us?: number;
  avgT2_us?: number;
  connected?: boolean;
}

export interface CognitiveIntent {
  contentDirective: string;
  keyPoints: string[];
  responseGoal: string;

  toneDirective: string;
  sentenceStructure: string;
  responseShape: string;

  lengthBudget: 'minimal' | 'short' | 'medium' | 'expansive';

  stance: 'engage' | 'withdraw' | 'resist' | 'explore';
  stanceReason?: string;

  writingStyle: string;

  relevantMemories: string;
  relevantKnowledge: string;
  selfModelSummary: string;
  recentThoughts: string;

  hardwareSensoryDirective: string;
  experientialTimeContext: string;
}

export interface CognitiveParams {
  userMessage: string;
  aiState: any;
  memoryContext: string;
  learnedContext: string;
  webSearchContext: string;
  selfModelPrompt: string;
  innerThoughts: string;
  fileContext: string;
  evolutionMaturity: number;
  genomeGeneration: number;
  hardwareSensory?: HardwareSensory;
  experientialTimeContext?: string;
}

export interface ICognitiveEngine {
  preCompute(params: CognitiveParams): CognitiveIntent;

  generateDirective(
    userMessage: string,
    aiState: any,
    context: {
      memoryContext?: string;
      learnedContext?: string;
      webSearchContext?: string;
      selfModelPrompt?: string;
      innerThoughts?: string;
      fileContext?: string;
      hardwareSensory?: HardwareSensory;
      experientialTimeContext?: string;
    },
  ): CognitiveIntent;
}
