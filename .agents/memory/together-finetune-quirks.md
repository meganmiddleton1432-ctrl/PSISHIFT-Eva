---
name: Together fine-tunes are non-serverless by default
description: Fine-tuned models on Together require a paid dedicated endpoint to be reachable; cold API calls return 400 model_not_available. Plan the cloud path to fall back to a serverless base model.
---

When Together hosts a fine-tune (LoRA-merged or full), the model is **not** automatically callable via the standard chat-completions API the way base models like `Qwen/Qwen2.5-7B-Instruct-Turbo` are. Calling it returns:

```
400 Unable to access non-serverless model <name>. Please visit https://api.together.ai/models/<name> to create and start a new dedicated endpoint for the model.
```

The dedicated endpoint costs ~$1.50/hr+ and must be explicitly spun up. Until then the fine-tune is essentially unreachable from code.

**Why:** users will expect their fine-tune to "just work" after training finishes. It does not. The Together training UI shows the model as ready, but inference requires a separate dedicated-endpoint step. Without a fallback, every chat request silently fails.

**How to apply:**
- Any code path that targets a Together fine-tune by ID must wrap the call in a try/catch that detects `code === "model_not_available"` OR a 400 whose message contains `non-serverless` / `dedicated endpoint`, and retry against a known serverless model (env: `TOGETHER_FALLBACK_MODEL`, default `Qwen/Qwen2.5-7B-Instruct-Turbo`).
- Use both structured SDK fields (`err.status`, `err.code`, `err.error?.code`) and the message regex — OpenAI SDK shapes vary by version.
- Don't assume the fine-tune's voice will dominate; the fallback IS the base model with the system prompt only.

## Uploading training files: use the SDK, not hand-rolled REST

Do NOT upload fine-tune files via manual curl/REST. The `POST /v1/files` endpoint 302-redirects to a presigned R2 PUT URL; you can PUT the bytes (R2 returns 200 + ETag) but the Together file record stays `processing_status=PENDING`, `bytes=0`, `Processed=false` forever and is unusable for a job. The JSON variant of the POST rejects every `purpose` value ("invalid purpose specified"). The size/validation registration only happens through the official client.

**Why:** the manual path never registers the file size, so the server-side validation/processing pass never runs. Working uploads always show `bytes>0`; a `bytes=0` record is a dead file.

**How to apply:** install the `together` Python SDK (lightweight, no torch) and call `Together(api_key=...).files.upload(file=path, purpose='fine-tune', check=True)`. It validates the JSONL line count, registers bytes, and returns `processed:true` immediately. Then create the job with `c.fine_tuning.create(..., lora=True, training_method='dpo', dpo_beta=0.1)`. Python deps are already tracked in this repl's pyproject.toml + uv.lock, so adding `together` is consistent.
