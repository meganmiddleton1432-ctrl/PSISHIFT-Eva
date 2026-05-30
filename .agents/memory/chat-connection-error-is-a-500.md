---
name: Chat "Connection Error" usually means a server 500, not the network
description: How to triage the frontend "Connection Error" toast on /api/chat before blaming cold-start or network.
---

The client shows a generic "Connection Error" toast (home.tsx chat onError) whenever
the /api/chat fetch rejects OR the server returns a non-OK status. It is the catch-all
fallback, so it hides the real cause.

**Rule:** when the user reports "connection error / Eva taking too long" on chat, check
the server chat handler logs for a thrown error during RESPONSE ASSEMBLY before assuming
a Together cold-start or network timeout. Eva can fully generate her reply fast and then
the handler still 500s while building the response envelope, so the user gets the toast
and never sees the reply.

**Why:** a real incident where every chat failed with `ReferenceError: evaSilent is not
defined` thrown at response assembly. Eva's cloud reply completed in ~2.5s (warm
endpoint), then the 500 surfaced as "Connection Error" in BOTH dev and deployed. The
cold-start theory was a red herring. Cause was a `let` declared in an inner block but
read at the outer response-assembly scope.

**How to apply:** grep the latest workflow log for `[Chat] Error` / `ReferenceError` /
`is not defined`. If the chat reaches `[Chat] Response processed` then throws, the bug is
in the response-envelope code, not the model or endpoint. Confirm response-assembly vars
(evaSilent, evaWarming, etc.) are declared in the outer handler scope, not nested blocks.
