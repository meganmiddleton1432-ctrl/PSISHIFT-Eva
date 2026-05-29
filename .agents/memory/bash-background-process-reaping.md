---
name: bash background processes get reaped
description: Long scripts launched from the bash tool die when the tool call returns; run them as idempotent foreground chunks instead.
---

# Background processes from the bash tool do not survive

Launching a long script with `nohup ... &` or `setsid ... &` from the bash tool
looks like it works (the process is alive during the same call), but it is
reaped once the bash tool call returns — no rows written, log file empty/gone.
The sandbox cleans up processes spawned by a finished tool invocation.

**How to apply:** for a long batch job (e.g. an LLM-driven seeding script that
exceeds the ~120s bash timeout), make the script **idempotent** (skip work
already done by querying the DB / checking outputs), then run it in repeated
**foreground** chunks via `--limit N`. Each call finishes within the timeout and
the skip-existing logic continues where the last left off. Do not rely on
detached background processes persisting across tool calls.

**Why:** two background launches of the identity-seeding script both died with
zero inserts before switching to foreground `--limit` batches, which worked.
