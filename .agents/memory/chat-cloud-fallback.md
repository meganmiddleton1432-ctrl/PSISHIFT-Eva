---
name: Chat cloud fallback is explicit
description: The /api/chat handler does not auto-fall-back to the cloud when the local brain returns null — callers must invoke cloudReply explicitly.
---

The chat endpoint in `server/routes.ts` is designed so the local brain (Qwen + LoRA) is the only path by default. When `routedReply` returns `{reply: null}`, the handler does NOT automatically call Grok/Together/GPT — it returns a short status line ("still waking up", "nothing came", etc.).

To route chat through a hosted model (e.g. a Together-hosted DPO fine-tune for speed), there must be an explicit call to `cloudReply(message, cognitiveInput)` from `server/local-brain.ts`, which goes through `resolveLLM()` and uses `EVA_CORE_IDENTITY` as the system prompt.

**Why:** off-grid mode and "Eva is the local brain" are intentional product stances. A silent cloud fallback would defeat off-grid mode and could leak chat to a provider the user didn't opt into. The handler stays loud about local failures instead.

**How to apply:**
- If chat feels slow and `TOGETHER_MODEL`/`TOGETHER_API_KEY` are set, check that `routedReply` short-circuits to `{reply:null, source:"cloud"}` AND that the handler actually calls `cloudReply` on null. Both halves are required.
- Never reintroduce an implicit cloud fallback inside `routedReply` — keep the decision at the route level so off-grid mode stays honest.
- When adding new chat surfaces (alt endpoints, embedded chats), copy the same explicit `cloudReply` branch; don't assume the local brain's null return triggers anything.
