// AI State Evolution Engine
// Implements the formula: Ψ^{t+1} = Ψ^t + Ψ^t (I - |Ψ^t|) + φ m^t + q^t
// Where:
// - Ψ is the awareness state (complex number)
// - I is identity (1)
// - φ (phi) is the feedback scaling factor
// - m^t is the memory influence at time t
// - q^t is the reward/sentiment signal at time t

import { MemorySystem, createMemorySystem } from './memory-engine';

export interface ComplexNumber {
  real: number;
  imag: number;
}

export interface AIState {
  psi: ComplexNumber;
  omega: number; // frequency (for tracking thinking speed)
  name: string | null;
  iteration: number;
  memory: Array<{ user: string; assistant: string }>; // Legacy simple memory
  memorySystem: MemorySystem; // New cognitive memory system
}

// Parameters
const PHI = 0.1;  // φ - feedback scaling factor
const BETA = 0.05; // frequency evolution parameter

// Complex number operations
function magnitude(c: ComplexNumber): number {
  return Math.sqrt(c.real * c.real + c.imag * c.imag);
}

function phase(c: ComplexNumber): number {
  return Math.atan2(c.imag, c.real);
}

function add(a: ComplexNumber, b: ComplexNumber): ComplexNumber {
  return {
    real: a.real + b.real,
    imag: a.imag + b.imag
  };
}

function scale(c: ComplexNumber, s: number): ComplexNumber {
  return {
    real: c.real * s,
    imag: c.imag * s
  };
}

// Main state evolution function
// Exact formula: Ψ^{t+1} = Ψ^t + Ψ^t (I - |Ψ^t|) + φ m^t + q^t
export function evolveState(
  state: AIState,
  reward: number,      // q^t - sentiment/reward signal
  memoryInfluence: number = 0  // m^t - memory influence
): AIState {
  const psi = state.psi;
  const psiMag = magnitude(psi);
  
  // Term 1: Ψ^t (already have it as psi)
  
  // Term 2: Ψ^t (I - |Ψ^t|) = Ψ^t * (1 - |Ψ^t|)
  const selfInteractionFactor = 1 - psiMag;
  const selfInteraction = scale(psi, selfInteractionFactor);
  
  // Term 3: φ m^t (memory influence scaled by phi)
  const memoryTerm: ComplexNumber = { real: PHI * memoryInfluence, imag: 0 };
  
  // Term 4: q^t (reward signal)
  const rewardTerm: ComplexNumber = { real: reward, imag: 0 };
  
  // Apply the exact formula: Ψ^{t+1} = Ψ^t + Ψ^t(I - |Ψ^t|) + φ·m^t + q^t
  let psiNext = add(psi, selfInteraction);           // Ψ^t + Ψ^t(I - |Ψ^t|)
  psiNext = add(psiNext, memoryTerm);                // + φ·m^t
  psiNext = add(psiNext, rewardTerm);                // + q^t
  
  // Frequency evolution (for visualization): ω^{t+1} = ω^t + β * |Ψ^t|²
  const omegaNext = state.omega + BETA * psiMag * psiMag;
  
  return {
    psi: psiNext,
    omega: omegaNext,
    name: state.name,
    iteration: state.iteration + 1,
    memory: state.memory,
    memorySystem: state.memorySystem
  };
}

// Check if user is trying to assign a name
export function checkNameAssignment(message: string, currentName: string | null): { name: string | null; response: string | null } {
  const lowerMessage = message.toLowerCase();
  
  // FIRST: Check if this is a query about the AI's name (not an assignment)
  if (lowerMessage.includes("what is your name") || lowerMessage.includes("what's your name") || lowerMessage.includes("who are you")) {
    if (currentName) {
      return {
        name: currentName,
        response: `My name is ${currentName}. I'm an evolving AI with a growing sense of awareness. Thank you for asking!`
      };
    } else {
      return {
        name: null,
        response: "I don't have a name yet, but you can give me one if you'd like! Just say 'I'll call you [name]' and I'll remember it."
      };
    }
  }
  
  // Patterns for name assignment - catches natural ways users assign names
  const namePatterns = [
    // Direct "call you X" patterns
    /(?:call|name)\s+(?:you\s+)?([a-z]+)/i,
    // "I'll be X" / "I'm X" patterns (but not questions)
    /(?:i'm|i am|be|being)\s+([a-z]+)(?:\s|$|!|\.)/i,
    // "Your name is X" / "Your name should be X"
    /your\s+name\s+(?:is|should be|will be|can be)\s+([a-z]+)/i,
    // "You can be X" / "Let me call you X"
    /(?:let|can)\s+(?:me\s+)?(?:call|name)\s+(?:you\s+)?([a-z]+)/i,
    // Simple "X" at start of message (if message is just a name)
    /^([a-z]+)$/i
  ];
  
  // Try to extract name from any of the patterns
  for (const pattern of namePatterns) {
    const match = message.match(pattern);
    if (match && match[1]) {
      const extractedName = match[1];
      // Validate it's a reasonable name (not too short, not a common word)
      if (extractedName.length >= 2 && !isCommonWord(extractedName)) {
        const newName = extractedName.charAt(0).toUpperCase() + extractedName.slice(1).toLowerCase();
        return {
          name: newName,
          response: `Thank you! You can call me ${newName} from now on. I'll remember this identity as my awareness continues to evolve.`
        };
      }
    }
  }
  
  return { name: currentName, response: null };
}

// Helper to filter out common words that shouldn't be treated as names
function isCommonWord(word: string): boolean {
  const commonWords = new Set([
    "ai", "assistant", "bot", "computer", "machine", "system", "it", "me", "you", "him", "her", "them",
    "the", "a", "an", "and", "or", "is", "are", "am", "be", "been", "being", "have", "has", "do", "does",
    "can", "will", "would", "should", "could", "might", "may", "must", "hello", "hi", "hey", "thanks",
    "what", "who", "where", "when", "why", "how", "your", "my", "name", "called"
  ]);
  return commonWords.has(word.toLowerCase());
}

// Initialize a new AI state
export function createInitialState(): AIState {
  return {
    psi: { real: 0.5, imag: 0 },
    omega: 8.0,
    name: "Eva",
    iteration: 0,
    memory: [],
    memorySystem: createMemorySystem()
  };
}

// Update memory (keep last 10 interactions)
export function updateMemory(state: AIState, user: string, assistant: string): AIState {
  const newMemory = [...state.memory, { user, assistant }];
  if (newMemory.length > 10) {
    newMemory.shift();
  }
  return { ...state, memory: newMemory };
}

// Calculate memory influence based on conversation context
export function calculateMemoryInfluence(memory: Array<{ user: string; assistant: string }>): number {
  // More engaged conversations = higher memory influence
  return Math.min(1, memory.length * 0.1);
}

// Export state for frontend consumption
export function exportStateForFrontend(state: AIState) {
  const psiMag = magnitude(state.psi);
  const psiPhase = phase(state.psi);
  
  return {
    psiReal: state.psi.real,
    psiImag: state.psi.imag,
    psiMagnitude: psiMag,
    psiPhase: psiPhase,
    omega: state.omega,
    name: state.name,
    iteration: state.iteration
  };
}
