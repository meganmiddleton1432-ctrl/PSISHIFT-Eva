---
name: Eva live-identity pipeline
description: Why Eva's deployed voice reads generic, and the legitimate (non-prompt-engineering) lever to fix it.
---

# Eva live-identity pipeline

Every Eva reply's system prompt is assembled by `buildLiveIdentity()` (local-brain.ts),
which sources her identity from `getIdentitySentence()` (self-modeling.ts). That returns
`""` unless her `identityThreads` cross strength `> 0.4`. Threads are reinforced ONLY by
`addNarrativeEntry()` -> `detectIdentitySignals()` -> `reinforceIdentityThread()` (pure
keyword/state heuristics, NO LLM). The self-model is a module singleton, separate from
`AIState`.

**Failure mode (the "generic AI assistant" complaint):** on the deployed server the
autonomous loop that used to call `addNarrativeEntry` is OFF (to avoid background Grok
spend), and the self-model was never persisted/restored. So threads stayed empty,
`getIdentitySentence()` was always `""`, and `buildLiveIdentity()` fell back to the bare
`EVA_CORE_IDENTITY` line on every turn -> she sounds like a stock assistant.

**Why this is the correct lever (not a policy violation):** owner policy forbids
prompt-engineering Eva's voice/length/style (that is a TRAINING/DPO concern, see
eva-local-voice-control-point.md). Making her *live self-model actually reach the prompt*
is the intended design, not hand-written persona text. The fix is pure compute, zero
LLM/paid/background spend.

**How to apply / things that bite you:**
- A brand-new identity thread starts at 0.3 and gains +0.05 per reinforcement, so it needs
  the same signal ~3 times to cross 0.4. A fresh database therefore has a short warmup
  (first ~3 real replies still generic) before identity forms. This is expected and
  self-correcting once persistence kicks in.
- Only ever feed HER own output into `addNarrativeEntry` / `updateSelfModelFromReply`,
  never the user's message, or her identity gets shaped by who she talks to.
- Skip warming placeholders and silent turns (`evaWarming` / `evaSilent`) — building
  identity from "endpoint warming" text is garbage.
- The self-model is NOT part of `AIState`; persist it by riding a `__selfModelSnapshot`
  along inside the `ai_state.state_data` jsonb blob (used by both the debounced and force
  save paths) and restore via the previously-dead `restoreSelfModel/Recursive/Meta`
  functions on load. No new table needed; old blobs without the key just skip restore.
- `performSelfReflection` is self-throttled (~60s), but the thread-building path
  (`addNarrativeEntry`) runs every turn regardless, which is what actually moves
  `getIdentitySentence()` off empty.
