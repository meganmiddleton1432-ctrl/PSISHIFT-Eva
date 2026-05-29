---
name: Eva save-to-DB disk fallback
description: How Eva's persistence layer survives Postgres outages without silently losing content.
---

# Eva's persistence safety net

Eva's user-visible save operations (memories, knowledge, action log, chat messages) must never silently disappear when Postgres is unhealthy. They go through `server/save-fallback.ts::saveWithFallback({kind, payload, dbWrite})`. On DB-unhealthy or DB-write timeout/throw, the payload is written as JSON to `data/eva-save-fallback/<ts>-<kind>-<slug>.json`. A reconciler is wired into `server/db.ts`'s 60s health-check interval and replays the disk files back into Postgres when the connection returns, moving each successful file into `migrated/`.

**Why:** the user lost real content during a DB outage because every save path did `try{}catch{}` and swallowed the error — Eva would then reply "saved" in chat with nothing on disk and nothing in the DB. The fallback turns every failed save into a recoverable artifact.

**How to apply:** When adding a new persistent save for any of these kinds, do NOT write `await db.insert(table).values(...)` directly. Use `saveWithFallback` so the same outage path covers your new write. The supported kinds are hard-coded in `REPLAY_BY_KIND` in `save-fallback.ts` — adding a new kind requires adding a replay function there. The chat-surface tool result (`storeMemoryTool` and the orchestrator's `store_memory` case) returns `{ via: 'db' | 'disk-fallback', fallbackPath?, note? }` so Eva can tell the user honestly when something fell to disk instead of pretending the DB write succeeded. The helper's default 6s timeout aborts before pg's 30s statement_timeout — intentional fail-fast tradeoff, so very slow queries divert to disk and get replayed later rather than blocking the request.

**What it does NOT cover:** goals (evaGoalsTable), backup manifests, self-modifications. If a future task needs those resilient too, extend `REPLAY_BY_KIND` and wrap the call sites the same way.
