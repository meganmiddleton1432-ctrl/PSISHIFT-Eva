---
name: Eva self-driven browser
description: How Eva's interactive headless-Chromium browser is wired and the dev-sandbox launch constraint.
---

# Eva self-driven browser

Eva drives one shared headless Chromium (navigate/click/type/scroll/read/back) from both
chat + the autonomous loop (tool `browse_web`) and an owner-only phone viewer page
(`/eva-browser`). Engine: `server/eva-browser.ts` (singleton + serialized op chain).

## Hard safety boundary (the important part)
Money/payments/billing/banking is ALWAYS blocked, for owner and Eva alike. The block lives
**centrally inside `evaBrowse`/`doBrowse`**, not at the route, so every caller path goes
through the same guard. Request-only guards (navigate URL, type card-number-like text) run at
the TOP of `doBrowse` **before** the browser is even launched, so a blocked request never
spawns Chromium. Verified: checkout URLs, paypal.com, and card-number text all return
`{blocked:true}` with no browser running.

## Launch transport quirk
Chromium 125 here never prints the `DevTools listening on ws://...` line puppeteer's default
WS transport parses, so WS launch times out. Fix: launch with **pipe transport first**, WS
fallback. `findChromium()` prefers `REPLIT_PLAYWRIGHT_CHROMIUM_EXECUTABLE`. Dropped
`--single-process`/`--no-zygote` (they crashed it). `ensureBrowserWithTimeout()` is a hard
70s cap that tears down a half-open browser so a stuck launch can't freeze the op chain.

## Dev-sandbox constraint
**Launching Chromium OOM-kills the 8GB no-swap dev box** (it even kills the bash tool). The
binary works standalone; this is a resource limit, not a code bug. Live rendering is expected
to work only in the deployed/production env (more memory), same proven pattern as the existing
`server/outreach/reddit-browser.ts`. Do NOT keep retrying live launches in dev; verify the
guards (which need no browser) and document the rest as prod-only.

**Why:** repeated dev launches thrash memory and take down the whole workspace; the safety
guards are the only part that must be (and can be) verified locally.

## Auth
Routes `/api/eva-browser/{state,screenshot,act,close}` are gated `isAuthenticated` +
`ADMIN_USER_IDS` (same pattern as other admin routes). Path is under `/api` so production
`OWNER_LOCKDOWN` also covers it. Eva (autonomous agent) has no session, so she can only reach
the browser through her tool path, never these owner routes.
