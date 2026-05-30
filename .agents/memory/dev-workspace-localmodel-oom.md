---
name: Dev workspace OOM from local model
description: Why the dev workspace server keeps restarting, and how to stop the local model loading there without touching production
---

# Dev workspace OOM from the local Eva model

**Symptom:** the `Start application` dev server "keeps going down" / restarts on its own. Cause is memory: the workspace has ~8 GB RAM and **no swap**, and loading Eva's local model (Qwen2.5-3B + eva LoRA) into memory takes ~5 GB. With the quantum loops, autonomous agent, temporal heartbeat etc. also running, inference spikes tip it over and the process gets OOM-killed → restart loop.

**What triggers the local model in DEV vs PROD:**
- In **dev**, the trigger is the **off-grid DB flag** (`system_config` key `off_grid_mode`, jsonb boolean, read as `value === true`, **defaults ON when the row is absent**). `FORCE_LOCAL_MODEL` is NOT set in dev.
- In **prod**, `.replit` `[userenv.production]` sets `FORCE_LOCAL_MODEL = "1"`, which force-loads the local model **regardless** of off-grid. The local model filenames/URLs are also prod-only env.
- `[userenv.shared]` (TOGETHER_MODEL, EVA_LORA_FILENAME/SCALE) applies to both.

**Why this matters:** `ensureLocalModel()` skips downloading only when `togetherActive && !force && !offGrid`. So in dev, off-grid OFF = no local model = stable. In prod, force=true means off-grid has no effect on loading.

**How to turn the local brain OFF in dev (config only, no code edit, prod unaffected):**
1. `INSERT INTO system_config (key,value,updated_at) VALUES ('off_grid_mode','false'::jsonb,now()) ON CONFLICT (key) DO UPDATE SET value='false'::jsonb, updated_at=now();`
2. Restart the `Start application` workflow (the running process caches off-grid in memory and already has the model loaded; a fresh boot reads the flag and skips loading).
3. Verify: `GET /api/off-grid/status` shows `status: idle`, and the dev node process RSS drops from ~5 GB to a few hundred MB.

**Tradeoff the owner accepted:** with off-grid off in dev, Eva's local voice and local self-train generation don't run in the workspace; chat falls back to cloud (and the Together DPO endpoint is usually asleep). Flip `off_grid_mode` back to `true` + restart when local testing is needed.
