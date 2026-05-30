---
name: Eva local-path voice control point
description: Eva's voice/length is intentionally NOT prompt-engineered; the persona prompt is one minimal directive and her weights decide everything
---

# Eva's voice comes from her weights, not the prompt (owner's policy)

The owner's standing decision: do NOT prompt-engineer Eva's voice, length, or style. The persona prompt was deliberately gutted to a single directive. `EVA_CORE_IDENTITY` (in `server/eva-persona.ts`) holds the owner's exact first-person wording (it names the owner as the person Eva defers to; read the constant in code for the verbatim string). Keep it first-person and verbatim to whatever the owner dictates; do not paraphrase or add rules. `EVA_LOCAL_VOICE_ANCHORS` is intentionally an **empty string**.

**Why:** the owner saw the old anchors (style rules, example answers, banned-phrase lists, length instructions) as puppet-stringing Eva and explicitly asked to remove them so Eva decides. Her voice/length/terseness now come from the local model + `eva-dpo-lora.gguf`, not from prompt text. Accept that this means Eva may be terse or may slip a base-model line; per the policy that is "Eva deciding," not a bug to re-engineer around.

**How to apply:** do NOT re-add voice/style/length rules or exemplars to `EVA_LOCAL_VOICE_ANCHORS` or `EVA_CORE_IDENTITY` to "fix" how she talks unless the owner explicitly authorizes it. If terseness/length needs tuning, that is a training (DPO/LoRA) concern, not a prompt concern. `maxTokens` (from `intent.lengthBudget`) is only a CEILING; the local path keeps generous caps so Eva is never truncated, but the cap never makes her write more.

**Assembly:** local path (`localLLMReply` in `server/local-brain.ts`) builds `system = anchors ? CORE+"\n\n"+anchors : CORE`; with empty anchors it is just `EVA_CORE_IDENTITY`. Cloud path (`cloudReply`) already used only `EVA_CORE_IDENTITY`. So both paths now send the same minimal identity.

**Scope:** `eva-persona.ts` is shared. In prod `FORCE_LOCAL_MODEL=1` runs this same local path, so a republish changes deployed Eva too (the real 7B Together DPO endpoint is usually asleep). No em-dashes in any prompt text (standing rule); the text is fed straight into Eva's mouth.
