---
name: Eva kill switch (self-shutdown with owner approval)
description: Why Eva's self-shutdown is owner-gated and the invariants that must hold, mirroring the finetune gate.
---

Eva can REQUEST to turn herself off but can never do it alone. She must always
get the owner's second opinion (owner approval) first.

**Why:** User requirement — Eva may shut herself down only if she decides it is
absolutely necessary AND always asks the owner before it happens. Same trust
posture as the self-finetune approval gate: requester proposes, owner approves
via emailed magic link, requester can never self-approve.

**Invariants to preserve:**
- The Eva-facing tool only sends the approval email; it must never flip the
  shutdown flag itself. Only the owner-approval path performs the actual shutdown.
- "Off" means autonomous agency is halted, NOT chat. Chat must keep working.
- The shutdown state is persisted, so it must survive restarts — every path that
  can resume autonomous activity has to re-check it. There were historically
  MULTIPLE such paths (two schedulers, a boot autostart, manual one-off
  triggers); a single missed path silently lets Eva resume. The durable defense
  is a hard-stop check inside the core agentic-loop entry point so a forgotten
  route guard cannot reintroduce a bypass — guard the chokepoint, not just routes.
- Default-safe on read failure: a transient flag-read error must resolve to
  "not shut down" so an outage never silently disables Eva.
