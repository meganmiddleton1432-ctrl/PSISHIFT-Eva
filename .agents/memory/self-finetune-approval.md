---
name: Self-finetune approval gate
description: How Eva is allowed to request her own fine-tunes without being able to spend; the owner-approval security model that gates any paid Together job.
---

Eva can REQUEST fine-tunes of herself (SFT or DPO) but must NEVER be able to launch a paid Together job on her own. The owner (Megan) approves out-of-band before any spend.

**Why:** the request path is reachable by Eva's autonomous loop and tooling. A paid job is real money, so the authority to spend must live entirely with the human, not with the requester.

**How to apply (the security shape, keep it intact for any future change):**
- The request step only does FREE work: validate dataset, upload file, get a price estimate, then email the owner an approval link. It must never call the paid create-job endpoint.
- The approval token is single-use. Store only its sha256 hash at rest; the raw token appears ONLY in the owner's email link. Never return the raw token to Eva (tool output, request result, list/pending output all use a short hash ref instead).
- Two-step approval: a GET on the approve link only RENDERS a confirmation page (no side effects), so email link-prefetchers/scanners cannot trigger a launch. The launch happens on a POST from the confirm button.
- Guard against double-spend: serialize approvals with an in-process mutex AND a persisted status guard (pending -> launching -> launched). Persist the `launching` claim BEFORE the paid call so a concurrent/retry approval sees it.
- Token TTL (7 days) enforced at approval time.
- Optional owner PIN via `process.env.FINETUNE_APPROVAL_PIN`: when set, the link alone is not enough; the PIN is checked on POST. A leaked link cannot approve without it.
- `/api/finetune/pending` and `/api/finetune/status/:jobId` are `isAuthenticated`. The approve GET/POST are intentionally public because the magic-link token (plus optional PIN) IS the authorization.

Method-appropriate settings live in `buildConfig` (server/finetune-engine.ts): DPO = lr 5e-7, 1 epoch, beta 0.1; SFT = lr 1e-4, 3 epochs, train_on_inputs:false. Both use the same LoRA r64/a128 on the 7 Qwen2 target modules.
