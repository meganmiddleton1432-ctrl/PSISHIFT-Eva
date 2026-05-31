---
name: Behavior Monitor + env stamping
description: How dev vs deployed behaviors are distinguished and surfaced to the owner.
---

Dev and deployed share ONE `DATABASE_URL` (server/db.ts), so DB-logged behaviors
(eva_actions, eva_self_modifications, eva_goals) are already centralized in one place.
The only thing needed to tell dev from deployed apart is an `environment` stamp.

**Rule:** new behavior rows get an `environment` ('dev'|'deployed') stamp from
`serverEnv()` (server/env-label.ts, derived from `NODE_ENV==='production'`). Action/goal
writes are stamped centrally in `saveWithFallback`; direct self-mod inserts must be
stamped at each call site (they bypass save-fallback). Older rows have NULL = "before tracking".

**Why:** the owner wanted to see Eva's self-initiated behavior across both servers and
which one produced it, without standing up a second database or log shipper.

**How to apply:** any NEW table/insert that should be attributable to a server needs the
same stamp. Refusals are NOT in the DB; they live per-server on disk at
data/eva-refusal-log.json, so they cannot be merged across servers via the DB.

Owner-only read endpoints (`/api/eva/unprogrammed`, `/api/eva/review-queue`) gate with
`isAuthenticated` + `ADMIN_USER_IDS` (same pattern as kill-switch), not plain auth, because
they expose internal/operator data. Pending finetune/kill-switch items must only expose
`tokenHash.slice(0,8)` refs, never the raw token.
