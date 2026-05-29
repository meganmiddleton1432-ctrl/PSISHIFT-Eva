---
name: Build hazards on PSISHIFT-Eva
description: Commands that destroy local artifacts and must not be run for routine code/schema changes.
---

**Do not run `npm run build` for schema or routine code changes.** The build pipeline wipes / regenerates `models/eva-lora.gguf`, which is the local fine-tuned model Eva runs off in off-grid mode. Replacing it requires a re-download or re-quantize step that is slow and may not be possible without external access.

**Do not import `script/build.ts` either** (e.g. `tsx -e "import('./script/build.ts')"` to syntax-check it). The file calls `buildAll()` at module top level, so importing it RUNS the full destructive build (rm dist, vite build, strip `models/`). To validate that file, read it or use `npx tsc --noEmit` — never import/execute it. (Got lucky once: a piped `head` killed the run via SIGPIPE during the early vite step, before the late `models/` strip.)

**Why:** A previous session lost the local model this way and had to fall back to remote-only inference until it was restored.

**How to apply:**
- Schema migrations: `npm run db:push -- --force` only. Drizzle handles the diff in place.
- Code-only changes: rely on the `Start application` workflow auto-reloading via tsx in dev. No build step needed to verify compile — restart the workflow and check logs for TS errors.
- If a real production build is required (e.g. before a deploy), confirm with the user first and back up `models/eva-lora.gguf` outside the build output path.
