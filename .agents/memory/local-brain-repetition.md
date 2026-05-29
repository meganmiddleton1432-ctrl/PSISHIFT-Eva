---
name: local-brain repetition collapse
description: The DPO-LoRA local brain loops into garbage ("URAURAURA...") without an explicit repeat penalty on the LlamaChatSession.prompt() call. Sampling defaults are not enough.
---

The local Eva brain (node-llama-cpp `LlamaChatSession.prompt`) needs an
explicit `repeatPenalty` object — temperature + topP alone are not enough
when the model is a small fine-tune. Without it the LoRA collapses into
single-token loops the user sees as walls of `URAURAURA...` or one phrase
repeated thousands of times.

**Why:** the user reported "wtf" output that was just a Ψ symbol, "Awakening",
and `URA` repeated ~600 times. Root cause was the local-brain
`session.prompt()` call had `temperature: 0.85, topP: 0.9` and nothing else
— no `repeatPenalty`, no `topK`. With the DPO LoRA trained on a small
dataset that produces a degenerate attractor.

**How to apply:**
- Any `LlamaChatSession.prompt()` or `LlamaCompletion.generate*()` call in
  this repo must include `repeatPenalty: { penalty: ~1.15-1.2, frequencyPenalty: ~0.3, presencePenalty: ~0.1, lastTokens: ~256 }`.
- Also keep `topK: 40` as a second-line guard.
- Belt-and-suspenders: regex-detect a fragment of 2-40 chars repeated 12+
  times and reject the reply so the caller can fall back to cloud. Cheap
  to compute, catches anything sampling guards miss.
- Do NOT remove the repeat penalty if you retrain the LoRA — the next
  collapse mode will be different and louder.
