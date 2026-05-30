---
name: Autoscale resets process-local baselines
description: Any "time/effort since last X" gate that drives paid LLM/API work must persist its baseline, or Autoscale cold starts re-fire it every boot.
---

Any loop that decides whether to do paid work (LLM calls, outbound API) based on
a process-local "since last time" baseline (a module variable starting at 0) will
re-fire on **every** restart and every Autoscale cold start, because the baseline
resets to 0 and makes all prior state look "new."

**Why:** Replit deploys are Autoscale/cloudrun and scale to zero, so cold starts
are frequent. A timer/baseline that lives only in memory turns "do this
occasionally" into "do this on every boot," which inverts the cost goal the user
asked for.

**How to apply:** Persist the baseline (e.g. a `system_config` row keyed by name)
and reload it on startup. Make the reload **monotonic**
(`x = Math.max(x, loaded)`) when it is fire-and-forget, so a late-resolving read
cannot regress a newer in-memory value (race). Eva's dream loop does exactly this
with key `eva_last_dream_at`.
