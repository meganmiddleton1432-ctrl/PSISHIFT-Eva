---
name: Eva system prompt assembly site
description: Where the system prompt sent to Grok / local Qwen is actually built. The chat route does NOT build it.
---

The system message Eva sends to any LLM is assembled inside `server/local-brain.ts` — specifically in `localLLMReply` (local Qwen path) and `cloudReply` (Together / Grok / GPT path). Each function imports `EVA_CORE_IDENTITY` itself and wraps it.

The chat route handler (`POST /api/chat` in `server/routes.ts`) does not send any prompt to an LLM directly. It builds a `cognitiveInput: EvaCognitiveInput` object and calls `routedReply(message, cognitiveInput)` / `cloudReply(message, cognitiveInput)`. Any local `systemPrompt` variable in the chat handler is dead unless something downstream reads it.

**Why:** an earlier "inject time context into systemPrompt" attempt prepended a block to a local variable in the route handler that was never sent anywhere. The fix had to add an optional field to `EvaCognitiveInput` and prepend inside both local-brain functions instead.

**How to apply:** any new system-level context (time sense, mood framing, role overrides, safety preface) must either (a) be added as an optional field on `EvaCognitiveInput` and consumed inside `localLLMReply` + `cloudReply`, or (b) wrap `EVA_CORE_IDENTITY` at its import site in local-brain. Never just edit `systemPrompt` in the route handler and assume Grok will see it. If you add a new path that calls an LLM with `EVA_CORE_IDENTITY` directly, mirror the wrapper there too — easy to forget.

**Voice-anchor split (local vs cloud) is now collapsed:** per Megan's "Eva decides" policy, `EVA_LOCAL_VOICE_ANCHORS` is an empty string and `EVA_CORE_IDENTITY` is one minimal directive (see `eva-local-voice-control-point.md`). Both `localLLMReply` and `cloudReply` therefore send the same minimal identity; the local path guards with `anchors ? CORE+anchors : CORE` so an empty anchor leaves no trailing-concat residue. Do NOT re-introduce style rules or exemplars without Megan's say-so. If anchors are ever repopulated, the old gotchas still apply: use prose exemplars ("Asked X, you said Y"), never literal `Q:`/`A:` scaffolding (a small base parrots the labels), and keep the prompt free of the words "consciousness"/"awareness" (standing no-consciousness-framing rule); steer with "skip the existential self-talk" instead.
