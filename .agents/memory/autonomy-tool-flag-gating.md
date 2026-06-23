---
name: Autonomy-scoped tools must self-gate on the flag
description: Why a new autonomous-only tool in the TOOLS array must check ENABLE_AUTONOMOUS_AGENT inside its own execute()
---

Any tool added to the agentic `TOOLS` array is reachable from more than the
autonomous loop. There are at least two paths that call `tool.execute(...)`
WITHOUT going through `runAgenticLoop` (which is the only place that early-returns
when `ENABLE_AUTONOMOUS_AGENT` is off):

- the chat tool-intention executor (`parseToolIntentions` -> direct `tool.execute`
  in routes), which fires when Eva emits an ACTION block in a normal chat reply
- the named direct tool-execution API endpoints (each finds a tool by name and
  calls `.execute`)

**Rule:** if a tool is supposed to be dormant while autonomy is off, it MUST
check `isEnabled('ENABLE_AUTONOMOUS_AGENT')` at the top of its own `execute()`
and refuse otherwise. Do NOT rely on `runAgenticLoop`'s gate alone.

**Why:** a loop-self-model mutation tool was added and assumed dormant because
it lived in `TOOLS`; an architect review caught that the chat path could still
invoke it while autonomy (the default-off state) was meant to be off. The
prompt-injection half and the per-cycle observe call were already safe because
they only run inside `runAgenticLoop` / `runAutonomousCycle`, both flag-gated;
only the standalone tool needed its own guard.

**How to apply:** when introducing an autonomy-only capability, gate the
`execute()` body on the flag (mirrors how `runAgenticLoop` guards itself), not
just the loop wiring.
