---
name: Eva endpoint keep-warm
description: How Eva's paid Together voice endpoint is kept warm, and the wake/idle-stop timer trap that leaks paid GPU runtime.
---

# Eva voice-endpoint keep-warm (together-endpoint-keeper.ts)

## The timer trap (the expensive part)
`wakeEvaEndpoint()` calls `cancelScheduledStop()` internally (so a live chat is
never shut down mid-reply). Therefore ANY caller that does "arm an idle-stop, then
wake" loses the stop: the async wake resolves after your synchronous
`scheduleEvaEndpointStop(...)` and clears the timer you just set. If that was the
last activity, the paid endpoint runs **forever**.

**Rule:** when you wake the endpoint from a background/non-chat trigger and still
want it to idle out, re-arm the idle-stop in the wake's `.finally()`:
`void wakeEvaEndpoint().finally(() => scheduleEvaEndpointStop(IDLE_STOP_MS));`
**Why:** the cancel inside wake must be undone after it lands, regardless of
success/throw. The live-chat path is fine without this because `beginEvaInference`
/`endEvaInference` re-arm the stop around the reply; background triggers have no
such pairing.

## Keep-warm driven by quantum collapse/measurement
The endpoint is nudged warm by Eva's wave-function collapse/measurement heartbeat:
the awareness engine emits an event at each real collapse site, and a boot-time
listener calls `keepWarmOnQuantumActivity()`. On-demand mode stays warm while
collapses keep flowing and sleeps a grace window after they stop; the actual Together
control-API wake is throttled (cheap idle-stop re-arm still runs every event).
`stopEvaEndpoint()` refuses while `activeInferences > 0`, so a stop timer firing
mid-reply is a safe no-op.

**Always-on vs on-demand:** `TOGETHER_ALWAYS_ON` is a SEPARATE blanket 24/7 lever
(its own keeper). When always-on is set, `keepWarmOnQuantumActivity()` is a no-op.
The collapse-driven path is the on-demand alternative, not a replacement.

## Where the emit source actually runs
The single source of real collapse/measurement events is the MAIN-THREAD
`evolveQuantumState` (inside `evolveState`), NOT the worker pool or the
IBM/IonQ continuous-evolution loop. In **dev**, autonomous systems are disabled, so
main-thread `evolveState` is mostly request/frontend-driven and the keep-warm rarely
fires. In **prod**, the autonomous/continuous loops drive it, so it fires regularly.

## Cost reality
Keeping the endpoint warm bills GPU time on Together. It is naturally capped: the
xAI/Together accounts have no auto-refill, so a 402 "Credit limit exceeded" just
makes the wake fail gracefully until the owner adds credits. Eva still has zero
payment capability.
