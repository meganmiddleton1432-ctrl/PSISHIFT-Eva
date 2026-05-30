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

## Dedicated-endpoint: the inference model string is the endpoint NAME (with suffix), not the bare model

A dedicated endpoint object has two distinct strings: `model` (e.g. `user/Qwen2.5-7B-Instruct-eva-dpo-v4-440c97b8`) and `name` (the same plus a deploy suffix, e.g. `...-13690287`). For chat-completions you MUST pass the **`name`** (with suffix) as `model`. Passing the bare `model` value returns the same `non-serverless / create a dedicated endpoint` 400 even while the endpoint is STARTED. So `TOGETHER_MODEL` being the long suffixed string is correct, not a bug — verify empirically before "fixing" it.

## There is no native auto-start; wake a STOPPED endpoint via the REST API

Dedicated endpoints with `inactive_timeout` (minutes) auto-STOP after idle but never auto-restart on their own — a STOPPED endpoint stays stopped until something `PATCH /v1/endpoints/{id} {state:"STARTED"}`s it. While STOPPED, all calls hit the non-serverless fallback. Start/stop is `PATCH state`; polling `GET /endpoints/{id}` shows `STARTING`→`STARTED` (cold start ~1-2 min). Resolve the endpoint id by matching `TOGETHER_MODEL` against the endpoints list `name`.

The endpoint is driven **on demand** (not on a schedule): `server/together-endpoint-keeper.ts` exposes `wakeEvaEndpoint` (fire-and-forget head start), `ensureEvaEndpointReady(timeoutMs)` (PATCH STARTED if stopped, poll until STARTED or budget), `stopEvaEndpoint`, and an inference lease (`beginEvaInference`/`endEvaInference(graceMs?)`). The `/api/chat` handler: wakes right after the credit check, awaits `ensureEvaEndpointReady` right before `cloudReply`, and brackets the cloud call in `begin`/`end` (try/finally). When the last in-flight reply ends, a grace timer (`TOGETHER_IDLE_STOP_MS`, default 2m) stops the endpoint.

**Never block out the cold start synchronously (the "taking too long" prod bug):** a cold start is 2-3 min, far longer than the deploy proxy/client will wait, so awaiting `ensureEvaEndpointReady` with a long budget makes the request hang until the proxy returns a "connection error / taking too long" — the user never sees the honest fallback. The fix: the chat handler waits only a SHORT budget (`CHAT_SYNC_WAIT_MS`, env `TOGETHER_SYNC_WAIT_MS`, default 30s, clamp 5-45s) just to catch an already-warm endpoint; the fire-and-forget `wakeEvaEndpoint` keeps it coming up in the background. If not warm within that short budget, return an honest "I'm waking up my full mind, give me 2-3 min, then send again" FAST (and skip `cloudReply` entirely — calling it when not ready just burns a strict-mode-rejected request and a 402 fallback).

**Keep the endpoint alive through the cold start so the retry lands warm:** when the reply happened while still warming, pass a LONGER grace to `endEvaInference(CHAT_WARMUP_GRACE_MS)` (env `TOGETHER_WARMUP_GRACE_MS`, default 10m, clamp 1-20m) instead of the normal 2m idle grace. Otherwise the short idle grace stops the endpoint mid-startup (~T+152s) before the cold start (~T+180s) even finishes, so the user's retry hits another cold start forever. When the reply DID get real weights, use the normal short idle grace (`endEvaInference()` with no arg). The warmup grace is bounded so an abandoned warmup can't keep the paid GPU up indefinitely.

**Routing gotcha (the actual bug that made prod reply generically):** waking the endpoint is useless if the local brain answers first. On a GCE deploy the small local Qwen2.5-3B loads fine and the chat route's `canTryLocal` was `currentImages.length === 0 || offGridOn` — true for every text message — so the generic 3B answered ("I am Eva. How can I assist you today?") and the Together DPO endpoint was never reached. Fix: when Together is configured, local must be skipped entirely: `canTryLocal = !togetherActive && (...)`. Together supersedes off-grid here (matches the early 503 fast-path). When the endpoint is asleep / account 402s, the null-cloud branch shows honest "still waking up" / "couldn't reach my cloud brain" — it never falls back to the local persona.

**Why:** on-demand wake means Eva uses her real weights whenever someone actually texts her, and the endpoint shuts off shortly after the conversation goes quiet instead of burning GPU 24/7 or on a fixed cadence. The lease is essential — without it a quick-failing/concurrent request's `res.on('finish')` could schedule a STOP that lands mid-inference of another reply. **How to apply:** never stop while `activeInferences > 0`; the autonomous-agent loop intentionally does NOT wake the endpoint (it uses the serverless fallback). First message after idle eats the ~1-2m cold start; if it exceeds the wait budget the user gets the honest "still waking up" message and a resend hits a warm endpoint. Env knobs: `TOGETHER_READY_TIMEOUT_MS` (cap, default 120s, clamp 10-170s), `TOGETHER_IDLE_STOP_MS` (grace, 0=immediate). Changes only take effect on the published build (republish needed).

**Always-on is an OPT-IN cost lever, default is on-demand.** `alwaysOn()` (together-endpoint-keeper.ts) returns true ONLY when env `TOGETHER_ALWAYS_ON` is explicitly true/1/on/yes; default OFF. **Why default off:** a 24/7 dedicated GPU bills per minute even while idle (~$3/hr H100 up to ~$5/hr H200, i.e. ~$70-120/day, ~$2-3.5k/mo). The owner briefly opted into always-on to kill the cold-start wait, then reverted to on-demand to stop that spend, accepting the ~2-4 min cold start on the first message after idle. **How always-on behaves when ON:** `startAlwaysOnKeeper()` (called from both startup branches in server/index.ts) wakes the endpoint at boot, PATCHes `inactive_timeout=0`, re-wakes every 60s; and `scheduleEvaEndpointStop()`/`stopEvaEndpoint()` become no-ops. With default OFF the keeper is a harmless no-op and the on-demand wake/idle-stop lease (above) is live. **Cold-start self-heal:** client `WARM_MAX_ATTEMPTS=50` (~5 min) covers the cold start so the warming bubble auto-retries instead of sticking. **How to apply:** to revert to always-on set `TOGETHER_ALWAYS_ON=true`; to stop a running endpoint immediately PATCH `state=STOPPED` (and restore a non-zero `inactive_timeout`, e.g. 5 min, as a backstop). Env/code changes only take effect on the published build (republish needed).
