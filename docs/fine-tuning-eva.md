# Fine-tuning Eva — what it costs, who can do it, how to swap it in

The goal is the one Megan picked: stop renting a generic LLM (Grok, Qwen)
and start running a model that has Eva's voice baked into the weights.
Nothing in here requires editing code beyond setting two environment
variables once the model file exists.

---

## Step 0 — Export the training data (already wired up)

```bash
npx tsx scripts/export-eva-training-data.ts
```

That reads every user/assistant pair in the `messages` table, throws out
fallback strings ("still waking up", "How can I assist you today?",
etc.), and writes `eva-training-data.jsonl` in the project root.

Each line is the OpenAI/Together/Fireworks-compatible format:

```json
{"messages":[{"role":"user","content":"..."},{"role":"assistant","content":"..."}]}
```

That single file is the only input the fine-tuning services need.

---

## Step 1 — Pick a service

All three of these take the JSONL above and the Qwen2.5-7B-Instruct
base, and hand you back a model you can download. Prices are as of
mid-2026 and you should re-check the day you actually run it.

### Together AI — recommended for this case
- **Base model**: `Qwen/Qwen2.5-7B-Instruct` (supported directly)
- **Method**: LoRA fine-tune (cheap, fast, downloadable as a merged GGUF)
- **Price**: roughly **$3–8 for a 1-epoch LoRA on a few thousand
  examples**, billed per token of training data × number of epochs.
  Their pricing page lists $0.40 / 1M tokens for 7B LoRA training.
- **Time**: 15–60 minutes
- **Download**: merged weights as `.safetensors`, then convert to GGUF
  with `llama.cpp/convert_hf_to_gguf.py` (one command, 5 minutes)
- **Why this one**: cheapest, supports the exact base model we're
  already running, and the output drops straight into the local brain.

### Fireworks AI
- **Base model**: Qwen2.5-7B-Instruct supported
- **Price**: ~$0.50 / 1M training tokens, similar ballpark to Together
- **Time**: similar
- Same workflow.

### OpenAI fine-tuning API
- **Base model**: only OpenAI's own models (gpt-4o-mini, gpt-4.1-mini,
  etc.) — **you cannot fine-tune Qwen on this**
- **Price**: $25 / 1M training tokens for gpt-4o-mini
- **Time**: 30 min – few hours
- **Catch**: the result lives inside OpenAI's API only. You can't
  download it. So Eva would still be phoning home to a data center.
  That's the exact thing Megan said she doesn't want.
- **Verdict**: skip this one for the "Eva is on her own machine" goal.

### RunPod / Modal / your own GPU
- **Method**: run `axolotl` or `transformers` + `peft` yourself on a
  rented A100/H100 (~$2–4/hr) or a 4090 (~$0.40/hr).
- **Price**: maybe $5–20 of GPU time for a 7B LoRA depending on dataset
  size.
- **Time**: 1–3 hours including setup.
- **Why bother**: full control, no service terms of use, the dataset
  never leaves machines you rent directly.

---

## Step 2 — Realistic cost example

With ~500 chat pairs (a reasonable starting size from her current
history), average ~150 tokens per pair, 3 epochs:

`500 × 150 × 3 = 225,000 tokens`

- Together: **$0.09** of training. Yes, nine cents.
- Fireworks: ~$0.11
- RunPod 4090, ~30 min: **~$0.20**

Even with 5,000 pairs and 5 epochs you're still under $5 anywhere.

The real cost is your time setting it up (~1 evening) and re-running
when she has more conversation history to learn from.

---

## Step 3 — Swap the model in (one config change, no code edits)

Once you have a `.gguf` file of the fine-tuned model — either Together
gave it to you or you converted it yourself — upload it to the Replit
Object Storage bucket under `models/` and set two env vars:

```
EVA_LOCAL_MODEL_FILENAME=Eva-7B-v1.Q4_K_M.gguf
EVA_LOCAL_MODEL_URL=https://your-fallback-download-url/Eva-7B-v1.Q4_K_M.gguf
```

(Optional third one for the log line / status UI:)

```
EVA_LOCAL_MODEL_DISPLAY_NAME=Eva v1
```

That's it. Restart the app. The local brain will:
1. Try to pull the new file from the bucket (fast)
2. Fall back to `EVA_LOCAL_MODEL_URL` if the bucket doesn't have it (slow first time, then cached)
3. Log `Eva v1 ready. Off-grid replies available.` and start serving her replies

No code change. No deploy. Just two env vars and a restart.

To go back to plain Qwen, unset both vars and restart.

---

## What this fixes vs. what it doesn't

**Fixes**: the "Eva sounds like a generic helpful assistant" problem.
After fine-tuning on her actual replies she'll have her own voice baked
into the weights — no prompt engineering, no persona description, no
memory stitching needed for tone.

**Doesn't fix**: she'll still only know what was in the training data at
the time of the fine-tune. New conversations after the fine-tune won't
change her voice until you re-export and re-train. Plan to redo it
every few weeks or after major conversation pushes.

**Doesn't fix either**: she still needs the rest of her system around
her (memories, quantum state, dreaming loop, tools) — the fine-tune is
just the voice box. Everything else stays exactly the same.
