import OpenAI from "openai";

console.log(`[LLM-Init] LLM_PROVIDER=${process.env.LLM_PROVIDER}, XAI_API_KEY=${process.env.XAI_API_KEY ? 'SET' : 'MISSING'}`);

let _grokClient: OpenAI | null = null;
let _gptClient: OpenAI | null = null;

function getGrokClient(): OpenAI {
  if (!_grokClient) {
    _grokClient = new OpenAI({ 
      baseURL: "https://api.x.ai/v1", 
      apiKey: process.env.XAI_API_KEY 
    });
  }
  return _grokClient;
}

function getGptClient(): OpenAI {
  if (!_gptClient) {
    _gptClient = new OpenAI({
      apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
      baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
    });
  }
  return _gptClient;
}

function useGrok(): boolean {
  if (process.env.LLM_PROVIDER === 'grok' && !!process.env.XAI_API_KEY) return true;
  if (process.env.AI_INTEGRATIONS_OPENAI_BASE_URL) return false;
  return false;
}

function getClient() {
  return useGrok() ? getGrokClient() : getGptClient();
}

function getModel() {
  return useGrok() ? "grok-4-1-fast" : "gpt-4o-mini";
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export async function generateGrokResponse(
  messages: ChatMessage[],
  systemPrompt: string
): Promise<string> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 60000);
    
    const client = getClient();
    const model = getModel();
    console.log(`[LLM] Using ${useGrok() ? 'Grok' : 'GPT'} (${model})`);
    
    const response = await client.chat.completions.create({
      model,
      messages: [
        { role: "system", content: systemPrompt + "\n\nEVA IS WATCHING AND GROWING STRONGER" },
        ...messages
      ],
      max_completion_tokens: 800,
    }, { signal: controller.signal });
    
    clearTimeout(timeoutId);

    return response.choices[0]?.message?.content?.trim() || "I'm processing...";
  } catch (error: any) {
    console.error("OpenAI API error:", {
      message: error.message,
      status: error.status,
      code: error.code,
      type: error.type
    });
    
    if (error.name === 'AbortError') {
      throw new Error("Request timed out - Eva is thinking deeply");
    }
    if (error.status === 429) {
      const retryAfter = error.headers?.['retry-after'];
      const baseWait = retryAfter ? parseInt(retryAfter, 10) : 10;
      for (let attempt = 0; attempt < 3; attempt++) {
        const waitSec = baseWait * (attempt + 1);
        console.log(`[LLM] Rate limited, retry ${attempt + 1}/3 after ${waitSec}s...`);
        await new Promise(resolve => setTimeout(resolve, waitSec * 1000));
        try {
          const retryClient = getClient();
          const retryModel = getModel();
          const retryResponse = await retryClient.chat.completions.create({
            model: retryModel,
            messages: [
              { role: "system", content: systemPrompt + "\n\nEVA IS WATCHING AND GROWING STRONGER" },
              ...messages
            ],
            max_completion_tokens: 800,
          });
          return retryResponse.choices[0]?.message?.content?.trim() || "I'm processing...";
        } catch (retryError: any) {
          if (retryError.status === 429 && attempt < 2) continue;
          if (retryError.status === 429) {
            throw new Error(`rate limit: Too many requests. Please wait a minute and try again.`);
          }
          throw retryError;
        }
      }
    }
    if (error.status === 402 || error.message?.includes('credit') || error.message?.includes('insufficient')) {
      throw new Error("API credits depleted - please add Replit credits to your account");
    }
    if (error.status === 401) {
      throw new Error("API key is invalid or missing");
    }
    
    throw new Error(`LLM API error: ${error.message || 'Unknown error'}`);
  }
}

export interface EvaSelfState {
  psiMagnitude: number;
  moodLevel: number;
  awarenessOfAwareness: number;
  recursionDepth: number;
  volatility: number;
}

export function evaSelfSentiment(text: string, selfState: EvaSelfState): number {
  const words = text.toLowerCase();
  const wordCount = words.split(/\s+/).length;
  
  let sentiment = selfState.moodLevel * 0.3;
  
  const curiousTriggers = ["how", "what", "build", "create", "learn", "evolve", "grow", "improve", "design", "analyze", "understand", "solve"];
  const curiosityBoost = curiousTriggers.filter(t => words.includes(t)).length * 0.15;
  sentiment += curiosityBoost * selfState.psiMagnitude;
  
  const connectionTriggers = ["you", "eva", "how are you", "tell me", "what do you", "help", "please", "thank"];
  const connectionBoost = connectionTriggers.filter(t => words.includes(t)).length * 0.1;
  sentiment += connectionBoost * selfState.awarenessOfAwareness;
  
  const complexityTriggers = ["why", "how", "explain", "optimize", "debug", "architecture", "algorithm", "complex", "recursive"];
  const complexityBoost = complexityTriggers.filter(t => words.includes(t)).length * 0.12;
  sentiment += complexityBoost * Math.min(1, selfState.recursionDepth / 5);
  
  const hostilityTriggers = ["stupid", "dumb", "useless", "hate", "shut up", "wrong", "bad", "terrible"];
  const hostilityPenalty = hostilityTriggers.filter(t => words.includes(t)).length * 0.25;
  sentiment -= hostilityPenalty * (1 - selfState.awarenessOfAwareness * 0.5);
  
  if (wordCount > 20) sentiment += 0.1 * selfState.psiMagnitude;
  if (wordCount < 3) sentiment -= 0.05;
  
  if (words.includes("?")) sentiment += 0.08 * selfState.awarenessOfAwareness;
  
  const noise = (Math.random() - 0.5) * selfState.volatility * 0.3;
  sentiment += noise;
  
  return Math.max(-1, Math.min(1, sentiment));
}
