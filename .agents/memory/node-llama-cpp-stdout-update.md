---
name: node-llama-cpp stdout-update transitive dep
description: Why the local brain crashes on deploy with "Cannot find package stdout-update" and the fix.
---

# node-llama-cpp's stdout-update must be a DIRECT dependency

The deployed local brain crashed at load with:
`Cannot find package '.../node_modules/stdout-update/index.js' imported from node-llama-cpp/dist/utils/withProgressLog.js`
→ status=error, model never downloaded (crash happens before any download starts).

`stdout-update` is only a *transitive* dep of `node-llama-cpp`. It resolves fine in dev
(present in node_modules + lockfile), but the deploy builder's fresh production install
drops it, so node-llama-cpp's withProgressLog import fails the moment off-grid tries to
load the model.

**Fix:** pin `stdout-update` as a DIRECT dependency (same version node-llama-cpp wants).
Done via the package manager (installLanguagePackages nodejs), never by hand-editing
package.json.

**Why:** a direct top-level dependency is guaranteed to be in the prod install closure;
a transitive-only dep can be dropped by the deploy install.

**How to apply:** if you bump node-llama-cpp or see any other "Cannot find package X
imported from node-llama-cpp" on deploy, add X as a direct dependency too. The progress
UI already exists (Training Progress panel, left edge of home page, "Eva model" line
polling /api/off-grid/status) — when this dep is missing it shows the error there.
