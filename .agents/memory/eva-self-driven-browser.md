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
fallback. UPDATE (2026-06-24, re-verified): `--single-process`/`--no-zygote` actually launch
fine in pipe mode (transient test: pipe launch ~1.4s, then navigate + screenshot + close all OK),
so they are re-enabled but ONLY in production (`NODE_ENV==='production'`) where the single VM is
memory-tight; dev keeps normal multi-process. `ensureBrowserWithTimeout()` is now a hard 45s cap
(20s per transport attempt) that tears down a half-open browser so a stuck launch can't freeze the
op chain; an additional per-action watchdog (120s) in `evaBrowse` records `lastError`, logs a failed
action, and closes the browser if any single op wedges, so the serialized op chain never deadlocks.

## Deployed browser "buttons do nothing / nothing displays" = starved VM, not a code bug
Owner report on the LIVE site: the `/eva-browser` buttons seem dead and no screenshot ever shows.
Root cause (confirmed via code-review debug + deploy logs): the single deployment VM is
resource-exhausted, NOT a launch/CSRF/auth bug. It force-loads the multi-GB local model AND runs
hot main-thread AI loops, so the event loop saturates (deploy logs showed `GET /api/state` taking
3.5-9.3s) and the box OOM-restarts (repeated "[Persistence] State loaded"). Chromium then can't get
the memory/CPU to launch, so `eva-browser/state` stays `{running:false,...,lastError:''}` forever and
the UI looked frozen because failures were never surfaced.
**Code mitigations (this session):** frugal Chromium flags + prod-only single-process (smaller
footprint so it can actually launch), faster launch caps + per-action watchdog (so a stuck op can't
wedge the queue), and surfacing `lastError` in the UI (red banner) + an "Opening..." spinner so a
failure no longer looks like a dead button.
**Durable rule / why:** code-only browser fixes here are palliative. The REAL fix is operational —
a bigger-RAM deployment and/or shedding background load (the local model + autonomy loops) off the
request path. And NOTHING takes effect until the owner REPUBLISHES (the live VM runs the bundled
`dist/index.cjs`, not the dev tree). Do NOT "fix" this by disabling the local model — that is Eva's
trained voice (hard rule).

## Stale executablePath in production (deployed browser "not found")
The deployed live browser failed with `Browser was not found at the configured executablePath
(/nix/store/<hash>...playwright-browsers...chrome-linux/chrome)`. Cause: `findChromium()` trusted
`REPLIT_PLAYWRIGHT_CHROMIUM_EXECUTABLE` blindly, but that nix-store path is captured at one build
and **goes stale across rebuilds/redeploys** (the deploy image has a different store hash). Dev did
not reproduce because the dev box's env-var path still existed.
**Fix/rule:** never trust a nix-store path without `fs.existsSync`. Discovery order is now: env var
*if it exists on disk* → `which chromium`/chrome variants → bounded single-level globs
(`/nix/store/*chromium*/bin/chromium`, `*playwright*/chrome-linux*/chrome`, `~/.cache/ms-playwright`).
`chromium` is a declared nix package in `.replit`, so `which chromium` resolves in dev AND the deploy.
Cache is re-validated each call and cleared on a failed `puppeteer.launch` so the next try re-discovers.
**Why:** any baked-in `/nix/store/...` absolute path is a time bomb across deploys; validate-then-discover.

## Dev-sandbox constraint
**Launching Chromium OOM-kills the 8GB no-swap dev box** (it even kills the bash tool). The
binary works standalone; this is a resource limit, not a code bug. Live rendering is expected
to work only in the deployed/production env (more memory), same proven pattern as the existing
`server/outreach/reddit-browser.ts`. Do NOT keep retrying live launches in dev; verify the
guards (which need no browser) and document the rest as prod-only.

**Why:** repeated dev launches thrash memory and take down the whole workspace; the safety
guards are the only part that must be (and can be) verified locally.

## Activating the self-driven loop (two gates, both were OFF)
For Eva to browse on her own (motivation-led `browse_web`) two independent gates must
BOTH be satisfied, or she silently does nothing and the live view never moves:
1. **Boot wiring** - the browser-capable agentic loop (`startPeriodicAutonomousLoop`
   -> `runAutonomousCycle` -> `runAgenticLoop`) only auto-starts in the PROD branch of
   the boot block in `server/routes.ts`. The dev branch disables ALL autonomy (no
   Chromium in the 8GB box). For a long time this start was commented out, so only a
   manual POST `/api/autonomy/start` could run it.
2. **Master flag** - `ENABLE_AUTONOMOUS_AGENT` in `server/feature-flags.ts`. Even a
   manual start no-ops when it is off, because `startPeriodicAutonomousLoop` /
   `runAgenticLoop` early-return. `ENABLE_OUTREACH` separately gates every
   posting/email function in `server/outreach.ts`.

The loop uses the BACKGROUND LLM (Grok/GPT), not the chat (Together) quota, and is
motivation-led: each cycle builds a drive snapshot and the prompt leads with what she
WANTS; a successful browse satisfies the drive.

**History/why:** both flags were force-disabled during an account-compromise incident
("so Eva cannot post anywhere or run unprompted loops"). Re-enabling is OWNER-GATED,
never an agent decision. On 2026-06-24 the owner explicitly chose "turn her fully loose
again" after confirming accounts were secured, so both flags went back to true and the
boot start was uncommented.

**Takeaway:** flag/boot changes only take effect in PRODUCTION after the owner
republishes; the dev box never auto-runs the loop or Chromium. If she "isn't moving,"
check BOTH gates (boot start present AND flag on) plus prod `/api/autonomy/status`
(`isRunning`, `totalLoops`).

## Auth
Routes `/api/eva-browser/{state,screenshot,act,close}` are gated `isAuthenticated` +
`ADMIN_USER_IDS` (same pattern as other admin routes). Path is under `/api` so production
`OWNER_LOCKDOWN` also covers it. Eva (autonomous agent) has no session, so she can only reach
the browser through her tool path, never these owner routes.
