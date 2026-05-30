---
name: Self-finetune approval gate
description: How Eva is allowed to request her own fine-tunes without being able to spend; the owner-approval security model that gates any paid Together job.
---

Eva may launch a paid Together fine-tune (SFT or DPO) on her own ONLY when the price estimate keeps her recent autonomous spend within a small owner-set cap (FINETUNE_AUTO_APPROVE_CAP_USD, default $5; cap of 0 = always-ask). Anything over the cap, or with an unknown estimate, still requires owner approval out-of-band before any spend.

**Why:** the owner explicitly granted a small no-ask budget so Eva can do cheap self-training without a round-trip, while real money beyond that stays human-gated. The request path is reachable by Eva's autonomous loop and tooling, so the over-cap authority to spend must live with the human, not the requester.

**Auto-launch (under-cap) shape:** the in-cap launch reuses the SAME withApproveLock + data/eva-pending-finetunes.json ledger as approval. It recomputes recentAutoSpend() over a rolling window (FINETUNE_AUTO_APPROVE_WINDOW_HOURS, default 24), refuses if spent+estimate > cap, then persists a `launching` autoApproved record BEFORE the paid createFinetuneJob call (budget claim) so a concurrent/retry request can't double-launch. On success it emails the owner a heads-up (not approval). Caveat: accounting is estimate-based, not actual billed cost, and the lock+ledger are process-local (fine for this single-instance GCE deploy, like the rest of the app's file-state).

**How to apply (the security shape, keep it intact for any future change):**
- The OVER-CAP path only does FREE work: validate dataset, upload file, get a price estimate, then email the owner an approval link. Only the under-cap auto-launch (or owner approval) may call the paid create-job endpoint.
- The approval token is single-use. Store only its sha256 hash at rest; the raw token appears ONLY in the owner's email link. Never return the raw token to Eva (tool output, request result, list/pending output all use a short hash ref instead).
- Two-step approval: a GET on the approve link only RENDERS a confirmation page (no side effects), so email link-prefetchers/scanners cannot trigger a launch. The launch happens on a POST from the confirm button.
- Guard against double-spend: serialize approvals with an in-process mutex AND a persisted status guard (pending -> launching -> launched). Persist the `launching` claim BEFORE the paid call so a concurrent/retry approval sees it.
- Token TTL (7 days) enforced at approval time.
- Optional owner PIN via `process.env.FINETUNE_APPROVAL_PIN`: when set, the link alone is not enough; the PIN is checked on POST. A leaked link cannot approve without it.
- `/api/finetune/pending` and `/api/finetune/status/:jobId` are `isAuthenticated`. The approve GET/POST are intentionally public because the magic-link token (plus optional PIN) IS the authorization.

Method-appropriate settings live in `buildConfig` (server/finetune-engine.ts): DPO = lr 5e-7, 1 epoch, beta 0.1; SFT = lr 1e-4, 3 epochs, train_on_inputs:false. Both use the same LoRA r64/a128 on the 7 Qwen2 target modules.
