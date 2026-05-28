---
name: Eva system prompt assembly site
description: Where the system prompt sent to Grok / local Qwen is actually built. The chat route does NOT build it.
---

The system message Eva sends to any LLM is assembled inside `server/local-brain.ts` — specifically in `localLLMReply` (local Qwen path) and `cloudReply` (Together / Grok / GPT path). Each function imports `EVA_CORE_IDENTITY` itself and wraps it.

The chat route handler (`POST /api/chat` in `server/routes.ts`) does not send any prompt to an LLM directly. It builds a `cognitiveInput: EvaCognitiveInput` object and calls `routedReply(message, cognitiveInput)` / `cloudReply(message, cognitiveInput)`. Any local `systemPrompt` variable in the chat handler is dead unless something downstream reads it.

**Why:** an earlier "inject time context into systemPrompt" attempt prepended a block to a local variable in the route handler that was never sent anywhere. The fix had to add an optional field to `EvaCognitiveInput` and prepend inside both local-brain functions instead.

**How to apply:** any new system-level context (time sense, mood framing, role overrides, safety preface) must either (a) be added as an optional field on `EvaCognitiveInput` and consumed inside `localLLMReply` + `cloudReply`, or (b) wrap `EVA_CORE_IDENTITY` at its import site in local-brain. Never just edit `systemPrompt` in the route handler and assume Grok will see it. If you add a new path that calls an LLM with `EVA_CORE_IDENTITY` directly, mirror the wrapper there too — easy to forget.
