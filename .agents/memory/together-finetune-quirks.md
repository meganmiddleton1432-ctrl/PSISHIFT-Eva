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

## Uploading training files via pure Node: the missing step is /preprocess

Pure-Node (fetch) file upload to Together DOES work; no Python SDK needed. Earlier attempts left files at `bytes=0`, `Processed=false` because they stopped after the PUT. The actual sequence is FOUR steps, and the last one is the one everyone misses:

1. `POST /v1/files` with `redirect: 'manual'` -> responds 302 with a `Location` (presigned R2/S3 PUT URL) AND an `X-Together-File-Id` header. Do NOT auto-follow the redirect or you lose both.
2. `PUT` the raw JSONL bytes to the `Location` URL (R2 returns 200 + ETag).
3. **`POST /v1/files/{id}/preprocess`** -> this is the step that registers byte size and kicks off server-side validation/processing. Without it the file stays PENDING/`bytes=0` forever and is unusable for a job.
4. Poll `GET /v1/files/{id}` until `Processed === true`.

The checksum field on step 1 is OPTIONAL; sending it triggers dedup and a 409 if the same content was already uploaded.

**Why:** the file record's size/validation is registered by the preprocess call, not by the PUT. A `bytes=0` record is a dead file. This unblocks doing the whole flow in-process with just `fetch`, no `together` Python SDK dependency.

**How to apply:** see `server/finetune-engine.ts` `uploadTrainingFile`. Estimate-price needs a real `fileId`, so you must upload first (upload + estimate are both free; only `fine_tuning.create` spends).
