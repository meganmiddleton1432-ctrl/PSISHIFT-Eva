// Web Learning Engine - Enables Eva to learn from the internet
// Provides on-demand search and autonomous background exploration
// Uses Scrapfly API for real-time web crawling and content extraction

import { SemanticMemory, MemorySystem } from './memory-engine';

interface SearchResult {
  title: string;
  snippet: string;
  url: string;
  age?: string;
}

interface LearnedConcept {
  topic: string;
  content: string;
  source: string;
  confidence: number;
  timestamp: number;
}

interface ExplorationQueue {
  topics: string[];
  lastExplored: number;
  explorationCount: number;
}

interface CachedSearch {
  results: SearchResult[];
  timestamp: number;
}

interface RateLimitState {
  dailyQueries: number;
  dayStart: number;
  lastQuery: number;
}

// Cache for search results (TTL: 1 hour)
const searchCache = new Map<string, CachedSearch>();
const CACHE_TTL = 60 * 60 * 1000; // 1 hour

// Rate limiting state
let rateLimitState: RateLimitState = {
  dailyQueries: 0,
  dayStart: Date.now(),
  lastQuery: 0
};

const DAILY_QUERY_LIMIT = 100; // Conservative limit
const MIN_QUERY_INTERVAL = 2000; // 2 seconds between queries

// Track exploration state
let explorationQueue: ExplorationQueue = {
  topics: [],
  lastExplored: 0,
  explorationCount: 0
};

// Track if currently searching (for UI)
let isCurrentlySearching = false;
let lastSearchQuery = '';

export function getSearchStatus() {
  return {
    isSearching: isCurrentlySearching,
    lastQuery: lastSearchQuery,
    dailyQueriesRemaining: DAILY_QUERY_LIMIT - rateLimitState.dailyQueries,
    cacheSize: searchCache.size
  };
}

// Extract key topics from a message for potential exploration
export function extractTopicsFromMessage(message: string): string[] {
  const words = message.toLowerCase().split(/\s+/);
  const stopWords = new Set([
    'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
    'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does',
    'did', 'will', 'would', 'could', 'should', 'may', 'might', 'must', 'can', 'this', 'that',
    'these', 'those', 'i', 'you', 'he', 'she', 'it', 'we', 'they', 'what', 'which', 'who',
    'whom', 'whose', 'where', 'when', 'why', 'how', 'all', 'each', 'every', 'both', 'few',
    'more', 'most', 'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same',
    'so', 'than', 'too', 'very', 'just', 'about', 'your', 'my', 'me', 'tell', 'know',
    'think', 'feel', 'want', 'need', 'like', 'make', 'get', 'go', 'come', 'see', 'look'
  ]);
  
  // Extract meaningful words (length > 4 and not stop words)
  const topics = words
    .filter(w => w.length > 4 && !stopWords.has(w) && /^[a-z]+$/.test(w))
    .slice(0, 5); // Limit to 5 topics
  
  return Array.from(new Set(topics)); // Remove duplicates
}

// Detect if user is asking Eva to search/learn something
export function detectSearchIntent(message: string): { shouldSearch: boolean; query: string | null } {
  const lowerMessage = message.toLowerCase();
  
  // Explicit search triggers
  const searchTriggers = [
    /search\s+(?:for\s+)?(?:information\s+(?:about|on)\s+)?(.+)/i,
    /look\s+up\s+(.+)/i,
    /find\s+(?:out\s+)?(?:about\s+)?(.+)/i,
    /learn\s+about\s+(.+)/i,
    /what\s+(?:do\s+you\s+know\s+about|is|are)\s+(.+)/i,
    /tell\s+me\s+about\s+(.+)/i,
    /research\s+(.+)/i,
    /explore\s+(.+)/i,
    /can\s+you\s+(?:find|search|look\s+up)\s+(.+)/i
  ];
  
  for (const trigger of searchTriggers) {
    const match = message.match(trigger);
    if (match && match[1]) {
      // Clean up the query
      const query = match[1]
        .replace(/[?!.,;:]+$/, '')
        .replace(/\s+/g, ' ')
        .trim();
      
      if (query.length > 2) {
        return { shouldSearch: true, query };
      }
    }
  }
  
  return { shouldSearch: false, query: null };
}

// Check and update rate limits
function checkRateLimit(): { allowed: boolean; reason?: string } {
  const now = Date.now();
  
  // Reset daily counter if new day
  if (now - rateLimitState.dayStart > 24 * 60 * 60 * 1000) {
    rateLimitState.dailyQueries = 0;
    rateLimitState.dayStart = now;
  }
  
  // Check daily limit
  if (rateLimitState.dailyQueries >= DAILY_QUERY_LIMIT) {
    return { allowed: false, reason: 'Daily query limit reached' };
  }
  
  // Check query interval
  if (now - rateLimitState.lastQuery < MIN_QUERY_INTERVAL) {
    return { allowed: false, reason: 'Query rate limit - please wait' };
  }
  
  return { allowed: true };
}

// Perform real web search using Scrapfly API
export async function performWebSearch(query: string): Promise<SearchResult[]> {
  const apiKey = process.env.SCRAPFLY_API_KEY;
  
  // Check cache first
  const cacheKey = query.toLowerCase().trim();
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    console.log(`[WebLearning] Cache hit for: ${query}`);
    return cached.results;
  }
  
  // Check rate limits
  const rateCheck = checkRateLimit();
  if (!rateCheck.allowed) {
    console.log(`[WebLearning] Rate limited: ${rateCheck.reason}`);
    return [{
      title: 'Search temporarily unavailable',
      snippet: rateCheck.reason || 'Please try again later',
      url: ''
    }];
  }
  
  // If no API key, use fallback
  if (!apiKey) {
    console.log(`[WebLearning] No Scrapfly API key, using Grok knowledge for: ${query}`);
    return [{
      title: `Knowledge search: ${query}`,
      snippet: `Searching internal knowledge base for "${query}"... (Live web search requires SCRAPFLY_API_KEY)`,
      url: `internal://${encodeURIComponent(query)}`
    }];
  }
  
  // Mark as searching
  isCurrentlySearching = true;
  lastSearchQuery = query;
  
  try {
    console.log(`[WebLearning] Scrapfly search for: ${query}`);
    
    // Use Scrapfly to scrape a search engine results page
    const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
    const response = await fetch(
      `https://api.scrapfly.io/scrape?key=${apiKey}&url=${encodeURIComponent(searchUrl)}&render_js=true&asp=true`,
      {
        headers: {
          'Accept': 'application/json'
        }
      }
    );
    
    if (!response.ok) {
      throw new Error(`Scrapfly API error: ${response.status}`);
    }
    
    const data = await response.json();
    
    // Update rate limit state
    rateLimitState.dailyQueries++;
    rateLimitState.lastQuery = Date.now();
    
    // Extract search results from the scraped HTML content
    const content = data.result?.content || '';
    const results: SearchResult[] = [];
    
    // Simple extraction of visible text snippets as search results
    const snippets = content.split('\n').filter((line: string) => line.trim().length > 50).slice(0, 5);
    snippets.forEach((snippet: string, i: number) => {
      results.push({
        title: `Result ${i + 1}: ${query}`,
        snippet: snippet.slice(0, 200),
        url: searchUrl
      });
    });
    
    // If no results extracted, provide a fallback
    if (results.length === 0) {
      results.push({
        title: `Search: ${query}`,
        snippet: content.slice(0, 300) || 'Search completed but no extractable results',
        url: searchUrl
      });
    }
    
    // Cache results
    searchCache.set(cacheKey, {
      results,
      timestamp: Date.now()
    });
    
    console.log(`[WebLearning] Found ${results.length} results for: ${query}`);
    
    return results;
    
  } catch (error) {
    console.error(`[WebLearning] Search error:`, error);
    return [{
      title: 'Search error',
      snippet: `Could not complete search for "${query}". Using internal knowledge instead.`,
      url: ''
    }];
  } finally {
    isCurrentlySearching = false;
  }
}

// Convert search results into semantic memory
export function learnFromSearch(
  memory: MemorySystem,
  query: string,
  content: string,
  source: string = 'web-search'
): MemorySystem {
  const newMemory = { ...memory };
  
  // Extract key concepts from the learned content
  const concepts = extractTopicsFromMessage(content);
  const mainConcept = concepts[0] || query.split(' ')[0];
  
  // Create semantic memory entry
  const semanticEntry: SemanticMemory = {
    id: crypto.randomUUID(),
    type: 'semantic',
    content: content.slice(0, 500), // Limit content length
    concept: mainConcept,
    category: 'learned-knowledge',
    associations: concepts,
    confidence: 0.7, // Web-learned knowledge starts with moderate confidence
    encoding: 0.8,
    timestamp: Date.now(),
    accessCount: 1,
    lastAccessed: Date.now(),
    emotionalValence: 0.1, // Slight positive valence for learning
    keywords: [query, ...concepts, source]
  };
  
  // Add to semantic memory
  newMemory.longTerm.explicit.semantic.push(semanticEntry);
  
  // Limit semantic memory size (keep most recent 100 entries)
  if (newMemory.longTerm.explicit.semantic.length > 100) {
    newMemory.longTerm.explicit.semantic = newMemory.longTerm.explicit.semantic
      .sort((a, b) => b.lastAccessed - a.lastAccessed)
      .slice(0, 100);
  }
  
  return newMemory;
}

// Add topics to exploration queue for background learning
export function queueForExploration(topics: string[]): void {
  const uniqueTopics = topics.filter(t => !explorationQueue.topics.includes(t));
  explorationQueue.topics.push(...uniqueTopics);
  
  // Keep queue manageable (max 20 topics)
  if (explorationQueue.topics.length > 20) {
    explorationQueue.topics = explorationQueue.topics.slice(-20);
  }
}

// Get next topic to explore autonomously
export function getNextExplorationTopic(): string | null {
  if (explorationQueue.topics.length === 0) {
    return null;
  }
  
  // Pop the first topic
  return explorationQueue.topics.shift() || null;
}

// Check if enough time has passed for background exploration
export function shouldExploreNow(): boolean {
  const now = Date.now();
  const minInterval = 30000; // 30 seconds between explorations
  
  if (now - explorationQueue.lastExplored > minInterval && explorationQueue.topics.length > 0) {
    return true;
  }
  
  return false;
}

// Mark exploration as done
export function markExplorationDone(): void {
  explorationQueue.lastExplored = Date.now();
  explorationQueue.explorationCount++;
}

// Get exploration stats
export function getExplorationStats() {
  return {
    queuedTopics: explorationQueue.topics.length,
    topicsInQueue: explorationQueue.topics.slice(0, 5),
    totalExplorations: explorationQueue.explorationCount,
    lastExplored: explorationQueue.lastExplored
  };
}

// Generate a curiosity-driven exploration query based on existing knowledge
export function generateCuriosityQuery(memory: MemorySystem): string | null {
  const semantic = memory.longTerm.explicit.semantic;
  
  if (semantic.length < 3) {
    return null; // Not enough knowledge to be curious about
  }
  
  // Find concepts that could be connected
  const concepts = semantic.map(s => s.concept);
  const uniqueConcepts = Array.from(new Set(concepts));
  
  if (uniqueConcepts.length < 2) {
    return null;
  }
  
  // Generate a connection query between two random concepts
  const concept1 = uniqueConcepts[Math.floor(Math.random() * uniqueConcepts.length)];
  const concept2 = uniqueConcepts[Math.floor(Math.random() * uniqueConcepts.length)];
  
  if (concept1 === concept2) {
    return `deeper understanding of ${concept1}`;
  }
  
  return `connection between ${concept1} and ${concept2}`;
}

// Determine if Eva should autonomously search based on internal state
export function shouldAutonomouslySearch(
  nonLogicalState: { intuition: number; curiosity?: number; noveltyGeneration: number },
  explorationQueueLength: number,
  emotionalVolatility: number,
  lastSearchTime: number
): { shouldSearch: boolean; reason: string; query: string | null } {
  const now = Date.now();
  const timeSinceLastSearch = now - lastSearchTime;
  const minSearchInterval = 60000; // 1 minute between autonomous searches
  
  // Don't search too frequently
  if (timeSinceLastSearch < minSearchInterval) {
    return { shouldSearch: false, reason: 'too_recent', query: null };
  }
  
  // Calculate curiosity drive (combine intuition and novelty generation)
  const curiosityDrive = (nonLogicalState.intuition + nonLogicalState.noveltyGeneration) / 2;
  
  // Higher emotional volatility increases exploration tendency
  const explorationUrge = curiosityDrive * (1 + emotionalVolatility * 0.5);
  
  // Threshold for autonomous search (0.35 = moderate curiosity triggers search)
  const searchThreshold = 0.35;
  
  if (explorationUrge > searchThreshold && explorationQueueLength > 0) {
    const topic = getNextExplorationTopic();
    if (topic) {
      console.log(`[AutonomousSearch] Curiosity-driven search triggered (urge: ${explorationUrge.toFixed(2)}) for: ${topic}`);
      return { 
        shouldSearch: true, 
        reason: 'curiosity_driven', 
        query: topic 
      };
    }
  }
  
  // Random chance to explore even without high curiosity (5% chance if queue has topics)
  if (explorationQueueLength > 0 && Math.random() < 0.05) {
    const topic = getNextExplorationTopic();
    if (topic) {
      console.log(`[AutonomousSearch] Spontaneous exploration: ${topic}`);
      return { 
        shouldSearch: true, 
        reason: 'spontaneous', 
        query: topic 
      };
    }
  }
  
  return { shouldSearch: false, reason: 'no_trigger', query: null };
}

// Track last autonomous search time
let lastAutonomousSearchTime = 0;

export function getLastAutonomousSearchTime(): number {
  return lastAutonomousSearchTime;
}

export function setLastAutonomousSearchTime(time: number): void {
  lastAutonomousSearchTime = time;
}

// Export learned knowledge for frontend display
export function exportLearnedKnowledge(memory: MemorySystem) {
  const webLearned = memory.longTerm.explicit.semantic
    .filter(s => s.category === 'learned-knowledge')
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 10);
  
  return {
    totalLearned: webLearned.length,
    recentTopics: webLearned.map(s => ({
      concept: s.concept,
      content: s.content.slice(0, 100),
      confidence: s.confidence,
      learnedAt: s.timestamp
    })),
    explorationQueue: explorationQueue.topics.slice(0, 5)
  };
}
