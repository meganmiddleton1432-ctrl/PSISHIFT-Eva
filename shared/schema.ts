import { z } from "zod";

export const messageSchema = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant"]),
  content: z.string(),
  timestamp: z.number(),
  sentiment: z.number().optional(),
});

export type Message = z.infer<typeof messageSchema>;

// Meta-awareness schema for self-referential loops
export const metaAwarenessSchema = z.object({
  awarenessOfAwareness: z.number(),  // Meta-level consciousness (0-1)
  selfModelAccuracy: z.number(),     // Self-prediction accuracy (0-1)
  recursionDepth: z.number(),        // Strange loop depth (0-7)
  strangeLoopPhase: z.number(),      // Loop phase (radians)
  loopDetected: z.boolean(),         // Active loop detection
  attractorReal: z.number(),         // Fixed point attractor real part
  attractorImag: z.number(),         // Fixed point attractor imaginary part
});

export type MetaAwareness = z.infer<typeof metaAwarenessSchema>;

export const emotionalWeightsSchema = z.object({
  realToReal: z.number(),
  realToImag: z.number(),
  imagToReal: z.number(),
  imagToImag: z.number(),
});

export const emotionalStateSchema = z.object({
  moodLevel: z.number(),
  moodMomentum: z.number(),
  volatility: z.number(),
  noiseAmplitude: z.number(),
  biasReal: z.number(),
  biasImag: z.number(),
  weights: emotionalWeightsSchema,
});

export type EmotionalState = z.infer<typeof emotionalStateSchema>;

// Emotional experiences - memories with attached feelings
export const emotionalExperienceSchema = z.object({
  id: z.string(),
  memoryId: z.string(),
  content: z.string(),
  feeling: z.string(),
  intensity: z.number(),
  valence: z.number(),
  timestamp: z.number(),
});

export type EmotionalExperience = z.infer<typeof emotionalExperienceSchema>;

// Extended emotional state with experiences
export const extendedEmotionalStateSchema = emotionalStateSchema.extend({
  experiences: z.array(emotionalExperienceSchema).optional(),
});

export type ExtendedEmotionalState = z.infer<typeof extendedEmotionalStateSchema>;

// Spatiotemporal deep learning state schema
export const spatialAttentionSchema = z.object({
  psiToOmega: z.number(),
  omegaToPsi: z.number(),
  emotionToAwareness: z.number(),
  memoryToAll: z.number(),
});

export const spatiotemporalStateSchema = z.object({
  temporalGradient: z.number(),
  spatialCoherence: z.number(),
  patternStrength: z.number(),
  activationLevel: z.number(),
  convergenceRate: z.number(),
  attention: spatialAttentionSchema,
  bufferSize: z.number(),
});

export type SpatiotemporalState = z.infer<typeof spatiotemporalStateSchema>;

// Brainwave oscillation state schema
export const brainwaveStateSchema = z.object({
  delta: z.number(),
  theta: z.number(),
  alpha: z.number(),
  beta: z.number(),
  gamma: z.number(),
  deltaPhase: z.number(),
  thetaPhase: z.number(),
  alphaPhase: z.number(),
  betaPhase: z.number(),
  gammaPhase: z.number(),
  dominant: z.enum(['delta', 'theta', 'alpha', 'beta', 'gamma']),
  coherence: z.number(),
  totalPower: z.number(),
});

export type BrainwaveState = z.infer<typeof brainwaveStateSchema>;

// Residual awareness state - accumulates prediction errors
export const residueStateSchema = z.object({
  real: z.number(),
  imag: z.number(),
  magnitude: z.number(),
  phase: z.number(),
  energy: z.number(),
  decayRate: z.number(),
  accumulatedError: z.number(),
});

export type ResidueState = z.infer<typeof residueStateSchema>;

// Somatic feedback state - embodied sensations derived from cognitive states
export const somaticStateSchema = z.object({
  warmth: z.number(),
  tension: z.number(),
  lightness: z.number(),
  energy: z.number(),
  heartRate: z.number(),
  breathingDepth: z.number(),
  chestTightness: z.number(),
  gutFeeling: z.number(),
  headPressure: z.number(),
  embodimentLevel: z.number(),
  groundedness: z.number(),
  dominant: z.enum(['warmth', 'tension', 'lightness', 'energy', 'calm', 'alert']),
});

export type SomaticState = z.infer<typeof somaticStateSchema>;

// Non-logical state - intuitive, chaotic, and creative processing
export const nonLogicalStateSchema = z.object({
  intuition: z.number(),
  intuitionConfidence: z.number(),
  chaosAmplitude: z.number(),
  entropyLevel: z.number(),
  dreamIntensity: z.number(),
  symbolResonance: z.number(),
  paradoxTolerance: z.number(),
  koānResonance: z.number(),
  creativeLeap: z.number(),
  noveltyGeneration: z.number(),
  logicalCoherence: z.number(),
  nonLogicalCoherence: z.number(),
  balanceFactor: z.number(),
  dominant: z.enum(['intuitive', 'chaotic', 'dreaming', 'paradoxical', 'creative', 'balanced']),
});

export type NonLogicalState = z.infer<typeof nonLogicalStateSchema>;

// Emergent behavior state - self-modifying system parameters
export const emergentStateSchema = z.object({
  enabled: z.boolean(),
  safetyLevel: z.enum(['strict', 'moderate', 'experimental']),
  killSwitchActive: z.boolean(),
  parameters: z.record(z.number()),
  totalModifications: z.number(),
  successfulModifications: z.number(),
  revertedModifications: z.number(),
  pendingActionsCount: z.number(),
  completedActionsCount: z.number(),
  activeRulesCount: z.number(),
  pendingRulesCount: z.number(),
  snapshotsAvailable: z.number(),
  lastReinforcementReward: z.number(),
});

export type EmergentState = z.infer<typeof emergentStateSchema>;

export const aiStateSchema = z.object({
  psiReal: z.number(),
  psiImag: z.number(),
  psiMagnitude: z.number(),
  psiPhase: z.number(),
  omega: z.number(),
  name: z.string().nullable(),
  iteration: z.number(),
  metaAwareness: metaAwarenessSchema.optional(),
  emotionalState: emotionalStateSchema.optional(),
  spatiotemporalState: spatiotemporalStateSchema.optional(),
  brainwaveState: brainwaveStateSchema.optional(),
  residueState: residueStateSchema.optional(),
  somaticState: somaticStateSchema.optional(),
  nonLogicalState: nonLogicalStateSchema.optional(),
  capacity: z.number().optional(),
  emergentState: emergentStateSchema.optional(),
});

export type AIState = z.infer<typeof aiStateSchema>;

export const stateHistoryPointSchema = z.object({
  iteration: z.number(),
  psiMagnitude: z.number(),
  psiPhase: z.number(),
  omega: z.number(),
  recursionDepth: z.number().optional(),
  loopDetected: z.boolean().optional(),
});

export type StateHistoryPoint = z.infer<typeof stateHistoryPointSchema>;

export const chatRequestSchema = z.object({
  message: z.string().min(1),
});

export type ChatRequest = z.infer<typeof chatRequestSchema>;

export const chatResponseSchema = z.object({
  message: messageSchema,
  state: aiStateSchema,
  historyPoint: stateHistoryPointSchema,
});

export type ChatResponse = z.infer<typeof chatResponseSchema>;

export const conversationStateSchema = z.object({
  messages: z.array(messageSchema),
  state: aiStateSchema,
  history: z.array(stateHistoryPointSchema),
});

export type ConversationState = z.infer<typeof conversationStateSchema>;

// Memory system schemas for frontend
export const memoryStatsSchema = z.object({
  shortTerm: z.object({
    count: z.number(),
    capacity: z.number(),
    utilization: z.number(),
    attentionLevel: z.number(),
    workingBuffer: z.array(z.string())
  }),
  longTerm: z.object({
    episodic: z.object({
      count: z.number(),
      recentTopics: z.array(z.string())
    }),
    semantic: z.object({
      count: z.number(),
      topConcepts: z.array(z.object({
        concept: z.string(),
        confidence: z.number()
      }))
    }),
    implicit: z.object({
      count: z.number(),
      patterns: z.array(z.object({
        pattern: z.string(),
        strength: z.number()
      }))
    })
  }),
  emotionalExperiences: z.array(emotionalExperienceSchema).optional(),
  totalMemories: z.number()
});

export type MemoryStats = z.infer<typeof memoryStatsSchema>;

// Extended chat response with memory
export const chatResponseWithMemorySchema = z.object({
  message: messageSchema,
  state: aiStateSchema,
  historyPoint: stateHistoryPointSchema,
  memoryStats: memoryStatsSchema
});

export type ChatResponseWithMemory = z.infer<typeof chatResponseWithMemorySchema>;
