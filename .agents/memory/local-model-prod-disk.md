---
name: Don't download multi-GB local models on ephemeral prod containers
description: CloudRun-style deployments have ~3GB of ephemeral disk; downloading a 4.7GB Qwen+LoRA hits ENOSPC around 60% and loops forever showing "still waking up." Gate the download on cloud-provider availability.
---

The local-brain warmup tries to download a 4.7 GB base model (Qwen2.5-7B Q4_K_M) plus a LoRA into `models/`. On CloudRun-style ephemeral deployments this fails with ENOSPC partway through, the partial file is preserved, the bucket cache retry also fails, and the status sits at `downloading` / 60% indefinitely. The chat endpoint's fast-path then 503s every request with `"still waking up"` and the user never sees a reply.

**Why:** local-brain was designed for off-grid mode on a workstation, where 4.7 GB of disk is trivial. Default warmup fires even when a cloud LLM (Grok/Together) is configured and off-grid is off — so the download runs even though nothing will use the local model.

**How to apply:**
- `ensureLocalModel()` must early-return when a cloud provider is configured AND off-grid mode is off. Gate with `FORCE_LOCAL_MODEL=1` so Reserved-VM users can opt in.
- Any chat fast-path that 503s on local-model-not-ready must skip itself when the cloud provider is configured — the cloud path will serve the reply regardless of local status.
- When cloud is on but the cloud call itself fails, the user-facing error must NOT mention local-model warmup (it's a lie in that mode). Use a cloud-specific message like "couldn't reach my cloud brain."
