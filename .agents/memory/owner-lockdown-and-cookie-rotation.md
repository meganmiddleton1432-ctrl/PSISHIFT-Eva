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

**`OWNER_LOCKDOWN`** is a plain env var (not a secret), set in the **production** scope only so the deployed app is locked while **dev** stays open for the agent. The `ownerLockdown` middleware (in `server/replit_integrations/auth/replitAuth.ts`) is **deny-by-default with a public allowlist**: owners (session userId in `OWNER_ADMIN_IDS`) reach everything; non-owners reach only `/api/login` + `/api/logout` + `/api/register`, plus an explicit public-product allowlist (chat, credits, conlang/glyph/studio, saved-conlangs, files, tts/stt/voice, subscription/purchases/discounts/paypal, share, state, quantum-mind, and the exact paths auth/user + access/status + eva/warm-status + analytics/event). Everything else (all the powerful operator routes) returns 503.

**The session-check endpoints MUST be on the allowlist or login silently fails.** After a successful `/api/login` or `/api/register`, the client confirms the session by fetching `GET /api/auth/user` (and reads `GET /api/access/status` for admin/free-access). `fetchUser` treats any non-401 non-OK as a thrown error, so a lockdown **503** on `/api/auth/user` makes the app think login failed and it bounces back to a blank login form, even though the session cookie was set. Symptom reported as "can't sign up / sign in, page just refreshes to blank credentials." Both endpoints carry their own `isAuthenticated` guard (anonymous = 401, logged-in = own data only), so they are safe to allowlist. Lesson: when allowing a login POST through a deny-by-default gate, also allow whatever "who am I / my status" GETs the client calls right after, or auth appears broken. The allowlist matches an exact path OR a prefix + "/". It is **fail-closed but prefix-based**, so a NEW route placed under a public prefix becomes public automatically; operator routes must never live under a public prefix. Non-`/api` static assets always pass so the frontend renders. Changes only take effect after a **republish**.

**Why the allowlist exists:** the first cut allowlisted only login/logout, which blocked signup and ALL public use (the whole product went offline). The owner wanted the public to sign up and use the normal product (chat/credits/Glyph) while operator controls stayed owner-only, and chose the fail-closed option. Note: public Glyph/studio generation calls paid LLMs and the studio youtube-transcript/translate-url routes fetch external URLs, so the public surface carries inherent spend/SSRF exposure that lockdown does not remove.

**Never leave a source-visible session-secret fallback.** A guessable default lets anyone forge a cookie for any account. Fail closed in production (throw if missing); use a random per-boot secret in dev.
