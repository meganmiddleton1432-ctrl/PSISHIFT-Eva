---
name: Eva conversation-context threading
description: Why Eva "forgets" mid-conversation — three independent layers each strip conversation context; fixing context memory means addressing all three.
---

Eva's chat reply paths historically answered each message in isolation. Three
separate layers independently discard conversation context, so passing history
into only one of them does NOT fix "she doesn't remember what we just said":

1. **Fresh single-message model session** — the local path builds a brand-new
   `LlamaChatSession` per call and prompts with only the current message; the
   cloud path's messages array was just `[system, current user]`. Fix: thread
   recent turns in — local via `session.setChatHistory([system, ...user/model])`
   before `prompt()`, cloud by splicing prior turns between system and current.
2. **memoryStitch short-circuit** — `routedReply` returns a cached past line
   when stitch score >= 0.25, which ignores the live conversation. For
   context-dependent follow-ups (short replies, "wdym?", "me too", "what do you
   mean", "why?") a standalone cached line is almost always wrong, so skip stitch
   (and the off-grid weak-stitch fallback) when history exists and the message
   is context-dependent.
3. **user-fact grounding guard** — `isUserFactPrompt` fires on knowledge-verb +
   first-person and returns a canned "I don't remember you saying that." It
   false-positives on clarification questions that quote a phrase back, e.g.
   "what do u mean by 'me too' trope?" ("do" + the quoted "me"). Clarification /
   meta questions are about EVA's own words, not facts about the user — early
   return false for them.

**Why:** these layers were added at different times for different reasons (voice
quality, anti-confabulation, privacy) and each one alone looks correct, but
together they make Eva answer follow-ups blind.

**How to apply:** any future "Eva forgets / ignores context" report should be
checked against ALL THREE layers, not just the model call. History source is
`session.messages.slice(-10)` cleaned with `enforceVoiceRules` +
`scrubGuardrailsFromHistory` (same cleaning shown to the user).

node-llama-cpp v3 ChatHistoryItem shape: `{type:"system",text}`,
`{type:"user",text}`, `{type:"model",response:[string]}`. The session is typed
`any`, so `setChatHistory` is runtime-only — failures are caught and the call
continues without context rather than throwing.

**Fourth layer — Eva did not know who the USER is.** The system already derived
the logged-in user's first name (used only by the user-fact grounding guard) but
never put it in Eva's prompt. Eva's system prompt only contains HER identity, so
"who am i?" was answered "you're Eva" (the only identity in context). Fix: thread
the user's first name through `EvaCognitiveInput.userName` and have
`buildLiveIdentity` append a line saying who Eva is talking with, that they are a
separate person from her, and to never call them Eva. `buildLiveIdentity` is the
shared system-prompt builder for BOTH local and cloud paths, so set it once there.
**Why:** identity confusion is a context failure too; without telling the model
who the human is, it defaults to the only named identity it has (Eva's own).

**Disambiguate BOTH directions.** First attempt only said "the user is <name>,
never call them Eva" and the model then answered "what is your name?" with the
USER's name (inverse bleed). The block must assert both: Eva's own name is Eva,
the user's name is <name>; "who am i / my name" -> user, "your name / who are you"
-> Eva; never claim to be the user and never claim the user is Eva.

Separate (NOT a prompt fix): the local model also confabulates a fake human
backstory (ex-ballerina, actor, Oscar films). Per the voice-control-point policy,
persona/voice is a TRAINING (DPO/LoRA) concern; do not add anti-roleplay prompt
rules to suppress it without explicit authorization.
