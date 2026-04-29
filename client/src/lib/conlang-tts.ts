// Shared Web Speech helpers for the conlang pages.
//
// Goals:
//   - LOUD: explicit volume = 1.0 (some browsers default lower).
//   - CLEAR: split syllables on hyphen → small pause → "."; lowercase so the
//            engine speaks them, doesn't spell them.
//   - TONAL: PRESERVE Latin diacritics (ā á ǎ à etc.) so the engine can
//            actually pronounce Mandarin tones / Indic length / etc.
//   - NATURAL: per-language rate tuning; pick the best installed voice for
//              the requested BCP-47 language; wait for voiceschanged before
//              the very first call.

let voicesCache: SpeechSynthesisVoice[] = [];

function refreshVoices() {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  const v = window.speechSynthesis.getVoices();
  if (v.length) voicesCache = v;
}

if (typeof window !== "undefined" && window.speechSynthesis) {
  refreshVoices();
  // Voice list often arrives asynchronously after the first call.
  window.speechSynthesis.addEventListener?.("voiceschanged", refreshVoices);
}

/**
 * Convert a "stress-by-uppercase" pronunciation guide like "DRQI-ti'" or a
 * tonal one like "kā-má-tà" into something Web Speech actually speaks instead
 * of spelling out:
 *   - All-uppercase tokens get spelled letter-by-letter, so we lowercase.
 *   - Hyphens become tiny pauses (period works better than hyphen).
 *   - Stray apostrophes / quotes get stripped, but we KEEP letters with
 *     diacritics (Unicode category L + M) so tone marks survive.
 */
export function makeSpeakable(text: string): string {
  if (!text) return "";
  return text
    .split(/[-\s]+/)
    .map(seg =>
      seg.toLowerCase()
        // Unicode-aware: keep letters + their combining marks, drop everything else.
        .replace(/[^\p{L}\p{M}]/gu, "")
    )
    .filter(Boolean)
    .join(". "); // small pause between syllables → engine treats each as a word
}

/**
 * Natural-speech variant of makeSpeakable. Used for sentence/translation
 * playback (translator panel, full-poem/full-story buttons) where we want the
 * engine to read the text as flowing speech instead of spelling out every
 * syllable.
 *
 *   - Hyphens between syllables are DROPPED so "as-sa-laam" becomes one word
 *     "assalaam" the engine pronounces as a unit.
 *   - Whitespace is PRESERVED so word boundaries stay intact.
 *   - Sentence-ending punctuation (.!?,;:) is preserved so prosody works.
 *   - Other punctuation is stripped to avoid confusing the engine.
 *   - Lowercase, but Unicode diacritics are kept (tones, length marks, etc.).
 */
export function makeSpeakableNatural(text: string): string {
  if (!text) return "";
  return text
    .toLowerCase()
    // Hyphens are syllable separators in our pronunciations; drop them so the
    // engine reads the syllables as a single connected word, not letter-by-letter.
    .replace(/-/g, "")
    // Keep letters, combining marks (diacritics), whitespace, and a tiny set of
    // punctuation that genuinely affects prosody.
    .replace(/[^\p{L}\p{M}\s.,!?;:]/gu, "")
    // Collapse runs of whitespace into a single space.
    .replace(/\s+/g, " ")
    .trim();
}

// BCP-47 base languages whose installed voices typically expect their NATIVE
// script (Arabic, Han, Devanagari, etc.) and will fall back to letter-spelling
// when fed Latin romanization. For natural sentence playback of romanized
// conlang text we route these through a Latin-friendly voice instead.
const NON_LATIN_SCRIPT_BASES = new Set([
  "ar", "fa", "ur", "he", "yi",          // Arabic / Hebrew script
  "zh", "ja", "ko",                       // CJK
  "hi", "bn", "ta", "te", "kn", "ml",     // Indic
  "mr", "gu", "pa", "or", "si",           // more Indic
  "th", "lo", "my", "km",                 // SE Asian
  "el", "ka", "hy", "am", "ti",           // Greek / Caucasian / Ethiopic
  "ru", "uk", "bg", "sr", "mk", "be",     // Cyrillic
]);

const LATIN_TEXT_RE = /^[\p{Script=Latin}\p{M}\s.,!?;:'"()\-—]*$/u;

/**
 * Decide which BCP-47 lang to actually feed the speech engine for natural
 * sentence playback. If the user's chosen TTS lang is a non-Latin-script
 * language but the text we're about to speak is pure Latin romanization,
 * we fall back to en-US so the engine reads the text instead of spelling
 * each Latin character. The per-language rate/pitch tuning still applies
 * via the original lang for prosody.
 */
function resolveNaturalLang(text: string, lang: string): string {
  const base = lang.toLowerCase().split("-")[0];
  if (!NON_LATIN_SCRIPT_BASES.has(base)) return lang;
  if (LATIN_TEXT_RE.test(text)) return "en-US";
  return lang;
}

// Per-language rate tuning so syllable-by-syllable speech sounds natural.
// Slower for Mandarin/Cantonese/Japanese/Arabic etc. — they need time for tones.
const RATE_BY_LANG: Record<string, number> = {
  "zh-CN": 0.85,
  "zh-TW": 0.85,
  "ja-JP": 0.9,
  "ko-KR": 0.9,
  "ar-SA": 0.85,
  "fa-IR": 0.85,
  "hi-IN": 0.9,
  "ru-RU": 0.9,
  "el-GR": 0.9,
  "it-IT": 0.95,
  "en-US": 0.95,
};

const PITCH_BY_LANG: Record<string, number> = {
  // Slightly higher pitch on Mandarin/Cantonese helps tone markers come through.
  "zh-CN": 1.1,
  "zh-TW": 1.1,
};

export function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  if (typeof window === "undefined" || !window.speechSynthesis) return undefined;
  if (!voicesCache.length) refreshVoices();
  if (!voicesCache.length) return undefined;
  const norm = lang.toLowerCase();
  const base = norm.split("-")[0];

  // 1. Exact BCP-47 match
  let v = voicesCache.find(vv => vv.lang.toLowerCase() === norm);
  if (v) return v;
  // 2. Same base language, any region
  v = voicesCache.find(vv => vv.lang.toLowerCase().startsWith(base + "-"))
    || voicesCache.find(vv => vv.lang.toLowerCase() === base);
  if (v) return v;
  // 3. Base language with underscore separator (some engines use en_US)
  v = voicesCache.find(vv => vv.lang.toLowerCase().split(/[-_]/)[0] === base);
  return v;
}

export interface SpeakOptions {
  /** "spell" (default) reads syllable-by-syllable — ideal for alphabet cards.
   *  "natural" reads the text as flowing speech — ideal for sentences /
   *  whole translations / poems / stories. */
  mode?: "spell" | "natural";
}

export function speak(text: string, lang = "en-US", opts: SpeakOptions = {}) {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  if (!text || !text.trim()) return;
  const mode = opts.mode ?? "spell";
  const speakable = mode === "natural" ? makeSpeakableNatural(text) : makeSpeakable(text);
  if (!speakable) return;
  // For natural sentence playback of Latin romanization, route non-Latin-script
  // languages through a Latin-friendly voice so the engine doesn't spell out
  // characters one-by-one.
  const voiceLang = mode === "natural" ? resolveNaturalLang(speakable, lang) : lang;

  window.speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(speakable);
  utt.lang = voiceLang;
  utt.rate = RATE_BY_LANG[lang] ?? 0.9;
  utt.pitch = PITCH_BY_LANG[lang] ?? 1.0;
  utt.volume = 1.0; // loud and clear
  const v = pickVoice(voiceLang);
  if (v) utt.voice = v;
  window.speechSynthesis.speak(utt);
}

/**
 * Speak a sequence of words/syllables back-to-back with natural pacing —
 * perfect for "play whole translation" buttons. Each item is queued onto
 * the Web Speech engine in order so the engine handles smooth concatenation
 * (no JS-side timer drift), with tiny silent utterances inserted between
 * items to give the listener a clear word boundary without sounding choppy.
 *
 * Returns a `cancel()` and a `done` promise so the caller can show a Stop
 * button while playing and switch icons back when finished.
 */
export interface SpeakSequenceHandle {
  cancel: () => void;
  done: Promise<void>;
}

export function speakSequence(
  items: string[],
  lang = "en-US",
  opts: {
    /** Pause between non-sentence-final tokens. Used in SPELL mode only. */
    wordPauseMs?: number;
    /** Pause after tokens that end with `.!?`. Used in SPELL mode only. */
    sentencePauseMs?: number;
    /** "spell" (default) queues one utterance per item with manual pauses
     *  — best for alphabet drills. "natural" collapses every item into a
     *  single flowing utterance (the engine picks its own prosody) and
     *  ignores the pause options. */
    mode?: "spell" | "natural";
  } = {},
): SpeakSequenceHandle {
  const wordPauseMs = opts.wordPauseMs ?? 90;
  const sentencePauseMs = opts.sentencePauseMs ?? 320;
  const mode = opts.mode ?? "spell";

  if (typeof window === "undefined" || !window.speechSynthesis) {
    return { cancel: () => {}, done: Promise.resolve() };
  }

  const synth = window.speechSynthesis;
  synth.cancel();

  let cancelled = false;
  let resolveDone: () => void = () => {};
  const done = new Promise<void>(r => { resolveDone = r; });

  const utterances: SpeechSynthesisUtterance[] = [];

  // In NATURAL mode, glue every item into a single flowing utterance so the
  // engine handles sentence prosody itself (no per-word comma pauses, no
  // syllable-by-syllable spelling). Sentence-final punctuation is preserved
  // from each token so the engine still pauses naturally between sentences.
  // In SPELL mode (default), keep the original per-item queueing for things
  // like alphabet drills where every glyph needs its own beat.
  const cleanItems = mode === "natural"
    ? (() => {
        const joined = items
          .map(s => s.trim())
          .filter(Boolean)
          .join(" ");
        const speakable = makeSpeakableNatural(joined);
        return speakable ? [{ raw: joined, speakable }] : [];
      })()
    : items
        .map(s => ({ raw: s, speakable: makeSpeakable(s) }))
        .filter(x => x.speakable.length > 0);

  // For natural mode with romanized text routed through a non-Latin script
  // language voice, fall back to en-US so the engine speaks instead of spells.
  const voiceLang = mode === "natural" && cleanItems.length > 0
    ? resolveNaturalLang(cleanItems[0].speakable, lang)
    : lang;
  const voice = pickVoice(voiceLang);
  const rate = RATE_BY_LANG[lang] ?? 0.9;
  const pitch = PITCH_BY_LANG[lang] ?? 1.0;

  if (cleanItems.length === 0) {
    resolveDone();
    return { cancel: () => {}, done };
  }

  for (let i = 0; i < cleanItems.length; i++) {
    const { raw, speakable } = cleanItems[i];
    const utt = new SpeechSynthesisUtterance(speakable);
    utt.lang = voiceLang;
    utt.rate = rate;
    utt.pitch = pitch;
    utt.volume = 1.0;
    if (voice) utt.voice = voice;

    if (i === cleanItems.length - 1) {
      utt.onend = () => { if (!cancelled) resolveDone(); };
      utt.onerror = () => { if (!cancelled) resolveDone(); };
    } else {
      // Insert a slightly longer pause after sentence-final punctuation in the
      // original token, otherwise just a small word boundary.
      const isSentenceEnd = /[.!?]$/.test(raw.trim());
      const pauseMs = isSentenceEnd ? sentencePauseMs : wordPauseMs;
      // Web Speech doesn't support pauses directly, so we approximate using a
      // short silent utterance — a single space spoken at zero volume — which
      // the engine inserts between real items without breaking the queue.
      utt.onerror = () => { if (!cancelled) synth.cancel(); };
      utterances.push(utt);
      // Pause utterance: empty string is rejected by some engines, so we use
      // a comma which is universally treated as a brief breath.
      const pause = new SpeechSynthesisUtterance(",");
      pause.lang = lang;
      pause.rate = Math.max(0.5, rate - 0.2);
      pause.pitch = pitch;
      pause.volume = 0.001;
      // Adjust pause duration by tweaking rate — slower rate = longer comma.
      // (Web Speech has no real pause API; this is the standard workaround.)
      if (pauseMs >= sentencePauseMs) pause.rate = Math.max(0.4, rate - 0.4);
      utterances.push(pause);
      continue;
    }
    utterances.push(utt);
  }

  for (const u of utterances) synth.speak(u);

  const cancel = () => {
    cancelled = true;
    synth.cancel();
    resolveDone();
  };
  return { cancel, done };
}
