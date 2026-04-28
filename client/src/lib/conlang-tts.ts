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

export function speak(text: string, lang = "en-US") {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  if (!text || !text.trim()) return;
  const speakable = makeSpeakable(text);
  if (!speakable) return;

  window.speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(speakable);
  utt.lang = lang;
  utt.rate = RATE_BY_LANG[lang] ?? 0.9;
  utt.pitch = PITCH_BY_LANG[lang] ?? 1.0;
  utt.volume = 1.0; // loud and clear
  const v = pickVoice(lang);
  if (v) utt.voice = v;
  window.speechSynthesis.speak(utt);
}
