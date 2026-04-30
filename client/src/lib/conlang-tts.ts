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
//   - SCRIPT-NATIVE: for natural-mode sentence/translation playback in
//              non-Latin script languages (Arabic, Russian, Greek, Hebrew,
//              Hindi, Japanese), transliterate the Latin romanization into
//              the native script first, so the native voice reads the text
//              as flowing connected speech (Arabic letters joining
//              naturally, Russian syllables linking, etc.) — instead of
//              spelling each Latin character or falling back to English.

import { transliterateForLang, hasNativeScriptForLang } from "./script-transliterate";

// ── Natural-voice (server-side OpenAI TTS) opt-in ─────────────────────────
// When enabled, speak() / speakSequence() route through /api/conlang/tts
// which streams MP3 audio from OpenAI's TTS model — much more
// human-sounding than the browser SpeechSynthesis fallback. Persisted in
// localStorage so the user's choice survives refreshes. Defaults OFF so
// users on offline / slow / cost-sensitive sessions are not surprised
// by a network call on every speak.

const NATURAL_VOICE_KEY = "conlang.naturalVoice.enabled";
const NATURAL_VOICE_NAME_KEY = "conlang.naturalVoice.name";
const ALLOWED_NATURAL_VOICES = ["alloy", "echo", "fable", "onyx", "nova", "shimmer"] as const;
export type NaturalVoiceName = (typeof ALLOWED_NATURAL_VOICES)[number];

let naturalVoiceEnabled = false;
let naturalVoiceName: NaturalVoiceName = "nova";

if (typeof window !== "undefined") {
  try {
    naturalVoiceEnabled = window.localStorage.getItem(NATURAL_VOICE_KEY) === "1";
    const saved = window.localStorage.getItem(NATURAL_VOICE_NAME_KEY);
    if (saved && (ALLOWED_NATURAL_VOICES as readonly string[]).includes(saved)) {
      naturalVoiceName = saved as NaturalVoiceName;
    }
  } catch {
    // localStorage unavailable (incognito, server-render); stay OFF.
  }
}

export function setNaturalVoiceEnabled(enabled: boolean): void {
  naturalVoiceEnabled = enabled;
  if (typeof window !== "undefined") {
    try { window.localStorage.setItem(NATURAL_VOICE_KEY, enabled ? "1" : "0"); } catch { /* ignore */ }
  }
}
export function isNaturalVoiceEnabled(): boolean { return naturalVoiceEnabled; }
export function setNaturalVoiceName(name: NaturalVoiceName): void {
  naturalVoiceName = name;
  if (typeof window !== "undefined") {
    try { window.localStorage.setItem(NATURAL_VOICE_NAME_KEY, name); } catch { /* ignore */ }
  }
}
export function getNaturalVoiceName(): NaturalVoiceName { return naturalVoiceName; }
export function naturalVoiceOptions(): readonly NaturalVoiceName[] { return ALLOWED_NATURAL_VOICES; }

// Hold the currently-playing natural-voice <audio> so we can cancel it
// when a new utterance comes in (matches the SpeechSynthesis cancel
// behaviour and keeps the UI from layering 3 voices on top of each other).
let activeNaturalAudio: HTMLAudioElement | null = null;

function stopNaturalAudio(): void {
  if (activeNaturalAudio) {
    try { activeNaturalAudio.pause(); } catch { /* ignore */ }
    try { activeNaturalAudio.src = ""; } catch { /* ignore */ }
    activeNaturalAudio = null;
  }
}

async function speakNatural(
  text: string,
  opts: { speed?: number; signal?: AbortSignal } = {},
): Promise<void> {
  if (typeof window === "undefined") return;
  const trimmed = text.trim();
  if (!trimmed) return;
  stopNaturalAudio();
  const resp = await fetch("/api/conlang/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: trimmed.slice(0, 4000),
      voice: naturalVoiceName,
      speed: typeof opts.speed === "number" ? opts.speed : 1.0,
    }),
    signal: opts.signal,
  });
  if (!resp.ok) {
    throw new Error(`tts ${resp.status}`);
  }
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  activeNaturalAudio = audio;
  audio.volume = 1.0;
  await new Promise<void>((resolve, reject) => {
    audio.onended = () => { URL.revokeObjectURL(url); if (activeNaturalAudio === audio) activeNaturalAudio = null; resolve(); };
    audio.onerror = () => { URL.revokeObjectURL(url); if (activeNaturalAudio === audio) activeNaturalAudio = null; reject(new Error("audio error")); };
    audio.play().catch(reject);
  });
}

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
  "mr", "gu", "pa", "or", "si", "ne",     // more Indic (incl. Nepali)
  "sa",                                   // Sanskrit
  "th", "lo", "my", "km",                 // SE Asian
  "el", "ka", "hy", "am", "ti",           // Greek / Caucasian / Ethiopic
  "ru", "uk", "bg", "sr", "mk", "be",     // Cyrillic
]);

const LATIN_TEXT_RE = /^[\p{Script=Latin}\p{M}\s.,!?;:'"()\-—]*$/u;

/**
 * For natural-mode sentence playback, decide what to actually feed the
 * speech engine. Returns `{ text, lang }`:
 *   - For Latin-script target languages: passthrough (Latin text, original lang).
 *   - For non-Latin-script target languages WITH a transliterator (Arabic,
 *     Hebrew, Cyrillic, Greek, Devanagari, Hiragana, Chinese passthrough):
 *     transliterate the Latin romanization into the native script and keep
 *     the original lang. The native voice then reads the text the way
 *     speakers of that language naturally do (Arabic letters joining,
 *     Russian syllables flowing, etc.).
 *   - For non-Latin-script languages WITHOUT a transliterator (Korean,
 *     Thai, …): fall back to en-US so the engine reads the words instead
 *     of spelling each Latin character.
 */
function resolveNaturalSpeech(text: string, lang: string): { text: string; lang: string } {
  const base = lang.toLowerCase().split("-")[0];
  if (!NON_LATIN_SCRIPT_BASES.has(base)) return { text, lang };
  if (!LATIN_TEXT_RE.test(text)) return { text, lang };
  // Try native-script transliteration first.
  if (hasNativeScriptForLang(lang)) {
    const trans = transliterateForLang(text, lang);
    if (trans && trans.trim()) return { text: trans, lang };
  }
  // No transliterator — fall back to English voice so we don't letter-spell.
  return { text, lang: "en-US" };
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
  const initialSpeakable = mode === "natural" ? makeSpeakableNatural(text) : makeSpeakable(text);
  if (!initialSpeakable) return;

  // Natural-voice path: server-side OpenAI TTS produces a much more
  // human-sounding result with proper sentence flow, intonation, and
  // contextual pacing. Fall back to SpeechSynthesis on any error.
  if (naturalVoiceEnabled) {
    window.speechSynthesis.cancel();
    // For SPELL mode we still feed the syllable-spaced text so each
    // syllable reads as its own beat; for NATURAL mode we feed the
    // flowing text so the model picks its own prosody.
    speakNatural(initialSpeakable, { speed: mode === "spell" ? 0.85 : 1.0 }).catch(() => {
      // Fallback: replay through SpeechSynthesis so the user always
      // hears something even if the network/quota fails.
      const utt = new SpeechSynthesisUtterance(initialSpeakable);
      utt.lang = lang;
      utt.rate = RATE_BY_LANG[lang] ?? 0.9;
      utt.pitch = PITCH_BY_LANG[lang] ?? 1.0;
      utt.volume = 1.0;
      const v = pickVoice(lang);
      if (v) utt.voice = v;
      window.speechSynthesis.speak(utt);
    });
    return;
  }

  // For NATURAL mode in non-Latin-script languages, prefer transliteration
  // into the native script so the native voice can read the text fluently
  // (Arabic letters joining, Cyrillic syllables flowing, etc.). Falls back
  // to en-US only when no transliterator is available for that language.
  const { text: finalText, lang: voiceLang } = mode === "natural"
    ? resolveNaturalSpeech(initialSpeakable, lang)
    : { text: initialSpeakable, lang };

  window.speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(finalText);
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

  // Natural-voice path: glue every item into one flowing utterance and let
  // OpenAI TTS handle the prosody. Cancel via AbortController if the
  // caller cancels mid-play. Falls back to SpeechSynthesis on error so the
  // user always gets feedback.
  if (naturalVoiceEnabled) {
    const joined = items.map(s => s.trim()).filter(Boolean).join(" ");
    if (!joined) {
      resolveDone();
      return { cancel: () => {}, done };
    }
    const ac = new AbortController();
    speakNatural(joined, { speed: 1.0, signal: ac.signal })
      .then(() => { if (!cancelled) resolveDone(); })
      .catch(() => { if (!cancelled) resolveDone(); });
    return {
      cancel: () => {
        cancelled = true;
        ac.abort();
        stopNaturalAudio();
        resolveDone();
      },
      done,
    };
  }

  const utterances: SpeechSynthesisUtterance[] = [];

  // In NATURAL mode, glue every item into a single flowing utterance so the
  // engine handles sentence prosody itself (no per-word comma pauses, no
  // syllable-by-syllable spelling). Sentence-final punctuation is preserved
  // from each token so the engine still pauses naturally between sentences.
  // For non-Latin-script languages we ALSO transliterate the Latin
  // romanization into the native script so the native voice can read the
  // text fluently (Arabic letters joining, Cyrillic flowing, etc.).
  // In SPELL mode (default), keep the original per-item queueing for things
  // like alphabet drills where every glyph needs its own beat.
  let voiceLang = lang;
  let cleanItems: { raw: string; speakable: string }[];
  if (mode === "natural") {
    const joined = items.map(s => s.trim()).filter(Boolean).join(" ");
    const naturalText = makeSpeakableNatural(joined);
    if (naturalText) {
      const resolved = resolveNaturalSpeech(naturalText, lang);
      voiceLang = resolved.lang;
      cleanItems = [{ raw: joined, speakable: resolved.text }];
    } else {
      cleanItems = [];
    }
  } else {
    cleanItems = items
      .map(s => ({ raw: s, speakable: makeSpeakable(s) }))
      .filter(x => x.speakable.length > 0);
  }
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
