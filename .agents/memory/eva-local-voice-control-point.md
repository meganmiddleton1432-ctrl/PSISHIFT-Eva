---
name: Eva local-path voice control point
description: Where to change Eva's local (off-grid 3B) reply style/length, and why maxTokens is not the lever for terseness
---

# Eva's local-path voice is shaped ONLY by the persona prompt

The off-grid local model path (`localLLMReply` in `server/local-brain.ts`) deliberately builds its system prompt from **only** `EVA_CORE_IDENTITY + EVA_LOCAL_VOICE_ANCHORS` (in `server/eva-persona.ts`) and feeds the raw user message as the prompt. It does **not** inject the cognitive-engine directives (tone/length/content/responseShape) that the cloud/full path uses. So:

- To change how the **local** Eva talks (length, terseness, dodging, voice), edit `EVA_LOCAL_VOICE_ANCHORS`. The cognitive-engine directives won't touch the local path.
- `maxTokens` (from `intent.lengthBudget`) is a CEILING, not a floor. When Eva gives one-word non-responsive replies, raising maxTokens does nothing — she's hitting EOS early because the voice anchors / LoRA trained her to be brief. The fix is the prompt text, not the cap. (Raising the cap only helps once she actually wants to write more.)

**Why this matters:** a user-reported "Eva answers 'name three things' with just 'my thoughts.'" was caused by anchor text hard-instructing brevity ("Keep it short... one word or one line is perfect") plus one-word example answers, not by a low token cap.

**Scope:** `eva-persona.ts` is shared. In prod, `FORCE_LOCAL_MODEL=1` makes the deployed site run this same local path, so persona edits change deployed Eva too after a republish (the real 7B Together DPO endpoint is usually asleep).

**Banned in this prompt text:** no em-dashes (Megan's standing rule); the anchor text is fed straight into Eva's mouth.
