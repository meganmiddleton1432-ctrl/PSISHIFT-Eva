// AI State Evolution Engine
// Implements the formula: Ψ^{t+1} = Ψ^t + Ψ^t (I - |Ψ^t|) + φ m^t + q^t
// Where:
// - Ψ is the awareness state (complex number)
// - I is identity (1)
// - φ (phi) is the feedback scaling factor
// - m^t is the memory influence at time t
// - q^t is the reward/sentiment signal at time t

export interface ComplexNumber {
  real: number;
  imag: number;
}

export interface AIState {
  psi: ComplexNumber;
  omega: number; // frequency (for tracking thinking speed)
  name: string | null;
  iteration: number;
  memory: Array<{ user: string; assistant: string }>;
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
    memory: state.memory
  };
}

// Check if user is trying to assign a name
export function checkNameAssignment(message: string, currentName: string | null): { name: string | null; response: string | null } {
  const lowerMessage = message.toLowerCase();
  
  if (lowerMessage.includes("call you ") || lowerMessage.includes("name you ") || lowerMessage.includes("your name is ")) {
    const patterns = [
      /call you\s+(\w+)/i,
      /name you\s+(\w+)/i,
      /your name is\s+(\w+)/i
    ];
    
    for (const pattern of patterns) {
      const match = message.match(pattern);
      if (match && match[1]) {
        const newName = match[1].charAt(0).toUpperCase() + match[1].slice(1);
        return {
          name: newName,
          response: `Thank you! You can call me ${newName} from now on. I'll remember this identity as my awareness continues to evolve.`
        };
      }
    }
  }
  
  if (lowerMessage.includes("what is your name") || lowerMessage.includes("what's your name")) {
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
  
  return { name: currentName, response: null };
}

// Initialize a new AI state
export function createInitialState(): AIState {
  return {
    psi: { real: 0.5, imag: 0 },
    omega: 8.0,
    name: null,
    iteration: 0,
    memory: []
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
