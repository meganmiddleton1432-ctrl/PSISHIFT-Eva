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
