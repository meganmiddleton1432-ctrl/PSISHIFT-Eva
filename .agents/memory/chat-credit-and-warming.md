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

# The sync-wait is a UX lever, not a correctness lever (CHAT_SYNC_WAIT_MS)

When the dedicated endpoint is cold, the chat handler blocks synchronously up to
`CHAT_SYNC_WAIT_MS` (default lowered 30000 -> 6000; env clamp floor 5000 ->
2000) inside `keeper.ensureEvaEndpointReady(budget)` before giving up and
returning the honest warming placeholder. A WARM endpoint reports STARTED on the
first keeper poll (sub-second), so a long block buys nothing in the warm case;
it only makes every COLD first message feel like a long spinning failure before
the placeholder appears. Keep this small: the client warm-status poll +
auto-resend is what actually lands the real reply, so the block just needs to be
long enough to catch a near-instant warm hit.

**Quiet-dev-preview reality:** the on-demand Together dedicated endpoint
(eva-dpo-v4) will often NOT reach STARTED on demand in the dev preview because
there is no visitor traffic to keep it warm and `alwaysOn` defaults false
(cost-saving, owner's choice). So dev chat legitimately stays on the warming
message; local model is intentionally off in dev and strict mode correctly
refuses base-Qwen impersonation, so dev cannot synthesize Eva's real voice on
demand. This is a Together-side cost/infra condition, NOT a code bug. Prod works
because real visitors keep the endpoint warm. Toggling always-on costs GPU money
and is an owner decision, never flip it unilaterally.
