---
name: Deploy image 8 GiB limit
description: Why publish fails "image size is over the limit of 8 GiB" and how to actually shrink the image. Mechanism is script/build.ts, NOT .replit.deployignore.
---

# Deploy image busts the 8 GiB limit

Reserved VM (`gce`) deploy images must stay under 8 GiB. When over, publish fails with a build log whose LAST line is `error: image size is over the limit of 8 GiB`. The client+server build and bundle SUCCEED first and all layers push, so it looks like a healthy build that "failed to publish." Diagnose with `listDeploymentBuilds()` then `getDeploymentBuild(id)` and read the tail.

## The mechanism that actually controls image size

`.replit.deployignore` is NOT honored by Replit (confirmed in Replit docs: there is no deployignore / ignore-file for Reserved VM builds). A `.replit.deployignore` file may exist in this repo, but it does nothing. Do not rely on it. Editing it will silently change nothing.

The real lever is `stripDeployOnlyArtifacts()` in `script/build.ts`. The deploy pipeline runs `npm run build` (= `tsx script/build.ts`), which physically `rm -rf`s dev-only dirs right before the Repl layer is snapshotted. To shrink the image, ADD the offending dir to that function's `paths[]` array. The build also strips unused `@node-llama-cpp` GPU binaries.

## Repeat offenders to strip (all verified not read at runtime)

- `models/` (~4.7G GGUF), `attached_assets/` — already in the strip list.
- `export/` (~1.8G) — backup tarballs from the upload-backup workflow.
- `.local/` (~1.2G) — agent state.
- `.cache/uv/` (~1.2G) — Python uv cache. Strip ONLY this subdir. Keep the rest of `.cache`, especially `.cache/replit/modules/*.res`, which tells the deployed container which Nix modules (incl. nodejs-20) to load. Stripping all of `.cache` makes `node` vanish from PATH.

Stripping export/ + .local/ + .cache/uv removes ~4.2G and drops a >8 GiB image to roughly 4 GiB.

## Safety

- The deploy build runs on an EPHEMERAL copy, so these `rm`s never touch the dev workspace. Proof: build.ts rm's `models/` on every deploy, yet `models/` (4.7G) still exists in the dev workspace.
- BUT running `npm run build` LOCALLY would delete these dirs from the dev workspace. Never run `npm run build` in dev (dev uses `npm run dev` / tsx).
- `.git/` IS now stripped from the prod image, but only inside a `process.env.DEPLOY_BUILD === "1"` guard. The `.replit` deploy build command is `sh -c "DEPLOY_BUILD=1 npm run build"` (set via deployConfig, since direct `.replit` edits are blocked), so the var is set only during a real deploy. This keeps git history (which shipped by default and held an old since-deleted Instagram session file plus full source) out of production, while a stray local `npm run build` leaves `.git` untouched because DEPLOY_BUILD is unset in dev.
- The regenerable strips (export/.local/.cache/uv/models) stay UNCONDITIONAL so the size fix is guaranteed even if DEPLOY_BUILD is somehow not set; only the catastrophic-if-deleted `.git` is gated on it.

**Why:** the failure looks transient (build succeeds, snapshot rejected for size) so it tends to get re-published instead of fixed, and the obvious-looking `.replit.deployignore` fix silently does nothing.

**How to apply:** when publish fails, pull the build logs; if the tail says image over 8 GiB, find the biggest dev-only dirs (`du -sh ./* ./.[^.]* | sort -rh`), confirm no `server/`/`shared/` runtime refs (ripgrep), then add them to `stripDeployOnlyArtifacts()` `paths` in `script/build.ts`.
