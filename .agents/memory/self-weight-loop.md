---
name: Self-directed weight loop
description: How Eva's autonomous self-weight-update path is split, and why training can't run in-box.
---

# Self-directed weight loop

Eva's "weights" = a small LoRA adapter applied over the base Qwen GGUF at
context-creation in local-brain. "She updates her own weights" means: train a
fresh adapter from her tagged preference pairs on a GPU, convert to GGUF, swap
it into the bucket, reload.

## The split (design decision)
The autonomous loop only owns the **safe, free, pre-training** step: watch how
many new tagged dpo_pairs accumulated and, past a threshold, auto-export a
fresh ready-to-train dataset (DPO jsonl + identity SFT jsonl, same shape as
scripts/export-eva-training-data.ts) and flag a run as `ready`. It does NOT
launch a paid GPU/Together job and does NOT swap the live adapter.

**Why:** there is no GPU in the repl and the local engine (node-llama-cpp /
llama.cpp) is inference-only, so real gradient training has to happen on a
rented GPU (Colab notebook under scripts/colab, or a cloud fine-tune). Auto-
firing paid training or hot-swapping weights unsupervised is a cost + drift
risk, so launch and promote stay gated to the user.

**How to apply:** keep training, launch, and adapter-promotion as explicit
user-gated steps. If wiring an actual launcher later, add an eval gate +
rollback to last known-good adapter before promoting, and a state transition
to mark a `ready` run as launched/promoted (otherwise one pending ready run
suppresses further auto-exports by design).

## "Can she fine-tune locally / a Replit fine-tune?"
Not practically. CPU-only backprop on even a 3B model in the container (no GPU,
limited RAM/disk) is too slow and memory-heavy to be useful. The box prepares
data and orchestrates; a GPU elsewhere does the learning; the box loads the
result. Switching off Qwen does not change this; the wall is hardware, not the
model brand, and an adapter is tied to the exact base it was trained against.
