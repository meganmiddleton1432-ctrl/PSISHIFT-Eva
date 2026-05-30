---
name: Chat credit charging + endpoint warm-up auto-retry
description: How /api/chat charges credits relative to the on-demand Together endpoint cold start, and how the client transparently retries the first message.
---

# Chat credit charge is DEFERRED, not upfront

The chat-credit debit happens only on the real-reply success path, not before
the LLM pass. The early block does a balance CHECK only (402 if insufficient)
and sets a `chatChargeable` flag; the actual debit is a single ATOMIC
conditional UPDATE (`SET credits = credits - cost WHERE userId=? AND credits >=
cost`, check `returning().length`) inside the non-warming persistence block.

**Why:** the on-demand Together endpoint cold-starts in ~2-3 min, longer than
the sync wait, so the first message returns a "warming" placeholder and the
client auto-resends. Charging upfront would (a) charge for the non-answer, (b)
double-charge across the resend, and (c) the old read-modify-write could race
two concurrent replies into a free message or negative balance. Deferring +
atomic conditional debit fixes all three: warming/timeout/error never charge,
only a delivered reply charges, exactly once.

**Accepted edge:** if a user who had a credit at send time fires concurrent
requests that drain their last credit during the multi-second pass, the 0-row
debit is logged and the reply is still returned. We deliberately do NOT return
402 post-generation — it would penalize a user who was entitled to the reply.

**How to apply:** any change to the chat credit flow must keep the debit on the
real-reply path only and keep it atomic. Never reintroduce an upfront deduction
(it forces a fragile refund-on-warming path).

# Warm-up auto-retry (client)

A "warming" reply carries `warming: true` from /api/chat. The client shows ONE
placeholder bubble, polls `GET /api/eva/warm-status` (cheap, non-blocking single
state read; `isEvaEndpointWarm()` returns false when configured-but-unresolved),
and resends the original message once ready, swapping the placeholder for the
real reply. A monotonic cycle token (`warmCycleIdRef`) guards every await so a
stale retry can't resend/apply the wrong turn; a fresh user send cancels the
cycle. The server skips ALL persistence/memory writes on warming responses.
