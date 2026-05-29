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
