// Latin → native-script transliteration for natural TTS playback.
//
// Why this exists:
//   The conlang studio stores every word as a Latin romanization (e.g.
//   "as-sa-laam" or "kā-má-tà"). When the user picks an Arabic-style or
//   Russian-style or Greek-style conlang, the chosen TTS voice is the
//   matching native voice (ar-SA, ru-RU, el-GR, …). Those voices, when
//   handed Latin characters, fall back to spelling each character out in
//   the native alphabet — which sounds nothing like flowing speech.
//
// What this does:
//   For each script family that has an installed native voice but cannot
//   read Latin chars, we transliterate the romanization into the native
//   script, character-by-character (with a few common digraphs). The
//   result is fed to the native voice, which then reads it as one
//   connected, flowing utterance — exactly the way Arabic words connect
//   their letters or Russian voices link syllables together.
//
// What this does NOT do:
//   This is APPROXIMATE phonetic transliteration, not a full romanization
//   standard (no Hans Wehr / ALA-LC / ISO 233 conformance). The goal is
//   "sounds natural in that language's prosody", not "is correct loanword
//   spelling". Linguistically wrong but auditorily plausible beats
//   correct-but-letter-spelled every time.
//
// Returns the transliterated string, or `null` if we don't have a
// transliterator for that language (caller should fall back to en-US).

type Family =
  | "arabic"      // ar, fa, ur
  | "hebrew"      // he, yi
  | "cyrillic"    // ru, uk, sr, mk, bg, be
  | "greek"       // el
  | "devanagari"  // hi, mr, sa
  | "hiragana"    // ja
  | "passthrough" // zh — pinyin reads OK on most zh voices as-is
  | null;

function familyForLang(lang: string): Family {
  const base = lang.toLowerCase().split("-")[0];
  switch (base) {
    case "ar": case "fa": case "ur":          return "arabic";
    case "he": case "yi":                     return "hebrew";
    case "ru": case "uk": case "sr":
    case "bg": case "mk": case "be":          return "cyrillic";
    case "el":                                return "greek";
    case "hi": case "mr": case "sa": case "ne": return "devanagari";
    case "ja":                                return "hiragana";
    case "zh":                                return "passthrough";
    default:                                  return null;
  }
}

// ── ARABIC (used for ar, fa, ur — close enough phonetically) ──────────────
// Process digraphs before singles. Map to letters that join naturally;
// skip combining diacritics (harakat) so the engine handles vowels itself.
function toArabic(s: string): string {
  let t = s.toLowerCase();
  // Digraphs first.
  t = t.replace(/sh/g, "ش")
       .replace(/ch/g, "ش")
       .replace(/kh/g, "خ")
       .replace(/gh/g, "غ")
       .replace(/th/g, "ث")
       .replace(/dh/g, "ذ")
       .replace(/ph/g, "ف")
       .replace(/zh/g, "ج");
  // Drop pronunciation-guide diacritics — Arabic engine will re-vowel from
  // the abjad letters it sees.
  t = t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  // Singles.
  const map: Record<string, string> = {
    a: "ا", b: "ب", c: "ك", d: "د", e: "ي", f: "ف", g: "ج",
    h: "ه", i: "ي", j: "ج", k: "ك", l: "ل", m: "م", n: "ن",
    o: "و", p: "ب", q: "ق", r: "ر", s: "س", t: "ت", u: "و",
    v: "ف", w: "و", x: "خ", y: "ي", z: "ز",
  };
  let out = "";
  for (const ch of t) {
    if (ch === " " || /[.,!?;:]/.test(ch)) { out += ch; continue; }
    out += map[ch] ?? (/[\u0600-\u06FF]/.test(ch) ? ch : "");
  }
  return out.replace(/\s+/g, " ").trim();
}

// ── HEBREW ────────────────────────────────────────────────────────────────
function toHebrew(s: string): string {
  let t = s.toLowerCase();
  t = t.replace(/sh/g, "ש")
       .replace(/ch/g, "ח")
       .replace(/ts/g, "צ")
       .replace(/kh/g, "ח")
       .replace(/th/g, "ת");
  t = t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const map: Record<string, string> = {
    a: "א", b: "ב", c: "כ", d: "ד", e: "ע", f: "פ", g: "ג",
    h: "ה", i: "י", j: "י", k: "כ", l: "ל", m: "מ", n: "נ",
    o: "ו", p: "פ", q: "ק", r: "ר", s: "ס", t: "ת", u: "ו",
    v: "ו", w: "ו", x: "כ", y: "י", z: "ז",
  };
  let out = "";
  for (const ch of t) {
    if (ch === " " || /[.,!?;:]/.test(ch)) { out += ch; continue; }
    out += map[ch] ?? (/[\u0590-\u05FF]/.test(ch) ? ch : "");
  }
  return out.replace(/\s+/g, " ").trim();
}

// ── CYRILLIC (Russian-leaning) ────────────────────────────────────────────
function toCyrillic(s: string): string {
  let t = s.toLowerCase();
  // Digraphs first — order matters (longer first).
  t = t.replace(/shch/g, "щ")
       .replace(/sch/g, "щ")
       .replace(/sh/g, "ш")
       .replace(/ch/g, "ч")
       .replace(/zh/g, "ж")
       .replace(/kh/g, "х")
       .replace(/ts/g, "ц")
       .replace(/yo/g, "ё")
       .replace(/yu/g, "ю")
       .replace(/ya/g, "я")
       .replace(/ph/g, "ф")
       .replace(/th/g, "т");
  t = t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const map: Record<string, string> = {
    a: "а", b: "б", c: "к", d: "д", e: "е", f: "ф", g: "г",
    h: "х", i: "и", j: "й", k: "к", l: "л", m: "м", n: "н",
    o: "о", p: "п", q: "к", r: "р", s: "с", t: "т", u: "у",
    v: "в", w: "в", x: "кс", y: "й", z: "з",
  };
  let out = "";
  for (const ch of t) {
    if (ch === " " || /[.,!?;:]/.test(ch)) { out += ch; continue; }
    out += map[ch] ?? (/[\u0400-\u04FF]/.test(ch) ? ch : "");
  }
  return out.replace(/\s+/g, " ").trim();
}

// ── GREEK ─────────────────────────────────────────────────────────────────
function toGreek(s: string): string {
  let t = s.toLowerCase();
  t = t.replace(/ph/g, "φ")
       .replace(/ch/g, "χ")
       .replace(/th/g, "θ")
       .replace(/ps/g, "ψ")
       .replace(/sh/g, "σ")
       .replace(/kh/g, "χ");
  t = t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const map: Record<string, string> = {
    a: "α", b: "β", c: "κ", d: "δ", e: "ε", f: "φ", g: "γ",
    h: "η", i: "ι", j: "ι", k: "κ", l: "λ", m: "μ", n: "ν",
    o: "ο", p: "π", q: "κ", r: "ρ", s: "σ", t: "τ", u: "υ",
    v: "β", w: "β", x: "ξ", y: "υ", z: "ζ",
  };
  let out = "";
  for (const ch of t) {
    if (ch === " " || /[.,!?;:]/.test(ch)) { out += ch; continue; }
    out += map[ch] ?? (/[\u0370-\u03FF]/.test(ch) ? ch : "");
  }
  // Final-sigma: lower-case σ at end of word becomes ς for naturalness.
  out = out.replace(/σ(?=\s|[.,!?;:]|$)/g, "ς");
  return out.replace(/\s+/g, " ").trim();
}

// ── DEVANAGARI (used for Hindi voice — simplified) ─────────────────────────
// Real Devanagari uses dependent vowel signs (matras) attached to consonants.
// To keep this file maintainable we use a CV-syllable-aware pass: each
// consonant letter followed by a vowel emits "<consonant><matra>"; consonants
// not followed by a vowel get the inherent virama (्) so they still join.
function toDevanagari(s: string): string {
  let t = s.toLowerCase();
  // Common digraphs map to compound consonants.
  t = t.replace(/sh/g, "Ш")     // marker for श
       .replace(/ch/g, "Ч")     // marker for च
       .replace(/kh/g, "К")     // marker for ख
       .replace(/gh/g, "Г")     // marker for घ
       .replace(/th/g, "Т")     // marker for थ
       .replace(/dh/g, "Д")     // marker for ध
       .replace(/ph/g, "Ф")     // marker for फ
       .replace(/bh/g, "Б")     // marker for भ
       .replace(/jh/g, "Ж");    // marker for झ
  t = t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  const consonants: Record<string, string> = {
    b: "ब", c: "क", d: "द", f: "फ", g: "ग", h: "ह", j: "ज",
    k: "क", l: "ल", m: "म", n: "न", p: "प", q: "क", r: "र",
    s: "स", t: "त", v: "व", w: "व", x: "क्ष", y: "य", z: "ज",
    Ш: "श", Ч: "च", К: "ख", Г: "घ", Т: "थ", Д: "ध",
    Ф: "फ", Б: "भ", Ж: "झ",
  };
  // Matras (dependent vowel signs) attach to a preceding consonant.
  // The implicit "a" after a consonant uses NO matra (Devanagari convention).
  const matra: Record<string, string> = {
    a: "", i: "ि", u: "ु", e: "े", o: "ो",
  };
  // Independent vowels (used at start of syllable / after another vowel).
  const indep: Record<string, string> = {
    a: "अ", i: "इ", u: "उ", e: "ए", o: "ओ",
  };
  const VIRAMA = "्";

  let out = "";
  let lastWasConsonant = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === " " || /[.,!?;:]/.test(ch)) {
      if (lastWasConsonant) { out += VIRAMA; lastWasConsonant = false; }
      out += ch;
      continue;
    }
    if (consonants[ch]) {
      if (lastWasConsonant) out += VIRAMA;
      out += consonants[ch];
      lastWasConsonant = true;
    } else if (matra[ch]) {
      if (lastWasConsonant) {
        out += matra[ch];
        lastWasConsonant = false;
      } else {
        out += indep[ch];
      }
    } else if (/[\u0900-\u097F]/.test(ch)) {
      out += ch;
    }
    // unknown chars dropped
  }
  if (lastWasConsonant) out += VIRAMA;
  return out.replace(/\s+/g, " ").trim();
}

// ── HIRAGANA (used for Japanese voice) ────────────────────────────────────
// CV-syllable based: for each consonant we look at the next vowel and emit
// the matching kana glyph. Lone consonants get the closest "u"-row kana.
function toHiragana(s: string): string {
  let t = s.toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  // Romaji-style digraphs we want to preserve before syllable splitting:
  //   sh, ch, ts, kk-style geminates (skipped for simplicity).

  const KANA: Record<string, string> = {
    a: "あ", i: "い", u: "う", e: "え", o: "お",
    ka: "か", ki: "き", ku: "く", ke: "け", ko: "こ",
    sa: "さ", si: "し", shi: "し", su: "す", se: "せ", so: "そ",
    ta: "た", ti: "ち", chi: "ち", tu: "つ", tsu: "つ", te: "て", to: "と",
    na: "な", ni: "に", nu: "ぬ", ne: "ね", no: "の",
    ha: "は", hi: "ひ", hu: "ふ", fu: "ふ", he: "へ", ho: "ほ",
    ma: "ま", mi: "み", mu: "む", me: "め", mo: "も",
    ya: "や", yu: "ゆ", yo: "よ",
    ra: "ら", ri: "り", ru: "る", re: "れ", ro: "ろ",
    la: "ら", li: "り", lu: "る", le: "れ", lo: "ろ", // l→r approximation
    wa: "わ", wo: "を", n: "ん", m: "ん",
    ga: "が", gi: "ぎ", gu: "ぐ", ge: "げ", go: "ご",
    za: "ざ", zi: "じ", ji: "じ", zu: "ず", ze: "ぜ", zo: "ぞ",
    da: "だ", di: "ぢ", du: "づ", de: "で", do: "ど",
    ba: "ば", bi: "び", bu: "ぶ", be: "べ", bo: "ぼ",
    pa: "ぱ", pi: "ぴ", pu: "ぷ", pe: "ぺ", po: "ぽ",
    sha: "しゃ", shu: "しゅ", sho: "しょ",
    cha: "ちゃ", chu: "ちゅ", cho: "ちょ",
    kya: "きゃ", kyu: "きゅ", kyo: "きょ",
  };

  let out = "";
  let i = 0;
  while (i < t.length) {
    const ch = t[i];
    if (ch === " " || /[.,!?;:]/.test(ch)) { out += ch; i++; continue; }
    // Try 3-char then 2-char then 1-char.
    const tri = t.slice(i, i + 3);
    const di  = t.slice(i, i + 2);
    if (KANA[tri]) { out += KANA[tri]; i += 3; continue; }
    if (KANA[di])  { out += KANA[di];  i += 2; continue; }
    if (KANA[ch])  { out += KANA[ch];  i += 1; continue; }
    // Lone consonant — pad with "u" kana approximation.
    const padded = ch + "u";
    if (KANA[padded]) { out += KANA[padded]; i += 1; continue; }
    if (/[\u3040-\u309F]/.test(ch)) { out += ch; }
    i += 1;
  }
  return out.replace(/\s+/g, " ").trim();
}

/**
 * Transliterate a Latin-romanization string into the native script of the
 * given BCP-47 language. Returns null when we don't have a transliterator
 * (caller should fall back to en-US for natural-mode playback).
 *
 * The input is expected to have already been normalized by
 * makeSpeakableNatural() (no syllable hyphens, lowercase, words separated
 * by single spaces).
 */
export function transliterateForLang(text: string, lang: string): string | null {
  if (!text) return null;
  const fam = familyForLang(lang);
  if (!fam) return null;
  if (fam === "passthrough") return text;
  switch (fam) {
    case "arabic":     return toArabic(text);
    case "hebrew":     return toHebrew(text);
    case "cyrillic":   return toCyrillic(text);
    case "greek":      return toGreek(text);
    case "devanagari": return toDevanagari(text);
    case "hiragana":   return toHiragana(text);
    default:           return null;
  }
}

/** True if we have a script-aware native voice path for this language. */
export function hasNativeScriptForLang(lang: string): boolean {
  const fam = familyForLang(lang);
  return fam !== null;
}
