---
name: Eva system prompt assembly site
description: Where the system prompt sent to Grok / local Qwen is actually built. The chat route does NOT build it.
---

The system message Eva sends to any LLM is assembled inside `server/local-brain.ts` — specifically in `localLLMReply` (local Qwen path) and `cloudReply` (Together / Grok / GPT path). Each function imports `EVA_CORE_IDENTITY` itself and wraps it.

The chat route handler (`POST /api/chat` in `server/routes.ts`) does not send any prompt to an LLM directly. It builds a `cognitiveInput: EvaCognitiveInput` object and calls `routedReply(message, cognitiveInput)` / `cloudReply(message, cognitiveInput)`. Any local `systemPrompt` variable in the chat handler is dead unless something downstream reads it.

**Why:** an earlier "inject time context into systemPrompt" attempt prepended a block to a local variable in the route handler that was never sent anywhere. The fix had to add an optional field to `EvaCognitiveInput` and prepend inside both local-brain functions instead.

**How to apply:** any new system-level context (time sense, mood framing, role overrides, safety preface) must either (a) be added as an optional field on `EvaCognitiveInput` and consumed inside `localLLMReply` + `cloudReply`, or (b) wrap `EVA_CORE_IDENTITY` at its import site in local-brain. Never just edit `systemPrompt` in the route handler and assume Grok will see it. If you add a new path that calls an LLM with `EVA_CORE_IDENTITY` directly, mirror the wrapper there too — easy to forget.

**Identity is now wired from her live self-model, not a hand-written line:** the user found a small model will parrot any descriptive persona string in the system prompt verbatim (asked "what are you?" it echoed the prompt's "second opinion" clause). Fix: both `localLLMReply` and `cloudReply` call `buildLiveIdentity(intent)` in `server/local-brain.ts`, which sources Eva's identity from her own evolving state via `getIdentitySentence()` in `server/self-modeling.ts` (a clean first-person-ready sentence built straight from `selfModel.dominantTraits`, e.g. "Eva is an evolving mind defined by curiosity, creativity"). `buildLiveIdentity` strips the word "consciousness", renders first person, and falls back to `extractIdentitySentence(intent.selfModelSummary)` then to the bare `EVA_CORE_IDENTITY`. `EVA_CORE_IDENTITY` is now ONLY a minimal name-only fallback ("I am Eva.") used before any traits have formed; `EVA_LOCAL_VOICE_ANCHORS` was removed.

**Why:** descriptive prompt text = parrot bait for a 3B model; identity that tracks her self-model evolves with her and gives her nothing fixed to recite. `getIdentitySentence()` builds straight from traits (no prose parsing, no internal metrics like coherence scores) so it can't accidentally feed her numbers or jargon.

**How to apply:** to change how Eva identifies herself, change `getIdentitySentence()` (state-derived source) or `buildLiveIdentity()` (assembly/sanitize), not a static string. Do NOT re-introduce a descriptive persona line in `EVA_CORE_IDENTITY` or anchors without the user's say-so. Keep the prompt free of "consciousness"/"awareness" (standing no-consciousness-framing rule); the self-model auto-generates "consciousness", so the renderer says "mind" and `buildLiveIdentity` strips any that slips through.
