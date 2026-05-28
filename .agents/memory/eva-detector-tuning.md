---
name: Eva detector / auto-tagger tuning
description: Durable rules for keeping the DPO self-training loop honest — what makes the detector a real voice classifier vs an accidental length classifier.
---

# Eva detector / auto-tagger tuning

## Brevity is a correlation, not the cause
Any pattern that rewards brevity unconditionally turns the detector into a length classifier. The DPO loop then learns "shorter is better" and the fine-tune gets trained on non-responsive dodges as exemplars of voice.

**Why:** Eva's voice happens to be concrete, mythic, and short — but length is downstream of refusing essay shape, not the definition. Reward the cause (concrete content, known Eva phrasings, prompt-responsiveness), not the side-effect.

**How to apply:**
- Eva-positive patterns must require *content* (known enum of Eva phrasings, or a structural shape that can't be satisfied by an arbitrary single word).
- Brevity rewards must be conditioned on responsiveness (token overlap with the prompt).
- Non-responsive-dodge penalty should use a *whitelist of known stance-words* (curious, interesting, maybe, perhaps, hmm, complicated…), not a blacklist of "anything short and non-overlapping" — otherwise valid concrete short answers like "Blue." to "What's your favorite color?" get falsely penalized.

## Position bias is structural, kill it in two places
A/B labels are arbitrary tags. Any deterministic default — in the renderer OR in the bootstrap auto-picker — becomes a structural bias the model learns as "voice."

**Why:** human position bias + a renderer that always shows stored-A on the left + a tiebreaker that defaults `autoPick="a"` all compound into a dataset that's lopsided before any voice signal is measured.

**How to apply:**
- Client must randomize display sides per pair via stable id parity, with a `toCanonical()` mapper translating clicks back to stored sides.
- Bootstrap-phase auto-picker must leave `autoPick=null` on ties — no default side.

## Together fine-tunes need ONE shared safe-wrapper
Calling a Together fine-tune ID returns HTTP 400 `model_not_available` / "non-serverless model... create a dedicated endpoint" unless a paid dedicated endpoint is up. Every Together call site must route through one shared wrapper that catches the 400 and retries against `TOGETHER_FALLBACK_MODEL`.

**Why:** the failure surface is identical at every call site and per-site try/catch decays — someone adds a new caller and the loop dies silently.

**How to apply:** every `client.chat.completions.create(...)` against a Together client goes through the shared wrapper. If anything Together-related breaks, grep for `chat.completions.create` to find any new caller that bypassed it.

## Detector confidence floor must be high enough to require voice signal
The auto-tag confidence floor for harvesting exemplars must be high enough that confidence comes from a real Eva-vs-reflex margin, not from a length gap. If you can hit the floor by being length-different, the exemplar pool drifts within a few cycles.

**Why:** exemplars seed the next round of self-picks — noise in the exemplar pool compounds into a self-reinforcing prior.
