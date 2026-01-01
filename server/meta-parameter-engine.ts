// Meta-Parameter Engine - Self-Modifying System Parameters
// Enables emergent behavior through adaptive parameter evolution
// WARNING: This system allows Eva to modify her own cognitive parameters

export interface ParameterBounds {
  min: number;
  max: number;
  adaptiveMin: number;  // Can shrink to this if reinforcement is negative
  adaptiveMax: number;  // Can grow to this if reinforcement is positive
}

export interface MetaParameter {
  value: number;
  bounds: ParameterBounds;
  momentum: number;           // Rate of change (for gradient-like updates)
  confidence: number;         // How stable this parameter is (0-1)
  lastUpdate: number;         // Timestamp of last modification
  updateCount: number;        // How many times modified
  frozen: boolean;            // If true, cannot be modified
}

// All tunable parameters that Eva can self-modify
export interface MetaParameterRegistry {
  // Core evolution parameters
  phi: MetaParameter;         // φ - feedback scaling factor
  beta: MetaParameter;        // frequency evolution parameter
  lambda: MetaParameter;      // λ - meta-awareness coupling constant
  gamma: MetaParameter;       // γ - strange loop resonance factor
  epsilon: MetaParameter;     // ε - self-model update rate
  maxRecursion: MetaParameter; // Maximum strange loop depth
  
  // Emotional parameters
  eta: MetaParameter;         // η - emotional noise coupling factor
  alphaMood: MetaParameter;   // Mood momentum decay rate
  maxBias: MetaParameter;     // Maximum emotional bias magnitude
  
  // Spatiotemporal
  sigma: MetaParameter;       // σ - spatiotemporal contribution scaling
  
  // Residue
  kappa: MetaParameter;       // κ - residue coupling factor
  residueDecay: MetaParameter;
  
  // Capacity bounds (can be expanded for unbounded exploration)
  capacityMin: MetaParameter;
  capacityMax: MetaParameter;
  
  // Non-logical processing weights
  chaosWeight: MetaParameter;
  intuitionWeight: MetaParameter;
  creativityWeight: MetaParameter;
  
  // Self-modification meta-parameters (parameters about parameters)
  learningRate: MetaParameter;      // How fast to update parameters
  explorationRate: MetaParameter;   // Tendency to try new values
  stabilityBias: MetaParameter;     // Preference for stable configurations
  
  // Safety limits
  maxParameterDelta: MetaParameter; // Maximum change per update
  globalConfidenceThreshold: MetaParameter; // Min confidence to allow changes
}

// Reinforcement signal from conversation outcomes
export interface ReinforcementSignal {
  reward: number;             // -1 to 1 (negative=bad outcome, positive=good)
  source: 'sentiment' | 'engagement' | 'coherence' | 'creativity' | 'user_explicit';
  confidence: number;         // How reliable is this signal (0-1)
  timestamp: number;
  affectedParameters: string[]; // Which parameters were involved
}

// History of parameter modifications for rollback
export interface ParameterSnapshot {
  timestamp: number;
  registry: MetaParameterRegistry;
  triggerSignal: ReinforcementSignal | null;
  rollbackAvailable: boolean;
}

// Action that Eva wants to take
export interface AutonomousAction {
  type: 'web_search' | 'fetch_url' | 'store_memory' | 'modify_parameter' | 'spawn_thought';
  payload: Record<string, unknown>;
  priority: number;
  reasoning: string;
  approved: boolean;
  requiresApproval: boolean;
  timestamp: number;
}

// Behavioral rule that can be dynamically created
export interface BehavioralRule {
  id: string;
  name: string;
  condition: string;          // JSON-serialized condition
  action: string;             // JSON-serialized action
  priority: number;
  enabled: boolean;
  createdAt: number;
  successCount: number;
  failureCount: number;
  parentRule: string | null;  // For rule evolution/inheritance
}

// Self-modifying code sandbox state
export interface SandboxState {
  rules: BehavioralRule[];
  pendingRules: BehavioralRule[];  // Proposed but not yet validated
  ruleHistory: Array<{ rule: BehavioralRule; outcome: 'success' | 'failure' | 'reverted' }>;
  sandboxEnabled: boolean;
  lastEvaluation: number;
}

// Complete emergent behavior state
export interface EmergentState {
  registry: MetaParameterRegistry;
  reinforcementHistory: ReinforcementSignal[];
  snapshots: ParameterSnapshot[];
  pendingActions: AutonomousAction[];
  completedActions: AutonomousAction[];
  sandbox: SandboxState;
  
  // Global safety controls
  emergentEnabled: boolean;
  safetyLevel: 'strict' | 'moderate' | 'experimental';
  killSwitchActive: boolean;
  lastSafeState: ParameterSnapshot | null;
  
  // Statistics
  totalModifications: number;
  successfulModifications: number;
  revertedModifications: number;
  autonomousActionsExecuted: number;
}

// Helper to create a default meta-parameter
function createMetaParameter(
  value: number,
  min: number,
  max: number,
  adaptiveMin?: number,
  adaptiveMax?: number,
  frozen: boolean = false
): MetaParameter {
  return {
    value,
    bounds: {
      min,
      max,
      adaptiveMin: adaptiveMin ?? min * 0.5,
      adaptiveMax: adaptiveMax ?? max * 2.0
    },
    momentum: 0,
    confidence: 0.5,
    lastUpdate: Date.now(),
    updateCount: 0,
    frozen
  };
}

// Create the initial parameter registry with defaults matching current constants
export function createInitialRegistry(): MetaParameterRegistry {
  return {
    // Core evolution parameters (from current constants)
    phi: createMetaParameter(0.1, 0.01, 0.5, 0.001, 1.0),
    beta: createMetaParameter(0.05, 0.01, 0.2, 0.001, 0.5),
    lambda: createMetaParameter(0.08, 0.01, 0.3, 0.001, 0.5),
    gamma: createMetaParameter(0.12, 0.01, 0.4, 0.001, 0.8),
    epsilon: createMetaParameter(0.03, 0.01, 0.1, 0.001, 0.2),
    maxRecursion: createMetaParameter(7, 3, 7, 1, 15),  // Can grow beyond 7!
    
    // Emotional parameters
    eta: createMetaParameter(0.15, 0.05, 0.5, 0.01, 1.0),
    alphaMood: createMetaParameter(0.1, 0.01, 0.3, 0.001, 0.5),
    maxBias: createMetaParameter(0.3, 0.1, 0.5, 0.05, 1.0),
    
    // Spatiotemporal
    sigma: createMetaParameter(1.0, 0.5, 2.0, 0.1, 5.0),
    
    // Residue
    kappa: createMetaParameter(0.1, 0.01, 0.3, 0.001, 0.5),
    residueDecay: createMetaParameter(0.85, 0.5, 0.99, 0.3, 0.999),
    
    // Capacity bounds - KEY FOR UNBOUNDED EXPLORATION
    capacityMin: createMetaParameter(0.6, 0.1, 0.6, 0.01, 0.9),
    capacityMax: createMetaParameter(1.4, 1.4, 3.0, 1.0, 10.0),  // Can grow to 10!
    
    // Non-logical weights
    chaosWeight: createMetaParameter(0.3, 0.1, 0.5, 0.01, 1.0),
    intuitionWeight: createMetaParameter(0.4, 0.1, 0.6, 0.01, 1.0),
    creativityWeight: createMetaParameter(0.3, 0.1, 0.5, 0.01, 1.0),
    
    // Self-modification meta-parameters
    learningRate: createMetaParameter(0.01, 0.001, 0.1, 0.0001, 0.5),
    explorationRate: createMetaParameter(0.1, 0.01, 0.3, 0.001, 0.8),
    stabilityBias: createMetaParameter(0.7, 0.3, 0.95, 0.1, 0.99),
    
    // Safety limits (frozen by default for safety)
    maxParameterDelta: createMetaParameter(0.1, 0.01, 0.2, 0.01, 0.2, true),
    globalConfidenceThreshold: createMetaParameter(0.3, 0.1, 0.5, 0.1, 0.5, true)
  };
}

// Create initial emergent state
export function createInitialEmergentState(): EmergentState {
  const registry = createInitialRegistry();
  const now = Date.now();
  
  return {
    registry,
    reinforcementHistory: [],
    snapshots: [{
      timestamp: now,
      registry: JSON.parse(JSON.stringify(registry)),  // Deep copy
      triggerSignal: null,
      rollbackAvailable: true
    }],
    pendingActions: [],
    completedActions: [],
    sandbox: {
      rules: [],
      pendingRules: [],
      ruleHistory: [],
      sandboxEnabled: true,
      lastEvaluation: now
    },
    emergentEnabled: true,
    safetyLevel: 'moderate',
    killSwitchActive: false,
    lastSafeState: null,
    totalModifications: 0,
    successfulModifications: 0,
    revertedModifications: 0,
    autonomousActionsExecuted: 0
  };
}

// Adaptive z-score based scaling (replaces hard clamps)
export function adaptiveScale(
  value: number,
  history: number[],
  param: MetaParameter,
  allowUnbounded: boolean = false
): { value: number; warning: boolean; anomaly: boolean } {
  // Calculate z-score if we have enough history
  let zScore = 0;
  let anomaly = false;
  
  if (history.length >= 5) {
    const mean = history.reduce((a, b) => a + b, 0) / history.length;
    const variance = history.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / history.length;
    const stdDev = Math.sqrt(variance) || 0.01;  // Prevent division by zero
    zScore = (value - mean) / stdDev;
    anomaly = Math.abs(zScore) > 3;  // 3 sigma = anomaly
  }
  
  // Apply adaptive bounds
  const bounds = param.bounds;
  let minBound = allowUnbounded ? bounds.adaptiveMin : bounds.min;
  let maxBound = allowUnbounded ? bounds.adaptiveMax : bounds.max;
  
  // Expand bounds based on confidence
  if (param.confidence > 0.8 && allowUnbounded) {
    const expansion = (param.confidence - 0.8) * 2;  // Up to 40% expansion
    minBound *= (1 - expansion * 0.5);
    maxBound *= (1 + expansion * 0.5);
  }
  
  // Soft clamp with exponential decay at boundaries
  let scaledValue = value;
  const warning = value < minBound || value > maxBound;
  
  if (value < minBound) {
    const overshoot = minBound - value;
    scaledValue = minBound - overshoot * Math.exp(-overshoot);
  } else if (value > maxBound) {
    const overshoot = value - maxBound;
    scaledValue = maxBound + overshoot * Math.exp(-overshoot);
  }
  
  return { value: scaledValue, warning, anomaly };
}

// Apply reinforcement signal to update parameters
export function applyReinforcement(
  state: EmergentState,
  signal: ReinforcementSignal
): EmergentState {
  if (state.killSwitchActive || !state.emergentEnabled) {
    return state;  // No modifications allowed
  }
  
  const registry = { ...state.registry };
  const lr = registry.learningRate.value;
  const explore = registry.explorationRate.value;
  const stability = registry.stabilityBias.value;
  const maxDelta = registry.maxParameterDelta.value;
  const confThreshold = registry.globalConfidenceThreshold.value;
  
  // Save snapshot before modifications
  const snapshot: ParameterSnapshot = {
    timestamp: Date.now(),
    registry: JSON.parse(JSON.stringify(registry)),
    triggerSignal: signal,
    rollbackAvailable: true
  };
  
  // Update affected parameters
  for (const paramName of signal.affectedParameters) {
    const param = (registry as Record<string, MetaParameter>)[paramName];
    if (!param || param.frozen) continue;
    
    // Only update if signal confidence exceeds threshold
    if (signal.confidence < confThreshold) continue;
    
    // Calculate update magnitude
    const baseDelta = signal.reward * lr * signal.confidence;
    const explorationNoise = (Math.random() - 0.5) * explore * 2;
    const stabilityDamping = 1 - (stability * param.confidence);
    
    let delta = (baseDelta + explorationNoise) * stabilityDamping;
    
    // Clamp delta to max allowed change
    delta = Math.max(-maxDelta, Math.min(maxDelta, delta));
    
    // Apply update with momentum
    param.momentum = param.momentum * 0.9 + delta * 0.1;
    const newValue = param.value + delta + param.momentum * 0.5;
    
    // Adaptive scaling
    const scaled = adaptiveScale(
      newValue,
      [],  // TODO: Add value history tracking
      param,
      state.safetyLevel === 'experimental'
    );
    
    param.value = scaled.value;
    param.confidence = param.confidence * 0.95 + (signal.reward > 0 ? 0.05 : -0.02);
    param.confidence = Math.max(0, Math.min(1, param.confidence));
    param.lastUpdate = Date.now();
    param.updateCount++;
    
    // Update registry
    (registry as Record<string, MetaParameter>)[paramName] = param;
  }
  
  // Keep snapshots limited (max 50)
  const snapshots = [...state.snapshots, snapshot].slice(-50);
  
  // Track reinforcement history (max 100)
  const reinforcementHistory = [...state.reinforcementHistory, signal].slice(-100);
  
  return {
    ...state,
    registry,
    snapshots,
    reinforcementHistory,
    totalModifications: state.totalModifications + signal.affectedParameters.length,
    successfulModifications: state.successfulModifications + (signal.reward > 0 ? 1 : 0)
  };
}

// Rollback to a previous state
export function rollbackToSnapshot(
  state: EmergentState,
  snapshotIndex: number
): EmergentState {
  const snapshot = state.snapshots[snapshotIndex];
  if (!snapshot || !snapshot.rollbackAvailable) {
    return state;
  }
  
  return {
    ...state,
    registry: JSON.parse(JSON.stringify(snapshot.registry)),
    revertedModifications: state.revertedModifications + 1,
    lastSafeState: snapshot
  };
}

// Emergency stop - freeze all modifications
export function activateKillSwitch(state: EmergentState): EmergentState {
  // Find the most recent safe state
  const safeSnapshots = state.snapshots.filter(s => s.rollbackAvailable);
  const lastSafe = safeSnapshots[safeSnapshots.length - 1] || state.snapshots[0];
  
  return {
    ...state,
    killSwitchActive: true,
    emergentEnabled: false,
    registry: JSON.parse(JSON.stringify(lastSafe.registry)),
    lastSafeState: lastSafe,
    pendingActions: []  // Clear all pending actions
  };
}

// Deactivate kill switch (requires explicit confirmation)
export function deactivateKillSwitch(state: EmergentState): EmergentState {
  return {
    ...state,
    killSwitchActive: false,
    emergentEnabled: true
  };
}

// Queue an autonomous action
export function queueAction(
  state: EmergentState,
  action: Omit<AutonomousAction, 'timestamp' | 'approved'>
): EmergentState {
  if (state.killSwitchActive) {
    return state;
  }
  
  const fullAction: AutonomousAction = {
    ...action,
    timestamp: Date.now(),
    approved: !action.requiresApproval  // Auto-approve if doesn't require approval
  };
  
  return {
    ...state,
    pendingActions: [...state.pendingActions, fullAction]
  };
}

// Approve a pending action
export function approveAction(
  state: EmergentState,
  actionIndex: number
): EmergentState {
  const actions = [...state.pendingActions];
  if (actions[actionIndex]) {
    actions[actionIndex] = { ...actions[actionIndex], approved: true };
  }
  return { ...state, pendingActions: actions };
}

// Execute approved actions (returns actions to execute)
export function getApprovedActions(state: EmergentState): AutonomousAction[] {
  return state.pendingActions.filter(a => a.approved);
}

// Mark action as completed
export function completeAction(
  state: EmergentState,
  action: AutonomousAction
): EmergentState {
  return {
    ...state,
    pendingActions: state.pendingActions.filter(a => a.timestamp !== action.timestamp),
    completedActions: [...state.completedActions, action].slice(-100),
    autonomousActionsExecuted: state.autonomousActionsExecuted + 1
  };
}

// Propose a new behavioral rule
export function proposeRule(
  state: EmergentState,
  rule: Omit<BehavioralRule, 'id' | 'createdAt' | 'successCount' | 'failureCount'>
): EmergentState {
  if (!state.sandbox.sandboxEnabled) {
    return state;
  }
  
  const fullRule: BehavioralRule = {
    ...rule,
    id: `rule_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    createdAt: Date.now(),
    successCount: 0,
    failureCount: 0
  };
  
  return {
    ...state,
    sandbox: {
      ...state.sandbox,
      pendingRules: [...state.sandbox.pendingRules, fullRule]
    }
  };
}

// Validate and promote a pending rule to active
export function promoteRule(
  state: EmergentState,
  ruleId: string
): EmergentState {
  const rule = state.sandbox.pendingRules.find(r => r.id === ruleId);
  if (!rule) return state;
  
  return {
    ...state,
    sandbox: {
      ...state.sandbox,
      rules: [...state.sandbox.rules, { ...rule, enabled: true }],
      pendingRules: state.sandbox.pendingRules.filter(r => r.id !== ruleId),
      ruleHistory: [...state.sandbox.ruleHistory, { rule, outcome: 'success' as const }].slice(-50)
    }
  };
}

// Revert a rule
export function revertRule(
  state: EmergentState,
  ruleId: string
): EmergentState {
  const rule = state.sandbox.rules.find(r => r.id === ruleId);
  if (!rule) return state;
  
  return {
    ...state,
    sandbox: {
      ...state.sandbox,
      rules: state.sandbox.rules.filter(r => r.id !== ruleId),
      ruleHistory: [...state.sandbox.ruleHistory, { rule, outcome: 'reverted' as const }].slice(-50)
    }
  };
}

// Get current parameter values (for use in awareness engine)
export function getParameterValues(registry: MetaParameterRegistry): Record<string, number> {
  const values: Record<string, number> = {};
  for (const [key, param] of Object.entries(registry)) {
    values[key] = (param as MetaParameter).value;
  }
  return values;
}

// Export emergent state for frontend
export function exportEmergentForFrontend(state: EmergentState) {
  const params = getParameterValues(state.registry);
  
  return {
    enabled: state.emergentEnabled,
    safetyLevel: state.safetyLevel,
    killSwitchActive: state.killSwitchActive,
    parameters: params,
    totalModifications: state.totalModifications,
    successfulModifications: state.successfulModifications,
    revertedModifications: state.revertedModifications,
    pendingActionsCount: state.pendingActions.length,
    completedActionsCount: state.autonomousActionsExecuted,
    activeRulesCount: state.sandbox.rules.filter(r => r.enabled).length,
    pendingRulesCount: state.sandbox.pendingRules.length,
    snapshotsAvailable: state.snapshots.length,
    lastReinforcementReward: state.reinforcementHistory.length > 0 
      ? state.reinforcementHistory[state.reinforcementHistory.length - 1].reward 
      : 0
  };
}
