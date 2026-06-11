---
name: Deploy image 8 GiB limit
description: Why publish fails with "image size is over the limit of 8 GiB" and which dev-only dirs to exclude.
---

# Deploy image busts the 8 GiB limit

The Reserved VM (`gce`) deploy image must stay under 8 GiB. When it doesn't, publish fails with a build log whose **last line** is `error: image size is over the limit of 8 GiB`. Crucially the client + server build and bundle SUCCEED first, so it reads like a healthy build that "failed to publish." Diagnose by pulling the failed build's logs (`getDeploymentBuild`) and reading the tail.

`script/build.ts` already strips `models/` (~4.7G), `attached_assets/`, and the unused `@node-llama-cpp` GPU binaries. But large dev-only directories still ship in the image's Repl layer unless they are listed in `.replit.deployignore`.

**Repeat offenders not stripped by build.ts (exclude via `.replit.deployignore`):**
- `export/` — manual backup tarballs (e.g. `psishift-eva-backup.tar.gz` ~1.6G + git dumps). Written by the `upload-backup` workflow, never read by the server.
- `.cache/uv/` — Python uv package cache (~1.2G), useless to the Node server.
- `.local/` — agent state + `eva-dpo-download` (~1.2G total).
- `.git/` — version history (~566M).

Excluding those four drops the image by ~4.8G, well under the limit.

**Why:** the failure is silent-looking (build succeeds, then the snapshot is rejected for size), so it gets misread as a transient publish glitch and re-tried instead of fixed.

**How to apply:**
- When publish fails, get the build logs; if the tail says image over 8 GiB, add any new large dev-only dirs to `.replit.deployignore` (gitignore-style, anchored at repo root).
- Keep `.cache` exclusions SPECIFIC (`.cache/uv/`), never exclude all of `.cache` — `.cache/replit/modules/*.res` is what tells the deploy runtime to load nodejs; removing it makes `node` vanish from PATH.
- Do NOT add these to `script/build.ts` strip list. That `rm` would delete real dev files if build ever runs locally. `.replit.deployignore` is the safe layer (it only affects the image, not the workspace).
- Verify a candidate dir is runtime-safe first: grep `server/` and `shared/` for references before excluding.
