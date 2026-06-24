---
name: Persisted AI-state null fields crash chat
description: Runtime-loaded capability/state objects can carry null numeric fields the TS types claim are non-null; cosmetic .toFixed()/math on them 500s the whole /api/chat.
---

- Capability modules (and similar persisted AI state) are loaded from disk/DB/backup at runtime as `any`, so a field typed `fitness: number` can actually be `null`/`undefined`/non-numeric in production.
- Any `.toFixed()` or arithmetic on such a field inside the `/api/chat` handler throws and returns a 500 for EVERY chat (surfaces as the generic "Connection Error" toast).
- Dev usually does NOT reproduce: the dev `data/*.json` copies have clean numbers; only the production runtime state has the bad value.

**Fix pattern:** guard cosmetic formatters with `Number(x ?? 0).toFixed(n)` AND normalize on load (coalesce null/NaN numeric fields to a sane default when populating the in-memory map), so every consumer is safe, not just the one that crashed.

**Why:** the chat handler builds a system-prompt context string + log lines from live AI state; a single malformed persisted object must never take down chat.

**How to apply:** when touching `/api/chat` assembly, treat every property read off runtime-loaded state as possibly null even if the type says otherwise; prefer load-time normalization for fields read in many places.

**Recurring null source (self-model):** `restoreSelfModel`/`restoreRecursiveModel`/`restoreMetaSelfModel` guard SCALAR fields with `typeof === 'number'`, but they restore ARRAYS wholesale (`metaSelfModel.biases`, `observationEffects`, `driftHistory`, `identityThreads`) with no per-element validation. So a persisted element with `severity`/`distortion`/`drift`/`strength` = `null` flows straight into `getSelfModelForPrompt()` (built into the chat system prompt at routes precomputeReasoning) and 500s every chat once the autonomy/dream loop has logged meta-reflections. Guard those formatters AND don't rely on the scalar restore guards for array element fields. `cognitive-engine` concealment formatter is also chat-path: `coherence < 0.25` is TRUE when coherence is null, then `coherence.toFixed()` throws.
