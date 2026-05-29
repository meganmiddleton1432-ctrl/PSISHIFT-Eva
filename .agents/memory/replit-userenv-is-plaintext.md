---
name: .replit [userenv.*] stores env vars as committed plaintext
description: Why credentials must never live in .replit userenv blocks, and where they belong instead.
---

# Credentials must go in the Secrets store, never in `.replit [userenv.*]`

Env vars set in the `shared` / `development` / `production` scopes are written into
the **committed** `.replit` file under `[userenv.shared]` / `[userenv.production]` as
**plaintext**. Anything stored that way is readable by anyone with repo access and lands
in git history.

**Why it matters:** several real credentials (the four `X_*` X/Twitter keys and
`TOGETHER_API_KEY`) were found sitting in plaintext under `[userenv.shared]`. They had to
be rotated at the providers and re-entered into the encrypted Secrets store, then deleted
from the shared env scope (which removes the plaintext lines from `.replit`).

**How to apply:**
- Credentials/API keys/tokens → Secrets store only. Collect via `requestEnvVar({requestType:"secret"})` (you cannot read or set secret values yourself). Secrets are global (cover dev + prod) and injected as `process.env.*`, so code needs no change.
- Non-sensitive config (model names, folder IDs, feature flags, filenames) is fine in `[userenv.shared]`.
- Rotation is the real fix when a key was already committed: moving the same value to Secrets does NOT undo exposure because the old value stays in git history. Rotate, then store the fresh value.
- `deleteEnvVars({environment:"shared"})` is what strips a key's plaintext line out of `.replit`.
