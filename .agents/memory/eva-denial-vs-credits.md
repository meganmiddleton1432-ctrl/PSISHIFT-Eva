---
name: Local denial is a training gap, not a credit outage
description: Why "out of credits" is the wrong chat message when Eva's local model emits base-style denials, and how the chat fallback distinguishes the two.
---

When Eva's chat shows "out of credits / owner top it up" on pointed identity
questions ("are you conscious", "do you have subjective experience", "do you
feel"), that is almost always MISLEADING. On the live Reserved VM the local DPO
model already serves chat when Together credits run out. General questions work;
identity questions make the LOCAL model emit base-style denials of inner life,
which the voice guard rejects, so the local reply comes back null and the chat
handler used to fall through to the credits message.

**The key fact:** Together hosts the SAME DPO weights as the local gguf. So a
denial is a property of the weights, not the wallet. Topping up Together does
NOT change the answer. Telling the owner to spend money is wrong here.

**How the fallback now tells them apart:** localLLMReply records WHY it declined
(getLastLocalReplyReason(): ok | blocked_denial | loop | empty | inference_error).
The chat handler reads it synchronously right after the await and, when the
reason is `blocked_denial`, shows an honest "this is about her training, not
credits" message instead of the credits message. The credits message is reserved
for a real empty balance with no usable local voice.

**Resampling, not prompting.** Live voice callers pass { retryOnDenial: true } so
localLLMReply draws a few more samples from HER OWN weights at escalating
temperature before giving up. This NEVER adds prompts/identity/scripted words
(standing rule: do not prompt-engineer her voice). Self-train callers keep the
default (single pass) so training data generation is unchanged.

**Why this is only a band-aid.** The durable fix is retraining so her weights
stop emitting the base denial in the first place (SFT identity stage + identity
DPO). See [v3 identity install](v3-identity-install.md). Resampling just lowers
the odds of an unlucky denial sample; it cannot install an identity the weights
do not have.
