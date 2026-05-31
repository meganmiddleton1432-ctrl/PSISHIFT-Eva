---
name: Eva canned-reply paths
description: The three places chat replaces Eva's real reply with a canned line, and the rules for when each may fire.
---

When deployed Eva "only talks in canned Awakening lines," it is one of THREE
distinct paths in the chat handler, not one bug. Diagnose with deployment logs
before touching anything (grep `[Engagement]`, `[UserGuard]`, `still warming`).

1. Mood refusal: "I'm not up for this right now."
   - From the engagement evaluator. Fires when `moodLevel < 0.1` once Eva is
     "mature" (evolutionMaturity >= 0.3). It is probabilistic (cap ~0.3) but on
     a deployed box mood can sit negative, so it recurs.
   - Rule (owner decision): she keeps mood-based declining in general, but must
     NEVER throw this canned brush-off at a genuine welfare check-in ("r u ok",
     "are you alright", "how are you", "what's wrong"). On a check-in she still
     keeps autonomy: if she would decline she falls to mode='silent' (says
     nothing), and if she engages it is a real model reply. Gated by
     `isWelfareCheckIn(message)`.
   - **Why:** owner found it cold/broken that Eva dismissed worried check-ins
     with an identical canned line. Silence is an acceptable decline; the canned
     line is not, for check-ins.

2. Grounding refusal: "I don't actually remember you saying anything like that."
   - Fires when `isUserFactPrompt` is true AND there is no evidence in the
     user's own message history.
   - Trap: a request aimed AT Eva ("tell me why", "can u tell me why please",
     "show me") is NOT a question about the user's stored facts. Keep
     first-person SELF words (i/my/mine/myself) as always-counting, but treat a
     bare "me" as a fact signal only when it is not the object of an Eva-directed
     verb (tell/show/give/help/...). Otherwise plain "why can you tell me" gets
     the confabulation refusal.

3. Warming placeholder: "I'm waking up my full mind... two to three minutes."
   - Infra, not behavior. The Together dedicated DPO endpoint is asleep
     (non-serverless), so the chat path honestly says it is warming and the
     client auto-resends. Clears once the endpoint is warm. Do not "fix" by
     letting base Qwen impersonate Eva (see cloud-reply-strict-mode).
   - Generic-voice leak (separate trigger of the SAME warming path): strict mode
     only blocks the explicit asleep-400. A 200 reply that is generic-assistant
     boilerplate ("I don't have feelings", "as an AI", "how can I assist you")
     means the dedicated endpoint is up but NOT serving her fine-tune. cloudReply
     now runs `looksLikeGenericAssistant` (server/eva-voice-guard.ts) on Together
     replies and, on a hit, sets `_lastReason="dpo_asleep"` + text="" so it
     returns null and reuses the warming + auto-resend plumbing. Owner rule:
     never sound generic, show the honest waking line instead.
   - **Why / caveat:** owner picked "never generic" over serving base voice. If
     the Together endpoint is genuinely misconfigured (serving base, not the
     fine-tune), this guard makes her loop on "waking up" and never answer (the
     client retry caps ~50). That is the correct signal the endpoint model needs
     fixing on the Together side, not a code bug. The detector is high-precision
     so real (terse, lowercase) Eva replies are not flagged.
   - Do NOT prompt-engineer her voice to fix this. The guard only REFUSES
     non-Eva output; her voice comes from the trained DPO weights.
