---
name: Owner lockdown and stolen-cookie rotation
description: How to lock the app to the owner during an account-compromise scare, and the hard limits on what the agent can do about stolen cookies.
---

# Owner lockdown + stolen-cookie response

**A stolen session cookie carries the victim's real account id**, so any "allow only owner id" check still lets the thief in. The ONLY thing that invalidates an already-stolen cookie is **rotating `SESSION_SECRET`** (every existing signed cookie fails verification, forcing fresh login). Account-id gating is defense-in-depth against *other* accounts and the public, not against the thief.

**Agent hard limits (must be done by the owner):**
- The agent **cannot set/rotate `SESSION_SECRET`** (it is a secret; `setEnvVars` refuses secrets; only the owner via the Secrets tab or `requestEnvVar`).
- The agent **cannot write the production DB** (executeSql production is a read-only replica), so it cannot `DELETE FROM sessions` in prod.
- Code/secret/env changes only reach production **after a republish**.

**Path-prefix gates must normalize the path.** Express routing is case-insensitive and tolerates a trailing slash, so a naive `req.path.startsWith("/api")` is bypassed by `/API/...` (and `/api/x/` misses an exact allowlist). Lowercase the path and strip a trailing slash before prefix/allowlist checks. This bit the first cut of `ownerLockdown`.

**`OWNER_LOCKDOWN`** is a plain env var (not a secret), so it can be set per-environment. Set it in the **production** scope to lock the deployed app while leaving **dev** open for the agent to keep working. `ownerLockdown` middleware (in `server/replit_integrations/auth/replitAuth.ts`) returns 503 to any `/api` request whose `session.userId` is not in `OWNER_ADMIN_IDS`, while allowlisting `/api/login` + `/api/logout` and letting non-`/api` static assets through so the login page still renders. Lockdown takes the public surface (Glyph/explore/conlang rooms) offline until `OWNER_LOCKDOWN` is unset/false and the app is republished.

**Never leave a source-visible session-secret fallback.** A guessable default lets anyone forge a cookie for any account. Fail closed in production (throw if missing); use a random per-boot secret in dev.
