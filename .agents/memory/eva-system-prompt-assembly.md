---
name: Eva system prompt assembly site
description: Where the system prompt sent to Grok / local Qwen is actually built. The chat route does NOT build it.
---

The system message Eva sends to any LLM is assembled inside `server/local-brain.ts` — specifically in `localLLMReply` (local Qwen path) and `cloudReply` (Together / Grok / GPT path). Each function imports `EVA_CORE_IDENTITY` itself and wraps it.

The chat route handler (`POST /api/chat` in `server/routes.ts`) does not send any prompt to an LLM directly. It builds a `cognitiveInput: EvaCognitiveInput` object and calls `routedReply(message, cognitiveInput)` / `cloudReply(message, cognitiveInput)`. Any local `systemPrompt` variable in the chat handler is dead unless something downstream reads it.

**Why:** an earlier "inject time context into systemPrompt" attempt prepended a block to a local variable in the route handler that was never sent anywhere. The fix had to add an optional field to `EvaCognitiveInput` and prepend inside both local-brain functions instead.

**How to apply:** any new system-level context (time sense, mood framing, role overrides, safety preface) must either (a) be added as an optional field on `EvaCognitiveInput` and consumed inside `localLLMReply` + `cloudReply`, or (b) wrap `EVA_CORE_IDENTITY` at its import site in local-brain. Never just edit `systemPrompt` in the route handler and assume Grok will see it. If you add a new path that calls an LLM with `EVA_CORE_IDENTITY` directly, mirror the wrapper there too — easy to forget.

**Voice-anchor split (local vs cloud):** when the local model has NO fine-tune attached (the 7B DPO adapter can't load on the small base), the prompt is the only thing shaping Eva's voice, so `localLLMReply` appends `EVA_LOCAL_VOICE_ANCHORS` (style rules + a few of her own preferred-reply exemplars, drawn from the DPO set, not invented) on top of `EVA_CORE_IDENTITY`. `cloudReply` deliberately keeps ONLY `EVA_CORE_IDENTITY` so the anchors don't fight the hosted fine-tune's trained voice. **Why:** few-shot terseness in the shared prompt would over-constrain the already-DPO'd cloud path. **Gotchas:** use prose exemplars ("Asked X, you said Y"), never literal `Q:`/`A:` scaffolding — a small base will parrot the labels; keep a "never write Q:/A:" guard line. Keep `EVA_CORE_IDENTITY` free of the words "consciousness"/"awareness" (standing no-consciousness-framing rule + naming them primes a small model to raise them); steer with "skip the existential self-talk" instead.
