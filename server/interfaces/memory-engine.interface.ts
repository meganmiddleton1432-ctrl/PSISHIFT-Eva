export interface MemoryItem {
  id: string;
  content: string;
  encoding: number;
  timestamp: number;
  accessCount: number;
  lastAccessed: number;
  emotionalValence: number;
  keywords: string[];
  experienceIndex: number;
  lastExperienceIndex: number;
  vividness: number;
}

export interface EpisodicMemory extends MemoryItem {
  type: 'episodic';
  context: string;
  participants: string[];
  sequenceIndex: number;
}

export interface SemanticMemory extends MemoryItem {
  type: 'semantic';
  concept: string;
  associations: string[];
  confidence: number;
  category?: string;
}

export interface EmotionalExperience {
  id: string;
  memoryId: string;
  content: string;
  feeling: string;
  intensity: number;
  valence: number;
  timestamp: number;
  experienceIndex: number;
}

export interface RecallResult {
  content: string;
  relevance: number;
  source: 'episodic' | 'semantic' | 'implicit';
  id: string;
}

export interface IMemoryEngine {
  store(
    userMessage: string,
    assistantResponse: string,
    attention: number,
    sentiment: number,
  ): void;

  recall(
    query: string,
    limit?: number,
  ): RecallResult[];

  decay(experienceIndex: number): void;

  getEmotionalExperiences(limit?: number): EmotionalExperience[];

  getExperienceClock(): { count: number; emotionalDensity: number };

  tickExperienceClock(emotionalIntensity?: number): number;
}
