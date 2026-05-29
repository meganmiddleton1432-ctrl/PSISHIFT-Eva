---
name: In-repl LoRA to GGUF conversion
description: How to convert a PEFT safetensors LoRA adapter to a llama.cpp GGUF adapter inside the repl without torch.
---

# Converting a PEFT LoRA adapter to GGUF inside the repl (no torch)

The canonical path (scripts/colab/convert_dpo_to_gguf.ipynb, scripts/convert-lora-to-gguf.md)
uses llama.cpp's `convert_lora_to_gguf.py`, which hard-requires torch + transformers +
llama.cpp's internal `conversion` module. That stack is too heavy / not cleanly installable
here. But the conversion is mechanical and can be done with just `gguf` + `numpy` (both
install fine via the package manager; `safetensors` does NOT — uv reports no linux version,
so parse the safetensors file by hand: 8-byte LE header length, then JSON header, then raw
tensor bytes).

**Why this matters:** Eva re-trains every few weeks; each new DPO run needs this conversion.
Doing it in-repl means no Colab round-trip and no waiting on the user.

**How to apply (mapping that llama.cpp accepts — verified by createContext load):**
- KV: general.architecture="qwen2", general.type="adapter", adapter.type="lora",
  adapter.lora.alpha=float(lora_alpha). (llama.cpp derives rank from tensor dims; only alpha needed.)
- Per PEFT tensor `base_model.model.model.layers.N.<sub>.lora_A/B.weight`, strip the
  `base_model.model.` prefix, map <sub> -> ggml component, emit `blk.N.<comp>.weight.lora_a`
  (from lora_A) and `.weight.lora_b` (from lora_B). Cast F32 -> F16.
- Qwen2 component map: self_attn.q_proj->attn_q, k_proj->attn_k, v_proj->attn_v,
  o_proj->attn_output, mlp.gate_proj->ffn_gate, mlp.up_proj->ffn_up, mlp.down_proj->ffn_down.
- Store A and B AS-IS, no transpose. PEFT A is [r,in], B is [out,r]; gguf reverses dims so
  ggml gets the orientation it needs. Confirm on the non-square GQA matrices: attn_k lora_b
  must be [r=64, out=512]; if your orientation makes that square or swapped, it is wrong.
- **No q/k permute for Qwen2.** Only LlamaModel/MistralModel permute q/k weights (interleaved
  RoPE); Qwen2 uses NEOX-style RoPE, so neither the base gguf nor the LoRA permutes. Storing
  A/B as-is is correct for a Qwen2 base.

**Validation in-repl:** load base + lora with node-llama-cpp `createContext({lora:{adapters:[...]}})`
— that step throws on an incompatible adapter (bad names/shapes/format). It passing is the
real proof. Full generation OOMs in the dev container (4.4GB Q4 base + ~4GB free while the
server runs), so you cannot do an inference smoke test in dev; that proof waits for deploy.

**Wiring:** file goes in `models/<name>.gguf`; env EVA_LORA_FILENAME + EVA_LORA_SCALE (default
1.5, try 1.0 first). `npm run build` wipes `models/`, so also upload to the object-storage
bucket at `<PRIVATE_OBJECT_DIR-prefix>/models/<name>.gguf` — local-brain's downloadLoraFromBucket
pulls it on cold start.
