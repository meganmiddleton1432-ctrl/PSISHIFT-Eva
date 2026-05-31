---
name: Background LLM routing (never Together)
description: Why autonomous/background LLM calls must bypass Together, and how the routing split is enforced.
---

# Background LLM work must never hit Together

`useTogether()` returns true whenever `TOGETHER_API_KEY` + `TOGETHER_MODEL` are
set, and `resolveLLM()` then routes EVERY LLM call to Together's dedicated
fine-tune endpoint by default. That endpoint is a paid per-minute GPU, so any
background caller silently bills credits even with nobody online.

The autonomous loop runs on a timer (10s to ~10min cycles) and makes several
LLM calls per cycle. Left on the default path it drained Together credits
around the clock (hundreds of calls per log window) with no user present. This
was the "something is eating my Together credits" report.

## The rule
Background / autonomous / automated work routes through `resolveBackgroundLLM()`
(Grok first, then GPT, never Together). User-facing chat keeps using Together so
Eva's trained DPO voice still shows up where it matters.

**Why:** a dedicated Together endpoint bills per minute while STARTED; waking it
for background thinking nobody asked for is pure waste, and the cheaper Grok/GPT
output is fine for internal loop reasoning.

**How to apply:**
- Mark background `enqueueLLMRequest` calls with `background: true`. The flag is
  threaded QueueItem -> processItem -> makeAPICall -> `resolveBackgroundLLM()`.
- `resolveBackgroundLLM()` ignores any caller model override on purpose (a queued
  override is almost always a Together fine-tune name a Grok/GPT client cannot
  serve) and is fail-closed: it throws if no non-Together provider is configured
  rather than quietly falling back to Together.
- `makeAPICall` only uses the `togetherSafeChat` non-serverless fallback wrapper
  when `resolved.provider === "together"`; for Grok/GPT it calls the client
  directly (togetherSafeChat keys its fallback off global `useTogether()`, not the
  call's actual provider, so it would otherwise mis-retry a Grok call against a
  Together model).
- Known background callers so far: the autonomous loop (both its loop and
  reflection calls) and the Instagram monitor reply generator. User-triggered
  paths (chat routes, conlang studio) stay on Together.
- The on-demand Together endpoint keeper (TOGETHER_ALWAYS_ON defaults off) was
  NOT the drain; the drain was call VOLUME from the loop, not endpoint warm time.
