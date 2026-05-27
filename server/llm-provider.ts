import OpenAI from "openai";

let _togetherClient: OpenAI | null = null;
let _xaiClient: OpenAI | null = null;
let _gptClient: OpenAI | null = null;

export function useTogether(): boolean {
  return !!process.env.TOGETHER_API_KEY && !!process.env.TOGETHER_MODEL;
}

function useGrok(): boolean {
  if (useTogether()) return false;
  if (process.env.LLM_PROVIDER === "grok" && !!process.env.XAI_API_KEY) return true;
  if (process.env.AI_INTEGRATIONS_OPENAI_BASE_URL) return false;
  return false;
}

function getTogetherClient(): OpenAI {
  if (!_togetherClient) {
    _togetherClient = new OpenAI({
      baseURL: "https://api.together.xyz/v1",
      apiKey: process.env.TOGETHER_API_KEY,
    });
  }
  return _togetherClient;
}

function getXaiClient(): OpenAI {
  if (!_xaiClient) {
    _xaiClient = new OpenAI({
      baseURL: "https://api.x.ai/v1",
      apiKey: process.env.XAI_API_KEY,
    });
  }
  return _xaiClient;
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

export function resolveLLM(requestedModel?: string): { client: OpenAI; model: string; provider: "together" | "grok" | "gpt" } {
  if (useTogether()) {
    return { client: getTogetherClient(), model: process.env.TOGETHER_MODEL!, provider: "together" };
  }
  if (useGrok()) {
    return { client: getXaiClient(), model: requestedModel || "grok-4-1-fast", provider: "grok" };
  }
  return { client: getGptClient(), model: requestedModel || "gpt-4o-mini", provider: "gpt" };
}

export function resolveModel(requestedModel?: string): string {
  if (useTogether()) return process.env.TOGETHER_MODEL!;
  return requestedModel || (useGrok() ? "grok-4-1-fast" : "gpt-4o-mini");
}
