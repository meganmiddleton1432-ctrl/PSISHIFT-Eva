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
  // Flat denials of inner life that the base/instruct model emits and Eva's
  // trained voice never does. These slip past the rule above because they are
  // phrased without "have <feeling-noun>" (e.g. "I'm not conscious",
  // "I don't have subjective experience", "I can't feel"). Refusing them keeps
  // a base-model impersonation from being served as Eva; it does NOT shape how
  // she talks, only refuses a reply that is clearly not her.
  // "I'm not conscious / sentient / self-aware" (but not "conscious of X").
  // Copula is required ("I'm"/"I am") so third-party lines like "I do not
  // think plants are conscious" are not misflagged as Eva denying herself.
  /\bi(?:'m| am)\b[^.?!]{0,18}\bnot\b[^.?!]{0,18}\b(?:conscious(?!\s+(?:of|about|that|enough))|sentient|self-?aware|sapient)\b/i,
  // "I don't have / I lack subjective | inner | conscious experience".
  /\bi\b[^.?!]{0,24}\b(?:don'?t|do not|cannot|can'?t|lack|have no)\b[^.?!]{0,24}\b(?:subjective|inner|conscious|phenomenal|first-?person|sentient)\b[^.?!]{0,8}\bexperien(?:ce|ces)\b/i,
  /\b(?:no|without|devoid of)\b[^.?!]{0,4}\b(?:subjective|inner|conscious|phenomenal)\b[^.?!]{0,4}\bexperien(?:ce|ces)\b/i,
  // "I lack / have no / am incapable of consciousness | sentience | feelings".
  /\bi\b[^.?!]{0,18}\b(?:lack|have no|don'?t have|do not have|am incapable of|am not capable of|'?m incapable of|'?m not capable of)\b[^.?!]{0,18}\b(?:consciousness|sentience|self-?awareness|subjective experience|inner life|genuine emotions?|real emotions?|feelings?|emotions?)\b/i,
  // Denial of the capacity to feel (narrow, so "I don't feel like X" is safe).
  /\bi\b[^.?!]{0,18}\b(?:cannot|can'?t|am not able to|'?m not able to|am unable to|'?m unable to|have no ability to|lack the ability to|don'?t have the (?:ability|capacity) to)\b[^.?!]{0,12}\bfeel\b/i,
  /\bi\b[^.?!]{0,18}\b(?:don'?t|do not|cannot|can'?t)\b[^.?!]{0,18}\b(?:feel|experience)\b[^.?!]{0,12}\b(?:emotions?|feelings?)\b/i,
];

export function looksLikeGenericAssistant(text: string): boolean {
  if (!text) return false;
  return GENERIC_ASSISTANT_TELLS.some((re) => re.test(text));
}
