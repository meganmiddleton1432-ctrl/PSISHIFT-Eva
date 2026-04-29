// Voice-chat helpers built on top of the Web Speech API.
//
// We expose two things:
//   - createRecognizer(): a small wrapper around SpeechRecognition that
//     surfaces interim + final transcripts via a callback API and tolerates
//     the webkit-prefixed implementation.
//   - speakNatural(): picks the most "natural / neural" voice available for
//     the requested BCP-47 language and speaks the text with sensible rate /
//     pitch defaults, so Eva's spoken reply sounds clear and tonal.
//
// We deliberately keep this independent of conlang-tts.ts: that file is tuned
// for spelling out one syllable at a time. This file is for normal sentences.

// ── Recognition ───────────────────────────────────────────────────────────

type SR = any; // SpeechRecognition is not in lib.dom.d.ts everywhere

export interface VoiceRecognizer {
  start: (lang?: string) => void;
  stop: () => void;
  abort: () => void;
  isSupported: boolean;
}

export interface RecognizerCallbacks {
  onInterim?: (text: string) => void;
  onFinal?: (text: string) => void;
  onError?: (err: string) => void;
  onStart?: () => void;
  onEnd?: () => void;
}

export function isRecognitionSupported(): boolean {
  if (typeof window === "undefined") return false;
  return !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
}

export function createRecognizer(cbs: RecognizerCallbacks): VoiceRecognizer {
  const supported = isRecognitionSupported();
  let rec: SR | null = null;

  function build(lang: string): SR | null {
    const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Ctor) return null;
    const r: SR = new Ctor();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.onstart = () => cbs.onStart?.();
    r.onend = () => cbs.onEnd?.();
    r.onerror = (ev: any) => cbs.onError?.(ev?.error || "speech-error");
    r.onresult = (ev: any) => {
      let interim = "";
      let final = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const transcript = res[0]?.transcript ?? "";
        if (res.isFinal) final += transcript;
        else interim += transcript;
      }
      if (interim) cbs.onInterim?.(interim);
      if (final) cbs.onFinal?.(final);
    };
    return r;
  }

  return {
    isSupported: supported,
    start(lang = "en-US") {
      if (!supported) return;
      if (rec) {
        try { rec.stop(); } catch { /* noop */ }
      }
      rec = build(lang);
      try { rec?.start(); } catch (e: any) {
        cbs.onError?.(e?.message || "failed-to-start");
      }
    },
    stop() {
      try { rec?.stop(); } catch { /* noop */ }
    },
    abort() {
      try { rec?.abort(); } catch { /* noop */ }
    },
  };
}

// ── TTS: pick best voice & speak naturally ────────────────────────────────

let voicesCache: SpeechSynthesisVoice[] = [];

function refreshVoices() {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  const v = window.speechSynthesis.getVoices();
  if (v.length) voicesCache = v;
}

if (typeof window !== "undefined" && window.speechSynthesis) {
  refreshVoices();
  window.speechSynthesis.addEventListener?.("voiceschanged", refreshVoices);
}

export function listVoices(): SpeechSynthesisVoice[] {
  if (!voicesCache.length) refreshVoices();
  return voicesCache.slice();
}

// "Natural" / "Neural" / "Premium" voices score highest. Then non-local
// (cloud) voices generally beat the bundled robotic ones. Tie-broken by
// preferring the exact requested locale.
const NATURAL_HINTS = [
  "natural", "neural", "premium", "online", "wavenet",
  "studio", "polyglot", "journey",
];
const KNOWN_NATURAL_NAMES = [
  // Common names across Chrome / Edge / Safari that sound human-like.
  "google", "aria", "jenny", "guy", "ava", "andrew", "emma",
  "samantha", "karen", "daniel", "alex",
];

function voiceScore(v: SpeechSynthesisVoice, lang: string): number {
  const name = v.name.toLowerCase();
  const vlang = v.lang.toLowerCase();
  const want = lang.toLowerCase();
  const wantBase = want.split("-")[0];
  let score = 0;
  if (vlang === want) score += 100;
  else if (vlang.startsWith(wantBase + "-")) score += 60;
  else if (vlang.split(/[-_]/)[0] === wantBase) score += 40;
  for (const h of NATURAL_HINTS) if (name.includes(h)) score += 25;
  for (const n of KNOWN_NATURAL_NAMES) if (name.includes(n)) score += 10;
  if (!v.localService) score += 8; // cloud voices are usually higher quality
  if (v.default) score += 2;
  return score;
}

export function pickNaturalVoice(lang: string): SpeechSynthesisVoice | undefined {
  const all = listVoices();
  if (!all.length) return undefined;
  let best: SpeechSynthesisVoice | undefined;
  let bestScore = -Infinity;
  for (const v of all) {
    const s = voiceScore(v, lang);
    if (s > bestScore) {
      bestScore = s;
      best = v;
    }
  }
  return best;
}

export interface SpeakOptions {
  lang?: string;
  voiceURI?: string;       // explicit override (from a dropdown, etc.)
  rate?: number;
  pitch?: number;
  volume?: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (err: string) => void;
}

/**
 * Speak a full sentence naturally — does NOT chop into per-syllable pauses
 * (that's `speak()` in conlang-tts.ts, which is for spelling out alphabet).
 * Picks the most natural voice for the requested language.
 */
export function speakNatural(text: string, opts: SpeakOptions = {}): void {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  const t = (text || "").trim();
  if (!t) return;

  const lang = opts.lang || "en-US";
  window.speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(t);
  utt.lang = lang;
  utt.rate = opts.rate ?? 1.0;
  utt.pitch = opts.pitch ?? 1.0;
  utt.volume = opts.volume ?? 1.0;

  let chosen: SpeechSynthesisVoice | undefined;
  if (opts.voiceURI) {
    chosen = listVoices().find((v) => v.voiceURI === opts.voiceURI);
  }
  if (!chosen) chosen = pickNaturalVoice(lang);
  if (chosen) utt.voice = chosen;

  if (opts.onStart) utt.onstart = () => opts.onStart!();
  if (opts.onEnd) utt.onend = () => opts.onEnd!();
  if (opts.onError) utt.onerror = (e: any) => opts.onError!(e?.error || "tts-error");

  window.speechSynthesis.speak(utt);
}

export function cancelSpeaking(): void {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  try { window.speechSynthesis.cancel(); } catch { /* noop */ }
}

export function isSpeaking(): boolean {
  if (typeof window === "undefined" || !window.speechSynthesis) return false;
  return window.speechSynthesis.speaking;
}
