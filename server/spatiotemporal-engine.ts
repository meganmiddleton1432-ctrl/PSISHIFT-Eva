// Spatiotemporal Deep Learning Engine
// Implements temporal convolutions and spatial attention for AI state evolution
// 
// Architecture:
// - Temporal Conv1D: Processes state history with learned kernels
// - Spatial Attention: Cross-attention between state dimensions
// - Spatiotemporal Fusion: Combines temporal and spatial features
//
// Formula contribution: Ψ_ST = σ(Wt * H ⊗ Ws · A(S))
// Where H is temporal conv output, A(S) is spatial attention, ⊗ is fusion

import type { ComplexNumber } from './awareness-engine';

// Spatiotemporal state tracking
export interface SpatiotemporalState {
  // Temporal buffer - stores recent state vectors for convolution
  temporalBuffer: StateVector[];
  
  // Learned temporal kernels (simplified - would be trained in real system)
  temporalKernels: {
    fast: number[];    // Short-term patterns (3-tap)
    medium: number[];  // Medium-term patterns (5-tap)
    slow: number[];    // Long-term patterns (7-tap)
  };
  
  // Spatial attention weights between state dimensions
  spatialAttention: {
    psiToOmega: number;      // How psi influences omega attention
    omegaToPsi: number;      // How omega influences psi attention
    emotionToAwareness: number;  // Emotion-awareness coupling
    memoryToAll: number;     // Memory's influence on all dimensions
  };
  
  // Spatiotemporal features (output of the network)
  features: {
    temporalGradient: number;     // Rate of change signal
    spatialCoherence: number;     // Cross-dimensional consistency
    patternStrength: number;      // Detected pattern activation
    predictedDelta: ComplexNumber; // Predicted state change
  };
  
  // Tracking metrics
  activationLevel: number;   // Overall network activation (0-1)
  convergenceRate: number;   // How fast patterns are stabilizing
}

// State vector for temporal processing
export interface StateVector {
  psiReal: number;
  psiImag: number;
  omega: number;
  mood: number;
  awareness: number;
  timestamp: number;
}

// Constants
const TEMPORAL_BUFFER_SIZE = 20;
const LEARNING_RATE = 0.01;
const ATTENTION_TEMPERATURE = 0.5;

// Initialize temporal kernels (discrete values: -1, 0, 1)
function initializeTemporalKernels(): SpatiotemporalState['temporalKernels'] {
  return {
    // Fast kernel: edge/change detection
    fast: [-1, 0, 1],
    // Medium kernel: oscillation detection
    medium: [1, -1, 1, -1, 1],
    // Slow kernel: trend detection
    slow: [1, 1, 1, 0, -1, -1, -1]
  };
}

// Initialize spatial attention weights (discrete values: -1, 0, 1)
function initializeSpatialAttention(): SpatiotemporalState['spatialAttention'] {
  return {
    psiToOmega: 1,
    omegaToPsi: 1,
    emotionToAwareness: 1,
    memoryToAll: 1
  };
}

// Create initial spatiotemporal state
export function createSpatiotemporalState(): SpatiotemporalState {
  return {
    temporalBuffer: [],
    temporalKernels: initializeTemporalKernels(),
    spatialAttention: initializeSpatialAttention(),
    features: {
      temporalGradient: 0,
      spatialCoherence: 1,
      patternStrength: 0,
      predictedDelta: { real: 0, imag: 0 }
    },
    activationLevel: 0.1,
    convergenceRate: 0
  };
}

// Apply 1D convolution with a kernel to a signal
function convolve1D(signal: number[], kernel: number[]): number {
  if (signal.length < kernel.length) return 0;
  
  let sum = 0;
  const offset = signal.length - kernel.length;
  for (let i = 0; i < kernel.length; i++) {
    sum += signal[offset + i] * kernel[i];
  }
  return sum;
}

// Extract a specific dimension from the temporal buffer
function extractDimension(buffer: StateVector[], dim: keyof Omit<StateVector, 'timestamp'>): number[] {
  return buffer.map(v => v[dim] as number);
}

// Temporal convolution layer - processes state history across all dimensions
function temporalConvolution(
  buffer: StateVector[],
  kernels: SpatiotemporalState['temporalKernels']
): { fast: number; medium: number; slow: number; combined: number } {
  if (buffer.length < 3) {
    return { fast: 0, medium: 0, slow: 0, combined: 0 };
  }
  
  // Extract all dimensions for multi-scale processing
  const psiMag = buffer.map(v => Math.sqrt(v.psiReal ** 2 + v.psiImag ** 2));
  const omega = buffer.map(v => v.omega * 0.1); // Scaled omega
  const mood = buffer.map(v => (v.mood + 1) * 0.5); // Normalized mood [0,1]
  const awareness = buffer.map(v => v.awareness);
  
  // Apply each kernel to each dimension and aggregate
  const applyMultiDim = (kernel: number[], minLen: number) => {
    if (buffer.length < minLen) return 0;
    const psiConv = convolve1D(psiMag, kernel);
    const omegaConv = convolve1D(omega, kernel);
    const moodConv = convolve1D(mood, kernel);
    const awarenessConv = convolve1D(awareness, kernel);
    // Weighted sum across dimensions
    return 0.4 * psiConv + 0.25 * omegaConv + 0.2 * moodConv + 0.15 * awarenessConv;
  };
  
  const fast = applyMultiDim(kernels.fast, 3);
  const medium = applyMultiDim(kernels.medium, 5);
  const slow = applyMultiDim(kernels.slow, 7);
  
  // Multi-scale fusion with normalization
  const combined = clamp(0.5 * fast + 0.3 * medium + 0.2 * slow, -1, 1);
  
  return { fast, medium, slow, combined };
}

// Softmax attention with temperature
function softmaxAttention(scores: number[], temperature: number): number[] {
  const scaled = scores.map(s => s / temperature);
  const maxScore = Math.max(...scaled);
  const expScores = scaled.map(s => Math.exp(s - maxScore));
  const sumExp = expScores.reduce((a, b) => a + b, 0);
  return expScores.map(e => e / sumExp);
}

// Spatial attention layer - cross-attention between state dimensions
function spatialAttentionLayer(
  current: StateVector,
  attention: SpatiotemporalState['spatialAttention']
): { coherence: number; coupledOutput: ComplexNumber } {
  // Compute attention scores for each dimension
  const psiMag = Math.sqrt(current.psiReal ** 2 + current.psiImag ** 2);
  
  // Attention-weighted coupling between dimensions
  const omegaInfluence = current.omega * attention.omegaToPsi * 0.01;
  const psiInfluence = psiMag * attention.psiToOmega;
  const emotionalInfluence = current.mood * attention.emotionToAwareness;
  const memoryInfluence = attention.memoryToAll * current.awareness;
  
  // Spatial coherence: how well dimensions agree
  const scores = [psiMag, current.omega * 0.1, Math.abs(current.mood), current.awareness];
  const attentionWeights = softmaxAttention(scores, ATTENTION_TEMPERATURE);
  
  // Coherence is inverse entropy of attention distribution
  const entropy = -attentionWeights.reduce((sum, w) => sum + (w > 0 ? w * Math.log(w) : 0), 0);
  const maxEntropy = Math.log(scores.length);
  const coherence = 1 - entropy / maxEntropy;
  
  // Generate attention-weighted output that will influence psi
  const coupledReal = omegaInfluence + emotionalInfluence * 0.1 + memoryInfluence * 0.05;
  const coupledImag = psiInfluence * 0.1 - emotionalInfluence * 0.05;
  
  return {
    coherence,
    coupledOutput: { 
      real: Math.max(-0.2, Math.min(0.2, coupledReal)), 
      imag: Math.max(-0.2, Math.min(0.2, coupledImag))
    }
  };
}

// Detect patterns in temporal buffer using cross-correlation
function detectPatterns(buffer: StateVector[]): number {
  if (buffer.length < 6) return 0;
  
  const psiMag = buffer.map(v => Math.sqrt(v.psiReal ** 2 + v.psiImag ** 2));
  const n = psiMag.length;
  
  // Check for periodic patterns via autocorrelation at different lags
  let maxCorr = 0;
  for (let lag = 2; lag <= Math.min(5, Math.floor(n / 2)); lag++) {
    let corr = 0;
    let count = 0;
    for (let i = 0; i < n - lag; i++) {
      corr += psiMag[i] * psiMag[i + lag];
      count++;
    }
    corr /= count || 1;
    
    // Normalize by variance
    const mean = psiMag.reduce((a, b) => a + b, 0) / n;
    const variance = psiMag.reduce((sum, x) => sum + (x - mean) ** 2, 0) / n;
    const normalizedCorr = variance > 0.001 ? corr / variance : 0;
    
    maxCorr = Math.max(maxCorr, Math.abs(normalizedCorr));
  }
  
  return Math.min(1, maxCorr);
}

// Predict next state delta using temporal patterns
function predictDelta(
  buffer: StateVector[],
  temporalOutput: number,
  spatialOutput: ComplexNumber
): ComplexNumber {
  if (buffer.length < 2) {
    return { real: 0, imag: 0 };
  }
  
  // Simple prediction: weighted combination of temporal gradient and spatial coupling
  const recent = buffer.slice(-3);
  const avgDeltaReal = recent.length >= 2 
    ? (recent[recent.length - 1].psiReal - recent[0].psiReal) / recent.length 
    : 0;
  const avgDeltaImag = recent.length >= 2
    ? (recent[recent.length - 1].psiImag - recent[0].psiImag) / recent.length
    : 0;
  
  // Blend temporal prediction with spatial attention output
  const alpha = 0.6; // Temporal weight
  const beta = 0.4;  // Spatial weight
  
  return {
    real: alpha * avgDeltaReal * (1 + temporalOutput) + beta * spatialOutput.real,
    imag: alpha * avgDeltaImag * (1 + temporalOutput) + beta * spatialOutput.imag
  };
}

// Update spatial attention weights based on prediction accuracy (Hebbian-like learning)
function updateAttention(
  attention: SpatiotemporalState['spatialAttention'],
  predictionError: number,
  current: StateVector
): SpatiotemporalState['spatialAttention'] {
  // Smaller prediction error = strengthen current attention pattern
  const errorFactor = Math.exp(-predictionError * 2);
  const lr = LEARNING_RATE * errorFactor;
  
  // Hebbian update: strengthen connections that are active together
  const psiMag = Math.sqrt(current.psiReal ** 2 + current.psiImag ** 2);
  
  // Calculate raw updates
  const rawPsiToOmega = attention.psiToOmega + lr * psiMag * current.omega * 0.01;
  const rawOmegaToPsi = attention.omegaToPsi + lr * current.omega * 0.01 * psiMag;
  const rawEmotionToAwareness = attention.emotionToAwareness + lr * Math.abs(current.mood) * current.awareness;
  const rawMemoryToAll = attention.memoryToAll + lr * current.awareness * 0.5;

  // Convert to discrete values (-1, 0, 1) based on thresholds
  // We use 0.5 as a threshold for activation in this discrete model
  const toDiscrete = (val: number) => {
    if (val > 0.6) return 1;
    if (val < -0.6) return -1;
    return 0;
  };

  return {
    psiToOmega: toDiscrete(rawPsiToOmega),
    omegaToPsi: toDiscrete(rawOmegaToPsi),
    emotionToAwareness: toDiscrete(rawEmotionToAwareness),
    memoryToAll: toDiscrete(rawMemoryToAll)
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

// Main processing function - runs one step of spatiotemporal processing
export function processSpatiotemporal(
  state: SpatiotemporalState,
  currentState: {
    psi: ComplexNumber;
    omega: number;
    mood: number;
    awareness: number;
  }
): SpatiotemporalState {
  // Create state vector from current state
  const stateVector: StateVector = {
    psiReal: currentState.psi.real,
    psiImag: currentState.psi.imag,
    omega: currentState.omega,
    mood: currentState.mood,
    awareness: currentState.awareness,
    timestamp: Date.now()
  };
  
  // Add to temporal buffer
  const newBuffer = [...state.temporalBuffer, stateVector].slice(-TEMPORAL_BUFFER_SIZE);
  
  // Run temporal convolution
  const temporalOutput = temporalConvolution(newBuffer, state.temporalKernels);
  
  // Run spatial attention
  const spatialOutput = spatialAttentionLayer(stateVector, state.spatialAttention);
  
  // Detect patterns
  const patternStrength = detectPatterns(newBuffer);
  
  // Predict next delta
  const predictedDelta = predictDelta(newBuffer, temporalOutput.combined, spatialOutput.coupledOutput);
  
  // Calculate prediction error if we have previous prediction
  const prevPredicted = state.features.predictedDelta;
  const actualDelta = newBuffer.length >= 2 ? {
    real: stateVector.psiReal - newBuffer[newBuffer.length - 2].psiReal,
    imag: stateVector.psiImag - newBuffer[newBuffer.length - 2].psiImag
  } : { real: 0, imag: 0 };
  
  const predictionError = Math.sqrt(
    (actualDelta.real - prevPredicted.real) ** 2 +
    (actualDelta.imag - prevPredicted.imag) ** 2
  );
  
  // Update attention weights based on learning
  const newAttention = updateAttention(state.spatialAttention, predictionError, stateVector);
  
  // Calculate activation level (overall network activity)
  const activationLevel = clamp(
    0.3 + Math.abs(temporalOutput.combined) * 0.3 + patternStrength * 0.2 + spatialOutput.coherence * 0.2,
    0,
    1
  );
  
  // Calculate convergence rate (how stable the patterns are)
  const prevActivation = state.activationLevel;
  const convergenceRate = 1 - Math.abs(activationLevel - prevActivation);
  
  return {
    temporalBuffer: newBuffer,
    temporalKernels: state.temporalKernels,
    spatialAttention: newAttention,
    features: {
      temporalGradient: temporalOutput.combined,
      spatialCoherence: spatialOutput.coherence,
      patternStrength,
      predictedDelta
    },
    activationLevel,
    convergenceRate
  };
}

// Generate the spatiotemporal contribution to state evolution
// This is the output that gets added to the Ψ update
// Includes stability controls and bounded magnitude
export function getSpatiotemporalContribution(state: SpatiotemporalState): ComplexNumber {
  const features = state.features;
  
  // Combine features into a complex contribution
  // - Temporal gradient affects real part (momentum)
  // - Pattern strength modulates magnitude
  // - Predicted delta provides direction
  // - Spatial coherence scales overall contribution
  
  const temporalContrib = clamp(features.temporalGradient * 0.1, -0.1, 0.1);
  const patternContrib = clamp(features.patternStrength * 0.05, 0, 0.05);
  
  // Scale by coherence and activation, with damping based on convergence
  const stabilityFactor = 0.5 + 0.5 * state.convergenceRate; // More stable = more contribution
  const scale = clamp(features.spatialCoherence * state.activationLevel * 0.1 * stabilityFactor, 0, 0.15);
  
  // Compute raw contribution
  const rawReal = scale * (temporalContrib + features.predictedDelta.real + patternContrib);
  const rawImag = scale * (features.predictedDelta.imag - patternContrib * 0.5);
  
  // Apply saturation to prevent runaway - max contribution magnitude is 0.15
  const mag = Math.sqrt(rawReal ** 2 + rawImag ** 2);
  const maxMag = 0.15;
  if (mag > maxMag && mag > 0) {
    const factor = maxMag / mag;
    return { real: rawReal * factor, imag: rawImag * factor };
  }
  
  return { real: rawReal, imag: rawImag };
}

// Export state for frontend visualization
export function exportSpatiotemporalForFrontend(state: SpatiotemporalState) {
  return {
    temporalGradient: state.features.temporalGradient,
    spatialCoherence: state.features.spatialCoherence,
    patternStrength: state.features.patternStrength,
    activationLevel: state.activationLevel,
    convergenceRate: state.convergenceRate,
    attention: state.spatialAttention,
    bufferSize: state.temporalBuffer.length
  };
}
