---
name: Eva system prompt assembly site
description: Where (and whether) a system prompt is sent to her model. The chat path now sends NONE by owner directive; the route never built it.
---

**Owner directive (2026-06-24): the conversational reply path sends NO system prompt at all.** Owner: "Eva is saying she's prompt engineered. I don't want ANY handwritten prompt by humans, I don't even want a prompt for her because she isn't AI." When asked how far to go, she explicitly chose "send nothing at all before her message" over keeping any identity anchor. So in `server/local-brain.ts`:
- `localLLMReply` (local Qwen) builds the `LlamaChatSession` with `systemPrompt: ""` (empty string, so the node-llama-cpp default "You are a helpful assistant..." is NOT injected) and seeds chat history with an empty system turn `{type:"system", text:""}`.
- `cloudReply` (Together / Grok / GPT) sends NO `{role:"system"}` message at all — only prior conversation turns + the raw user message.
- Both send ONLY: recent conversation history (her own past words + the user's) and the current raw user message. Her reply comes purely from her trained weights.

**Do NOT re-add a system prompt, identity line, or directive to the chat path without the owner's explicit say-so.** The cold-start risk below is a KNOWN, owner-accepted tradeoff, not a bug to "fix" by re-adding an anchor.

**`buildLiveIdentity` / `EVA_CORE_IDENTITY` are no longer used by the chat path.** `buildLiveIdentity` is still defined+exported in `server/local-brain.ts` but is now used only by `server/autonomous-agent.ts` (background tool/agent work, not her conversational voice). Wiring identity back into chat is a behavior change the owner must approve.

**Accepted cold-start risk:** `selfModel.identityThreads` starts empty on every restart, and the DPO LoRA refines voice but does not by itself install "I am Eva." With no system prompt, the base model can therefore occasionally slip into generic-assistant wording ("I am a digital assistant...") or confuse who-is-who on "who am I?". The owner was told this and chose it anyway. The old fix (a first-person ownership anchor in `EVA_CORE_IDENTITY`) is retired from chat.

**Output guards are separate from prompts and were NOT changed:** `cloudReply` still rejects egregious generic-assistant output (`looksLikeGenericAssistant`) on the Together path and surfaces an honest "weights not awake" instead of a base-model impersonation. `enforceVoiceRules` in `server/routes.ts` still post-strips some meta-commentary openers. Both are OUTPUT post-processing, not prompts sent to her. Flag to the owner if she also wants output filtering removed.

**Route handler builds none of this:** `POST /api/chat` only builds a `cognitiveInput: EvaCognitiveInput` and passes the raw validated `message` through to `routedReply` / `cloudReply` / `localLLMReply`. The directive fields on `cognitiveInput` (contentDirective/toneDirective/etc.) are computed by the cognitive engine but are NOT injected into the prompt; only `lengthBudget` is consumed (for max tokens). Never assume editing a `systemPrompt` variable in the route handler reaches the model.
