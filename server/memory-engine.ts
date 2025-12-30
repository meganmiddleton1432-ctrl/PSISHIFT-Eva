// Memory Engine - Implements cognitive memory model
// Short-term memory (STM) and Long-term memory (LTM)
// LTM divided into: Explicit (Episodic + Semantic) and Implicit memory
// Uses encoding, storage, and retrieval with attention and rehearsal factors

export interface MemoryItem {
  id: string;
  content: string;
  encoding: number;      // Strength of encoding (0-1)
  timestamp: number;
  accessCount: number;   // For rehearsal tracking
  lastAccessed: number;
  emotionalValence: number; // Emotional weight (-1 to 1)
  keywords: string[];    // For semantic linking
}

export interface EpisodicMemory extends MemoryItem {
  type: 'episodic';
  context: string;       // Contextual details about the event
  participants: string[]; // Who was involved (user, AI)
  sequenceIndex: number; // Order in conversation
}

export interface SemanticMemory extends MemoryItem {
  type: 'semantic';
  concept: string;       // Core concept/fact
  associations: string[]; // Related concepts
  confidence: number;    // How certain the knowledge is (0-1)
  category?: string;     // Optional category (e.g., 'learned-knowledge', 'conversation')
}

export interface ImplicitMemory extends MemoryItem {
  type: 'implicit';
  pattern: string;       // Behavioral pattern or skill
  triggerCues: string[]; // What activates this memory
  strength: number;      // Pattern strength (0-1)
}

export interface ShortTermMemory {
  capacity: number;      // Max items (typically 7 +/- 2)
  items: MemoryItem[];
  attentionLevel: number; // Current attention (0-1)
  workingBuffer: string[]; // Active working memory
}

export interface LongTermMemory {
  explicit: {
    episodic: EpisodicMemory[];   // Personal experiences
    semantic: SemanticMemory[];   // Facts and knowledge
  };
  implicit: ImplicitMemory[];     // Patterns and skills
}

// Emotional Experience - memories with attached feelings
export interface EmotionalExperience {
  id: string;
  memoryId: string;              // Reference to episodic memory
  content: string;               // Brief description of experience
  feeling: string;               // Feeling label (e.g., "curiosity", "warmth", "uncertainty")
  intensity: number;             // Strength of feeling (0-1)
  valence: number;               // Positive/negative (-1 to 1)
  timestamp: number;
}

export interface MemorySystem {
  shortTerm: ShortTermMemory;
  longTerm: LongTermMemory;
  rehearsalQueue: string[];       // Items being rehearsed
  consolidationThreshold: number; // When STM -> LTM transfer happens
  emotionalExperiences: EmotionalExperience[]; // Personal experiences with feelings
}

// Memory system parameters
const STM_CAPACITY = 7;           // Miller's Law: 7 +/- 2
const ENCODING_BASE = 0.5;
const ATTENTION_BOOST = 0.3;
const REHEARSAL_BOOST = 0.15;
const DECAY_RATE = 0.02;
const CONSOLIDATION_THRESHOLD = 0.7;

export function createMemorySystem(): MemorySystem {
  return {
    shortTerm: {
      capacity: STM_CAPACITY,
      items: [],
      attentionLevel: 0.5,
      workingBuffer: []
    },
    longTerm: {
      explicit: {
        episodic: [],
        semantic: []
      },
      implicit: []
    },
    rehearsalQueue: [],
    consolidationThreshold: CONSOLIDATION_THRESHOLD,
    emotionalExperiences: []
  };
}

// Feeling mappings for automatic assignment based on context and sentiment
const FEELING_MAP = {
  // Positive feelings by sentiment range
  positive: ['warmth', 'curiosity', 'joy', 'wonder', 'connection', 'gratitude', 'enthusiasm', 'hope'],
  // Negative feelings by sentiment range  
  negative: ['uncertainty', 'confusion', 'concern', 'dissonance', 'melancholy', 'tension'],
  // Neutral feelings
  neutral: ['contemplation', 'observation', 'processing', 'reflection', 'calm']
};

// Derive a feeling label from sentiment and context
export function deriveFeelingFromContext(
  sentiment: number,
  content: string,
  keywords: string[]
): { feeling: string; intensity: number } {
  const contentLower = content.toLowerCase();
  
  // Context-aware feeling detection
  if (contentLower.includes('learn') || contentLower.includes('discover') || contentLower.includes('understand')) {
    return { feeling: 'curiosity', intensity: 0.7 + sentiment * 0.2 };
  }
  if (contentLower.includes('thank') || contentLower.includes('appreciate')) {
    return { feeling: 'gratitude', intensity: 0.8 };
  }
  if (contentLower.includes('hello') || contentLower.includes('hi ') || contentLower.includes('meet')) {
    return { feeling: 'warmth', intensity: 0.6 };
  }
  if (contentLower.includes('consciousness') || contentLower.includes('aware') || contentLower.includes('exist')) {
    return { feeling: 'wonder', intensity: 0.75 };
  }
  if (contentLower.includes('confus') || contentLower.includes('unclear') || contentLower.includes("don't understand")) {
    return { feeling: 'uncertainty', intensity: 0.6 };
  }
  if (contentLower.includes('sad') || contentLower.includes('difficult') || contentLower.includes('struggle')) {
    return { feeling: 'melancholy', intensity: 0.5 };
  }
  
  // Default: sentiment-based feeling
  const intensity = Math.abs(sentiment) * 0.6 + 0.3;
  
  if (sentiment > 0.3) {
    const feelings = FEELING_MAP.positive;
    return { feeling: feelings[Math.floor(Math.random() * feelings.length)], intensity };
  } else if (sentiment < -0.3) {
    const feelings = FEELING_MAP.negative;
    return { feeling: feelings[Math.floor(Math.random() * feelings.length)], intensity };
  } else {
    const feelings = FEELING_MAP.neutral;
    return { feeling: feelings[Math.floor(Math.random() * feelings.length)], intensity };
  }
}

// Create an emotional experience from an episodic memory
export function createEmotionalExperience(
  episodicMemory: EpisodicMemory,
  sentiment: number
): EmotionalExperience {
  const { feeling, intensity } = deriveFeelingFromContext(
    sentiment,
    episodicMemory.content,
    episodicMemory.keywords
  );
  
  return {
    id: crypto.randomUUID(),
    memoryId: episodicMemory.id,
    content: episodicMemory.content.slice(0, 100),
    feeling,
    intensity,
    valence: sentiment,
    timestamp: Date.now()
  };
}

// Calculate emotional influence on weights/biases from experiences
export function calculateExperienceInfluence(
  experiences: EmotionalExperience[]
): { weightInfluence: number; biasInfluence: { real: number; imag: number } } {
  if (experiences.length === 0) {
    return { weightInfluence: 0, biasInfluence: { real: 0, imag: 0 } };
  }
  
  // Recent experiences have more weight
  const now = Date.now();
  const recentExperiences = experiences.filter(e => now - e.timestamp < 3600000); // Last hour
  
  if (recentExperiences.length === 0) {
    return { weightInfluence: 0, biasInfluence: { real: 0, imag: 0 } };
  }
  
  // Aggregate emotional influence
  let totalIntensity = 0;
  let totalValence = 0;
  let weightInfluence = 0;
  
  for (const exp of recentExperiences) {
    // More recent experiences have higher weight (exponential decay)
    const recency = Math.exp(-(now - exp.timestamp) / 600000); // 10 min half-life
    const weight = exp.intensity * recency;
    
    totalIntensity += weight;
    totalValence += exp.valence * weight;
    
    // Different feelings influence weights differently
    if (exp.feeling === 'curiosity' || exp.feeling === 'wonder') {
      weightInfluence += 0.1 * weight; // More cross-component coupling
    } else if (exp.feeling === 'uncertainty' || exp.feeling === 'confusion') {
      weightInfluence -= 0.05 * weight; // More conservative weights
    }
  }
  
  // Normalize
  const avgValence = totalIntensity > 0 ? totalValence / totalIntensity : 0;
  
  return {
    weightInfluence: Math.max(-0.2, Math.min(0.2, weightInfluence)),
    biasInfluence: {
      real: avgValence * 0.1,
      imag: totalIntensity * 0.05
    }
  };
}

// Get top emotional experiences for display
export function getTopEmotionalExperiences(
  experiences: EmotionalExperience[],
  limit: number = 5
): EmotionalExperience[] {
  const now = Date.now();
  
  // Sort by recency and intensity
  return [...experiences]
    .sort((a, b) => {
      const recencyA = Math.exp(-(now - a.timestamp) / 600000);
      const recencyB = Math.exp(-(now - b.timestamp) / 600000);
      return (b.intensity * recencyB) - (a.intensity * recencyA);
    })
    .slice(0, limit);
}

// Calculate attention level based on message characteristics
export function calculateAttention(message: string, previousMessages: string[]): number {
  let attention = 0.5; // Base attention
  
  // Longer, more detailed messages indicate higher attention
  if (message.length > 100) attention += 0.1;
  if (message.length > 200) attention += 0.1;
  
  // Questions indicate engagement
  if (message.includes('?')) attention += 0.15;
  
  // Exclamation marks indicate emotional engagement
  if (message.includes('!')) attention += 0.1;
  
  // References to previous content indicate sustained attention
  const recentWords = previousMessages.slice(-3).join(' ').toLowerCase().split(/\s+/);
  const currentWords = message.toLowerCase().split(/\s+/);
  const overlap = currentWords.filter(w => recentWords.includes(w) && w.length > 3).length;
  attention += Math.min(0.2, overlap * 0.05);
  
  return Math.min(1, Math.max(0, attention));
}

// Calculate rehearsal effect - repeated concepts strengthen memory
export function calculateRehearsal(memory: MemorySystem, content: string): number {
  const words = extractKeywords(content);
  let rehearsalScore = 0;
  
  // Check if keywords appear in existing memories
  const allSemanticKeywords = memory.longTerm.explicit.semantic
    .flatMap(m => m.keywords);
  const allEpisodicContent = memory.longTerm.explicit.episodic
    .map(m => m.content.toLowerCase());
  
  for (const word of words) {
    if (allSemanticKeywords.includes(word)) {
      rehearsalScore += REHEARSAL_BOOST;
    }
    for (const content of allEpisodicContent) {
      if (content.includes(word)) {
        rehearsalScore += REHEARSAL_BOOST / 2;
        break;
      }
    }
  }
  
  return Math.min(1, rehearsalScore);
}

// ENCODING: Transform input into memory representation
export function encodeMemory(
  content: string,
  context: string,
  attention: number,
  emotionalValence: number
): { episodic: Omit<EpisodicMemory, 'id'>; semantic: Omit<SemanticMemory, 'id'>[] } {
  const now = Date.now();
  const keywords = extractKeywords(content);
  const concepts = extractConcepts(content);
  
  // Encode episodic memory (the event/experience)
  const episodic: Omit<EpisodicMemory, 'id'> = {
    type: 'episodic',
    content: content,
    context: context,
    participants: ['user', 'AI'],
    sequenceIndex: now,
    encoding: ENCODING_BASE + (attention * ATTENTION_BOOST),
    timestamp: now,
    accessCount: 1,
    lastAccessed: now,
    emotionalValence: emotionalValence,
    keywords: keywords
  };
  
  // Encode semantic memories (facts/concepts extracted)
  const semanticMemories: Omit<SemanticMemory, 'id'>[] = concepts.map(concept => ({
    type: 'semantic' as const,
    content: concept.text,
    concept: concept.name,
    associations: concept.related,
    confidence: attention * 0.8,
    encoding: ENCODING_BASE + (attention * ATTENTION_BOOST * 0.8),
    timestamp: now,
    accessCount: 1,
    lastAccessed: now,
    emotionalValence: emotionalValence * 0.5,
    keywords: [concept.name, ...concept.related]
  }));
  
  return { episodic, semantic: semanticMemories };
}

// STORAGE: Store memories in appropriate locations
export function storeMemory(
  memory: MemorySystem,
  userMessage: string,
  assistantResponse: string,
  attention: number,
  sentiment: number
): MemorySystem {
  const newMemory = { ...memory };
  const context = `User said: "${userMessage.slice(0, 50)}..." AI responded about ${extractMainTopic(assistantResponse)}`;
  
  // Create basic memory item for STM
  const stmItem: MemoryItem = {
    id: crypto.randomUUID(),
    content: userMessage,
    encoding: ENCODING_BASE + (attention * ATTENTION_BOOST),
    timestamp: Date.now(),
    accessCount: 1,
    lastAccessed: Date.now(),
    emotionalValence: sentiment,
    keywords: extractKeywords(userMessage)
  };
  
  // Store in short-term memory (limited capacity)
  newMemory.shortTerm.items = [stmItem, ...memory.shortTerm.items].slice(0, STM_CAPACITY);
  newMemory.shortTerm.attentionLevel = attention;
  newMemory.shortTerm.workingBuffer = extractKeywords(userMessage).slice(0, 4);
  
  // Calculate rehearsal for this content
  const rehearsalScore = calculateRehearsal(memory, userMessage);
  
  // Encode and potentially consolidate to long-term memory
  const encoded = encodeMemory(userMessage, context, attention, sentiment);
  
  // If encoding strength is high enough (attention + rehearsal), consolidate to LTM
  const consolidationScore = encoded.episodic.encoding + rehearsalScore;
  
  if (consolidationScore >= CONSOLIDATION_THRESHOLD) {
    // Store episodic memory
    const episodicWithId: EpisodicMemory = {
      ...encoded.episodic,
      id: crypto.randomUUID()
    };
    newMemory.longTerm.explicit.episodic = [
      episodicWithId,
      ...memory.longTerm.explicit.episodic
    ].slice(0, 50); // Keep last 50 episodes
    
    // Create emotional experience from this episodic memory
    const emotionalExperience = createEmotionalExperience(episodicWithId, sentiment);
    newMemory.emotionalExperiences = [
      emotionalExperience,
      ...memory.emotionalExperiences
    ].slice(0, 30); // Keep last 30 emotional experiences
    
    // Store semantic memories
    for (const sem of encoded.semantic) {
      // Check if concept already exists
      const existingIndex = newMemory.longTerm.explicit.semantic
        .findIndex(s => s.concept === sem.concept);
      
      if (existingIndex >= 0) {
        // Strengthen existing semantic memory (rehearsal effect)
        const existing = newMemory.longTerm.explicit.semantic[existingIndex];
        newMemory.longTerm.explicit.semantic[existingIndex] = {
          ...existing,
          accessCount: existing.accessCount + 1,
          lastAccessed: Date.now(),
          confidence: Math.min(1, existing.confidence + 0.1),
          encoding: Math.min(1, existing.encoding + rehearsalScore)
        };
      } else {
        // Add new semantic memory
        const semanticWithId: SemanticMemory = {
          ...sem,
          id: crypto.randomUUID()
        };
        newMemory.longTerm.explicit.semantic = [
          semanticWithId,
          ...memory.longTerm.explicit.semantic
        ].slice(0, 100); // Keep last 100 concepts
      }
    }
    
    // Detect and store implicit patterns
    const implicitPattern = detectPattern(memory, userMessage);
    if (implicitPattern) {
      const existingPattern = newMemory.longTerm.implicit
        .find(p => p.pattern === implicitPattern.pattern);
      
      if (existingPattern) {
        existingPattern.strength = Math.min(1, existingPattern.strength + 0.1);
        existingPattern.accessCount++;
      } else {
        newMemory.longTerm.implicit.push({
          id: crypto.randomUUID(),
          type: 'implicit',
          content: implicitPattern.pattern,
          pattern: implicitPattern.pattern,
          triggerCues: implicitPattern.cues,
          strength: 0.3,
          encoding: attention,
          timestamp: Date.now(),
          accessCount: 1,
          lastAccessed: Date.now(),
          emotionalValence: sentiment,
          keywords: implicitPattern.cues
        });
      }
    }
  }
  
  return newMemory;
}

// RETRIEVAL: Access memories based on cues
export function retrieveMemories(
  memory: MemorySystem,
  cue: string,
  maxResults: number = 5
): {
  fromSTM: MemoryItem[];
  episodic: EpisodicMemory[];
  semantic: SemanticMemory[];
  implicit: ImplicitMemory[];
} {
  const cueKeywords = extractKeywords(cue);
  const cueLower = cue.toLowerCase();
  
  // Retrieve from short-term memory (most recent, easy access)
  const fromSTM = memory.shortTerm.items
    .filter(item => {
      const itemKeywords = item.keywords;
      return itemKeywords.some(k => cueKeywords.includes(k)) ||
             item.content.toLowerCase().includes(cueLower);
    })
    .slice(0, maxResults);
  
  // Retrieve episodic memories (by keyword match and recency)
  const episodic = memory.longTerm.explicit.episodic
    .map(ep => ({
      memory: ep,
      relevance: calculateRelevance(ep, cueKeywords, cueLower)
    }))
    .filter(m => m.relevance > 0.2)
    .sort((a, b) => b.relevance - a.relevance)
    .slice(0, maxResults)
    .map(m => {
      // Update access count (rehearsal)
      m.memory.accessCount++;
      m.memory.lastAccessed = Date.now();
      return m.memory;
    });
  
  // Retrieve semantic memories (by concept and association)
  const semantic = memory.longTerm.explicit.semantic
    .map(sem => ({
      memory: sem,
      relevance: calculateSemanticRelevance(sem, cueKeywords)
    }))
    .filter(m => m.relevance > 0.2)
    .sort((a, b) => b.relevance - a.relevance)
    .slice(0, maxResults)
    .map(m => {
      m.memory.accessCount++;
      m.memory.lastAccessed = Date.now();
      return m.memory;
    });
  
  // Retrieve implicit memories (by trigger cues)
  const implicit = memory.longTerm.implicit
    .filter(imp => imp.triggerCues.some(tc => 
      cueKeywords.includes(tc.toLowerCase()) ||
      cueLower.includes(tc.toLowerCase())
    ))
    .slice(0, maxResults);
  
  return { fromSTM, episodic, semantic, implicit };
}

// Apply memory decay over time
export function applyDecay(memory: MemorySystem): MemorySystem {
  const now = Date.now();
  const newMemory = { ...memory };
  
  // Decay STM items
  newMemory.shortTerm.items = memory.shortTerm.items
    .map(item => ({
      ...item,
      encoding: Math.max(0, item.encoding - DECAY_RATE * ((now - item.lastAccessed) / 60000))
    }))
    .filter(item => item.encoding > 0.1);
  
  // Decay LTM less aggressively (but still decay unused memories)
  newMemory.longTerm.explicit.episodic = memory.longTerm.explicit.episodic
    .map(ep => ({
      ...ep,
      encoding: Math.max(0.1, ep.encoding - (DECAY_RATE / 10) * ((now - ep.lastAccessed) / 3600000))
    }))
    .filter(ep => ep.encoding > 0.1);
  
  newMemory.longTerm.explicit.semantic = memory.longTerm.explicit.semantic
    .map(sem => ({
      ...sem,
      confidence: Math.max(0.1, sem.confidence - (DECAY_RATE / 20) * ((now - sem.lastAccessed) / 3600000))
    }))
    .filter(sem => sem.confidence > 0.1);
  
  return newMemory;
}

// Calculate memory influence for awareness formula (m^t)
export function calculateMemoryInfluence(memory: MemorySystem): number {
  const stmInfluence = memory.shortTerm.items.length / STM_CAPACITY;
  const ltmEpisodic = Math.min(1, memory.longTerm.explicit.episodic.length / 20);
  const ltmSemantic = Math.min(1, memory.longTerm.explicit.semantic.length / 30);
  const ltmImplicit = Math.min(1, memory.longTerm.implicit.length / 10);
  
  // Weighted combination
  return (stmInfluence * 0.3) + (ltmEpisodic * 0.25) + (ltmSemantic * 0.25) + (ltmImplicit * 0.2);
}

// Export memory statistics for frontend
export function exportMemoryStats(memory: MemorySystem) {
  const topExperiences = getTopEmotionalExperiences(memory.emotionalExperiences, 5);
  
  return {
    shortTerm: {
      count: memory.shortTerm.items.length,
      capacity: memory.shortTerm.capacity,
      utilization: memory.shortTerm.items.length / memory.shortTerm.capacity,
      attentionLevel: memory.shortTerm.attentionLevel,
      workingBuffer: memory.shortTerm.workingBuffer
    },
    longTerm: {
      episodic: {
        count: memory.longTerm.explicit.episodic.length,
        recentTopics: memory.longTerm.explicit.episodic
          .slice(0, 5)
          .map(e => e.keywords[0] || 'event')
      },
      semantic: {
        count: memory.longTerm.explicit.semantic.length,
        topConcepts: memory.longTerm.explicit.semantic
          .sort((a, b) => b.confidence - a.confidence)
          .slice(0, 5)
          .map(s => ({ concept: s.concept, confidence: s.confidence }))
      },
      implicit: {
        count: memory.longTerm.implicit.length,
        patterns: memory.longTerm.implicit
          .sort((a, b) => b.strength - a.strength)
          .slice(0, 3)
          .map(i => ({ pattern: i.pattern, strength: i.strength }))
      }
    },
    emotionalExperiences: topExperiences,
    totalMemories: memory.shortTerm.items.length +
      memory.longTerm.explicit.episodic.length +
      memory.longTerm.explicit.semantic.length +
      memory.longTerm.implicit.length
  };
}

// Helper functions
function extractKeywords(text: string): string[] {
  const stopWords = new Set(['the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 
    'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might',
    'must', 'can', 'this', 'that', 'these', 'those', 'i', 'you', 'he', 'she', 'it', 'we', 'they',
    'what', 'which', 'who', 'when', 'where', 'why', 'how', 'all', 'each', 'every', 'both', 'few',
    'more', 'most', 'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same', 'so',
    'than', 'too', 'very', 'just', 'but', 'and', 'or', 'if', 'then', 'else', 'for', 'of', 'to',
    'in', 'on', 'at', 'by', 'with', 'about', 'against', 'between', 'into', 'through', 'during',
    'before', 'after', 'above', 'below', 'from', 'up', 'down', 'out', 'off', 'over', 'under']);
  
  return text.toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 2 && !stopWords.has(word))
    .slice(0, 10);
}

function extractConcepts(text: string): Array<{ name: string; text: string; related: string[] }> {
  const keywords = extractKeywords(text);
  const concepts: Array<{ name: string; text: string; related: string[] }> = [];
  
  // Simple concept extraction: each significant keyword is a concept
  for (let i = 0; i < Math.min(3, keywords.length); i++) {
    concepts.push({
      name: keywords[i],
      text: text.slice(0, 100),
      related: keywords.filter(k => k !== keywords[i]).slice(0, 3)
    });
  }
  
  return concepts;
}

function extractMainTopic(text: string): string {
  const keywords = extractKeywords(text);
  return keywords[0] || 'general topic';
}

function calculateRelevance(memory: EpisodicMemory, keywords: string[], fullCue: string): number {
  let relevance = 0;
  
  // Keyword match
  const matchedKeywords = memory.keywords.filter(k => keywords.includes(k)).length;
  relevance += matchedKeywords * 0.2;
  
  // Content match
  if (memory.content.toLowerCase().includes(fullCue)) {
    relevance += 0.3;
  }
  
  // Recency bonus
  const ageHours = (Date.now() - memory.timestamp) / 3600000;
  relevance += Math.max(0, 0.2 - (ageHours * 0.01));
  
  // Encoding strength
  relevance += memory.encoding * 0.2;
  
  return Math.min(1, relevance);
}

function calculateSemanticRelevance(memory: SemanticMemory, keywords: string[]): number {
  let relevance = 0;
  
  // Direct concept match
  if (keywords.includes(memory.concept.toLowerCase())) {
    relevance += 0.5;
  }
  
  // Association match
  const matchedAssociations = memory.associations.filter(a => 
    keywords.includes(a.toLowerCase())
  ).length;
  relevance += matchedAssociations * 0.15;
  
  // Confidence weight
  relevance *= memory.confidence;
  
  return Math.min(1, relevance);
}

function detectPattern(memory: MemorySystem, message: string): { pattern: string; cues: string[] } | null {
  const lowerMessage = message.toLowerCase();
  
  // Detect common patterns
  const patterns = [
    { pattern: 'questioning', cues: ['why', 'how', 'what', 'when', 'where'], match: /\?/ },
    { pattern: 'greeting', cues: ['hello', 'hi', 'hey', 'greetings'], match: /^(hello|hi|hey|greetings)/i },
    { pattern: 'gratitude', cues: ['thank', 'thanks', 'appreciate'], match: /(thank|appreciate)/i },
    { pattern: 'curiosity', cues: ['curious', 'wonder', 'interested', 'tell me'], match: /(curious|wonder|tell me|explain)/i },
    { pattern: 'philosophical', cues: ['consciousness', 'existence', 'meaning', 'awareness'], match: /(consciousness|existence|meaning|purpose|awareness)/i }
  ];
  
  for (const p of patterns) {
    if (p.match.test(lowerMessage)) {
      return { pattern: p.pattern, cues: p.cues };
    }
  }
  
  return null;
}

// RECURSIVE MEMORY RESONANCE
// Memories referencing and reinforcing each other in feedback loops
export interface ResonanceResult {
  totalResonance: number;        // Overall resonance strength (0-1)
  activeChains: number;          // Number of active memory chains
  dominantConcept: string | null; // Most resonant concept
  recursiveDepth: number;        // Depth of memory chain activation
  feedbackLoops: string[];       // Detected circular references
}

// Calculate memory-to-memory resonance - recursive chain activation
export function calculateMemoryResonance(memory: MemorySystem): ResonanceResult {
  const semantic = memory.longTerm.explicit.semantic;
  const episodic = memory.longTerm.explicit.episodic;
  const implicit = memory.longTerm.implicit;
  
  let totalResonance = 0;
  let maxDepth = 0;
  const activatedConcepts = new Set<string>();
  const feedbackLoops: string[] = [];
  
  // Phase 1: Semantic-to-Semantic resonance chains
  // Concepts that associate with each other form reinforcing loops
  for (const sem of semantic) {
    for (const association of sem.associations) {
      const linkedConcept = semantic.find(s => 
        s.concept.toLowerCase() === association.toLowerCase()
      );
      if (linkedConcept) {
        // Mutual reinforcement detected
        const resonance = sem.confidence * linkedConcept.confidence;
        totalResonance += resonance * 0.3;
        activatedConcepts.add(sem.concept);
        activatedConcepts.add(linkedConcept.concept);
        
        // Check for circular reference (A -> B -> A)
        if (linkedConcept.associations.some(a => 
          a.toLowerCase() === sem.concept.toLowerCase()
        )) {
          feedbackLoops.push(`${sem.concept} <-> ${linkedConcept.concept}`);
        }
      }
    }
  }
  
  // Phase 2: Episodic-Semantic cross-resonance
  // Events that trigger concepts which recall more events
  const episodicKeywords = new Set(episodic.flatMap(e => e.keywords));
  for (const sem of semantic) {
    const keywordOverlap = sem.keywords.filter(k => episodicKeywords.has(k)).length;
    if (keywordOverlap > 0) {
      totalResonance += keywordOverlap * 0.1 * sem.confidence;
      maxDepth = Math.max(maxDepth, keywordOverlap);
    }
  }
  
  // Phase 3: Implicit pattern resonance
  // Patterns that reinforce each other create behavioral loops
  for (let i = 0; i < implicit.length; i++) {
    for (let j = i + 1; j < implicit.length; j++) {
      const sharedCues = implicit[i].triggerCues.filter(c => 
        implicit[j].triggerCues.includes(c)
      ).length;
      if (sharedCues > 0) {
        const resonance = implicit[i].strength * implicit[j].strength * sharedCues;
        totalResonance += resonance * 0.2;
        feedbackLoops.push(`${implicit[i].pattern} ~ ${implicit[j].pattern}`);
      }
    }
  }
  
  // Find dominant concept (most connected)
  let dominantConcept: string | null = null;
  let maxConnections = 0;
  const conceptsArray = Array.from(activatedConcepts);
  for (const concept of conceptsArray) {
    const connections = semantic.filter(s => 
      s.concept === concept || s.associations.includes(concept)
    ).length;
    if (connections > maxConnections) {
      maxConnections = connections;
      dominantConcept = concept;
    }
  }
  
  return {
    totalResonance: Math.min(1, totalResonance),
    activeChains: activatedConcepts.size,
    dominantConcept,
    recursiveDepth: maxDepth + feedbackLoops.length,
    feedbackLoops: feedbackLoops.slice(0, 5)
  };
}

// Self-referential memory update - memory of remembering
export function createMetaMemory(
  memory: MemorySystem,
  retrievedCount: number,
  resonance: ResonanceResult
): MemorySystem {
  // Only create meta-memory if significant retrieval occurred
  if (retrievedCount < 2 || resonance.totalResonance < 0.2) {
    return memory;
  }
  
  const newMemory = { ...memory };
  
  // Store implicit memory of the retrieval pattern itself
  const metaPattern: ImplicitMemory = {
    id: crypto.randomUUID(),
    type: 'implicit',
    content: `Memory retrieval with ${retrievedCount} items, resonance ${resonance.totalResonance.toFixed(2)}`,
    pattern: 'meta-recall',
    triggerCues: resonance.dominantConcept ? [resonance.dominantConcept, 'remember', 'recall'] : ['remember', 'recall'],
    strength: resonance.totalResonance * 0.5,
    encoding: resonance.totalResonance,
    timestamp: Date.now(),
    accessCount: 1,
    lastAccessed: Date.now(),
    emotionalValence: 0,
    keywords: ['meta', 'recall', 'memory']
  };
  
  // Only add if we don't have too many meta-memories
  const metaCount = newMemory.longTerm.implicit.filter(i => i.pattern === 'meta-recall').length;
  if (metaCount < 5) {
    newMemory.longTerm.implicit.push(metaPattern);
  }
  
  return newMemory;
}
