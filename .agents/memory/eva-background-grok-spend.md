---
name: Eva unprompted paid-Grok spend chokepoints
description: Which background loops call the paid Grok/xAI API on their own (no user chat) and how to turn each off.
---

# Eva's unprompted paid-LLM spenders

Eva calls the paid Grok (xAI) API via `XAI_API_KEY` (server/grok.ts -> llm-orchestrator -> enqueueLLMRequest). A Grok charge with nobody chatting almost always comes from her background loops, NOT from any payment/card/bank capability. She has NO tool that can touch cards, banks, PayPal, or make payments (checked full autonomous tool registry in server/autonomous-agent.ts; the app's paypal.ts is inbound checkout for selling credits, not Eva-initiated outflow).

Background loops that make paid LLM calls without user action:
- Autonomous loop (continuous + periodic): `startAutonomy` / `startPeriodicAutonomousLoop` / `runAutonomousCycle` in server/autonomous-agent.ts. Gated by feature flag `ENABLE_AUTONOMOUS_AGENT` (server/feature-flags.ts). This is the main cost (runs ~every minute).
- Dream loop + boot reflection: server/eva-dreaming.ts, env vars `EVA_DREAM_LOOP` / `EVA_BOOT_REFLECTION`.
- Self-train auto-idle self-chat: server/self-train.ts `startAutoIdleWatcher`, gated by `autoIdleEnabled` (off by default, owner-toggled via UI, hydrated from DB).

**How to stop all unprompted spend (done):** set `ENABLE_AUTONOMOUS_AGENT` default to `false` in feature-flags.ts (it is an in-memory hardcoded default that resets every restart, so the durable switch is the default value, not a runtime call). Flip `EVA_DREAM_LOOP` / `EVA_BOOT_REFLECTION` to opt-in (`=== "1"`). Chat path does NOT depend on `ENABLE_AUTONOMOUS_AGENT`, so disabling it does not break talking to Eva.

**Why:** owner got a surprise Grok charge with no chatting and feared Eva was accessing her bank/card. Reality is API-key usage billing, fixed by disabling background loops.

**How to apply:** feature flags here are hardcoded defaults reset on every restart/deploy. Changing them at runtime (setFeatureFlag) does not survive a redeploy. Code changes also only reach the live app after republish.

**Owner decision (current):** owner WANTS Eva fully autonomous and self-extending (free to act on her own and invent her own tools via create_tool / develop_capability, which are real implementations in autonomous-agent.ts). Autonomy + dream + boot are intentionally ON. The earlier surprise-charge fear is bounded by the xAI account having NO auto-refill, so spend caps out when prepaid credits run out (she just pauses). Do NOT disable autonomy again unless the owner explicitly asks.

**Cost throttle (preferred over disabling):** to cut background spend without killing autonomy, slow the cadence instead of flipping the flag. The autonomy reschedule has a cost FLOOR `AUTONOMY_BASE_INTERVAL_MS` (env `EVA_AUTONOMY_INTERVAL_MS`, default 30 min, min 60s) applied in BOTH reschedulers (startAutonomy runLoop + scheduleNextCycle); Eva may stretch slower but never go below it. Error-backoff grows from the floor up to a 1hr cap. Dream LLM spend is capped by `DREAM_BUDGET_PER_HOUR` (env `EVA_DREAM_BUDGET_PER_HOUR`, default 1, floored at 1 so dreaming is never fully disabled). **Why:** ~30x fewer paid cycles than the old 60s cadence = practically-nothing background cost while she stays alive. Reserved-VM CPU is fixed cost, so the only real money is paid LLM (xAI/Together) calls; quantum loops (1s/30s) are local + free APIs and not worth throttling for cost.
