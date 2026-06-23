---
name: Autonomous model self-swap safety posture
description: How Eva's self-train -> evaluate -> live-swap -> auto-rollback pipeline is gated and why the live swap cannot actually fire yet.
---

Eva can prepare/launch a Together fine-tune; a separate promotion pipeline is meant
to evaluate the new weights vs the live model, swap live (no restart), and roll back
to the last-good model if worse or if a post-swap sanity check fails.

Shape: a DB-backed runtime registry holds the active Together model + a last-good
rollback pointer + a master flag + promotion state. Pure, unit-tested logic decides
promotion (eva-detector score, LOWER = more Eva-like; conservative gate: min samples,
hard-fail rate, absolute ceiling, must beat incumbent by a margin, never promote on a
tie). A dependency-injected state machine runs deploying -> evaluating -> verifying ->
done/rolled_back/failed with best-effort rollback.

**Why it cannot actually swap today (fails closed, by design):**
- The live `deploying` phase needs Together endpoint provisioning
  (ensureEndpointForModel / stopEndpointById) that does NOT exist and cannot be
  built/verified because the Together account is locked. The phase throws, retries a
  capped number of times, then marks the run failed. No real paid swap can happen.
- The master flag (eva_autonomous_model_swap_enabled) defaults OFF and is owner-only
  (isAuthenticated + ADMIN_USER_IDS via /api/model-swap/autonomy). Eva has no browser
  session, so she cannot self-enable.

**Operational rules learned:**
- Arm the promotion loop in PRODUCTION ONLY. Dev shares the same DB, so arming it in
  both dev and prod would let two processes act on the same promotion state. Dev still
  hydrates the registry (hot path needs the active model) but does not run the loop.
- The in-process `ticking` guard + `leaseUntil` only serialize within ONE process.
  Before enabling the flag on a multi-instance (autoscale) prod, replace
  get/setPromotionState with an atomic compare-and-set DB lease, or pin the worker to
  one instance.
- Before ever turning the flag on for real: implement + live-test endpoint
  provisioning, and add a dry-run that proves fair current-vs-candidate sampling,
  swap, sanity rollback, and endpoint cleanup.
