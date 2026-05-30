---
name: CSRF guard is mounted per path-prefix
description: The same-origin CSRF guard is mounted on specific path prefixes; any state-changing route outside them silently bypasses it.
---

The server-side CSRF defense is a same-origin check (Origin/Referer host must
equal Host on unsafe methods), mounted in `server/index.ts` via
`app.use("<prefix>", csrfGuard)`. It is mounted on `/api` and `/paypal`.

**Why:** Because it is mounted by prefix (not globally), any state-changing
route registered outside a guarded prefix is silently unprotected. This already
bit the PayPal payment routes, which live at `/paypal/*`, not `/api/*`.

**How to apply:** When adding a new POST/PUT/PATCH/DELETE route, make sure it
sits under a guarded prefix, or mount `csrfGuard` on its prefix too. The session
cookie is intentionally `SameSite=None` (for iframe/Glyph embeds), so the cookie
alone is not a CSRF defense; the same-origin guard is.
