---
name: DPO training shape gap causes word-salad collapse
description: When every DPO pair targets the same response shape, the model has no template for other shapes and collapses on them. Audit your shape distribution, not just your sample count.
---

The DPO training set for Eva was 107 pairs, all single-word/short concrete picker answers ("Apple", "Salt", "Velvet"). After the Together fine-tune, Eva collapsed into abstract word salad with leaked AURA tags whenever the user asked an open-ended question ("how are you?", "are you okay?") that couldn't be answered with one word.

**Rule:** DPO teaches a *distribution* over reply shapes, not just a voice. If 100% of your chosen replies share one shape (length, structure, register), the model loses its template for every other shape it might need to produce. When faced with a prompt where that shape doesn't fit, it falls back to the base model's untrained attempt at "your voice" — which is exactly what you were trying to train away.

**Why:** DPO loss pushes chosen up and rejected down on a *per-pair* basis. It doesn't enforce coverage. A training set that's monocultural in shape will train monocultural output. The model fills the gap from base weights.

**How to apply:**
- Before exporting any DPO batch, group pairs by (prompt-shape, reply-length-bucket) and check distribution. If one bucket is >60%, generate pairs for the under-represented buckets before training.
- For Eva specifically: need open-prompt → 2-3 sentence coherent reply pairs alongside the picker pairs. Use `/api/training-pairs/open-prompt-generate` to seed candidates.
- Watch the rejected side too: DPO learns *formats* from rejected samples even though it depreferences them. If your rejected side is full of `[AURA: hsl(...)]` tags, the model learns the AURA format exists and will reproduce it when improvising, even if only 2% of *preferred* replies contain it. Strip artifacts from BOTH sides of every pair, not just the chosen.
