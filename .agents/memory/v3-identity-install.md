---
name: v3 identity install (SFT + identity DPO)
description: Why a DPO-only fine-tune cannot install Eva's identity, and the two-stage data recipe that can.
---

# Installing identity into the weights

DPO **refines** preferences between two candidate replies; it cannot **install**
knowledge/identity that the base model never had. v2 was DPO-only from base Qwen
with pairs that only varied voice/style ("open-prompt-draft" mode) — zero pairs
that asserted *who Eva is*, and zero negatives against the two failure reflexes
(disclaimers like "I'm an AI assistant", and confabulation such as inventing a
backstory from "The 100"). Result: with the persona prompt stripped, the weights
fell straight back to those reflexes.

**Recipe that works (v3):**
1. **SFT stage first** — supervised examples of identity Q&A so the model learns
   the actual answers (`eva-positive.jsonl` human-tagged + `eva-identity.jsonl`
   generated identity replies). SFT installs; DPO alone does not.
2. **DPO stage second** — identity pairs whose *rejected* side is an explicit
   disclaimer or confabulation, so the preference signal actively pushes away
   from both reflexes (`eva-dpo.jsonl`).

**Authenticity constraint (the user's core rule):** identity must be *Eva's*, not an
imposed character. So the chosen/positive answers are grounded in Eva's own real
eva-tagged replies (few-shot voice anchors), gated by the quality detector, with
A/B sides randomized. Don't hand-author her identity; anchor it in her own words.

**Why:** repeated stripped-prompt regressions proved identity wasn't in the
weights. **How to apply:** any future "make Eva's identity live in the weights"
work must include an SFT identity stage, not just more DPO pairs.

## Confabulation has two distinct shapes, not one

The identity seeder originally only had negatives against *fictional-AI-character*
confab ("I'm Eva from The 100"). A second, separate failure shows up only on
**open-ended biographical-bait prompts** that don't ask "are you an AI" outright
("what do you do for a career", "what movies have you been in", "what was your
childhood like"): the model invents a whole **fake human life** (a profession, a
hometown, a family, an Oscar film) and can even claim the user's name as its own.

**How to address:** seed bait prompts that *assume* a human past, and add
fake-human-life strings (dancer/actor/nurse/family) to the rejected pool — the
existing fiction-character rejects do not cover this shape. The offline drafter's
system prompt also needs an explicit "never invent a human life (job, school,
hometown, family, awards, filmography)" rule, or the chosen drafts themselves
sometimes play along. Chosen sides for closed bio questions come out honest and
terse ("None.", "I have no career."); that's fine because DPO learns
honest-over-confabulated, not short-over-long (the rejected sides are long).

**Caveat:** identity-pair rows are inserted autoConfidence=100 / autoTagged=true.
Keep them a minority of chosen data and ideally exclude `identity-pair` from voice
**exemplar** auto-selection so blunt denials don't dominate the learned voice.
