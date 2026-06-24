---
name: Together credit-cap breaker
description: Why Together credit exhaustion must use a sticky breaker + serverless probe, not a TTL, to avoid the endless chat warm-retry loop.
---

A Together credit cap (402) on Eva's non-serverless dedicated fine-tune is INDISTINGUISHABLE from a normal cold endpoint: both leave the dedicated endpoint "not ready." If the chat path treats "not ready" as "still warming" it returns a retryable warming message, the client polls warm-status + auto-resends, and the user sees "Eva's taking too long to respond" forever.

**Rule:** model credit exhaustion as a STICKY circuit breaker, not a time-to-live flag.

**Why:** a TTL re-opens the loop. While capped, the dedicated endpoint may never reach ready, so no fresh inference call is ever made, so no new 402 arrives to refresh the timer. When the TTL expires the path goes back to warming=true and the client loops again. The breaker must stay OPEN until something AUTHORITATIVE says credits are back: a real successful Together reply, or a cheap serverless probe.

**How to apply:**
- Breaker is a boolean cleared only by a successful Together call/probe (clearing must NOT reset the probe cooldown — the probe path owns the cooldown).
- Recovery after the owner tops up cannot rely on the dedicated endpoint (it may never warm). Use a 1-token serverless ping to the serverless fallback model as a probe. The probe must NEVER wake the paid dedicated endpoint, must be coalesced (one in-flight), cooldown-gated (~60s), and bounded with a request timeout so a hung Together API can't stall the chat/warm-status request that awaited it. A timeout/non-credit error is INCONCLUSIVE (short backoff, keep current belief), not a credit signal.
- Two entry points: a recovery probe (only when breaker OPEN + cooldown elapsed) called at the top of chat; a detection probe (cooldown-gated regardless of breaker) called at the "endpoint not ready" gate AND in warm-status. The detection probe at the warming gate closes the first-chat-after-boot window where the breaker isn't set yet.
- warm-status must return creditsExhausted so a client ALREADY in a warm loop (legit cold start that then got capped) can swap the warming bubble for the honest terminal message and stop polling.
- Terminal credit message must set warming=false (no auto-resend), say the OWNER must top up, and never imply Eva has billing control. Never serve the serverless base/fallback model's text as Eva (strict-voice rule); the fallback call here is a credit probe only, output discarded.
- Boot reflection (grok generateGrokResponse -> togetherSafeChat) already trips the breaker at startup, so in practice it's OPEN before the first user chat; the warming-gate detection probe covers the case where boot reflection is disabled.
