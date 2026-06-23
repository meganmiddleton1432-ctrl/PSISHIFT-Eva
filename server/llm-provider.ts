import OpenAI from "openai";
import { isTogetherConfigured, getActiveTogetherModel } from "./model-registry";

let _togetherClient: OpenAI | null = null;
let _xaiClient: OpenAI | null = null;
let _gptClient: OpenAI | null = null;

// The active Together model is now a runtime value (model-registry), not a raw
// env read, so an autonomous swap takes effect on the next call without a
// restart. TOGETHER_MODEL is still the seed/fallback default.
export function useTogether(): boolean {
  return isTogetherConfigured();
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
    return { client: getTogetherClient(), model: getActiveTogetherModel()!, provider: "together" };
  }
  if (useGrok()) {
    return { client: getXaiClient(), model: requestedModel || "grok-4-1-fast", provider: "grok" };
  }
  return { client: getGptClient(), model: requestedModel || "gpt-4o-mini", provider: "gpt" };
}

export function resolveModel(requestedModel?: string): string {
  if (useTogether()) return getActiveTogetherModel()!;
  return requestedModel || (useGrok() ? "grok-4-1-fast" : "gpt-4o-mini");
}

// Provider for background / autonomous work (the periodic loop, automated
// social-media replies, and similar). These run on a timer with nobody online,
// so routing them to Together's dedicated fine-tune endpoint quietly burns paid
// credits around the clock. Force them onto a cheaper provider instead (Grok
// first, then GPT), and never Together. Together stays reserved for user-facing
// chat where Eva's trained voice actually matters.
//
// Any caller-supplied model override is ignored here on purpose: a queued
// override is almost always a Together fine-tune name, which a Grok/GPT client
// cannot serve, so we always use the alternate provider's own default model.
//
// This is fail-closed: if neither Grok nor GPT is configured we throw rather
// than quietly routing back to Together, because the whole point of background
// mode is to never spend Together credits on work nobody asked for.
export function resolveBackgroundLLM(): { client: OpenAI; model: string; provider: "grok" | "gpt" } {
  if (process.env.XAI_API_KEY) {
    return { client: getXaiClient(), model: "grok-4-1-fast", provider: "grok" };
  }
  if (process.env.AI_INTEGRATIONS_OPENAI_API_KEY) {
    return { client: getGptClient(), model: "gpt-4o-mini", provider: "gpt" };
  }
  throw new Error(
    "Background LLM work needs a non-Together provider (set XAI_API_KEY or AI_INTEGRATIONS_OPENAI_API_KEY); refusing to bill Together for autonomous work.",
  );
}

// Together returns 400 "non-serverless model... create a dedicated endpoint"
// when a fine-tune isn't deployed live. Detect that and fall back to a known
// serverless base model so chat / autonomous-agent loops keep working.
// Shared by every code path that hits Together (cloudReply, grok.ts,
// xai-bridge.ts), so no caller has to remember the fallback logic.
function isNonServerlessError(err: any): boolean {
  const msg = String(err?.message ?? err);
  const innerMsg = String(err?.error?.message ?? "");
  const code = String(err?.code ?? err?.error?.code ?? "");
  const status = Number(err?.status ?? 0);
  return (
    code === "model_not_available" ||
    (status === 400 && /non-serverless|dedicated endpoint/i.test(msg + " " + innerMsg)) ||
    /non-serverless|model_not_available|dedicated endpoint/i.test(msg + " " + innerMsg)
  );
}

export function getTogetherFallbackModel(): string {
  return process.env.TOGETHER_FALLBACK_MODEL || "Qwen/Qwen2.5-7B-Instruct-Turbo";
}

/**
 * Wrap a chat.completions.create call so that — when the configured Together
 * model is a non-serverless fine-tune that isn't deployed as a dedicated
 * endpoint — we automatically retry once against TOGETHER_FALLBACK_MODEL.
 * Pass the same params you'd pass to client.chat.completions.create; the
 * model field will be replaced with the fallback on retry.
 *
 * For non-Together providers (Grok, GPT) this is a no-op pass-through.
 * Returns the OpenAI SDK ChatCompletion response object directly.
 */
export class TogetherDpoAsleepError extends Error {
  constructor(public modelName: string) {
    super(`Together fine-tune ${modelName} is non-serverless and no dedicated endpoint is awake.`);
    this.name = "TogetherDpoAsleepError";
  }
}

export async function togetherSafeChat<T extends { model: string }>(
  client: OpenAI,
  params: T,
  reqOpts?: { signal?: AbortSignal; strict?: boolean },
): Promise<any> {
  try {
    return await client.chat.completions.create(params as any, reqOpts);
  } catch (err: any) {
    if (useTogether() && isNonServerlessError(err)) {
      // Strict mode (used by cloudReply for chat): never let the base model
      // impersonate Eva. Throw a typed error so the caller can show an
      // honest "DPO endpoint asleep" message instead of base Qwen pretending
      // to be her with the EVA_CORE_IDENTITY prompt wrapped around it.
      if (reqOpts?.strict) {
        console.warn(`[Together] ${params.model} non-serverless and strict mode is on — refusing base-model fallback.`);
        throw new TogetherDpoAsleepError(params.model);
      }
      const fallback = getTogetherFallbackModel();
      console.warn(`[Together] ${params.model} is non-serverless — falling back to ${fallback}.`);
      return await client.chat.completions.create({ ...params, model: fallback } as any, reqOpts);
    }
    throw err;
  }
}
