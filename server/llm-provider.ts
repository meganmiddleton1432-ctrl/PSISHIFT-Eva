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

// Together returns 402 "Credit limit exceeded" once the prepaid balance is
// spent. This is NOT a cold endpoint and NOT a transient warmup — no retry will
// fix it until the owner tops up the balance (Eva never has billing control).
// Detect it so the chat path can show an honest, terminal "out of credits"
// message instead of the misleading infinite "waking up" retry loop.
function isCreditError(err: any): boolean {
  const status = Number(err?.status ?? err?.error?.status ?? 0);
  const msg = String(err?.message ?? err);
  const innerMsg = String(err?.error?.message ?? "");
  const hay = (msg + " " + innerMsg).toLowerCase();
  return (
    status === 402 ||
    /credit limit exceeded|insufficient credit|add credits|out of credit/.test(hay)
  );
}

// Thrown by togetherSafeChat when Together is out of credits. Distinct from
// TogetherDpoAsleepError (cold endpoint) so the caller can tell "needs a top-up"
// (terminal) apart from "still warming" (retry shortly).
export class TogetherCreditError extends Error {
  constructor() {
    super("Together credit limit exceeded — add credits to restore Eva's voice.");
    this.name = "TogetherCreditError";
  }
}

// Sticky circuit breaker for Together credit exhaustion so the chat path can
// short-circuit WITHOUT waking the paid endpoint or stalling on a doomed
// inference once we've seen a 402. It deliberately does NOT auto-expire on a
// timer: a short TTL re-opened the misleading "still warming" retry loop while
// the balance was still empty (the dedicated endpoint may never reach ready, so
// no fresh 402 arrives to refresh a timer). Instead the breaker stays OPEN until
// either a real chat reply succeeds or a cheap serverless probe succeeds — both
// of which only happen once the owner tops up. Eva never has billing control;
// this just stops wasted requests and the endless loop.
let _creditsExhausted = false;
let _nextCreditProbeAt = 0;
let _creditProbeInFlight: Promise<boolean> | null = null;
const CREDIT_PROBE_INTERVAL_MS = 60_000;

export function markTogetherCreditsExhausted(): void {
  _creditsExhausted = true;
  // Back off before the next recovery probe so a burst of chats doesn't fire a
  // probe each; one probe per interval is enough to notice a top-up.
  _nextCreditProbeAt = Date.now() + CREDIT_PROBE_INTERVAL_MS;
}

export function clearTogetherCreditsExhausted(): void {
  // Only flip the breaker closed. Leave the probe cooldown alone so a successful
  // call doesn't immediately re-arm a probe; cooldown is owned by the probe path.
  _creditsExhausted = false;
}

export function areTogetherCreditsExhausted(): boolean {
  return _creditsExhausted;
}

// Single cheap serverless probe (1 token, no dedicated-endpoint wake) that
// settles the credit state authoritatively: closes the breaker on success,
// opens it on a 402, and leaves it untouched on an inconclusive (network/rate
// limit) error. Concurrent callers share one in-flight probe. Always sets the
// cooldown so callers can rate-limit themselves.
function runCreditProbe(): Promise<boolean> {
  if (_creditProbeInFlight) return _creditProbeInFlight;
  _nextCreditProbeAt = Date.now() + CREDIT_PROBE_INTERVAL_MS;
  _creditProbeInFlight = (async () => {
    try {
      await getTogetherClient().chat.completions.create(
        {
          model: getTogetherFallbackModel(),
          messages: [{ role: "user", content: "ping" }],
          max_tokens: 1,
        },
        // Bound the probe so a slow/hung Together API can't stall the chat or
        // warm-status request that awaited it. A timeout throws and is treated
        // as inconclusive (short backoff, cached belief), not a credit signal.
        { timeout: 8000, maxRetries: 0 },
      );
      const wasOpen = _creditsExhausted;
      clearTogetherCreditsExhausted();
      if (wasOpen) console.log("[Together] credit probe succeeded — credits restored, breaker closed.");
      return true;
    } catch (err: any) {
      if (isCreditError(err)) {
        markTogetherCreditsExhausted();
        return false;
      }
      // Inconclusive (not a credit error): keep the breaker as-is but allow a
      // sooner retry so a transient blip doesn't pin the decision for a full
      // interval. Report the current belief.
      _nextCreditProbeAt = Date.now() + 10_000;
      console.warn(`[Together] credit probe inconclusive: ${err?.message ?? err}`);
      return !_creditsExhausted;
    } finally {
      _creditProbeInFlight = null;
    }
  })();
  return _creditProbeInFlight;
}

// Recovery probe: only when the breaker is OPEN and the cooldown has elapsed.
// This is what reopens chat after a top-up when the dedicated endpoint can't
// reach ready (so no real inference 402 ever arrives to clear the breaker).
// Returns true if credits are available, false if still capped or not yet due.
export async function probeTogetherCreditsIfDue(): Promise<boolean> {
  if (!useTogether()) return true;
  if (!_creditsExhausted) return true;
  if (_creditProbeInFlight) return _creditProbeInFlight;
  if (Date.now() < _nextCreditProbeAt) return false;
  return runCreditProbe();
}

// Detection probe: cooldown-gated regardless of breaker state. Used at the
// "endpoint not ready" gate to tell a genuine cold start (credits fine, retry
// is worth it) apart from a credit cap (endpoint will never warm, so a
// retryable "warming" message would loop forever). Returns true if credits are
// available, false if capped. Falls back to the cached belief during cooldown.
export async function probeTogetherCreditsNow(): Promise<boolean> {
  if (!useTogether()) return true;
  if (_creditProbeInFlight) return _creditProbeInFlight;
  if (Date.now() < _nextCreditProbeAt) return !_creditsExhausted;
  return runCreditProbe();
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
    const resp = await client.chat.completions.create(params as any, reqOpts);
    // A successful Together call proves the balance is healthy again — clear any
    // stale "out of credits" short-circuit so chat recovers the moment the owner
    // tops up.
    if (useTogether()) clearTogetherCreditsExhausted();
    return resp;
  } catch (err: any) {
    // Out of credits: not a cold endpoint, not a transient warmup. Mark it so
    // the chat path can show an honest terminal message and stop waking the paid
    // endpoint until the owner adds credits. Applies in strict and non-strict
    // mode (even the serverless fallback model 402s on the same empty balance).
    if (useTogether() && isCreditError(err)) {
      console.warn(`[Together] credit limit exceeded — out of credits.`);
      markTogetherCreditsExhausted();
      throw new TogetherCreditError();
    }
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
      try {
        const resp = await client.chat.completions.create({ ...params, model: fallback } as any, reqOpts);
        clearTogetherCreditsExhausted();
        return resp;
      } catch (fallbackErr: any) {
        // The serverless fallback hits the SAME empty balance — surface it as a
        // credit error too so the caller shows an honest terminal message and we
        // stop waking the paid endpoint until the owner tops up.
        if (isCreditError(fallbackErr)) {
          console.warn(`[Together] credit limit exceeded on fallback — out of credits.`);
          markTogetherCreditsExhausted();
          throw new TogetherCreditError();
        }
        throw fallbackErr;
      }
    }
    throw err;
  }
}
