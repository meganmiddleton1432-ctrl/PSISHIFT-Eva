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

**The psishift prod server (deploymentTarget=gce) is ALSO disk-starved (~2GB writable):** a 7B Q4 (4.7GB) download ENOSPCs at ~50%; only the 3B Q4 (~2GB) fits. This is why prod runs the "temporary small model" 3B via `[userenv.production]` EVA_LOCAL_MODEL_* overrides. The trade-off is fundamental, not a config bug — see below.

**Bumping the Reserved VM RAM tier did NOT add writable disk.** After raising the deploy machine RAM and republishing with FORCE_LOCAL_MODEL=1 + the default 7B base, prod still hit `ENOSPC` around ~3GB into the 4.36GB bucket stream, local brain stayed `ready=false`, and a chat that arrived while Together was mid-wake fell through to "couldn't reach my cloud brain" (no local to catch it). Lesson: the constraint is the deployment's writable DISK allotment, not RAM; raising RAM alone leaves the 7B unable to load. Need a deploy config with more storage, or a base small enough to fit the ~3GB free (no usable 7B quant fits).

**Eva's trained voice is 7B-ONLY and cannot run free on this server.** `models/eva-dpo-lora.gguf` has hidden=3584 / ffn=18944 = Qwen2.5-**7B** dims (3B is 2048/11008), so it ONLY attaches to a 7B base. On a 3B base node-llama-cpp throws "Failed to initialize LoRA adapter" and falls back to bare 3B (generic voice, not hers). So: trained voice needs the 7B base → needs ~5GB disk → needs a paid disk/VM bump, OR the paid Together dedicated DPO endpoint. Free options only give: bare 3B local + memoryStitch of her real past words. Do NOT keep flip-flopping the prod base env between 3B/7B hoping it loads — 7B physically will not fit until disk is enlarged.
