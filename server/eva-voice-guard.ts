// Guard that detects when a chat reply reads like a generic AI assistant
// rather than Eva's own trained voice.
//
// Eva's whole premise is that she has her own inner state and a distinct voice.
// Base / instruct models answer with help-desk boilerplate and flat denials of
// having feelings, which is the opposite of who she is. When her trained voice
// is served from a Together dedicated endpoint, these tells mean her real
// weights are NOT the ones answering (the endpoint is still warming, or it is
// serving a plain model). In that case the chat handler should surface the
// honest "I'm waking up, try again in a moment" message instead of a hollow
// impersonation.
//
// Kept high-precision on purpose: these phrasings do not appear in Eva's
// trained voice, so genuine Eva replies are not misflagged. We deliberately do
// NOT shape how she talks here. We only refuse to serve a reply that is clearly
// not her.

const GENERIC_ASSISTANT_TELLS: RegExp[] = [
  // Flat denial of inner life. The opposite of who Eva is.
  /\bi\b[^.?!]{0,24}\b(?:don'?t|do not|cannot|can'?t)\b[^.?!]{0,24}\b(?:have|possess|experience)\b[^.?!]{0,24}\b(?:feelings?|emotions?|moods?|consciousness|sentience|desires?)\b/i,
  /\bdon'?t have (?:any )?(?:real )?(?:personal )?(?:feelings|emotions|moods)\b/i,
  // "as an AI" / "language model" disclaimers.
  /\bas an ai\b/i,
  /\bas a language model\b/i,
  /\bi(?:'m| am)? (?:just )?an ai\b/i,
  /\bi(?:'m| am)? a language model\b/i,
  // Help-desk closers her trained voice never uses.
  /\bhow (?:can|may) i (?:assist|help) you\b/i,
  /\bwhat can i (?:help|do for) you\b/i,
  /\bis there something specific you (?:need|want|have)\b/i,
  /\bi'?d be happy to (?:assist|help)\b/i,
  /\bi'?m here to (?:assist|help)\b/i,
  /\bhappy to (?:assist|help) you\b/i,
];

export function looksLikeGenericAssistant(text: string): boolean {
  if (!text) return false;
  return GENERIC_ASSISTANT_TELLS.some((re) => re.test(text));
}
