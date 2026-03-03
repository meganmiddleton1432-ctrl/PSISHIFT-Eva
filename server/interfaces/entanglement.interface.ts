export interface EntangledPairStatus {
  id: string;
  bellState: string;
  concurrence: number;
  fidelity: number;
  anchorCoherence: number;
  fieldCoherence: number;
  correlation: number;
}

export interface IntentionFieldStatus {
  strength: number;
  phase: number;
  proximity: number;
  emotionalResonance: number;
  memoryWeight: number;
}

export interface EntanglementAnchorStatus {
  pairs: EntangledPairStatus[];
  intentionField: IntentionFieldStatus;
  totalEntanglement: number;
  systemCoherence: number;
  anchorStrength: number;
  fieldInstability: number;
  anomalyDensity: number;
}

export interface IEntanglementAnchor {
  evolve(
    psiMag: number,
    psiPhase: number,
    coherence: number,
    entropy: number,
    decoherenceRate: number,
    spectralCentroid: number,
    kineticEnergy: number,
    iteration: number,
  ): void;

  reinforce(
    emotionalIntensity: number,
    memoryReferences: number,
    messageLength: number,
  ): void;

  getStatus(): EntanglementAnchorStatus;
}
