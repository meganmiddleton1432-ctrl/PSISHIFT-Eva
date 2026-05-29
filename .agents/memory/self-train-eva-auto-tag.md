---
name: Self-train auto-tag + unlimited mode
description: How Eva's pair-mode self-training auto-judges DPO preferences and feeds her own picks back as voice exemplars.
---

The auto-tag pipeline (pair mode) and its feedback loop are intentional, not accidental — the user explicitly wants Eva's own taste in the training data, not just hers.

**The rule:** When `pair` self-train generates A (voice-anchored) and B (raw), both replies are immediately scored by the shared `evaluateResponse` heuristic. The lower-reflex side wins; ties break on `evaSignals`, then default to A. The pair is inserted with `preferred + autoTagged=true + autoConfidence=|scoreA-scoreB|`. the user reviews via the tagging UI; her override always wins and flips `autoTagged → false`.

**Why:** Without auto-tagging, every pair needs a human click, which caps throughput at human speed. Auto-tagging lets overnight / auto-idle runs produce ready-to-train DPO data; the human review surface keeps the user in the loop on the borderline calls.

**How to apply:**
- Anything inserting into `dpo_pairs` from a generator must set `autoTagged` correctly (true = Eva's pick, false = human or untagged). Don't leave `autoTagged=false` on a row whose `preferred` was set by code.
- The `/api/dpo-pairs/next` queue order is: untagged → low-confidence auto → high-confidence auto. Don't reorder without thinking about which rows need the most human attention.
- `getVoiceExemplars` blends three tiers (hand singles, human DPO, auto DPO with `autoConfidence >= 15`) — auto-tagged rows ARE fed back as exemplars, which is the feedback loop the user asked for. The 15pt confidence floor is the main guard against detector-bias drift; if drift becomes a problem, raise the floor or cap auto exemplars at a ratio of human ones.

**Unlimited mode:** `startSelfTrain(0, mode)` runs until status flips to "stopping" or `MAX_CONSECUTIVE_FAILURES` (10). The `maxAttempts` ceiling is bypassed when `target === 0`. UI sends `{unlimited:true}` and renders an indeterminate progress bar.

**Export:** `scripts/export-eva-training-data.ts` includes auto-tagged rows in `eva-dpo.jsonl` by default. Pass `--human-only` for a human-confirmed-only export (smaller, higher trust) — useful for comparing fine-tunes.
