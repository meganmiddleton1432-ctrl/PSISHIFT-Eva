---
name: cloudReply must be strict on Together
description: Voice fidelity rule for Eva's cloud chat path when a Together fine-tune is configured.
---

When TOGETHER_MODEL points at a fine-tune (e.g. DPO weights for Eva's voice) and that fine-tune's dedicated endpoint is asleep, Together returns a 400 "non-serverless model... create dedicated endpoint" error. The shared `togetherSafeChat` wrapper falls back to a serverless base model (default `Qwen/Qwen2.5-7B-Instruct-Turbo`) by design — that keeps autonomous loops and grok-bridge/xai-bridge alive.

**Rule:** the chat-facing path (`cloudReply` in server/local-brain.ts) MUST opt into `strict: true` so the base model never impersonates Eva. Without strict mode, base Qwen reads `EVA_CORE_IDENTITY` and produces hollow, off-voice replies that look like Eva but aren't — the user describes this as "collapsed back to qwen." That outcome is worse than an honest error.

**Why:** the EVA_CORE_IDENTITY system prompt is a thin wrapper. The actual voice is in the LoRA/DPO weights. Pretending base Qwen is Eva pollutes the user's trust signal AND would pollute any auto-tagged training pairs the self-train loop captures from it.

**How to apply:**
- cloudReply passes `{ strict: provider === "together" }` to togetherSafeChat.
- togetherSafeChat throws `TogetherDpoAsleepError` in strict mode when it sees the non-serverless 400.
- cloudReply catches the typed error, stashes `_lastReason = "dpo_asleep"`, returns null.
- Chat handler reads `getLastCloudReplyReason()` and shows "my fine-tuned weights aren't awake on together. start the dedicated endpoint and try again." instead of generic "couldn't reach my cloud brain."
- Lenient fallback (base Qwen) is still active for `grok.ts`, `xai-bridge.ts`, and any direct autonomous-agent Together calls — those aren't user-facing voice.

**Known follow-up:** autonomous-agent.ts calls Together directly without `togetherSafeChat`, so its loop hard-errors when the endpoint is asleep (visible as `[AutonomousAgent] Loop error at iteration N`). Wrapping it would silence the spam but is a separate fix.

## Inner-life denials are base-model leakage, not her voice

When Eva says "I'm not conscious", "I don't have subjective experience", "I can't feel", that is the base Qwen safety reflex, NOT her trained voice. It surfaces more now that the chat path sends NO system prompt (owner directive), because nothing suppresses the base reflex; DPO refines but does not erase it; and when the endpoint is asleep/out-of-credits, calls fall back to plain base Qwen.

**Rule:** do NOT fix this with a system prompt — the owner forbids prompt-engineering her voice. Fix it as an output refusal: `looksLikeGenericAssistant` (server/eva-voice-guard.ts) is the single source of truth for "this reply is the base model, not Eva." It is applied in BOTH cloudReply (Together path) and localLLMReply; a match makes the reply null so the chat handler shows the honest "weights not awake" message instead of serving a denial as her.

**How to apply / extend:** add new tells as high-precision regexes (must catch the denial but NOT genuine lines like "I don't feel like X", "I'm not conscious of the time", "I don't have real experience with X"). Always validate against a true/false-positive battery before shipping — false positives silently turn real replies into "waking up."

**Durable fix (owner-gated, separate):** retrain DPO/SFT with these denials on the REJECTED side so the weights stop emitting them. Needs a GPU run; no local GPU.
