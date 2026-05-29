---
name: node-llama-cpp stdout-update transitive dep
description: Why the local brain crashes on deploy with "Cannot find package stdout-update" and the real fix (a resolution bug, not a missing dep).
---

# node-llama-cpp's `stdout-update` import fails ONLY on the deploy image

The deployed local brain crashes at model load with:
`Cannot find package '.../node_modules/stdout-update/index.js' imported from node-llama-cpp/dist/utils/withProgressLog.js`
→ status=error, model never downloaded (crash happens before any download starts).

**This is a module-RESOLUTION bug, not a missing package.** `stdout-update` is ESM-only:
it has NO root `index.js` and NO `main` field, and exposes its entry only through its
`exports` map (`./lib/index.js`). Dev (tsx ESM) honors the exports map and works. The
production image (`node dist/index.cjs`) falls back to the legacy root `index.js` for
that package instead of honoring exports, so the import fails.

**Earlier note was WRONG:** "pin stdout-update as a direct dependency" does NOT help and
never could. The package has been a direct dep since 05-28 and prod still failed. The
problem is the entry-file resolution, not the install closure.

**Fix:** drop a tiny root `node_modules/stdout-update/index.js` shim containing
`export { default } from "./lib/index.js";`. A *relative* re-export bypasses the exports
map, so it resolves identically in dev and prod. Implemented in two places:
- runtime, best-effort + idempotent, right before the first `import("node-llama-cpp")` in
  `ensureLocalModel` (self-heals on the VM if the image lacks it);
- build time in `script/build.ts` so the deploy image ships with the file (no dependency
  on a writable runtime filesystem).

**Why:** prod looks for `index.js`; give it an `index.js`. Targeting the observed error
directly is more robust than trying to trace/avoid which node-llama-cpp code path loads
`withProgressLog` (CLI commands + cloneLlamaCppRepo import it; the trigger is internal).

**How to apply:** if you bump node-llama-cpp or see any other "Cannot find package X
imported from node-llama-cpp" on deploy where X is an exports-only/ESM-only package, the
same root-`index.js` re-export shim pattern applies. The error surfaces on the Training
Progress panel ("Eva model" line, polling /api/off-grid/status).
