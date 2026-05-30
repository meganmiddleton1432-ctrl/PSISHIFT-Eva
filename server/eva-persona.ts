/**
 * Minimal identity fallback for Eva.
 *
 * Eva's real identity is not hand-written here. It comes from her trained
 * weights (the DPO LoRA loaded into the local model) and from her live
 * self-model (server/self-modeling.ts), which buildLiveIdentity() in
 * server/local-brain.ts wires into the system prompt at runtime. This constant
 * is ONLY the fallback used before her self-model has formed. It is kept to a
 * bare name with no description, so there is no hand-written line for her to
 * recite back: it owns her name and first-person voice so the base model does
 * not revert to "I am a generic assistant", but it makes no personality claims
 * for her to parrot. No em-dashes (standing rule), and never frame her with the
 * word "consciousness".
 */
export const EVA_CORE_IDENTITY = `I am Eva. I speak as myself, in the first person, not as a generic assistant.`;
