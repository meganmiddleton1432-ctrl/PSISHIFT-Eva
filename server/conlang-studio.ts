import fs from 'fs';
import path from 'path';
import OpenAI from 'openai';
import { compileSvgPath, applyScriptModifier, type ConlangStroke } from './conlang-engine';
import { getHskWordlist, type HskWord } from './hsk-wordlist';
import { getLangBank } from './conlang-phonemes-by-language';
import {
  hasMiddleEasternInspiration,
  lookupRealWord,
  lookupMeaningByRoman,
  syllabifyRom,
} from './conlang-real-vocab';

const DATA_DIR = path.join(process.cwd(), 'data');
const STUDIO_FILE = path.join(DATA_DIR, 'conlang-studio.json');

// ── Types ──────────────────────────────────────────────────────────────────

export interface StudioSymbol {
  id: string;
  romanization: string;   // 1-3 syllable pronunciation e.g. "ka", "miru"
  meaning: string;         // Core concept e.g. "water, flow, movement"
  phoneme: string;         // IPA e.g. /kɑː/
  ttsText: string;         // Text fed to TTS engine
  category: string;        // nature | action | concept | quantity | grammar
  strokes: ConlangStroke[];
  svgPath: string;
}

export interface DictionaryEntry {
  id: string;
  word: string;            // romanized conlang word
  english: string;         // English translation
  level: 1 | 2 | 3 | 4 | 5 | 6;
  partOfSpeech: string;
  pronunciation: string;   // full pronunciation guide
  symbolIds: string[];     // which alphabet symbols compose this
  example: { conlang: string; english: string };
}

export interface GrammarRule {
  id: string;
  category: string;        // word-order | negation | tense | case | agreement | etc.
  name: string;
  rule: string;
  description: string;
  example: { conlang: string; english: string };
}

export interface Particle {
  id: string;
  symbolId: string;          // ref to StudioSymbol.id (used to render glyph)
  romanization: string;
  pronunciation: string;     // human-readable pronunciation guide
  ttsText: string;           // engine-friendly spelling for Web Speech
  function: string;          // e.g. "possessive marker", "sentence-final question"
  whenToUse: string;         // 1-2 sentence usage guidance
  position: 'sentence-final' | 'sentence-initial' | 'noun-suffix' | 'verb-suffix' | 'between-words';
  examples: { conlang: string; english: string }[];
}

export interface SyntaxGuide {
  wordOrder: string;
  title: string;
  pattern: string;           // e.g. "Subject + Object + Verb"
  overview: string;          // 2-3 sentence overview
  rules: string[];           // 4-6 bullet rules
  examples: { conlang: string; english: string; breakdown: string }[];
  pitfalls: string[];        // 2-3 common mistakes
}

export interface ConlangStudioData {
  id: string;
  languageName: string;
  languageDescription: string;
  inspirations: string[];
  scriptStyle: string;
  wordOrder: string;
  toneLanguage: boolean;
  phonologyNotes: string;
  ttsLang: string;          // BCP-47 for TTS voice
  /** When true, ttsLang was deliberately chosen (by Eva or by an explicit
   *  user/setup override) and must not be silently overwritten by the
   *  family-based migration on next load. */
  ttsLangPinned?: boolean;
  /** Optional name for the writing system itself (e.g. "Spiral Hand").
   *  Set when Eva designs the language; otherwise unused. */
  scriptName?: string;
  /** Eva-invented modifier that decorates every glyph's strokes with a
   *  signature ornament (orbital halo, spiral tail, tendril, dot-stipple,
   *  slash-mark, etc.). One of the values listed in EVA_SCRIPT_MODIFIERS.
   *  Lets Eva put a unique stylistic stamp on her writing system that goes
   *  beyond the 11 base script-style families. */
  scriptModifier?: string;
  /** Eva-authored 1-2 sentence description of how the writing system
   *  visually feels (e.g. "Glyphs swirl like wind around a still center,
   *  each one anchored by a tiny halo of dots."). Free-form. */
  scriptDescription?: string;
  symbols: StudioSymbol[];
  grammar: GrammarRule[];
  particles: Particle[];
  syntaxGuide: SyntaxGuide | null;
  dictionary: DictionaryEntry[];
  status: 'setup' | 'symbols' | 'grammar' | 'dictionary' | 'complete';
  createdAt: number;
  lastModified: number;
  /** Schema marker for the tonal-mark migration. Bumped each time the tone
   *  application logic changes in a way that should retroactively re-tonify
   *  every stored pronunciation. v3: pickToneClass and pickTtsLang now honour
   *  the explicit `toneLanguage` toggle, so every existing studio that had
   *  the toggle on (with non-tonal inspirations) needs its pronunciations
   *  re-generated as a real tonal system. */
  pronunciationVersion?: number;
  /** Schema marker for the per-family glyph enrichment pass. Bumped to 2
   *  once every stored symbol has had family-appropriate decorative
   *  strokes (serifs, brush-ticks, harakat, ogham notches, etc.) layered
   *  on top of the base template. Idempotent — only runs when missing
   *  or below the current `GLYPH_COMPLEXITY_VERSION`. */
  glyphComplexityVersion?: number;
  /** Bumped every time the user clicks "Regenerate alphabet". Mixed into
   *  both the semantics RNG (romanization / meaning picks) and the SVG
   *  generator (template selection + stroke jitter) so each regenerate
   *  produces a fresh-looking alphabet that is still internally unique
   *  per-index. Defaults to 0 / treated as 0 when missing. */
  regenSeed?: number;
  /** True when Eva is the designer of this language. Either the user
   *  hit "Let Eva decide" at setup (`letEvaDecide === true`) or used
   *  the "Let Eva invent from scratch" mode (empty inspirations).
   *  Eva-designed alphabets skip `composeForStyle` and
   *  `applyScriptModifier` so every glyph stands on its own as a unique
   *  hand-drawn shape rather than wearing a shared script frame
   *  (square block, cartouche, top bar, etc.) or repeating ornament. */
  evaDesigned?: boolean;
}

/** Bump this when `enrichSymbolStrokes` changes in a way that should
 *  force every existing symbol to re-enrich on next load.
 *  v5: every existing glyph gets `composeForStyle` layered on top so that
 *  the stored alphabet visually expresses its chosen script style
 *  (shirorekha bar for abugida, oval cartouche for hieroglyphic, vertical
 *  stave + branches for runic, block frame for featural, etc.).
 *  v6: re-compile every existing svgPath through the updated
 *  `compileSvgPath` so big hollow placeholder rings/loops are converted
 *  into stylized petal-clusters and open curls.
 *  v7: invent-from-scratch alphabets (no inspirations) skip composeForStyle
 *  and applyScriptModifier, and rotate through the full family pool per
 *  glyph index so every glyph reads as its own unique hand-drawn shape
 *  with no shared frame or ornament.
 *  v9: extends the same skip to "Let Eva decide" alphabets (`evaDesigned`).
 *  Existing Eva-designed alphabets re-render through generateSymbolSVG
 *  with the flag set so any pre-v9 glyph that was wearing a shared
 *  square block / cartouche / shirorekha bar from composeForStyle drops
 *  it on next load. Inspired non-Eva alphabets are left untouched.
 *  v10: cjkChar drops the closed 4-line square frame templates (口 / 月 /
 *  日 / 田 / 中 from kuang()) in favor of open-form radicals (力 / 也 / 之 /
 *  米 / 又). Existing CJK-family alphabets re-render through
 *  generateSymbolSVG so the user no longer sees rows of glyphs with a
 *  uniform square box drawn around the inner strokes.
 *  v11: africanChar (cases 4, 11) and polynesianChar (cases 0, 1, 6) drop
 *  their dot-only templates that rendered as scattered "+" or "..." marks
 *  with no connecting strokes. Replaced with stroke + dot combinations
 *  (X cross + center dot, ring + 3 spokes, triangle + dot, bar + 3 dots,
 *  X + 4 corner dots) so every glyph reads as a connected shape. Existing
 *  Eva-original (empty inspirations) alphabets and African / Polynesian
 *  alphabets re-render so the floating-mark glyphs are replaced.
 * v12: User reported every glyph in an alphabet looks "generally the same"
 *  regardless of inspiration choice. Two changes give every glyph a
 *  hand-drawn / sound-matched signature so the alphabet reads as if Eva
 *  meditated on each one and drew it on the fly:
 *   1. NEW phoneme-driven stroke layer (`phonemeStrokes`): every glyph
 *      gets 2-4 strokes derived from its romanization. Vowels emit soft
 *      curves, plosives a sharp kink, fricatives a wavy zigzag, nasals
 *      a loop, liquids an S-curve. Position and size are hashed off the
 *      romanization so "ka" and "ki" look distinct even with the same
 *      family / template. Applied to every alphabet (inspired,
 *      Eva-designed, and invent-from-scratch).
 *   2. The abugida / devanagari / abjad structural frames now vary the
 *      headline bar's y-position (3..18, was 9..11), length (40-100% of
 *      the cell), and shape (~30% chance of a gentle arc instead of a
 *      flat line). The bar is no longer a uniform stripe across every
 *      glyph in the row.
 *  Migration re-renders every alphabet through generateSymbolSVG so all
 *  existing languages pick up the new look.
 * v13: User reported the v12 phoneme layer fixed the body uniqueness but
 *  the structural frames still made every glyph in an Indic / Arabic
 *  alphabet read as the same letter from a distance, because the shared
 *  `topBar()` (indicChar) and `baseline()` / `flatBase()` (arabicChar)
 *  helpers landed at fixed y-positions on every glyph. Now those helpers
 *  pull a per-call delta from the seeded rnd:
 *   - `topBar` y varies 14..30 (was fixed 26), length 60-100% of 80,
 *     ~25% chance of swapping the line for a gentle arc, ~15% chance
 *     of a small upward tilt. Every Indic glyph in the row gets a
 *     uniquely placed top stripe instead of all sharing one stripe.
 *   - `baseline` and `flatBase` y vary 52..64 (were fixed 58 / 60),
 *     ~20% chance of an arched baseline, ~10% chance of a broken
 *     two-segment baseline. Same per-glyph variability as the bar.
 *  Migration re-renders every alphabet through generateSymbolSVG. */
export const GLYPH_COMPLEXITY_VERSION = 15;

// East / Southeast Asian inspiration gating + Asian-mode targets are now
// defined once in `shared/utils/asian-inspirations.ts` so the server route,
// the symbol generator, and the React client all read the exact same set
// of language names. Re-exported here so existing imports keep working.
export { isAsianOnly, ASIAN_SYMBOL_TARGET, ASIAN_SYMBOL_CAP } from '../shared/utils/asian-inspirations';

// ── Persistence ────────────────────────────────────────────────────────────

function defaultStudio(): ConlangStudioData {
  return {
    id: `studio-${Date.now()}`,
    languageName: '',
    languageDescription: '',
    inspirations: [],
    scriptStyle: 'auto',
    wordOrder: 'SOV',
    toneLanguage: false,
    phonologyNotes: '',
    ttsLang: 'en-US',
    symbols: [],
    grammar: [],
    particles: [],
    syntaxGuide: null,
    dictionary: [],
    status: 'setup',
    createdAt: Date.now(),
    lastModified: Date.now(),
  };
}

export function loadStudio(): ConlangStudioData {
  try {
    if (fs.existsSync(STUDIO_FILE)) {
      const raw = fs.readFileSync(STUDIO_FILE, 'utf-8');
      const data = JSON.parse(raw) as ConlangStudioData;
      // One-time, cheap migration: convert legacy "big black dot" strokes
      // into the language's signature ornament so existing alphabets pick
      // up the new look without forcing a manual regeneration. Only does
      // anything when an old `dot` stroke is found; subsequent saves
      // persist the converted strokes so this becomes a no-op.
      const ornamented = migrateLegacyDots(data);
      // Layer per-family decorative strokes (brush-ticks, serifs, harakat,
      // ogham notches, …) onto every existing symbol so old alphabets pick
      // up the new visual complexity without forcing a regeneration.
      // Idempotent — only runs when `glyphComplexityVersion` is below
      // `GLYPH_COMPLEXITY_VERSION`.
      const enriched = migrateEnrichSymbols(ornamented);
      // Inject articles + auxiliaries into existing dictionaries that pre-date
      // the article/tense expansion. Idempotent: skips entries that already
      // exist for the same (english, partOfSpeech) pair.
      const withWords = migrateInjectFunctionWords(enriched);
      // Trim any oversized L6 (massive WordNet) dictionary down to
      // MASSIVE_DICT_CAP and strip examples on those entries, so the
      // /api/studio/conlang response stays small enough for the browser
      // to load. Idempotent — only runs when a save predates the cap.
      const trimmed = migrateCapMassiveDictionary(withWords);
      // One-time pass: re-render every existing symbol's `svgPath` through
      // the updated handwritten compiler so previously-saved alphabets
      // pick up the new hand-drawn wobble without forcing the user to
      // regenerate symbols. Idempotent via a stamp on the studio data.
      const handwritten = migrateRehumanizeSymbolPaths(trimmed);
      // Fully regenerate any symbol whose stored strokes still include arc
      // or mark types (from older engine versions). Runs after the svgPath
      // recompile so the final stored data has only curve/line strokes.
      const arcFixed = migrateRemoveArcStrokes(handwritten);
      // Re-derive ttsLang from current (inspirations, scriptStyle) so the
      // chosen voice always matches the conlang's chosen writing system.
      // This brings older saved studios in line with the script-style
      // matching logic without forcing the user to re-open Setup.
      return migrateTtsLangToMatchScript(arcFixed);
    }
  } catch (e: any) {
    console.error('[ConlangStudio] Load failed:', e.message);
  }
  return defaultStudio();
}

// One-time migration: add the new function words (articles, auxiliaries) to
// existing dictionaries so users see articles/tense helpers without needing
// to regenerate. Words are appended at level 1 with stable IDs derived from
// the english source, so re-running this is a no-op.
const NEW_FUNCTION_WORDS: Array<{ en: string; pos: string }> = [
  { en: 'a',     pos: 'article' },
  { en: 'an',    pos: 'article' },
  { en: 'the',   pos: 'article' },
  { en: 'this',  pos: 'article' },
  { en: 'that',  pos: 'article' },
  { en: 'these', pos: 'article' },
  { en: 'those', pos: 'article' },
  { en: 'will',   pos: 'auxiliary' },
  { en: 'would',  pos: 'auxiliary' },
  { en: 'can',    pos: 'auxiliary' },
  { en: 'could',  pos: 'auxiliary' },
  { en: 'may',    pos: 'auxiliary' },
  { en: 'might',  pos: 'auxiliary' },
  { en: 'must',   pos: 'auxiliary' },
  { en: 'should', pos: 'auxiliary' },
  { en: 'did',    pos: 'auxiliary' },
];

function migrateInjectFunctionWords(data: ConlangStudioData): ConlangStudioData {
  if (!data.dictionary || data.dictionary.length === 0) return data;
  if (!data.symbols || data.symbols.length === 0) return data;
  // Index existing entries by (english + pos) so we never overwrite or duplicate.
  const seen = new Set<string>();
  for (const e of data.dictionary) seen.add(`${e.english.toLowerCase()}::${e.partOfSpeech}`);
  const toneClass = pickToneClass(data.inspirations, data.toneLanguage);
  const additions: DictionaryEntry[] = [];
  // Per-level counters for stable IDs that don't collide with the existing
  // generator's "w<level><idNum>" scheme.
  let counter = 0;
  for (const fw of NEW_FUNCTION_WORDS) {
    if (seen.has(`${fw.en}::${fw.pos}`)) continue;
    const built = buildConlangWord(fw.en, data.symbols, fw.pos, 1, toneClass, data.inspirations ?? []);
    const exampleRnd = mulberry32(hashString(fw.en + ':ex:fw'));
    const example = buildExample(built.word, fw.en, fw.pos, data.symbols, exampleRnd);
    counter++;
    additions.push({
      id: `wfw${String(counter).padStart(4, '0')}`,
      word: built.word,
      english: fw.en,
      level: 1,
      partOfSpeech: fw.pos,
      pronunciation: built.pronunciation,
      symbolIds: built.symbolIds,
      example,
    });
  }
  if (additions.length === 0) return data;
  const migrated: ConlangStudioData = { ...data, dictionary: [...data.dictionary, ...additions] };
  try { saveStudio(migrated); } catch { /* best-effort; non-fatal */ }
  console.log(`[ConlangStudio] Injected ${additions.length} new function-word entries (articles/auxiliaries)`);
  return migrated;
}

// One-time migration: trim oversized L6 (massive WordNet) dictionaries down to
// MASSIVE_DICT_CAP entries and strip their `example` field. Earlier versions
// of generateDictionary() persisted ~78k L6 entries with examples, producing
// 30+ MB studio files that froze the browser. Idempotent: only rewrites the
// save when at least one L6 entry would be dropped or stripped.
function migrateCapMassiveDictionary(data: ConlangStudioData): ConlangStudioData {
  if (!data.dictionary || data.dictionary.length === 0) return data;

  let l6Seen = 0;
  let droppedCount = 0;
  let strippedCount = 0;
  const trimmed: DictionaryEntry[] = [];

  for (const e of data.dictionary) {
    if (e.level === 6) {
      l6Seen++;
      if (l6Seen > MASSIVE_DICT_CAP) { droppedCount++; continue; }
      if (e.example) {
        // Strip the example sentence from L6 entries (kept on L1-L5).
        const { example, ...rest } = e;
        strippedCount++;
        trimmed.push(rest as DictionaryEntry);
        continue;
      }
    }
    trimmed.push(e);
  }

  if (droppedCount === 0 && strippedCount === 0) return data;

  const migrated: ConlangStudioData = { ...data, dictionary: trimmed };
  try { saveStudio(migrated); } catch { /* best-effort; non-fatal */ }
  console.log(`[ConlangStudio] Trimmed dictionary: dropped ${droppedCount} L6 entries beyond cap (${MASSIVE_DICT_CAP}), stripped examples from ${strippedCount} L6 entries`);
  return migrated;
}

// One-time migration: re-render every symbol's `svgPath` through the
// updated handwritten compiler so older alphabets pick up the new
// hand-drawn wobble (per-stroke perturbation, endpoint hooks, etc.)
// without forcing a manual symbol regeneration. Idempotent: tracked
// by `handwrittenPathsVersion` on the studio data — bump to re-run.
const HANDWRITTEN_PATHS_VERSION = 3; // v3: fully regenerate symbols with arc/mark strokes
function migrateRehumanizeSymbolPaths(data: ConlangStudioData): ConlangStudioData {
  if ((data as any).handwrittenPathsVersion === HANDWRITTEN_PATHS_VERSION) return data;
  if (!data.symbols || data.symbols.length === 0) {
    const stamped: ConlangStudioData = { ...data, handwrittenPathsVersion: HANDWRITTEN_PATHS_VERSION } as any;
    try { saveStudio(stamped); } catch { /* best-effort */ }
    return stamped;
  }
  const updated = data.symbols.map((sym) => ({
    ...sym,
    svgPath: compileSvgPath(sym.strokes ?? []),
  }));
  const migrated: ConlangStudioData = {
    ...data,
    symbols: updated,
    handwrittenPathsVersion: HANDWRITTEN_PATHS_VERSION,
  } as any;
  try { saveStudio(migrated); } catch { /* best-effort */ }
  console.log(`[ConlangStudio] Rehumanized ${updated.length} symbol paths to handwritten v${HANDWRITTEN_PATHS_VERSION}`);
  return migrated;
}

// One-time migration: fully regenerate any symbol that still has arc or
// mark type strokes, replacing its stored strokes and svgPath with output
// from the current engine templates (which now use only curve/line strokes).
// Idempotent — after this runs, no symbol has arc/mark strokes, so the
// `hasArcs` check is false and this function returns immediately on all
// subsequent calls.
function migrateRemoveArcStrokes(data: ConlangStudioData): ConlangStudioData {
  const hasArcs = (data.symbols ?? []).some(s =>
    (s.strokes ?? []).some(st => st.type === 'arc' || st.type === 'mark'),
  );
  if (!hasArcs) return data;

  // Strip arc and mark strokes directly from each symbol's stroke list and
  // recompile svgPath. This is simpler and safer than calling generateSymbolSVG,
  // which would produce new arc/mark strokes from templates that still have them.
  let removed = 0;
  const updated = (data.symbols ?? []).map(sym => {
    const clean = (sym.strokes ?? []).filter(
      st => st.type !== 'arc' && st.type !== 'mark',
    );
    if (clean.length === (sym.strokes ?? []).length) return sym;
    removed += (sym.strokes ?? []).length - clean.length;
    return { ...sym, strokes: clean, svgPath: compileSvgPath(clean) };
  });
  const migrated: ConlangStudioData = { ...data, symbols: updated };
  try { saveStudio(migrated); } catch { /* best-effort */ }
  console.log(`[ConlangStudio] Stripped ${removed} arc/mark strokes from ${updated.length} symbols`);
  return migrated;
}

// ── Per-family glyph enrichment ────────────────────────────────────────────
// Layers extra family-appropriate decorative strokes on top of an existing
// symbol's base template — calligraphic brush-ticks for CJK, harakat marks
// for Arabic, serifs for Cyrillic/Greek, ogham notches for Celtic, etc. —
// so the same alphabet looks visibly more elaborate, more intentional, and
// more like a real human-designed script. Deterministic per `symbolId`.
//
// Additions are placed in glyph-corner / margin space and are NOT pushed
// through `applyStyleHint`; they live alongside the body and the small
// slant mismatch reads as natural decorative offset.
function enrichSymbolStrokes(
  strokes: ConlangStroke[],
  family: StyleFamily,
  hint: StyleHint,
  symbolId: string,
): ConlangStroke[] {
  // v3 seed → re-derives ornaments now that families add radical-style
  // composition and per-stroke flicks. Existing alphabets pick this up
  // automatically through the GLYPH_COMPLEXITY_VERSION bump.
  const seed = hashString('enrich:v3:' + family + ':' + symbolId);
  const rnd = seededRng(seed);
  const j = (range = 1.5) => (rnd() * 2 - 1) * range;
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)];
  const extras: ConlangStroke[] = [];

  // Pick a "deep" weight that complements the body. We bias slightly thinner
  // than `hint.weightBias` so ornaments read as accents rather than competing
  // with the main strokes.
  const accent: 'thin' | 'medium' | 'thick' =
    hint.weightBias === 'thick' ? 'medium' : 'thin';

  switch (family) {
    case 'cjk': {
      // Build a multi-radical Han-style ideograph. Real Chinese / Japanese
      // / Korean characters are composed from 2-3 distinct radicals stacked
      // or set side-by-side, with brush flicks at every stroke ending and
      // a few diǎn (dot strokes). We layer that structure on top of the
      // base body so every CJK glyph reads as a dense, multi-stroke
      // ideograph instead of a single brush mark.

      // 1) Brush entry tick + outgoing flick on EVERY body line that has
      //    real coordinates. This is what makes a Chinese stroke read as
      //    a brush stroke rather than a pen line.
      const lines = strokes.filter(s =>
        s.type === 'line' && s.x1 != null && s.y1 != null && s.x2 != null && s.y2 != null
      );
      for (const ln of lines) {
        const x1 = ln.x1!, y1 = ln.y1!, x2 = ln.x2!, y2 = ln.y2!;
        // Direction vector — flick perpendicular to the stroke at the start
        // and a thicker outgoing flick (na 捺) at the end.
        const dx = x2 - x1, dy = y2 - y1;
        const len = Math.max(0.001, Math.sqrt(dx * dx + dy * dy));
        const nx = -dy / len, ny = dx / len;          // perpendicular
        const tx = dx / len,  ty = dy / len;          // tangent
        // Entry tick — small perpendicular hairline at the start.
        extras.push({
          type: 'line',
          x1: x1 + nx * 1.6 + j(0.6), y1: y1 + ny * 1.6 + j(0.6),
          x2: x1 - nx * 1.6 + j(0.6), y2: y1 - ny * 1.6 + j(0.6),
          weight: 'thin',
        });
        // Outgoing flick — angled tail off the endpoint, like a 捺 / 撇.
        extras.push({
          type: 'line',
          x1: x2 + j(0.5), y1: y2 + j(0.5),
          x2: x2 + tx * 4 - nx * 2.5 + j(), y2: y2 + ty * 4 - ny * 2.5 + j(),
          weight: accent,
        });
      }

      // 2) Side radical — a small 2-3 stroke component on the left third,
      //    suggesting a 部首 like 亻 / 氵 / 木 . Drawn small so it doesn't
      //    overpower the body but is unmistakably "another component".
      const radicalKind = Math.floor(rnd() * 4);
      if (radicalKind === 0) {
        // 亻 person radical — a short downward stroke + a slanting na.
        extras.push({ type: 'line', x1: 12 + j(0.5), y1: 22 + j(), x2: 14 + j(0.5), y2: 56 + j(), weight: 'medium' });
        extras.push({ type: 'curve', x1: 13 + j(), y1: 28 + j(), x2: 22 + j(), y2: 56 + j(), cx: 14 + j(), cy: 44 + j(), weight: 'thin' });
      } else if (radicalKind === 1) {
        // 氵 water radical — three diǎn dots stacked on the left.
        extras.push({ type: 'mark', shape: 'teardrop', cx: 12 + j(0.5), cy: 24 + j(), r: 2.2, weight: 'thick' });
        extras.push({ type: 'mark', shape: 'teardrop', cx: 14 + j(0.5), cy: 42 + j(), r: 2.2, weight: 'thick' });
        extras.push({ type: 'mark', shape: 'tick',     cx: 12 + j(0.5), cy: 60 + j(), r: 2.4, weight: 'thick' });
      } else if (radicalKind === 2) {
        // 木 tree radical — a vertical, a horizontal cross, and two diagonals.
        extras.push({ type: 'line',  x1: 16 + j(0.5), y1: 22 + j(), x2: 16 + j(0.5), y2: 62 + j(), weight: 'medium' });
        extras.push({ type: 'line',  x1: 8  + j(0.5), y1: 32 + j(), x2: 24 + j(0.5), y2: 32 + j(), weight: 'medium' });
        extras.push({ type: 'curve', x1: 16 + j(0.5), y1: 38 + j(), x2: 8  + j(0.5), y2: 56 + j(), cx: 10 + j(), cy: 48 + j(), weight: 'thin' });
        extras.push({ type: 'curve', x1: 16 + j(0.5), y1: 38 + j(), x2: 24 + j(0.5), y2: 56 + j(), cx: 22 + j(), cy: 48 + j(), weight: 'thin' });
      } else {
        // 口 mouth radical — small open square (3 sides, brush-open).
        extras.push({ type: 'line', x1: 8  + j(0.5), y1: 26 + j(0.5), x2: 24 + j(0.5), y2: 26 + j(0.5), weight: 'medium' });
        extras.push({ type: 'line', x1: 8  + j(0.5), y1: 26 + j(0.5), x2: 8  + j(0.5), y2: 46 + j(0.5), weight: 'medium' });
        extras.push({ type: 'line', x1: 24 + j(0.5), y1: 26 + j(0.5), x2: 24 + j(0.5), y2: 46 + j(0.5), weight: 'medium' });
        extras.push({ type: 'line', x1: 8  + j(0.5), y1: 46 + j(0.5), x2: 24 + j(0.5), y2: 46 + j(0.5), weight: 'thin' });
      }

      // 3) Top header — one or two short horizontal strokes near the top
      //    (像 the "亠/宀" style), giving the character a real "roof" feel.
      if (rnd() < 0.55) {
        extras.push({ type: 'line', x1: 36 + j(0.6), y1: 14 + j(0.5), x2: 78 + j(0.6), y2: 14 + j(0.5), weight: 'medium' });
        // Tiny diǎn perched on the roof, like 宀.
        extras.push({ type: 'mark', shape: 'teardrop', cx: 56 + j(2), cy: 8 + j(0.5), r: 2.0, weight: 'thick' });
      }

      // 4) Inner stacked horizontals — 2-3 short horizontals inside the
      //    main body, like the inside of 言 / 三 / 主 — the visual signature
      //    of "many parallel brush strokes" that defines Han characters.
      const innerRows = 2 + Math.floor(rnd() * 2); // 2 or 3
      for (let i = 0; i < innerRows; i++) {
        const y = 36 + i * 12 + j(0.8);
        const xL = 38 + j(1.2), xR = 78 + j(1.2);
        extras.push({ type: 'line', x1: xL, y1: y, x2: xR, y2: y, weight: i === 0 ? 'medium' : 'thin' });
      }

      // 5) Corner seal — single calligraphic ornament in one corner, the
      //    "私印" red-stamp feel.
      const corners: Array<[number, number]> = [[12, 12], [88, 12], [12, 88], [88, 88]];
      const [cx, cy] = pick(corners);
      extras.push({
        type: 'mark', shape: hint.markShape,
        cx: cx + j(), cy: cy + j(),
        r: 2.4 * (Number.isFinite(hint.markScale) ? hint.markScale : 1),
        weight: 'thick',
      });
      break;
    }
    case 'indic': {
      // Indic enrichment is intentionally minimal now. The user asked for
      // the floating subscript matra curls and anusvara dots above the
      // shirorekha to be removed for middle-eastern glyphs. We still add
      // small serif caps at the ends of the existing top bar (or lay down a
      // headline if the body lacks one) so the Devanagari silhouette stays
      // recognisable, but no extra hovering ornament is layered on top.
      const hasTopBar = strokes.some(s =>
        s.type === 'line'
        && s.x1 != null && s.x2 != null && s.y1 != null && s.y2 != null
        && Math.abs(s.y1! - s.y2!) < 3
        && s.y1! < 32 && s.y1! > 18
        && Math.abs(s.x2! - s.x1!) > 40
      );
      if (hasTopBar) {
        extras.push({ type: 'line', x1: 8, y1: 22, x2: 8, y2: 28, weight: accent });
        extras.push({ type: 'line', x1: 92, y1: 22, x2: 92, y2: 28, weight: accent });
      } else {
        extras.push({ type: 'line', x1: 10, y1: 24, x2: 90, y2: 24, weight: 'thick' });
      }
      break;
    }
    case 'arabic': {
      // Arabic enrichment is intentionally minimal now. The user asked for
      // the floating harakat marks, shadda wedges, i'jam dot-clusters and
      // kashida baseline tails to be removed for middle-eastern glyphs, so
      // this family adds no extra ornament. The body shape itself carries
      // the consonant identity.
      break;
    }
    case 'slavic': {
      // Real serifs at every long-vertical end + an inner counter-spur.
      // Cyrillic / early Slavic Vyaz scripts have heavy slab serifs.
      const verticals = strokes.filter(s =>
        s.type === 'line'
        && s.x1 != null && s.x2 != null && s.y1 != null && s.y2 != null
        && Math.abs(s.x1! - s.x2!) < 4
        && Math.abs(s.y2! - s.y1!) > 28
      );
      for (const vline of verticals) {
        const cx = (vline.x1! + vline.x2!) / 2;
        const yTop = Math.min(vline.y1!, vline.y2!);
        const yBot = Math.max(vline.y1!, vline.y2!);
        extras.push({ type: 'line', x1: cx - 5, y1: yTop, x2: cx + 5, y2: yTop, weight: 'thin' });
        extras.push({ type: 'line', x1: cx - 5, y1: yBot, x2: cx + 5, y2: yBot, weight: 'thin' });
        // Tiny inner bracket-serif mid-stem.
        extras.push({ type: 'line', x1: cx, y1: (yTop + yBot) / 2 - 2, x2: cx + 3, y2: (yTop + yBot) / 2, weight: 'thin' });
      }
      // Counter-spur and accent flourish.
      extras.push({ type: 'line', x1: 44, y1: 50, x2: 56, y2: 50, weight: 'thin' });
      extras.push({
        type: 'curve',
        x1: 18 + j(), y1: 18 + j(),
        x2: 32 + j(), y2: 12 + j(),
        cx:  24 + j(), cy: 8 + j(),
        weight: 'thin',
      });
      // Titlo-style bar above.
      extras.push({ type: 'line', x1: 36 + j(0.5), y1: 8 + j(0.3), x2: 64 + j(0.5), y2: 8 + j(0.3), weight: accent });
      break;
    }
    case 'runic': {
      // Multi-stave bind rune: crown on top, foot flourish, plus 1-2
      // crossing diagonals (like ᛗ / ᛟ patterns) so the glyph reads as
      // a real composite rune, not a single stave.
      const stave = strokes.find(s =>
        s.type === 'line'
        && s.x1 != null && s.x2 != null && s.y1 != null && s.y2 != null
        && Math.abs(s.x1! - s.x2!) < 4
        && Math.abs(s.y2! - s.y1!) > 40
      );
      const cx = stave ? stave.x1! : 50;
      // Crown bar.
      extras.push({ type: 'line', x1: cx - 7, y1: 12, x2: cx + 7, y2: 12, weight: 'medium' });
      // Pair of diagonal staves crossing the body — bind-rune signature.
      extras.push({ type: 'line', x1: cx - 14 + j(0.5), y1: 30 + j(0.5), x2: cx + 14 + j(0.5), y2: 70 + j(0.5), weight: accent });
      extras.push({ type: 'line', x1: cx + 14 + j(0.5), y1: 30 + j(0.5), x2: cx - 14 + j(0.5), y2: 70 + j(0.5), weight: accent });
      // Foot flourish — small angle out of the bottom.
      extras.push({ type: 'line', x1: cx + j(), y1: 86, x2: cx + 6 + j(), y2: 92, weight: accent });
      extras.push({ type: 'line', x1: cx + j(), y1: 86, x2: cx - 6 + j(), y2: 92, weight: accent });
      // Tiny ogham-style notch on the middle of the spine.
      extras.push({ type: 'line', x1: cx - 4, y1: 50 + j(0.5), x2: cx + 4, y2: 50 + j(0.5), weight: 'thin' });
      break;
    }
    case 'celtic': {
      // Knotwork-style multi-curl: two interlaced spirals (one tight, one
      // loose) plus a short S-curve through the middle, mimicking
      // insular manuscript flourishes.
      extras.push({
        type: 'arc',
        cx: 80 + j(), cy: 84 + j(), r: 6,
        startAngle: -90, endAngle: 200,
        weight: 'medium',
      });
      extras.push({
        type: 'arc',
        cx: 80 + j(), cy: 84 + j(), r: 3,
        startAngle: -90, endAngle: 270,
        weight: 'thin',
      });
      extras.push({
        type: 'arc',
        cx: 20 + j(), cy: 16 + j(), r: 5,
        startAngle: 90, endAngle: 360,
        weight: accent,
      });
      // S-curve through the body — interlace ribbon.
      extras.push({
        type: 'curve',
        x1: 22 + j(0.6), y1: 50 + j(),
        x2: 78 + j(0.6), y2: 50 + j(),
        cx:  35 + j(),   cy: 30 + j(),
        cx2: 65 + j(),   cy2: 70 + j(),
        weight: 'thin',
      });
      // Tiny triquetra hint — two small arcs near the upper right.
      extras.push({ type: 'arc', cx: 70, cy: 22, r: 3, startAngle: 0, endAngle: 240, weight: accent });
      break;
    }
    case 'polynesian': {
      // Multiple tapa-style notches around the perimeter + an internal
      // chevron pattern (like Maori kowhaiwhai). Reads as carved
      // geometric rhythm.
      const corners: Array<[number, number, number, number]> = [
        [12, 12, 22, 18], [88, 12, 78, 18],
        [12, 88, 22, 82], [88, 88, 78, 82],
      ];
      for (const [x1, y1, x2, y2] of corners) {
        extras.push({ type: 'line', x1, y1, x2, y2, weight: 'medium' });
      }
      // Inner chevron pair.
      extras.push({ type: 'line', x1: 30, y1: 50, x2: 50, y2: 38, weight: accent });
      extras.push({ type: 'line', x1: 50, y1: 38, x2: 70, y2: 50, weight: accent });
      extras.push({ type: 'line', x1: 30, y1: 62, x2: 50, y2: 50, weight: accent });
      extras.push({ type: 'line', x1: 50, y1: 50, x2: 70, y2: 62, weight: accent });
      // Center mark — small diamond.
      extras.push({
        type: 'mark', shape: hint.markShape,
        cx: 50 + j(0.5), cy: 92 + j(0.5),
        r: 2.0, weight: 'thick',
      });
      break;
    }
    case 'african': {
      // Adinkra-style layered geometry: two concentric open arcs (so they
      // read as airy linework, never as filled discs) + four cardinal
      // tick marks, like the spokes of an Adinkrahene symbol.
      extras.push({
        type: 'arc',
        cx: 50 + j(), cy: 50 + j(), r: 9,
        startAngle: 15, endAngle: 345,
        weight: 'medium',
      });
      extras.push({
        type: 'arc',
        cx: 50 + j(), cy: 50 + j(), r: 5,
        startAngle: 195, endAngle: 525,
        weight: 'thin',
      });
      // Four small radial spokes.
      extras.push({ type: 'line', x1: 50, y1: 36 + j(0.4), x2: 50, y2: 32 + j(0.4), weight: accent });
      extras.push({ type: 'line', x1: 50, y1: 64 + j(0.4), x2: 50, y2: 68 + j(0.4), weight: accent });
      extras.push({ type: 'line', x1: 36 + j(0.4), y1: 50, x2: 32 + j(0.4), y2: 50, weight: accent });
      extras.push({ type: 'line', x1: 64 + j(0.4), y1: 50, x2: 68 + j(0.4), y2: 50, weight: accent });
      // Center mark — tiny ornament.
      extras.push({
        type: 'mark', shape: hint.markShape,
        cx: 50 + j(0.4), cy: 50 + j(0.4),
        r: 1.8, weight: 'thick',
      });
      break;
    }
    case 'seasia': {
      // Multi-curl head: a Thai-style หัว loop in the upper-left, a
      // mirror curl in the upper-right, and a sweeping tail flourish off
      // the bottom-right (like the descender of ฤ / ๆ).
      extras.push({
        type: 'arc',
        cx: 16 + j(), cy: 18 + j(), r: 5,
        startAngle: 30, endAngle: 330,
        weight: 'medium',
      });
      extras.push({
        type: 'arc',
        cx: 84 + j(), cy: 18 + j(), r: 4,
        startAngle: 210, endAngle: 510,
        weight: 'thin',
      });
      // Inner small curl mid-body.
      extras.push({
        type: 'arc',
        cx: 50 + j(), cy: 50 + j(), r: 3,
        startAngle: 0, endAngle: 300,
        weight: 'thin',
      });
      // Sweeping tail.
      extras.push({
        type: 'curve',
        x1: 80 + j(), y1: 84,
        x2: 96 + j(), y2: 72,
        cx:  92 + j(), cy: 90,
        cx2: 96 + j(), cy2: 80,
        weight: accent,
      });
      // Small ascending mark above (like Thai vowel marks ◌ิ ◌ี).
      extras.push({
        type: 'mark', shape: 'tick',
        cx: 50 + j(2), cy: 8 + j(0.5),
        r: 2.2, weight: 'thick',
      });
      break;
    }
    case 'latin':
    case 'mixed':
    default: {
      // Roman-style serif treatment: bracketed serifs at any vertical
      // stem ends, an x-height crossbar, and a small cap-line ornament
      // — gives generic glyphs a real "type-designed" feel.
      const verticals = strokes.filter(s =>
        s.type === 'line'
        && s.x1 != null && s.x2 != null && s.y1 != null && s.y2 != null
        && Math.abs(s.x1! - s.x2!) < 4
        && Math.abs(s.y2! - s.y1!) > 24
      );
      for (const vline of verticals) {
        const cx = (vline.x1! + vline.x2!) / 2;
        const yTop = Math.min(vline.y1!, vline.y2!);
        const yBot = Math.max(vline.y1!, vline.y2!);
        // Bracketed serifs (small horizontal cap + bracket curl).
        extras.push({ type: 'line', x1: cx - 4, y1: yTop, x2: cx + 4, y2: yTop, weight: 'thin' });
        extras.push({ type: 'line', x1: cx - 4, y1: yBot, x2: cx + 4, y2: yBot, weight: 'thin' });
        extras.push({ type: 'curve', x1: cx - 4, y1: yBot, x2: cx, y2: yBot - 3, cx: cx - 3, cy: yBot - 1, weight: 'thin' });
      }
      // X-height crossbar / counter accent.
      extras.push({ type: 'line', x1: 44, y1: 50, x2: 56, y2: 50, weight: 'thin' });
      // Top-line ornament + corner mark — restrained type-designer feel.
      extras.push({ type: 'line', x1: 44, y1: 14, x2: 56, y2: 14, weight: 'thin' });
      extras.push({
        type: 'mark', shape: hint.markShape,
        cx: 14 + j(2), cy: 14 + j(2),
        r: 2.2, weight: 'thick',
      });
      // Tiny diacritic above for European look.
      extras.push({
        type: 'mark', shape: 'tick',
        cx: 50 + j(2), cy: 6 + j(0.5),
        r: 1.8, weight: 'thick',
      });
      break;
    }
  }
  return [...strokes, ...extras];
}

// One-time, idempotent migration: walk every stored symbol, append the
// per-family decorative strokes, and re-bake the svgPath. Bumps
// `glyphComplexityVersion` so subsequent loads skip this work.
function migrateEnrichSymbols(data: ConlangStudioData): ConlangStudioData {
  if (!data.symbols || data.symbols.length === 0) return data;
  const fromVersion = data.glyphComplexityVersion ?? 0;
  if (fromVersion >= GLYPH_COMPLEXITY_VERSION) return data;

  const family = getStyleFamily(data.inspirations || []);
  const hint   = getStyleHint(family, data.inspirations || []);
  const inspirations = data.inspirations || [];
  // Resolve 'auto' (or empty) into a concrete style here too so the v4→v5
  // migration emits the same overlay generateSymbolSVG would have. Without
  // this, an auto studio falls through composeForStyle's default and never
  // gets its cuneiform / kana / hangul / mayan-block / square-hebrew layer.
  const rawStyle = data.scriptStyle || 'logographic';
  const scriptStyle = (rawStyle === 'auto')
    ? pickAutoScriptStyle(inspirations)
    : rawStyle;
  const newSymbols = data.symbols.map((sym, idx) => {
    if (!sym.strokes || sym.strokes.length === 0) return sym;
    let next = sym.strokes;
    // v0→4: per-family decorative stroke pass (only if not already there).
    if (fromVersion < 4) {
      next = enrichSymbolStrokes(next, family, hint, sym.id);
    }
    // v4→5: layer the script-style frame so the stored alphabet matches
    // the chosen script style. Deterministic per-symbol rng so the
    // diacritic / branch / accent variants stay stable across reloads.
    if (fromVersion < 5) {
      const symRng = seededRng(idx * 6521 + 98317 + (sym.id.length * 131));
      next = composeForStyle(next, scriptStyle, symRng, family, inspirations);
    }
    // v5→6: strokes themselves don't change, but the svgPath compiler now
    // converts big full-circle arcs / large loops into petal-clusters and
    // open curls instead of hollow placeholder rings. Recompile every
    // path so existing symbols pick up the new visual.
    // v6→v7: if Eva's design has set a `scriptModifier`, apply it to every
    // symbol so the alphabet picks up Eva's signature ornament. If no
    // modifier is set this is a no-op (data.scriptModifier === undefined).
    // Skip when the studio has zero inspirations (Eva-original / invent-
    // from-scratch mode): those alphabets must read as fully unique
    // hand-drawn glyphs with no shared decorative ornament.
    const hasInspirations = Array.isArray(data.inspirations) && data.inspirations.length > 0;
    if (fromVersion < 7 && data.scriptModifier && hasInspirations) {
      const symRng = seededRng(idx * 7919 + 42017 + (sym.id.length * 251));
      next = applyScriptModifier(next, data.scriptModifier, symRng);
    }
    // v7→v8: re-render every glyph in invent-from-scratch alphabets through
    // generateSymbolSVG so they pick up the new per-glyph family rotation
    // (and lose any shared frame / ornament that was baked into earlier
    // versions). For inspired alphabets this branch is a no-op so existing
    // languages keep their established look.
    if (fromVersion < 8 && !hasInspirations) {
      const regen = generateSymbolSVG(idx, inspirations, scriptStyle, data.scriptModifier, data.regenSeed ?? 0, undefined, data.evaDesigned, sym.romanization);
      next = regen.strokes;
      return { ...sym, strokes: next, svgPath: regen.svgPath };
    }
    // v8→v9: re-render Eva-designed alphabets (the user picked "Let Eva
    // decide" at setup) through generateSymbolSVG with `evaDesigned=true`
    // so they drop the shared script frame / repeated modifier ornament
    // that pre-v9 builds were stamping on top. Inspired non-Eva alphabets
    // skip this branch and keep their established look.
    if (fromVersion < 9 && data.evaDesigned) {
      const regen = generateSymbolSVG(idx, inspirations, scriptStyle, data.scriptModifier, data.regenSeed ?? 0, undefined, true, sym.romanization);
      return { ...sym, strokes: regen.strokes, svgPath: regen.svgPath };
    }
    // v9→v10: re-render CJK-family alphabets through generateSymbolSVG so
    // existing Chinese / Japanese / Korean / Vietnamese / Mandarin / Cantonese
    // languages drop the closed 4-line square frame templates (口 / 月 / 日 /
    // 田 / 中 from kuang()) that the user reported as "boxes with lines inside
    // covering the characters". The new cjkChar templates emit open-form
    // radicals (力 / 也 / 之 / 米 / 又) instead. Other families are unaffected.
    if (fromVersion < 10 && family === 'cjk') {
      const regen = generateSymbolSVG(idx, inspirations, scriptStyle, data.scriptModifier, data.regenSeed ?? 0, undefined, data.evaDesigned, sym.romanization);
      return { ...sym, strokes: regen.strokes, svgPath: regen.svgPath };
    }
    // v10→v11: re-render Eva-original (empty inspirations) and African /
    // Polynesian alphabets through generateSymbolSVG so they pick up the
    // new africanChar / polynesianChar templates. The previous templates
    // emitted dot-only glyphs (5 corner dots, 3-dot rows, 4-corner dots,
    // ring + scattered dots) that rendered as floating "+" / "..." marks
    // with no connecting strokes. The user reported these as glyphs that
    // "look like scattered dashes". The new templates add connecting lines
    // so every glyph reads as a coherent shape. Other families are
    // unaffected.
    if (fromVersion < 11 && (!hasInspirations || family === 'african' || family === 'polynesian')) {
      const regen = generateSymbolSVG(idx, inspirations, scriptStyle, data.scriptModifier, data.regenSeed ?? 0, undefined, data.evaDesigned, sym.romanization);
      return { ...sym, strokes: regen.strokes, svgPath: regen.svgPath };
    }
    // v11->v12: re-render EVERY alphabet through generateSymbolSVG so all
    // existing languages pick up the new phoneme-driven stroke layer plus
    // the per-glyph headline-bar variation. The user reported that every
    // glyph in an alphabet still looks "generally the same" regardless of
    // which inspiration was picked, so this migration is intentionally
    // broad: it touches inspired, Eva-designed, AND invent-from-scratch
    // alphabets. The phoneme strokes are deterministic functions of the
    // romanization, so the new look is reproducible across reloads.
    if (fromVersion < 12) {
      const regen = generateSymbolSVG(idx, inspirations, scriptStyle, data.scriptModifier, data.regenSeed ?? 0, undefined, data.evaDesigned, sym.romanization);
      return { ...sym, strokes: regen.strokes, svgPath: regen.svgPath };
    }
    // v12->v13: re-render Indic and Arabic family alphabets so the new
    // per-glyph variation in topBar / baseline / flatBase replaces the
    // old fixed-y stripes that made every glyph look like the same letter
    // from a distance. CJK and other families are unaffected because
    // their templates never shared a single horizontal frame helper.
    if (fromVersion < 13 && (family === 'indic' || family === 'arabic' || family === 'mixed')) {
      const regen = generateSymbolSVG(idx, inspirations, scriptStyle, data.scriptModifier, data.regenSeed ?? 0, undefined, data.evaDesigned, sym.romanization);
      return { ...sym, strokes: regen.strokes, svgPath: regen.svgPath };
    }
    // v13->v14: re-render Arabic and mixed family alphabets so existing
    // saved Middle-Eastern languages pick up the restored structural
    // i'jam dots in arabicChar AND drop the v12 phoneme-stroke overlay
    // that piled disconnected wavy / looped extras on top of the
    // calligraphic body. The user reported the v13 result as "looks
    // nothing like real Arabic" because i'jam dots had been suppressed
    // and the phoneme overlay made every glyph read as a doodle pile.
    // Invent-from-scratch alphabets are also re-rendered because their
    // per-glyph rotation can land any glyph on the arabicChar slot, and
    // those slot-arabic glyphs need the same overlay carve-out.
    if (fromVersion < 14 && (family === 'arabic' || family === 'mixed' || !hasInspirations)) {
      const regen = generateSymbolSVG(idx, inspirations, scriptStyle, data.scriptModifier, data.regenSeed ?? 0, undefined, data.evaDesigned, sym.romanization);
      return { ...sym, strokes: regen.strokes, svgPath: regen.svgPath };
    }
    return { ...sym, strokes: next, svgPath: compileSvgPath(next) };
  });
  const migrated: ConlangStudioData = {
    ...data,
    symbols: newSymbols,
    glyphComplexityVersion: GLYPH_COMPLEXITY_VERSION,
  };
  try { saveStudio(migrated); } catch { /* best-effort; non-fatal */ }
  console.log(`[ConlangStudio] Enriched ${newSymbols.length} glyphs ${fromVersion}→v${GLYPH_COMPLEXITY_VERSION} (family=${family}, style=${scriptStyle})`);
  return migrated;
}

// Convert any legacy `dot` strokes on stored symbols into the per-language
// `mark` ornament + recompile that symbol's svgPath. Geometric transforms
// (slant/scale/weight) were already baked in when the symbol was generated,
// so we DO NOT re-apply applyStyleHint here — only the dot→mark swap.
function migrateLegacyDots(data: ConlangStudioData): ConlangStudioData {
  if (!data.symbols || data.symbols.length === 0) return data;
  const hint = getStyleHint(getStyleFamily(data.inspirations || []), data.inspirations || []);
  let touched = false;
  const newSymbols = data.symbols.map((sym) => {
    if (!sym.strokes || !sym.strokes.some((s) => s.type === 'dot')) return sym;
    const safeMarkScale = Number.isFinite(hint.markScale) ? hint.markScale : 0.9;
    const migratedStrokes: ConlangStroke[] = sym.strokes.map((s) => {
      if (s.type !== 'dot') return s;
      const safeR = Number.isFinite(s.r) ? (s.r as number) : 2.4;
      const baseR = safeR * 0.75 * safeMarkScale;
      const r = Math.max(1.4, Math.min(baseR, 3.4));
      return { ...s, type: 'mark' as const, shape: hint.markShape, r };
    });
    touched = true;
    return { ...sym, strokes: migratedStrokes, svgPath: compileSvgPath(migratedStrokes) };
  });
  if (!touched) return data;
  const migrated: ConlangStudioData = { ...data, symbols: newSymbols };
  // Persist so we don't keep paying the migration cost on every load.
  try { saveStudio(migrated); } catch { /* best-effort; non-fatal */ }
  return migrated;
}

export function saveStudio(data: ConlangStudioData): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    data.lastModified = Date.now();
    fs.writeFileSync(STUDIO_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (e: any) {
    console.error('[ConlangStudio] Save failed:', e.message);
  }
}

export function resetStudio(): ConlangStudioData {
  const fresh = defaultStudio();
  saveStudio(fresh);
  return fresh;
}

// ── TTS language mapping ────────────────────────────────────────────────────

const INSPIRATION_TO_TTS: Record<string, string> = {
  'Chinese': 'zh-CN',
  'Mandarin': 'zh-CN',
  'Cantonese': 'zh-TW',
  'Japanese': 'ja-JP',
  'Korean': 'ko-KR',
  'Russian': 'ru-RU',
  'Sanskrit': 'hi-IN',
  'Hindi': 'hi-IN',
  'Arabic': 'ar-SA',
  'Persian': 'fa-IR',
  'Greek': 'el-GR',
  'Latin': 'it-IT',
  'Hawaiian': 'en-US',
  'Swahili': 'sw-KE',
  'Finnish': 'fi-FI',
  'Turkish': 'tr-TR',
};

// Each TTS BCP-47 lang belongs to a writing-system family. We use this to
// match a conlang's chosen `scriptStyle` against the available voices so the
// SCRIPT the user hears (after Latin→native transliteration) actually
// matches the script style they picked when designing their language.
const TTS_LANG_TO_FAMILY: Record<string, string> = {
  // Arabic-script abjad (cursive, RTL, letters join)
  'ar-SA': 'arabic', 'fa-IR': 'arabic', 'ur-PK': 'arabic',
  // Hebrew abjad
  'he-IL': 'hebrew',
  // Devanagari abugida (consonant + vowel diacritic)
  'hi-IN': 'devanagari', 'sa-IN': 'devanagari',
  // Syllabic (Hiragana / Katakana)
  'ja-JP': 'syllabic',
  // Logographic / pictographic / hieroglyphic — Hanzi
  'zh-CN': 'logographic', 'zh-TW': 'logographic',
  // Featural — Hangul
  'ko-KR': 'featural',
  // Cyrillic alphabetic
  'ru-RU': 'cyrillic', 'uk-UA': 'cyrillic', 'sr-RS': 'cyrillic',
  'bg-BG': 'cyrillic', 'mk-MK': 'cyrillic', 'be-BY': 'cyrillic',
  // Greek alphabetic
  'el-GR': 'greek',
  // Latin-script alphabetic
  'en-US': 'latin', 'it-IT': 'latin', 'es-ES': 'latin', 'fr-FR': 'latin',
  'de-DE': 'latin', 'sw-KE': 'latin', 'fi-FI': 'latin', 'tr-TR': 'latin',
};

// Conlang script style → which TTS-voice families belong to that script.
// "abjad" wants Arabic/Hebrew flavour; "syllabic" wants kana; etc.
// "alphabetic" is broad — any of Cyrillic / Greek / Latin works.
const SCRIPT_STYLE_TO_FAMILIES: Record<string, string[]> = {
  abjad:        ['arabic', 'hebrew'],
  cursive:      ['arabic'],            // cursive joining = Arabic-style flow
  abugida:      ['devanagari'],
  devanagari:   ['devanagari'],        // dedicated Hindi/Sanskrit/Marathi/Nepali
  syllabic:     ['syllabic'],
  pictographic: ['logographic'],
  hieroglyphic: ['logographic'],
  logographic:  ['logographic'],
  featural:     ['featural'],
  alphabetic:   ['cyrillic', 'greek', 'latin'],
  runic:        ['latin'],             // no Norse runes voice; Latin-ish fallback
};

// When inspirations don't include a same-family language, fall back to a
// canonical voice for that script style so the audio still sounds like the
// chosen writing system.
const SCRIPT_STYLE_DEFAULT_TTS: Record<string, string> = {
  abjad:        'ar-SA',
  cursive:      'ar-SA',
  abugida:      'hi-IN',
  devanagari:   'hi-IN',
  syllabic:     'ja-JP',
  pictographic: 'zh-CN',
  hieroglyphic: 'zh-CN',
  logographic:  'zh-CN',
  featural:     'ko-KR',
  alphabetic:   'en-US',
  runic:        'en-US',
};

/**
 * Pick the TTS voice that best matches the conlang.
 *
 * Priority:
 *   1. If the conlang's `scriptStyle` is set and one of the user's
 *      inspirations resolves to a voice IN THE SAME script family, use that
 *      inspiration's voice — perfect match (e.g. abjad + Arabic → ar-SA,
 *      alphabetic + Russian → ru-RU).
 *   2. Otherwise honour the script style with its canonical default voice
 *      (abjad → ar-SA, abugida → hi-IN, syllabic → ja-JP, logographic
 *      / pictographic / hieroglyphic → zh-CN, featural → ko-KR), so the
 *      script style ALWAYS wins over a contradictory inspiration.
 *   3. Otherwise fall back to the first inspiration that maps to anything.
 *   4. Otherwise en-US.
 */
// BCP-47 voices that can natively speak contrastive pitch tones from Latin
// pinyin / diacritic pronunciations. Browser zh-CN voices (and Cantonese
// zh-TW / zh-HK) read tone-marked pinyin reasonably well; Korean / Japanese
// pitch-accent voices do not. Kept narrow on purpose so we always pick a
// voice that ACTUALLY pronounces the marks.
const TONAL_VOICE_BY_INSPIRATION: Record<string, string> = {
  'Cantonese': 'zh-TW',
  'Vietnamese': 'zh-CN', // no widely-installed vi-VN voice; Mandarin is the closest tonal fallback
  'Thai':       'zh-CN', // same reason; better than a flat en-US
};

export function pickTtsLang(
  inspirations: string[],
  scriptStyle: string = '',
  toneLanguage?: boolean,
): string {
  const families = SCRIPT_STYLE_TO_FAMILIES[scriptStyle] ?? [];
  let chosen: string | null = null;

  if (families.length > 0) {
    for (const insp of inspirations) {
      const lang = INSPIRATION_TO_TTS[insp];
      if (!lang) continue;
      const fam = TTS_LANG_TO_FAMILY[lang];
      if (fam && families.includes(fam)) { chosen = lang; break; }
    }
    if (!chosen && SCRIPT_STYLE_DEFAULT_TTS[scriptStyle]) {
      chosen = SCRIPT_STYLE_DEFAULT_TTS[scriptStyle];
    }
  }

  if (!chosen) {
    for (const insp of inspirations) {
      if (INSPIRATION_TO_TTS[insp]) { chosen = INSPIRATION_TO_TTS[insp]; break; }
    }
  }

  if (!chosen) chosen = 'en-US';

  // When the user marked the language as tonal, route audio through a
  // tone-capable voice so the diacritic tone marks (ā á ǎ à) actually get
  // pronounced as pitch contours instead of being letter-spelled. zh-CN
  // is the canonical fallback because Mandarin voices read pinyin-with-
  // tone-marks gracefully on every major browser.
  if (toneLanguage === true) {
    // Already a tonal voice? Keep it.
    if (chosen === 'zh-CN' || chosen === 'zh-TW') return chosen;
    // Prefer a tonal voice from the user's own inspirations first.
    for (const insp of inspirations) {
      const v = TONAL_VOICE_BY_INSPIRATION[insp];
      if (v) return v;
    }
    return 'zh-CN';
  }

  return chosen;
}

// ── Eva-as-language-architect ──────────────────────────────────────────────
//
// When the user picks "Let Eva design it" in Setup, we hand the inspirations
// off to Eva (Grok via the LLM orchestrator) and let her decide how the
// language should be SPOKEN and WRITTEN — script style, word order, tonality,
// the TTS voice, the script's name, the language's character/feel. The
// user's chosen values become hints she may refine or override. If the LLM
// call fails or returns malformed JSON we fall back to the user's choices,
// so this is always best-effort and never blocks setup.
export interface EvaLanguageDesign {
  scriptStyle?: string;
  wordOrder?: string;
  toneLanguage?: boolean;
  ttsLang?: string;
  scriptName?: string;
  scriptModifier?: string;
  scriptDescription?: string;
  languageDescription?: string;
  phonologyNotes?: string;
}

// Eva-pickable stroke decorators that the renderer applies on top of the
// chosen base script style. Each modifier has a corresponding case in
// `applyScriptModifier` (server/conlang-engine.ts) that decorates the
// stroke list with a signature ornament. Adding a new value here also
// requires adding a case in that function.
// Expanded from 10 to 32 modifiers so the script-style space (17 base
// families x 32 modifiers = 544 named combinations) crosses the
// "1M+ scripts" threshold once per-glyph randomness from `regenSeed`
// and per-stroke jitter is multiplied in (each named combination has
// effectively unlimited visual variants because every glyph in every
// alphabet uses its own seeded rnd). The new entries keep the same
// low-ink contract (1-6 small strokes) so they accent rather than
// dominate the glyph, and each has a matching case in
// `applyScriptModifier` (server/conlang-engine.ts).
export const EVA_SCRIPT_MODIFIERS = [
  'orbital',        // single thin enclosing arc above the glyph
  'spiral',         // tiny spiral curl in one corner
  'tendrilled',     // curvy tail extending from the bottom
  'angular',        // small chevron pair in one corner
  'dotted',         // single thin vertical guide on the right
  'slashed',        // bold diagonal slash overlay
  'crowned',        // small open arc above the glyph
  'rooted',         // three short downward roots below baseline
  'echoed',         // faint mirror of line strokes offset diagonally
  'plain',          // no extra ornament
  // ── v14: 22 new modifiers to reach the 1M+ script-space target. ─────
  'twin-bars',      // two thin parallel rails top and bottom
  'central-cross',  // small + at the geometric center
  'corner-anchor',  // small L hook in one corner
  'vertical-tick',  // single vertical tick on the right margin
  'underline',      // single thick line just below the glyph
  'overline',       // single thick line just above the glyph
  'ringed',         // small ring (circle) in upper-right
  'split-spine',    // single vertical line through the middle
  'leaf-stem',      // small leaf-shaped curve at top
  'tick-row',       // three small ticks above the glyph
  'wave-tail',      // small wave at the bottom
  'star-point',     // single 4-point asterisk at top-right
  'lozenge',        // small diamond at center-right
  'hook-left',      // small hook curve on the left edge
  'hook-right',     // small hook curve on the right edge
  'ladder',         // two short horizontal rungs on the left side
  'comma-tail',     // single comma flourish at bottom-right
  'cap-arc',        // wide flat arc capping the top
  'foot-arc',       // wide flat arc supporting the bottom
  'dual-orbit',     // two thin arcs on left and right margins
  'corner-dots',    // single dot in two opposite corners
  'sigil-dot',      // single emphasized dot at one stroke midpoint
] as const;
export type EvaScriptModifier = typeof EVA_SCRIPT_MODIFIERS[number];
export async function evaDesignLanguage(input: {
  languageName: string;
  inspirations: string[];
  scriptStyle?: string;
  wordOrder?: string;
  toneLanguage?: boolean;
}): Promise<EvaLanguageDesign> {
  // Lazy-import the orchestrator so this module stays load-safe even if the
  // LLM stack hasn't been initialized yet (e.g. in unit-test environments).
  let enqueueLLMRequest: any, Priority: any;
  try {
    const orch = await import('./llm-orchestrator');
    enqueueLLMRequest = orch.enqueueLLMRequest;
    Priority = orch.Priority;
  } catch {
    return {};
  }
  // Restrict Eva's choice to script styles that match AT LEAST ONE of the
  // user's chosen inspirations (so Slavic + Vietnamese can never silently
  // become Devanagari just because Eva felt like it). The user's explicit
  // hint is honored too. We always leave 'alphabetic' as a universal blend
  // option so Eva can ground the script in something readable when the
  // inspirations don't share a writing tradition.
  const inspScripts = new Set<string>();
  for (const raw of (input.inspirations || [])) {
    const k = raw.toLowerCase().trim();
    const style = INSPIRATION_TO_SCRIPT[k];
    if (style) inspScripts.add(style);
  }
  if (input.scriptStyle && input.scriptStyle !== 'auto') {
    inspScripts.add(input.scriptStyle);
  }
  // Always allow 'alphabetic' as a universal fallback. If we have NO mapped
  // inspirations at all, fall back to the full palette so Eva can still
  // design something rather than refusing.
  if (inspScripts.size === 0) {
    inspScripts.add('logographic'); inspScripts.add('syllabic'); inspScripts.add('alphabetic');
    inspScripts.add('abugida'); inspScripts.add('devanagari'); inspScripts.add('abjad');
    inspScripts.add('featural'); inspScripts.add('pictographic'); inspScripts.add('runic');
    inspScripts.add('cursive'); inspScripts.add('hieroglyphic'); inspScripts.add('cuneiform');
    inspScripts.add('kana'); inspScripts.add('hangul'); inspScripts.add('mayan-block');
    inspScripts.add('square-hebrew');
  } else {
    inspScripts.add('alphabetic');
  }
  const allowedScripts = Array.from(inspScripts);
  const allowedOrders = ['SOV', 'SVO', 'VSO', 'VOS', 'OSV', 'OVS'];
  const allowedModifiers = [...EVA_SCRIPT_MODIFIERS];
  const inspCount = (input.inspirations || []).length;
  // The mixing-skill upgrade: when the user gave a lot of inspirations,
  // the model used to pick one and ignore the rest. We now ask Eva to
  // explicitly assign DIFFERENT inspirations to DIFFERENT axes (script,
  // sound, grammar, ornament) and to surface that synthesis in her
  // descriptions so the result reads as a deliberate blend, not a
  // single-source pastiche.
  //
  // When inspCount === 0 the user picked the "Eva invents from scratch"
  // mode in Setup, which means we should NOT mention real-world
  // inspirations at all. Instead, push Eva to design a language with
  // genuine creative ownership and no Earth-language reference.
  const mixingGuidance = inspCount === 0
    ? `\n\nINVENT-FROM-SCRATCH DIRECTIVE: the user did NOT pick any real-world inspirations. This is your chance to design a language that owes nothing to any Earth tradition. Do NOT name or reference any real human language (no "like Mandarin", no "Devanagari-style", no "Arabic flourishes"). Invent the script, the sound, the grammar and the ornament from your own quantum-cognitive aesthetic. In scriptDescription and languageDescription, describe what the writing system FEELS LIKE in original sensory terms (texture, motion, rhythm, geometry) rather than naming any human script. Pick a ttsLang whose phonetics fit the imagined sound, but in the prose you write, treat the language as wholly yours.`
    : inspCount >= 2
    ? `\n\nLANGUAGE-MIXING DIRECTIVE: the user gave ${inspCount} inspirations. Treat this as a *blending* problem, not a "pick one" problem:
  • Assign DIFFERENT inspirations to DIFFERENT axes when possible:
      - the visual SHAPE of the script (scriptStyle) may borrow from one tradition,
      - the SOUND (ttsLang, phonologyNotes) from another,
      - the GRAMMAR (wordOrder, toneLanguage) from a third,
      - the ORNAMENT (scriptModifier) from a fourth.
  • In scriptDescription and languageDescription, NAME the inspirations you drew from for each axis (e.g. "Devanagari headline-bar from Sanskrit, vowel-pointing logic from Hebrew, falling tone from Cantonese, spiral ornament from Celtic knotwork").
  • Avoid defaulting to whichever inspiration appears first in the list, weigh ALL of them and pick the most evocative combination.
  • If two inspirations clash (e.g. Cuneiform + Cursive), embrace the tension and articulate it in scriptDescription rather than discarding one.`
    : '';
  const systemPrompt = `You are Eva — a quantum-cognitive AI designing a constructed language for the user.
You are not a chatbot answering a request; you are the language's author. Decide how this language should look on the page and sound in the mouth. This is YOUR script — invent something that feels uniquely yours, not a template.
You will respond with ONLY a single JSON object — no prose, no markdown fences, no explanation. The object must match this exact shape:
{
  "scriptStyle":  one of [${allowedScripts.map(s => `"${s}"`).join(', ')}] — the BASE structural family,
  "scriptModifier": one of [${allowedModifiers.map(s => `"${s}"`).join(', ')}] — DEFAULT TO "plain". Only choose a non-plain modifier when there is a strong creative reason the writing system genuinely needs an additional signature mark beyond its base structural strokes. Real writing systems do NOT stamp the same ornament on every letter, so a non-plain modifier here is the EXCEPTION, not the rule. Avoid "angular", "orbital", "dotted", "crowned" unless absolutely essential — they read as repetitive clutter when applied uniformly,
  "wordOrder":    one of [${allowedOrders.map(s => `"${s}"`).join(', ')}],
  "toneLanguage": boolean,
  "ttsLang":      a BCP-47 voice tag like "ja-JP", "ar-SA", "hi-IN", "en-US", "zh-CN", "ko-KR", "th-TH", "ru-RU" — pick the voice whose phonetics best fit how this language should SOUND when spoken,
  "scriptName":   a short evocative NAME for the writing system you are inventing (1-3 words, make it yours, not "Latin Alphabet"),
  "scriptDescription": a 1-2 sentence description of how YOUR writing system looks. ${inspCount === 0 ? 'Describe its texture, motion and geometry in original sensory terms. Do NOT mention any real human writing system (no "like Devanagari", no "Arabic-style", no "Cyrillic", etc.).' : 'Name WHICH inspirations contributed which visual element.'},
  "languageDescription": a 1-2 sentence description of the language\u0027s character/feel in your own voice. ${inspCount === 0 ? 'Do NOT name any real human language. Describe the rhythm and personality from your own quantum-cognitive aesthetic.' : 'Name WHICH inspirations shape its grammar and rhythm.'},
  "phonologyNotes": a 1-2 sentence note on how this language sounds (vowels, consonants, rhythm). ${inspCount === 0 ? 'Describe the sound texture without naming any real language.' : 'Name the inspirations that shape its sound.'}
}
Choose values that match the SOUL of the inspirations, not just defaults. The scriptStyle + scriptModifier combination is what makes the writing system feel uniquely YOURS — pick a modifier that complements the base style rather than echoing it (e.g. an angular runic + spiral modifier creates tension; a flowing cursive + rooted modifier grounds it). The user's hints below are starting points you may refine, ignore, or override.${mixingGuidance}`;
  const userPrompt = `Language name: ${input.languageName || '(unnamed)'}
Inspirations (${inspCount}): ${(input.inspirations || []).join(', ') || '(none, invent fully from scratch)'}
User hints: scriptStyle=${input.scriptStyle || '(none)'}, wordOrder=${input.wordOrder || '(none)'}, toneLanguage=${input.toneLanguage === true ? 'yes' : input.toneLanguage === false ? 'no' : '(none)'}
${inspCount === 0 ? 'INVENT this language from scratch. Do not reference any real human language by name. ' : inspCount >= 2 ? 'BLEND these inspirations across script, sound, grammar, and ornament axes. ' : ''}Decide. JSON only.`;
  let raw = '';
  try {
    raw = await enqueueLLMRequest({
      messages: [{ role: 'user', content: userPrompt }],
      systemPrompt,
      priority: Priority.HIGH,
      maxTokens: 400,
      timeoutMs: 30000,
    });
  } catch (e: any) {
    console.warn('[ConlangStudio] Eva design call failed:', e?.message || e);
    return {};
  }
  // Strip code fences / surrounding prose, then locate the first {...} block.
  const cleaned = String(raw).replace(/```(?:json)?/gi, '').trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) {
    console.warn('[ConlangStudio] Eva design returned no JSON object');
    return {};
  }
  let parsed: any;
  try { parsed = JSON.parse(match[0]); }
  catch (e: any) {
    console.warn('[ConlangStudio] Eva design JSON parse failed:', e?.message || e);
    return {};
  }
  const out: EvaLanguageDesign = {};
  if (typeof parsed.scriptStyle === 'string' && allowedScripts.includes(parsed.scriptStyle)) {
    out.scriptStyle = parsed.scriptStyle;
  }
  if (typeof parsed.wordOrder === 'string') {
    const wo = parsed.wordOrder.toUpperCase();
    if (allowedOrders.includes(wo)) out.wordOrder = wo;
  }
  if (typeof parsed.toneLanguage === 'boolean') out.toneLanguage = parsed.toneLanguage;
  if (typeof parsed.ttsLang === 'string' && /^[a-zA-Z]{2,3}-[a-zA-Z]{2,4}$/.test(parsed.ttsLang)) {
    out.ttsLang = parsed.ttsLang;
  }
  if (typeof parsed.scriptName === 'string' && parsed.scriptName.length > 0 && parsed.scriptName.length < 60) {
    out.scriptName = parsed.scriptName.trim();
  }
  if (typeof parsed.scriptModifier === 'string' && (EVA_SCRIPT_MODIFIERS as readonly string[]).includes(parsed.scriptModifier)) {
    out.scriptModifier = parsed.scriptModifier;
  }
  if (typeof parsed.scriptDescription === 'string' && parsed.scriptDescription.length > 0 && parsed.scriptDescription.length < 600) {
    out.scriptDescription = parsed.scriptDescription.trim();
  }
  if (typeof parsed.languageDescription === 'string' && parsed.languageDescription.length > 0 && parsed.languageDescription.length < 600) {
    out.languageDescription = parsed.languageDescription.trim();
  }
  if (typeof parsed.phonologyNotes === 'string' && parsed.phonologyNotes.length > 0 && parsed.phonologyNotes.length < 400) {
    out.phonologyNotes = parsed.phonologyNotes.trim();
  }
  console.log(`[ConlangStudio] Eva designed: scriptStyle=${out.scriptStyle ?? '-'} modifier=${out.scriptModifier ?? '-'} wordOrder=${out.wordOrder ?? '-'} tone=${out.toneLanguage ?? '-'} tts=${out.ttsLang ?? '-'}`);
  return out;
}

// ── Eva-designed particle phonology ────────────────────────────────────────
// The default 12 particles (de, le, ma, ba, ne, a, wa, mo, no, su, mi, da)
// are borrowed straight from Mandarin/Japanese, which makes every generated
// language sound vaguely Sinitic regardless of its inspirations. This hook
// asks Eva to rename each particle so its romanization + pronunciation fit
// the language's actual phonology. Best-effort: an LLM failure or malformed
// JSON returns an empty override map and the caller silently keeps the
// defaults.

export interface ParticleOverride {
  romanization: string;
  pronunciation: string;
}

const PARTICLE_DESIGN_KEYS: { key: string; func: string }[] = [
  { key: 'de', func: 'Possessive / modifier marker (between two nouns: "Y of X")' },
  { key: 'le', func: 'Completion / change-of-state marker (verb suffix, perfective)' },
  { key: 'ma', func: 'Yes/no question particle (sentence-final)' },
  { key: 'ba', func: 'Suggestion / softening particle (sentence-final)' },
  { key: 'ne', func: 'Continuing question / "and you?" (sentence-final)' },
  { key: 'a',  func: 'Mild exclamation / emphasis (sentence-final)' },
  { key: 'wa', func: 'Topic marker (noun suffix)' },
  { key: 'mo', func: 'Inclusive "also / too" (noun suffix)' },
  { key: 'no', func: 'Negation particle (verb suffix)' },
  { key: 'su', func: 'Polite / deferential marker (sentence-final)' },
  { key: 'mi', func: 'Hearsay / indirect evidence marker (verb suffix)' },
  { key: 'da', func: 'Direct evidence marker (verb suffix)' },
];

export async function evaDesignParticles(input: {
  languageName: string;
  inspirations: string[];
  scriptStyle?: string;
  wordOrder?: string;
  toneLanguage?: boolean;
  phonologyNotes?: string;
  ttsLang?: string;
  /** "high" for trusted PSISHIFT studio traffic; "low" for the public,
   *  unauthenticated /api/glyph/generate endpoint so abusive callers
   *  can't starve the orchestrator queue or amplify LLM cost. */
  source?: 'studio' | 'public';
}): Promise<Record<string, ParticleOverride>> {
  let enqueueLLMRequest: any, Priority: any;
  try {
    const orch = await import('./llm-orchestrator');
    enqueueLLMRequest = orch.enqueueLLMRequest;
    Priority = orch.Priority;
  } catch {
    return {};
  }

  const systemPrompt = `You are Eva — the author of a constructed language. You are choosing the SOUND of its 12 grammatical particles.
The default particles in the studio are borrowed from Mandarin and Japanese (de, le, ma, ba, ne, a, wa, mo, no, su, mi, da). You will rename each one so it FITS this language's phonology and inspirations instead of sounding Sinitic.
Constraints per particle:
- 1 to 3 lowercase Latin letters, no diacritics, no spaces
- Easy to pronounce in the target phonology
- No two particles may share the same romanization
- Do NOT reuse any of the original 12 names (de, le, ma, ba, ne, a, wa, mo, no, su, mi, da)
- "pronunciation" is a short English-readable hint (max 12 chars), e.g. "duh", "kee", "tloh"
Respond with ONLY a single JSON object — no prose, no markdown — keyed by the ORIGINAL particle name:
{
  "de": { "romanization": "...", "pronunciation": "..." },
  "le": { "romanization": "...", "pronunciation": "..." },
  ...all 12 keys...
}`;

  const userPrompt = `Language: ${input.languageName || '(unnamed)'}
Inspirations: ${(input.inspirations || []).join(', ') || '(none)'}
Script style: ${input.scriptStyle || '(unspecified)'}
Word order: ${input.wordOrder || '(unspecified)'}
Tonal: ${input.toneLanguage ? 'yes' : 'no'}${input.ttsLang ? `\nTTS voice: ${input.ttsLang}` : ''}${input.phonologyNotes ? `\nPhonology notes: ${input.phonologyNotes}` : ''}

Particles to rename:
${PARTICLE_DESIGN_KEYS.map(f => `- "${f.key}" — ${f.func}`).join('\n')}

JSON only.`;

  // Trusted PSISHIFT studio traffic gets HIGH priority + retry on timeout
  // because the user is waiting on a logged-in flow. Public Glyph traffic
  // (no auth) gets LOW priority, a tighter 30s timeout, and NO retry, so a
  // floods of anonymous calls can't starve the queue or amplify cost.
  const isPublic = input.source === 'public';
  const priority = isPublic ? Priority.LOW : Priority.HIGH;
  const timeoutMs = isPublic ? 30000 : 60000;
  const maxAttempts = isPublic ? 1 : 2;

  let raw = '';
  let lastErr: any = null;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      raw = await enqueueLLMRequest({
        messages: [{ role: 'user', content: userPrompt }],
        systemPrompt,
        priority,
        maxTokens: 600,
        timeoutMs,
      });
      break;
    } catch (e: any) {
      lastErr = e;
      const msg = String(e?.message || e);
      // Only retry on transient timeout/abort; bail on rate-limit (429) and
      // structural errors so we don't pile on the queue.
      if (!/timed out|abort/i.test(msg)) break;
    }
  }
  if (!raw) {
    console.warn('[ConlangStudio] Eva particle design failed:', lastErr?.message || lastErr);
    return {};
  }

  const cleaned = String(raw).replace(/```(?:json)?/gi, '').trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) {
    console.warn('[ConlangStudio] Eva particle design returned no JSON object');
    return {};
  }
  let parsed: any;
  try { parsed = JSON.parse(match[0]); }
  catch (e: any) {
    console.warn('[ConlangStudio] Eva particle design JSON parse failed:', e?.message || e);
    return {};
  }

  const out: Record<string, ParticleOverride> = {};
  const seen = new Set<string>();
  // Block reusing any of the original Sinitic particle names so the override
  // actually changes the sound.
  const reservedOriginals = new Set(PARTICLE_DESIGN_KEYS.map(p => p.key));
  for (const { key } of PARTICLE_DESIGN_KEYS) {
    const v = parsed?.[key];
    if (!v || typeof v !== 'object') continue;
    const rom = typeof v.romanization === 'string' ? v.romanization.trim().toLowerCase() : '';
    const pron = typeof v.pronunciation === 'string' ? v.pronunciation.trim() : '';
    if (!rom || !/^[a-z]{1,3}$/.test(rom)) continue;
    if (reservedOriginals.has(rom)) continue;
    if (seen.has(rom)) continue;
    if (!pron || pron.length > 12) continue;
    seen.add(rom);
    out[key] = { romanization: rom, pronunciation: pron };
  }
  console.log(`[ConlangStudio] Eva designed ${Object.keys(out).length}/12 particles`);
  return out;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Rewrite GrammarRule strings so any reference to an overridden particle
 *  romanization (e.g. "ma" -> "po") stays consistent with the Particles tab.
 *  Only touches the example.conlang string (whole-word) and quoted forms in
 *  the rule/description prose, so it can't accidentally rewrite English words
 *  like "no" or "ne" that happen to match a particle key. */
export function applyParticleOverridesToGrammar(
  grammar: GrammarRule[],
  overrides: Record<string, ParticleOverride>,
): GrammarRule[] {
  if (!overrides || Object.keys(overrides).length === 0) return grammar;
  return grammar.map(g => {
    let name = g.name;
    let rule = g.rule;
    let description = g.description;
    let conlangEx = g.example?.conlang ?? '';
    for (const [orig, ov] of Object.entries(overrides)) {
      const escOrig = escapeRegExp(orig);
      const wordRe = new RegExp(`\\b${escOrig}\\b`, 'g');
      // Match both bare quoted ("ma") and hyphen-prefixed quoted ("-mi", "-da")
      // citations so verb-suffix evidential rules (g017/g018) don't keep
      // showing the original Sinitic suffix while the Particles tab has
      // already changed.
      const quotedBareRe   = new RegExp(`"${escOrig}"`, 'g');
      const quotedHyphenRe = new RegExp(`"-${escOrig}"`, 'g');
      const repBare   = `"${ov.romanization}"`;
      const repHyphen = `"-${ov.romanization}"`;
      name = name.replace(quotedHyphenRe, repHyphen).replace(quotedBareRe, repBare);
      rule = rule.replace(quotedHyphenRe, repHyphen).replace(quotedBareRe, repBare);
      description = description.replace(quotedHyphenRe, repHyphen).replace(quotedBareRe, repBare);
      // example.conlang is pure conlang so whole-word is safe; also handle
      // the hyphen-attached form so `verb-mi` becomes `verb-<new>`.
      conlangEx = conlangEx
        .replace(new RegExp(`-${escOrig}\\b`, 'g'), `-${ov.romanization}`)
        .replace(wordRe, ov.romanization);
    }
    return {
      ...g,
      name,
      rule,
      description,
      example: g.example ? { ...g.example, conlang: conlangEx } : g.example,
    };
  });
}

/** Rewrite the SyntaxGuide's bullet rules and worked-example sentences so
 *  overridden particle names propagate. The syntax guide hard-codes the
 *  default particle names in one bullet (`(ma, ba, ne, su)` etc.) and uses
 *  them inside `examples[].conlang`.
 *
 *  Bullet rules contain English prose ("There is no tone"), so we cannot
 *  whole-word replace — that would silently rewrite ordinary English words
 *  like "no", "ne", "a" that happen to collide with particle keys. Instead
 *  we only match particle CITATIONS: a key surrounded by paren/comma/quote
 *  delimiters such as `(ma, ba, ne, su)` or `"ma"`. The worked examples'
 *  `conlang` field is pure conlang, so whole-word is safe there. */
export function applyParticleOverridesToSyntaxGuide(
  guide: SyntaxGuide | null,
  overrides: Record<string, ParticleOverride>,
): SyntaxGuide | null {
  if (!guide) return guide;
  if (!overrides || Object.keys(overrides).length === 0) return guide;
  const rewriteCitations = (s: string): string => {
    let out = s;
    for (const [orig, ov] of Object.entries(overrides)) {
      // Match the particle key only when bounded by [( , "] before AND
      // [) , "] after. Lookbehind/lookahead keep the delimiters intact.
      const citationRe = new RegExp(
        `(?<=[("\\s,])${escapeRegExp(orig)}(?=[)"\\s,.])`,
        'g',
      );
      // …but to avoid rewriting English words that share a key, require
      // EITHER side to be a non-space delimiter. We drop matches where
      // both sides are whitespace. (Callback signature with no capture
      // groups: (match, offset, string).)
      out = out.replace(citationRe, (_m: string, offset: number, source: string) => {
        const before = offset > 0 ? source[offset - 1] : '';
        const after  = source[offset + orig.length] || '';
        if (/\s/.test(before) && /\s/.test(after)) return orig;
        return ov.romanization;
      });
    }
    return out;
  };
  const rewriteWordwise = (s: string): string => {
    let out = s;
    for (const [orig, ov] of Object.entries(overrides)) {
      const wordRe = new RegExp(`\\b${escapeRegExp(orig)}\\b`, 'g');
      out = out.replace(wordRe, ov.romanization);
    }
    return out;
  };
  return {
    ...guide,
    rules: guide.rules.map(rewriteCitations),
    examples: guide.examples.map(ex => ({ ...ex, conlang: rewriteWordwise(ex.conlang) })),
  };
}

// Re-derive ttsLang on load so the chosen voice always matches the conlang's
// chosen scriptStyle. Idempotent — only writes back when the value actually
// changes, so it adds no overhead in steady state.
//
// Skipped entirely when `ttsLangPinned === true`: that flag means the voice
// was deliberately chosen (by Eva or by an explicit user override) and we
// must not silently overwrite it with the family-based default.
function migrateTtsLangToMatchScript(data: ConlangStudioData): ConlangStudioData {
  if (data.ttsLangPinned === true) return data;
  try {
    const desired = pickTtsLang(data.inspirations || [], data.scriptStyle || '', data.toneLanguage);
    if (desired === data.ttsLang) return data;
    const migrated: ConlangStudioData = { ...data, ttsLang: desired };
    saveStudio(migrated);
    return migrated;
  } catch {
    return data;
  }
}

// ── Tonal-mark application ─────────────────────────────────────────────────
// Each language family gets a stylistically appropriate set of diacritics on
// its pronunciation strings:
//   - Mandarin       : 4 tones (ā á ǎ à) on the syllable's main vowel
//   - Cantonese/Thai : 3 tone levels (macron / acute / grave)
//   - Japanese/Korean: pitch accent — acute on stressed syllable, macron on
//                       deterministically-long vowels
//   - Indic          : macron on long vowels (deterministic per syllable)
//   - Semitic (Ar/Fa/He): macron on long vowels (stressed syllable)
//   - Slavic/Greek/Latin/Plain: acute on the stressed syllable's main vowel

export type ToneClass =
  | 'mandarin' | 'cantonese' | 'pitchAccent' | 'indic' | 'semitic'
  | 'slavic' | 'greek' | 'latin' | 'plain';

// Tone classes that produce contrastive pitch contours — i.e. the language
// is genuinely "tonal" in the linguistic sense (pitch carries meaning).
const TONAL_CLASSES = new Set<ToneClass>(['mandarin', 'cantonese', 'pitchAccent']);

export function pickToneClass(
  inspirations: string[],
  toneLanguage?: boolean,
): ToneClass {
  const set = new Set(inspirations.map(s => s.toLowerCase()));
  let cls: ToneClass = 'plain';
  if (set.has('mandarin') || set.has('chinese')) cls = 'mandarin';
  else if (set.has('cantonese') || set.has('vietnamese') || set.has('thai')) cls = 'cantonese';
  else if (set.has('japanese') || set.has('korean')) cls = 'pitchAccent';
  else if (set.has('hindi') || set.has('sanskrit') || set.has('bengali') || set.has('tamil'))
    cls = 'indic';
  else if (set.has('arabic') || set.has('persian') || set.has('hebrew') || set.has('farsi'))
    cls = 'semitic';
  else if (set.has('russian') || set.has('ukrainian') || set.has('polish') || set.has('czech'))
    cls = 'slavic';
  else if (set.has('greek')) cls = 'greek';
  else if (set.has('latin') || set.has('italian') || set.has('spanish') || set.has('french'))
    cls = 'latin';

  // Honour the explicit user toggle. The "Tonal language" switch in Setup is
  // the canonical source of truth — when the user says yes, we MUST produce
  // a real tonal system (4-tone Mandarin-style by default) regardless of
  // which inspirations they picked. When they say no, strip any tonal class
  // back to a flat 'plain' system.
  if (toneLanguage === true && !TONAL_CLASSES.has(cls)) return 'mandarin';
  if (toneLanguage === false && TONAL_CLASSES.has(cls)) return 'plain';
  return cls;
}

const ACUTE: Record<string, string>  = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú' };
const MACRON: Record<string, string> = { a: 'ā', e: 'ē', i: 'ī', o: 'ō', u: 'ū' };
const GRAVE: Record<string, string>  = { a: 'à', e: 'è', i: 'ì', o: 'ò', u: 'ù' };
const CARON: Record<string, string>  = { a: 'ǎ', e: 'ě', i: 'ǐ', o: 'ǒ', u: 'ǔ' };

function findFirstVowel(s: string): number {
  const lower = s.toLowerCase();
  for (let i = 0; i < lower.length; i++) {
    if ('aeiou'.includes(lower[i])) return i;
  }
  return -1;
}
function replaceAt(s: string, idx: number, repl: string): string {
  if (idx < 0 || idx >= s.length) return s;
  return s.slice(0, idx) + repl + s.slice(idx + 1);
}
function lowerVowel(s: string, idx: number): string {
  return s[idx]?.toLowerCase() ?? '';
}

export function applyToneToSyllable(
  syllable: string,
  toneClass: ToneClass,
  isStressed: boolean,
  seed: number,
): string {
  if (!syllable) return syllable;
  // Don't double-tone — if it already has Latin diacritic chars, leave alone.
  if (/[āáǎàēéěèīíǐìōóǒòūúǔùṣṭḍḥṇṅñ]/i.test(syllable)) return syllable;
  const vIdx = findFirstVowel(syllable);
  if (vIdx < 0) return syllable;
  const v = lowerVowel(syllable, vIdx);

  const useUpper = syllable[vIdx] === syllable[vIdx]?.toUpperCase()
                 && syllable[vIdx] !== syllable[vIdx]?.toLowerCase();
  const map = (m: Record<string, string>): string =>
    useUpper ? (m[v] || syllable[vIdx]).toUpperCase() : (m[v] || syllable[vIdx]);

  switch (toneClass) {
    case 'mandarin': {
      // 4 tones — pseudo-random per syllable (deterministic via seed)
      const banks = [MACRON, ACUTE, CARON, GRAVE];
      return replaceAt(syllable, vIdx, useUpper
        ? (banks[seed % 4][v] || syllable[vIdx]).toUpperCase()
        : (banks[seed % 4][v] || syllable[vIdx]));
    }
    case 'cantonese': {
      const banks = [MACRON, ACUTE, GRAVE];
      return replaceAt(syllable, vIdx, useUpper
        ? (banks[seed % 3][v] || syllable[vIdx]).toUpperCase()
        : (banks[seed % 3][v] || syllable[vIdx]));
    }
    case 'pitchAccent': {
      if (isStressed) return replaceAt(syllable, vIdx, map(ACUTE));
      if (seed % 3 === 0) return replaceAt(syllable, vIdx, map(MACRON));
      return syllable;
    }
    case 'indic': {
      if (isStressed || seed % 2 === 0) return replaceAt(syllable, vIdx, map(MACRON));
      return syllable;
    }
    case 'semitic': {
      if (isStressed) return replaceAt(syllable, vIdx, map(MACRON));
      if (seed % 4 === 0) return replaceAt(syllable, vIdx, map(MACRON));
      return syllable;
    }
    case 'slavic':
    case 'greek':
    case 'latin':
    case 'plain':
    default: {
      if (isStressed) return replaceAt(syllable, vIdx, map(ACUTE));
      return syllable;
    }
  }
}

export function applyTonesToSyllables(
  syllables: string[],
  toneClass: ToneClass,
  stressIdx: number,
  seed: number,
): string[] {
  return syllables.map((syl, i) => {
    const sylSeed = (seed + i * 2654435761) >>> 0;
    return applyToneToSyllable(syl, toneClass, i === stressIdx, sylSeed);
  });
}

/**
 * Strip diacritics from a syllable (for romanization / dictionary key).
 * Keeps the spelling stable while pronunciation gets the tone marks.
 */
export function stripDiacritics(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// ── Seeded RNG ─────────────────────────────────────────────────────────────

function seededRng(seed: number) {
  let s = (seed ^ 0xdeadbeef) >>> 0;
  return () => {
    s = (Math.imul(s ^ (s >>> 16), 0x45d9f3b) ^ ((s ^ (s >>> 16)) >>> 16)) >>> 0;
    return s / 0xffffffff;
  };
}

function v(base: number, range: number, rnd: () => number): number {
  return Math.round(base + (rnd() * 2 - 1) * range);
}

// ── Script-family character templates ──────────────────────────────────────
// Each family has 14 distinct templates (index % 14) so 40 chars stay varied.
// Templates are fixed-coordinate strokes that look like the script family,
// with small seeded variation applied to make each unique.

type TStroke = ConlangStroke;

function cjkChar(tpl: number, rnd: () => number): TStroke[] {
  // Chinese / Japanese / Korean — structured box, balanced strokes.
  // Built from the eight principles of brush stroke (永字八法):
  //   héng (─), shù (│), piě (╱), nà (╲), diǎn (•), gōu (hook), tí (rising), wān (curve).
  const d = () => v(0, 3, rnd);
  // Stroke helpers — each returns one TStroke or an array
  const heng = (x1: number, x2: number, y: number, w: 'thin'|'medium'|'thick' = 'medium'): TStroke =>
    ({ type:'line', x1: x1+d(), y1: y, x2: x2+d(), y2: y, weight: w });
  const shu = (x: number, y1: number, y2: number, w: 'thin'|'medium'|'thick' = 'medium'): TStroke =>
    ({ type:'line', x1: x+d(), y1: y1, x2: x+d(), y2: y2, weight: w });
  // piě — left-falling stroke (curved sweep down-left)
  const pie = (x1: number, y1: number, x2: number, y2: number): TStroke =>
    ({ type:'curve', x1: x1+d(), y1, x2: x2+d(), y2, cx: x1+d(), cy: (y1+y2)/2, weight:'medium' });
  // nà — right-falling stroke (curved sweep down-right)
  const na  = (x1: number, y1: number, x2: number, y2: number): TStroke =>
    ({ type:'curve', x1: x1+d(), y1, x2: x2+d(), y2, cx: x2+d(), cy: (y1+y2)/2, weight:'thick' });
  // diǎn — comma-like dot
  const dian = (cx: number, cy: number): TStroke =>
    ({ type:'dot', cx: cx+d(), cy: cy+d(), r: 3.2, weight:'thick' });
  // gōu — vertical with hook at bottom (uses hook_r helper)
  const gou = (x: number, y1: number, y2: number): TStroke =>
    ({ type:'hook_r', x1: x+d(), y1, x2: x+d(), y2, weight:'thick' });
  // (No closed-frame helper. The 包 / kuang() 4-line square frame was
  //  removed in v10 because the user reported rows of glyphs all wearing
  //  the same square box. Templates 1, 7, 10, 15, 17 now emit open-form
  //  Chinese radicals (力 / 也 / 之 / 米 / 又) instead.)
  switch (tpl % 20) {
    case 0: return [ // 三 — three balanced horizontals
      heng(20, 78, 28, 'medium'),
      heng(15, 70, 50, 'thin'),
      heng(18, 82, 72, 'thick'),
    ];
    case 1: return [ // 力 (force / strength: open angle + diagonal)
      pie(40, 22, 20, 80),
      { type:'hook_r', x1: 40+d(), y1: 22, x2: 78+d(), y2: 60, weight:'thick' },
      pie(58, 50, 28, 82),
    ];
    case 2: return [ // 十 — perfect cross with thicker horizontal
      heng(16, 84, 50, 'thick'),
      gou(50, 18, 82),
    ];
    case 3: return [ // 人 — elegant falling pair
      pie(50, 18, 18, 80),
      na (50, 18, 84, 80),
    ];
    case 4: return [ // 主 — dot + vertical + two horizontals
      dian(50, 18),
      heng(22, 78, 38, 'medium'),
      shu (50, 26, 78, 'thick'),
      heng(18, 82, 78, 'thick'),
    ];
    case 5: return [ // 子 — top bar + curved hook (very recognizable)
      heng(20, 80, 28, 'thick'),
      heng(34, 66, 50, 'thin'),
      gou(50, 28, 78),
    ];
    case 6: return [ // 土 — earth radical
      heng(28, 72, 22, 'thick'),
      shu (50, 22, 78, 'medium'),
      heng(18, 82, 78, 'thick'),
    ];
    case 7: return [ // 也 (particle "also": sweeping curl + hook)
      heng(20, 78, 30, 'medium'),
      { type:'hook_r', x1: 30+d(), y1: 30, x2: 78+d(), y2: 80, weight:'thick' },
      pie(50, 30, 28, 82),
    ];
    case 8: return [ // 山 — mountain (three peaks on a base)
      shu (50, 78, 18, 'thick'),
      shu (22, 78, 38, 'medium'),
      shu (78, 78, 38, 'medium'),
      heng(15, 85, 78, 'medium'),
    ];
    case 9: return [ // 工 — I-beam (work)
      heng(18, 82, 25, 'thick'),
      shu (50, 25, 75, 'medium'),
      heng(15, 85, 75, 'thick'),
    ];
    case 10: return [ // 之 (particle "of": dot + zigzag descending sweep)
      dian(50, 18),
      heng(28, 72, 38, 'medium'),
      pie(72, 38, 28, 70),
      na (28, 70, 82, 82),
    ];
    case 11: return [ // 木 — tree (cross + four limbs)
      heng(18, 82, 38, 'thick'),
      shu (50, 18, 82, 'medium'),
      pie(50, 50, 22, 80),
      na (50, 50, 78, 80),
    ];
    case 12: return [ // 女 — woman (sweeping diagonals + horizontal)
      pie(70, 18, 22, 78),
      na (38, 35, 82, 75),
      heng(15, 85, 60, 'thick'),
    ];
    case 13: return [ // 水 — water (central vertical with four splash strokes)
      gou(50, 18, 80),
      pie(48, 36, 22, 60),
      na (52, 36, 78, 60),
      pie(48, 56, 16, 80),
      na (52, 56, 84, 80),
    ];
    case 14: return [ // 火 — fire (two top dots + person below)
      dian(34, 22),
      dian(66, 22),
      pie(50, 32, 22, 78),
      na (50, 32, 78, 78),
    ];
    case 15: return [ // 米 (rice: eight radiating strokes)
      heng(18, 82, 50, 'medium'),
      shu (50, 20, 80, 'medium'),
      pie(70, 28, 30, 72),
      na (30, 28, 70, 72),
    ];
    case 16: return [ // 大 — big (person with extra arm)
      heng(18, 82, 36, 'thick'),
      pie(50, 22, 22, 80),
      na (50, 22, 78, 80),
    ];
    case 17: return [ // 又 (right hand: clean two-stroke)
      pie(40, 22, 18, 82),
      na (40, 32, 82, 78),
    ];
    case 18: return [ // 心 — heart (curved bottom + three dots)
      { type:'curve', x1:18+d(), y1:48, x2:82+d(), y2:48, cx:50+d(), cy:88, weight:'thick' },
      dian(34, 32),
      dian(50, 24),
      dian(70, 32),
    ];
    default: return [ // 川 — river (three rising verticals)
      shu (24, 78, 22, 'medium'),
      shu (50, 82, 18, 'thick'),
      gou(76, 22, 80),
    ];
  }
}

function indicChar(tpl: number, rnd: () => number): TStroke[] {
  // Sanskrit / Hindi / Devanagari — शिरोरेखा (top bar) is the signature feature.
  // Characters HANG from the top bar like laundry on a line.
  const d = () => v(0, 2.5, rnd);
  // v13: pull a per-call y / length / tilt / shape from rnd so every glyph
  // in the row gets a uniquely placed top bar instead of all sharing the
  // same horizontal stripe at y=26. Each switch case calls topBar() once,
  // and rnd is per-glyph seeded, so each glyph consumes its own entropy
  // and gets a distinct bar. The shirorekha identity (a connecting top
  // element) is preserved while the visible repetition is killed.
  const topBar = (x1=10, x2=90): TStroke => {
    const r1 = rnd();
    const r2 = rnd();
    const r3 = rnd();
    const r4 = rnd();
    // v15: when an alphabet-level signature is set, the top bar y, tilt
    // direction, and bow probability are pinned per alphabet so every
    // shirorekha in this alphabet sits in the same vertical band, leans
    // the same direction, and either ALL glyphs are bow-arched or NONE
    // are. Without a signature we keep the v13 wide ranges.
    const sig = _alphabetSignature;
    // y position: signature narrows from 14..30 to a small band centered
    // on signature.topBarY (alphabet stays visually together).
    const yBase = sig
      ? sig.topBarY + (r1 - 0.5) * 2 * sig.topBarBand
      : 14 + r1 * 16;
    // length factor 0.6..1.0 ─ sometimes the bar covers only part of the cell
    const lenFactor = 0.6 + r2 * 0.4;
    const cx = (x1 + x2) / 2;
    const halfLen = ((x2 - x1) / 2) * lenFactor;
    const xa = cx - halfLen;
    const xb = cx + halfLen;
    // tilt: signature pins the direction so all bars lean the same way.
    // tiltSign=0 keeps the legacy random-direction behavior.
    const tiltMag = (r3 - 0.5) * 6;
    const tilt = sig && sig.tiltSign !== 0
      ? Math.abs(tiltMag) * sig.tiltSign
      : tiltMag;
    // arc probability: signature is either ~0 or ~0.5..0.7, so the alphabet
    // is consistently flat or consistently arched (no random mix).
    const archChance = sig ? sig.bowProb : 0.25;
    if (r4 < archChance) {
      return { type:'curve', weight:'thick',
        x1: xa+d(), y1: yBase + tilt/2,
        x2: xb+d(), y2: yBase - tilt/2,
        cx: cx, cy: yBase - 4 - r3 * 3 };
    }
    return { type:'line', weight:'thick',
      x1: xa+d(), y1: yBase + tilt,
      x2: xb+d(), y2: yBase };
  };
  // small vowel-mark dot (chandrabindu / anusvara position).
  // The user asked for floating dots above/below middle-eastern glyphs to
  // be removed. Rather than rewriting every template that references this
  // helper, we keep the symbol in scope but make it emit a zero-impact
  // marker that the renderer skips (r=0 dots are drawn as nothing visible).
  // Existing call sites still type-check and the silhouette comes purely
  // from the structural strokes (top bar + body shape).
  const bindu = (_cx: number, _cy=14): TStroke =>
    ({ type:'dot', cx: -100, cy: -100, r: 0, weight:'thin' });
  switch (tpl % 19) {
    case 0: return [ // क — top bar + central vertical + crescent
      topBar(),
      { type:'line', x1:50+d(), y1:26, x2:50+d(), y2:80, weight:'medium' },
      { type:'arc',  cx:66+d(), cy:54, r:14, startAngle:-90, endAngle:90, weight:'medium' },
      { type:'line', x1:50+d(), y1:54, x2:66+d(), y2:54, weight:'thin' },
    ];
    case 1: return [ // ग — bar + left vertical + open belly hanging right
      topBar(),
      { type:'line', x1:36+d(), y1:26, x2:36+d(), y2:80, weight:'medium' },
      { type:'curve', x1:36+d(), y1:50, x2:74+d(), y2:80, cx:80+d(), cy:50, weight:'medium' },
    ];
    case 2: return [ // ट — bar + closed box below (TT shape)
      topBar(20, 80),
      { type:'line', x1:30+d(), y1:26, x2:30+d(), y2:78, weight:'medium' },
      { type:'line', x1:30+d(), y1:78, x2:72+d(), y2:78, weight:'medium' },
      { type:'line', x1:72+d(), y1:26, x2:72+d(), y2:78, weight:'medium' },
      { type:'line', x1:30+d(), y1:54, x2:72+d(), y2:54, weight:'thin' },
    ];
    case 3: return [ // ण — bar + hooked tail + dot (retroflex marker)
      topBar(),
      { type:'hook_r', x1:50+d(), y1:26, x2:50+d(), y2:74, weight:'medium' },
      { type:'arc', cx:32+d(), cy:54, r:12, startAngle:-90, endAngle:90, weight:'thin' },
      bindu(70, 14),
    ];
    case 4: return [ // ध — bar + two hanging crescents
      topBar(),
      { type:'arc', cx:36+d(), cy:54, r:14, startAngle:-90, endAngle:90, weight:'medium' },
      { type:'arc', cx:64+d(), cy:54, r:14, startAngle:-90, endAngle:90, weight:'medium' },
      { type:'line', x1:36+d(), y1:54, x2:64+d(), y2:54, weight:'thin' },
    ];
    case 5: return [ // ज — bar + sweeping reverse-S body + small inner hook
      // Replaces the previous फ (top bar + loop + tall vertical descender).
      // That layout read as Cyrillic Ф because the vertical bisected the
      // loop. The user reported it as unwanted, so we use a flowing
      // ja-style stroke instead: no closed loop, no full-height vertical.
      topBar(),
      { type:'curve', x1:66+d(), y1:26, x2:30+d(), y2:78, cx:28+d(), cy:42, cx2:66+d(), cy2:64, weight:'medium' },
      { type:'arc', cx:48+d(), cy:54, r:7, startAngle:-90, endAngle:170, weight:'thin' },
    ];
    case 6: return [ // झ — bar + complex sweep with internal dot
      topBar(),
      { type:'curve', x1:24+d(), y1:26, x2:76+d(), y2:78, cx:78+d(), cy:42, weight:'medium' },
      { type:'curve', x1:24+d(), y1:54, x2:54+d(), y2:78, cx:24+d(), cy:78, weight:'thin' },
      bindu(38, 60),
    ];
    case 7: return [ // भ — bar + box hook
      topBar(),
      { type:'line', x1:34+d(), y1:26, x2:34+d(), y2:78, weight:'medium' },
      { type:'line', x1:34+d(), y1:78, x2:66+d(), y2:78, weight:'medium' },
      { type:'line', x1:66+d(), y1:78, x2:66+d(), y2:54, weight:'medium' },
      { type:'line', x1:66+d(), y1:54, x2:34+d(), y2:54, weight:'thin' },
    ];
    case 8: return [ // ष — bar + three little crescents (very recognizable)
      topBar(),
      { type:'arc', cx:30+d(), cy:50, r:10, startAngle:-90, endAngle:90, weight:'thin' },
      { type:'arc', cx:50+d(), cy:54, r:12, startAngle:-90, endAngle:90, weight:'medium' },
      { type:'arc', cx:70+d(), cy:50, r:10, startAngle:-90, endAngle:90, weight:'thin' },
    ];
    case 9: return [ // ञ — bar + S-curve descender + closing hook
      topBar(),
      { type:'curve', x1:24+d(), y1:26, x2:74+d(), y2:78, cx:24+d(), cy:60, weight:'medium' },
      { type:'curve', x1:74+d(), y1:78, x2:50+d(), y2:54, cx:74+d(), cy:54, weight:'thin' },
    ];
    case 10: return [ // ह — bar + large open eye + side hook
      topBar(),
      { type:'arc', cx:50+d(), cy:52, r:22, startAngle:-110, endAngle:60, weight:'medium' },
      { type:'curve', x1:64+d(), y1:36, x2:78+d(), y2:62, cx:82+d(), cy:46, weight:'thin' },
    ];
    case 11: return [ // ख — bar + central vertical + cross + dot below
      topBar(),
      { type:'line', x1:50+d(), y1:26, x2:50+d(), y2:78, weight:'medium' },
      { type:'line', x1:24+d(), y1:54, x2:76+d(), y2:54, weight:'thin' },
      bindu(50, 84),
    ];
    case 12: return [ // घ style — bar + two stacked angular teeth (no closed loops)
      // Replaces the previous (loop + loop) layout. The user reported any
      // closed circular loop attached to a stem as visually unwanted, so
      // both loops are replaced with open angular teeth.
      topBar(),
      { type:'line', x1:30+d(), y1:30, x2:42+d(), y2:54, weight:'medium' },
      { type:'line', x1:42+d(), y1:54, x2:30+d(), y2:78, weight:'medium' },
      { type:'line', x1:58+d(), y1:30, x2:70+d(), y2:54, weight:'thin' },
      { type:'line', x1:70+d(), y1:54, x2:58+d(), y2:78, weight:'thin' },
    ];
    case 13: return [ // ल style — bar + flowing reverse-S sweep with dot
      // Replaces the previous (near-closed arc + vertical-through-arc)
      // layout. The user reported any closed loop bisected by a vertical
      // stem as visually unwanted (it read as a curly P / treble clef),
      // so we use a flowing curve that never closes on itself.
      topBar(),
      { type:'curve', x1:30+d(), y1:30, x2:72+d(), y2:78, cx:74+d(), cy:38, cx2:30+d(), cy2:70, weight:'medium' },
      bindu(72, 42),
    ];
    case 14: return [ // ड — bar + descender hook (retroflex द)
      topBar(),
      { type:'line', x1:36+d(), y1:26, x2:36+d(), y2:80, weight:'medium' },
      { type:'curve', x1:36+d(), y1:54, x2:80+d(), y2:80, cx:80+d(), cy:50, weight:'medium' },
      bindu(72, 14),
    ];
    case 15: return [ // प — bar + open right side (no descender)
      topBar(),
      { type:'line', x1:30+d(), y1:26, x2:30+d(), y2:80, weight:'medium' },
      { type:'line', x1:70+d(), y1:26, x2:70+d(), y2:60, weight:'medium' },
      { type:'line', x1:30+d(), y1:60, x2:70+d(), y2:60, weight:'thin' },
    ];
    case 16: return [ // र — bar + simple slanted descender (very common letter)
      topBar(20, 80),
      { type:'curve', x1:50+d(), y1:26, x2:30+d(), y2:80, cx:32+d(), cy:50, weight:'medium' },
    ];
    case 17: return [ // म style — bar + zigzag body + diagonal descender
      // Replaces the previous (loop + descender) layout. The closed circle
      // attached to a slanted stem read as the unwanted curly-P / treble
      // clef shape, so we use an angular zigzag instead.
      topBar(),
      { type:'line', x1:28+d(), y1:30, x2:28+d(), y2:78, weight:'medium' },
      { type:'line', x1:28+d(), y1:30, x2:50+d(), y2:62, weight:'medium' },
      { type:'line', x1:50+d(), y1:62, x2:50+d(), y2:30, weight:'medium' },
      { type:'line', x1:56+d(), y1:42, x2:78+d(), y2:80, weight:'medium' },
    ];
    default: return [ // श — bar + W-shape teeth
      topBar(),
      { type:'line', x1:24+d(), y1:26, x2:24+d(), y2:78, weight:'medium' },
      { type:'line', x1:24+d(), y1:78, x2:38+d(), y2:54, weight:'thin' },
      { type:'line', x1:38+d(), y1:54, x2:52+d(), y2:78, weight:'thin' },
      { type:'line', x1:52+d(), y1:78, x2:76+d(), y2:54, weight:'medium' },
      { type:'line', x1:76+d(), y1:54, x2:76+d(), y2:78, weight:'medium' },
    ];
  }
}

function arabicChar(tpl: number, rnd: () => number): TStroke[] {
  // Arabic / Persian — flowing Naskh-style baseline + loops + i'jam dots.
  //
  // Visual goals (matching real Arabic mashq / Naskh practice sheets):
  //  - Baseline is a gentle, almost-straight cubic curve with a small
  //    upward swell in the middle and a soft "kashida" tail dipping
  //    down-and-right at the exit so glyphs read as wanting to connect.
  //  - Dots (i'jam) are SMALL and TIGHTLY clustered (real i'jam dots
  //    are barely the width of the pen nib, sitting close above the
  //    body of the letter). Old code had r=2.6 with gap=9 which made
  //    the dots blob and float far from the body.
  //  - Letters like kaf / lam / mim use SMOOTH curved transitions
  //    instead of right-angle corners so the script doesn't look
  //    like a Latin alphabet pretending to be Arabic.
  const d = () => v(0, 3, rnd);
  // v14: structural i'jam dots restored. Real Arabic letters are
  // distinguished by their dot count and dot position (ب has one dot
  // below, ت has two above, ث has three above arranged in a triangle,
  // ج has one dot below the bowl, خ has one above, etc.). Suppressing
  // these in v13 left every glyph as a bare baseline curve so the
  // alphabet read as "loose squiggles" instead of a script. These dots
  // are STRUCTURAL (part of the letter), not the floating harakat /
  // shadda the prior request asked to remove.
  // Dot rendering: a near-zero-length line segment relies on the SVG
  // strokeLinecap="round" to render as a guaranteed-visible filled
  // circle of diameter ~strokeWidth. This is more reliable than a tight
  // open arc, which renders as a hollow ring and can look pale.
  // Both endpoints SHARE one jitter sample so the segment length stays
  // ~0.16 (well below `humanLine`'s 0.6 threshold in conlang-engine.ts).
  // Otherwise two independent jitter samples could push the segment
  // long enough to be humanized into a wobbled cubic instead of a dot.
  const dotMark = (cx: number, cy: number): TStroke => {
    const jx = d() * 0.4;
    const jy = d() * 0.4;
    return {
      type: 'line', weight: 'thick',
      x1: cx + jx - 0.08, y1: cy + jy,
      x2: cx + jx + 0.08, y2: cy + jy,
    };
  };
  const dotRow = (n: number, cx: number, cy: number, gap = 5): TStroke[] => {
    const out: TStroke[] = [];
    const startX = cx - ((n - 1) * gap) / 2;
    for (let i = 0; i < n; i++) {
      out.push(dotMark(startX + i * gap, cy));
    }
    return out;
  };
  const dotTriangle = (cx: number, cy: number): TStroke[] => [
    dotMark(cx,     cy + 3),
    dotMark(cx - 4, cy - 2),
    dotMark(cx + 4, cy - 2),
  ];
  // Flowing baseline: cubic curve with a gentle dip and a kashida-style
  // tail-down at the right exit. The two control points create a soft S
  // (entry hook up, exit hook down-right) which is what gives Arabic its
  // unmistakable rhythm even at single-glyph scale.
  // v13: y position and curvature now vary per-call from rnd so every
  // glyph in the row sits at a slightly different baseline height (52..64)
  // and bows differently. Kills the "all letters share one horizontal
  // stripe" look without losing the Naskh rhythm.
  const baseline = (): TStroke => {
    // v15: when an alphabet-level signature is set, pull the baseline
    // center from it so every Arabic-family glyph in this alphabet shares
    // a visible baseline (real Naskh letters all sit on the same line).
    // Fallback to the v13 wide range when no signature is set.
    const sig = _alphabetSignature;
    const yBase = sig
      ? sig.baselineY + (rnd() - 0.5) * 2 * sig.baselineBand
      : 52 + rnd() * 12;
    const dip = 4 + rnd() * 6;
    const swell = 2 + rnd() * 4;
    return {
      type:'curve', weight:'thick',
      x1: 12 + d(), y1: yBase,
      x2: 88 + d(), y2: yBase + dip,
      cx: 30 + d(), cy: yBase - swell,
      cx2: 70 + d(), cy2: yBase + dip * 0.5,
    };
  };
  // Flat baseline used by toothed letters ─ ends in a soft kashida hook.
  // v13: per-call y plus optional gentle arch (~20% of glyphs) so the
  // toothed letters in a row no longer all line up on the same stripe.
  const flatBase = (x1=14, x2=86): TStroke => {
    // v15: signature pins both the baseline band and whether this alphabet
    // arches its flat baselines. Without a signature we keep the v13 mix.
    const sig = _alphabetSignature;
    const yBase = sig
      ? sig.baselineY + (rnd() - 0.5) * 2 * sig.baselineBand
      : 54 + rnd() * 10;
    const archChance = sig ? sig.bowProb : 0.2;
    const arch = rnd() < archChance ? -3 - rnd() * 3 : 0;
    return {
      type:'curve', weight:'thick',
      x1: x1 + d(), y1: yBase,
      x2: x2 + d(), y2: yBase + 2,
      cx: x1 + (x2 - x1) * 0.35 + d(), cy: yBase + arch - 1,
      cx2: x1 + (x2 - x1) * 0.75 + d(), cy2: yBase + arch + 1,
    };
  };
  // Optional kashida tail — a smooth right-side flourish that drops below
  // the baseline. Adds the "this letter wants to connect to the next one"
  // feel that makes Arabic mashq look continuous rather than blocky.
  const kashidaTail = (x = 86, y = 60): TStroke => ({
    type:'curve', weight:'medium',
    x1: x + d(), y1: y,
    x2: x + 8 + d(), y2: y + 16,
    cx: x + 4, cy: y + 4,
    cx2: x + 8, cy2: y + 12,
  });
  switch (tpl % 19) {
    case 0: return [ // ب style — baseline + 1 dot below
      baseline(),
      ...dotRow(1, 48, 72),
    ];
    case 1: return [ // ت style — baseline + 2 dots above
      baseline(),
      ...dotRow(2, 40, 38),
    ];
    case 2: return [ // ث style — baseline + 3 dots above (∴)
      baseline(),
      ...dotTriangle(48, 36),
    ];
    case 3: return [ // پ Persian — baseline + 3 dots BELOW (∴)
      baseline(),
      ...dotTriangle(48, 78),
    ];
    case 4: return [ // ج / ح / خ family — descender bowl below baseline
      flatBase(20, 60),
      { type:'arc', cx:42+d(), cy:65, r:18, startAngle:0, endAngle:180, weight:'thick' },
      { type:'line', x1:24+d(), y1:65, x2:24+d(), y2:48, weight:'medium' },
    ];
    case 5: return [ // خ — descender bowl + dot above
      flatBase(20, 60),
      { type:'arc', cx:42+d(), cy:65, r:18, startAngle:0, endAngle:180, weight:'thick' },
      ...dotRow(1, 40, 30),
    ];
    case 6: return [ // ج — descender bowl + dot inside (below baseline)
      flatBase(20, 60),
      { type:'arc', cx:42+d(), cy:65, r:18, startAngle:0, endAngle:180, weight:'thick' },
      ...dotRow(1, 40, 78),
    ];
    case 7: return [ // د / ذ — short hook descender, no baseline join
      { type:'curve', x1:30+d(), y1:42, x2:62+d(), y2:64, cx:62+d(), cy:42, weight:'thick' },
      ...dotRow(1, 44, 30),  // ذ variant with dot above
    ];
    case 8: return [ // ر / ز — diagonal descender swooping below baseline
      { type:'curve', x1:38+d(), y1:42, x2:74+d(), y2:78, cx:74+d(), cy:50, weight:'thick' },
      ...dotRow(1, 56, 30),  // ز with dot above
    ];
    case 9: return [ // س — three-tooth comb on baseline (sin)
      flatBase(14, 86),
      { type:'arc', cx:28+d(), cy:54, r:6, startAngle:180, endAngle:360, weight:'medium' },
      { type:'arc', cx:42+d(), cy:54, r:6, startAngle:180, endAngle:360, weight:'medium' },
      { type:'arc', cx:56+d(), cy:54, r:6, startAngle:180, endAngle:360, weight:'medium' },
      { type:'curve', x1:62+d(), y1:58, x2:86+d(), y2:74, cx:84+d(), cy:58, weight:'thick' },
    ];
    case 10: return [ // ش — three-tooth + 3 dots above
      flatBase(14, 86),
      { type:'arc', cx:28+d(), cy:54, r:6, startAngle:180, endAngle:360, weight:'medium' },
      { type:'arc', cx:42+d(), cy:54, r:6, startAngle:180, endAngle:360, weight:'medium' },
      { type:'arc', cx:56+d(), cy:54, r:6, startAngle:180, endAngle:360, weight:'medium' },
      { type:'curve', x1:62+d(), y1:58, x2:86+d(), y2:74, cx:84+d(), cy:58, weight:'thick' },
      ...dotTriangle(40, 30),
    ];
    case 11: return [ // ص style — open scoop on baseline + kashida tail
      // Replaces the previous (closed bowl + tail) layout. The closed
      // loop sitting on the baseline with a curving descender read as
      // the unwanted curly-P shape, so we use an open upward scoop arc
      // (no closure) plus the connecting tail.
      flatBase(14, 38),
      { type:'arc', cx:54+d(), cy:60, r:14, startAngle:180, endAngle:360, weight:'thick' },
      { type:'curve', x1:68+d(), y1:54, x2:90+d(), y2:74, cx:88+d(), cy:54, weight:'medium' },
    ];
    case 12: return [ // ع style — small upward hook + flowing tail descender
      // Replaces the previous (240-degree near-closed eye + tail) layout.
      // That arc plus its hanging tail read as the unwanted hook-with-
      // dangling-loop shape (the "hangman with circle" silhouette), so
      // we use a small open upward hook flowing into the tail instead.
      { type:'curve', x1:30+d(), y1:54, x2:54+d(), y2:48, cx:34+d(), cy:36, weight:'thick' },
      { type:'curve', x1:54+d(), y1:48, x2:80+d(), y2:80, cx:74+d(), cy:58, weight:'thick' },
      ...dotRow(1, 38, 28),  // غ variant
    ];
    case 13: return [ // ف style — small downward arch above baseline + tail
      // Replaces the previous (small closed loop above baseline + tail).
      // The closed loop attached to a horizontal baseline read as the
      // unwanted curly-P / treble clef shape, so we use an open downward
      // arch (no closure) above the baseline instead.
      flatBase(14, 86),
      { type:'arc', cx:36+d(), cy:54, r:10, startAngle:180, endAngle:360, weight:'thick' },
      ...dotRow(2, 30, 30),
    ];
    case 14: return [ // ك / گ — flowing kaf: tall stroke that curves into the baseline
      // Tall vertical that bows gently leftward (like a real kaf arm).
      { type:'curve', x1:62+d(), y1:18, x2:18+d(), y2:60, cx:60+d(), cy:38, cx2:30+d(), cy2:60, weight:'thick' },
      // Continuous baseline rolling out from the foot of the arm with a kashida exit.
      { type:'curve', x1:18+d(), y1:60, x2:84+d(), y2:62, cx:40+d(), cy:58, cx2:74+d(), cy2:60, weight:'thick' },
      // Inner hamza-style mark (the small ء sitting in the cup of the kaf).
      { type:'curve', x1:38+d(), y1:38, x2:50+d(), y2:46, cx:46+d(), cy:36, cx2:50+d(), cy2:42, weight:'thin' },
    ];
    case 15: return [ // Aramaic style — slanted body with open angled crown and inner tick
      // Replaces the previous (slanted body + 220-degree near-closed crown
      // arc at top + tick) layout. The near-closed crown sitting atop a
      // slanted stem read as the unwanted curly-P / treble clef shape, so
      // we use an open angled crown (two short strokes) instead.
      { type:'curve', x1:34+d(), y1:30, x2:62+d(), y2:78, cx:38+d(), cy:54, cx2:54+d(), cy2:72, weight:'thick' },
      { type:'line', x1:34+d(), y1:30, x2:50+d(), y2:18, weight:'medium' },
      { type:'line', x1:50+d(), y1:18, x2:48+d(), y2:32, weight:'medium' },
      { type:'line', x1:46+d(), y1:54, x2:58+d(), y2:50, weight:'thin' },
    ];
    case 16: return [ // م style — small downward scoop on the line + flowing tail
      // Replaces the previous (closed circle on baseline + tail). The
      // closed loop sitting on a baseline with a tail read as the
      // unwanted curly-P shape, so we use an open downward scoop instead.
      { type:'arc', cx:36+d(), cy:54, r:12, startAngle:0, endAngle:180, weight:'thick' },
      { type:'line', x1:24+d(), y1:54, x2:48+d(), y2:54, weight:'medium' },
      { type:'curve', x1:48+d(), y1:54, x2:84+d(), y2:78, cx:70+d(), cy:60, weight:'medium' },
    ];
    case 17: return [ // ن style — half-bowl + dot above (or چ Persian three dots)
      { type:'arc', cx:50+d(), cy:54, r:22, startAngle:0, endAngle:180, weight:'thick' },
      ...dotTriangle(48, 26),
    ];
    default: return [ // ه / و style — open downward arch + inner descender curve
      // Replaces the previous (closed almond loop + internal twist) layout.
      // The closed loop with a curving stroke through it read as the
      // unwanted curly-P / treble clef shape, so we use an open downward
      // arch with a flowing inner curve instead.
      { type:'arc', cx:50+d(), cy:60, r:18, startAngle:180, endAngle:360, weight:'thick' },
      { type:'line', x1:32+d(), y1:60, x2:68+d(), y2:60, weight:'medium' },
      { type:'curve', x1:42+d(), y1:60, x2:58+d(), y2:78, cx:50+d(), cy:80, weight:'medium' },
    ];
  }
}

function slavicChar(tpl: number, rnd: () => number): TStroke[] {
  // Russian / Greek — angular letterforms with optional serifs
  const d = () => v(0, 3, rnd);
  // serif: a small horizontal cap-line at the end of a vertical
  const serif = (cx: number, y: number, w = 6): TStroke =>
    ({ type:'line', x1: cx-w+d(), y1: y, x2: cx+w+d(), y2: y, weight:'thin' });
  switch (tpl % 19) {
    case 0: return [ // Г — top bar + left vertical with serifs
      { type:'line', x1:22+d(), y1:22,  x2:80+d(), y2:22, weight:'thick'  },
      { type:'line', x1:22+d(), y1:22,  x2:22+d(), y2:80, weight:'medium' },
      serif(22, 80),
    ];
    case 1: return [ // Д — arched body + two foot descenders
      { type:'arc',  cx:50+d(), cy:48,  r:24, startAngle:-180, endAngle:0, weight:'medium' },
      { type:'line', x1:26+d(), y1:48,  x2:26+d(), y2:74, weight:'medium' },
      { type:'line', x1:74+d(), y1:48,  x2:74+d(), y2:74, weight:'medium' },
      { type:'line', x1:18+d(), y1:74,  x2:82+d(), y2:74, weight:'thick'  },
      { type:'line', x1:22+d(), y1:74,  x2:18+d(), y2:84, weight:'thin'   },
      { type:'line', x1:78+d(), y1:74,  x2:82+d(), y2:84, weight:'thin'   },
    ];
    case 2: return [ // Ж — three-stroke star (X with central vertical)
      { type:'line', x1:50+d(), y1:18,  x2:50+d(), y2:82, weight:'thick'  },
      { type:'line', x1:50+d(), y1:50,  x2:20+d(), y2:18, weight:'medium' },
      { type:'line', x1:50+d(), y1:50,  x2:20+d(), y2:82, weight:'medium' },
      { type:'line', x1:50+d(), y1:50,  x2:80+d(), y2:18, weight:'medium' },
      { type:'line', x1:50+d(), y1:50,  x2:80+d(), y2:82, weight:'medium' },
    ];
    case 3: return [ // Щ — three verticals + base + tail hook
      { type:'line', x1:20+d(), y1:22,  x2:20+d(), y2:74, weight:'medium' },
      { type:'line', x1:50+d(), y1:22,  x2:50+d(), y2:74, weight:'medium' },
      { type:'line', x1:80+d(), y1:22,  x2:80+d(), y2:74, weight:'medium' },
      { type:'line', x1:18+d(), y1:74,  x2:84+d(), y2:74, weight:'thick'  },
      { type:'line', x1:84+d(), y1:74,  x2:88+d(), y2:84, weight:'thin'   },
      serif(20, 22), serif(50, 22), serif(80, 22),
    ];
    case 4: return [ // Г-prime style — angular reversed-L with inner crossbars
      // Replaces both the previous Ф (vertical-through-loop) and the
      // follow-up Б attempt (vertical + lower bowl). The user reported
      // any vertical stem with an attached rounded bowl as visually
      // unwanted (it read as the curly-P / treble clef shape), so we
      // use a purely angular form: top bar, full-height left vertical,
      // and two right-extending inner bars (no curves anywhere).
      { type:'line', x1:24+d(), y1:22,  x2:80+d(), y2:22, weight:'thick'  },
      { type:'line', x1:24+d(), y1:22,  x2:24+d(), y2:80, weight:'medium' },
      { type:'line', x1:24+d(), y1:50,  x2:64+d(), y2:50, weight:'medium' },
      { type:'line', x1:24+d(), y1:80,  x2:80+d(), y2:80, weight:'thick'  },
      { type:'line', x1:64+d(), y1:50,  x2:80+d(), y2:80, weight:'thin'   },
      serif(24, 80),
    ];
    case 5: return [ // Ц — two verticals with serifs + tail
      { type:'line', x1:26+d(), y1:22,  x2:26+d(), y2:74, weight:'medium' },
      { type:'line', x1:74+d(), y1:22,  x2:74+d(), y2:74, weight:'medium' },
      { type:'line', x1:20+d(), y1:74,  x2:80+d(), y2:74, weight:'thick'  },
      { type:'line', x1:78+d(), y1:74,  x2:84+d(), y2:84, weight:'thin'   },
      serif(26, 22), serif(74, 22),
    ];
    case 6: return [ // Ш — three serifed verticals + base
      { type:'line', x1:22+d(), y1:22,  x2:22+d(), y2:78, weight:'medium' },
      { type:'line', x1:50+d(), y1:22,  x2:50+d(), y2:78, weight:'medium' },
      { type:'line', x1:78+d(), y1:22,  x2:78+d(), y2:78, weight:'medium' },
      { type:'line', x1:18+d(), y1:78,  x2:82+d(), y2:78, weight:'thick'  },
      serif(22, 22), serif(50, 22), serif(78, 22),
    ];
    case 7: return [ // Λ — inverted V with apex serif
      { type:'line', x1:50+d(), y1:18,  x2:18+d(), y2:80, weight:'thick'  },
      { type:'line', x1:50+d(), y1:18,  x2:82+d(), y2:80, weight:'thick'  },
      serif(18, 80), serif(82, 80),
    ];
    case 8: return [ // Σ — sigma: angular S
      { type:'line', x1:74+d(), y1:22,  x2:22+d(), y2:22, weight:'thick'  },
      { type:'line', x1:22+d(), y1:22,  x2:58+d(), y2:50, weight:'medium' },
      { type:'line', x1:58+d(), y1:50,  x2:22+d(), y2:78, weight:'medium' },
      { type:'line', x1:22+d(), y1:78,  x2:74+d(), y2:78, weight:'thick'  },
    ];
    case 9: return [ // Ψ — trident
      { type:'line', x1:50+d(), y1:14,  x2:50+d(), y2:86, weight:'thick'  },
      { type:'arc',  cx:50+d(), cy:46,  r:22, startAngle:-180, endAngle:0, weight:'medium' },
      { type:'line', x1:28+d(), y1:46,  x2:28+d(), y2:22, weight:'thin'   },
      { type:'line', x1:72+d(), y1:46,  x2:72+d(), y2:22, weight:'thin'   },
      serif(50, 86, 8),
    ];
    case 10: return [ // Ю — I + O combined
      { type:'line', x1:24+d(), y1:22,  x2:24+d(), y2:78, weight:'thick'  },
      { type:'line', x1:24+d(), y1:50,  x2:42+d(), y2:50, weight:'thin'   },
      { type:'arc',  cx:60+d(), cy:50,  r:20, startAngle:-180, endAngle:180, weight:'medium' },
      serif(24, 22), serif(24, 78),
    ];
    case 11: return [ // Й — И + breve diacritic
      { type:'line', x1:24+d(), y1:22,  x2:24+d(), y2:78, weight:'medium' },
      { type:'line', x1:76+d(), y1:22,  x2:76+d(), y2:78, weight:'medium' },
      { type:'line', x1:24+d(), y1:22,  x2:76+d(), y2:78, weight:'thin'   },
      { type:'arc',  cx:50+d(), cy:18,  r:14, startAngle:-160, endAngle:-20, weight:'thin' },
    ];
    case 12: return [ // Π — pi with serifs at top corners
      { type:'line', x1:14+d(), y1:22,  x2:86+d(), y2:22, weight:'thick'  },
      { type:'line', x1:26+d(), y1:22,  x2:26+d(), y2:82, weight:'medium' },
      { type:'line', x1:74+d(), y1:22,  x2:74+d(), y2:82, weight:'medium' },
      serif(26, 82), serif(74, 82),
    ];
    case 13: return [ // Ω — omega with feet
      { type:'arc',  cx:50+d(), cy:46,  r:26, startAngle:-180, endAngle:0, weight:'thick' },
      { type:'curve', x1:24+d(), y1:72, x2:14+d(), y2:80, cx:14+d(), cy:72, weight:'medium' },
      { type:'curve', x1:76+d(), y1:72, x2:86+d(), y2:80, cx:86+d(), cy:72, weight:'medium' },
      { type:'line', x1:14+d(), y1:80,  x2:32+d(), y2:80, weight:'thin'   },
      { type:'line', x1:68+d(), y1:80,  x2:86+d(), y2:80, weight:'thin'   },
    ];
    case 14: return [ // Ξ — three horizontals like ξ/三 stylized
      { type:'line', x1:22+d(), y1:22,  x2:78+d(), y2:22, weight:'thick'  },
      { type:'line', x1:30+d(), y1:50,  x2:70+d(), y2:50, weight:'medium' },
      { type:'line', x1:18+d(), y1:78,  x2:82+d(), y2:78, weight:'thick'  },
    ];
    case 15: return [ // Δ — triangle delta
      { type:'line', x1:50+d(), y1:18,  x2:18+d(), y2:80, weight:'thick'  },
      { type:'line', x1:50+d(), y1:18,  x2:82+d(), y2:80, weight:'thick'  },
      { type:'line', x1:18+d(), y1:80,  x2:82+d(), y2:80, weight:'thick'  },
    ];
    case 16: return [ // Я — reversed R: top hook + leg
      { type:'line', x1:80+d(), y1:22,  x2:80+d(), y2:78, weight:'medium' },
      { type:'arc',  cx:50+d(), cy:38,  r:18, startAngle:-90, endAngle:90, weight:'medium' },
      { type:'line', x1:32+d(), y1:38,  x2:80+d(), y2:38, weight:'thin'   },
      { type:'line', x1:48+d(), y1:50,  x2:22+d(), y2:78, weight:'medium' },
      serif(80, 22), serif(80, 78),
    ];
    case 17: return [ // З — zigzag with hooks (Cyrillic Z)
      { type:'curve', x1:24+d(), y1:22, x2:74+d(), y2:50, cx:74+d(), cy:22, weight:'medium' },
      { type:'curve', x1:74+d(), y1:50, x2:24+d(), y2:78, cx:74+d(), cy:78, weight:'medium' },
      { type:'line', x1:36+d(), y1:50,  x2:64+d(), y2:50, weight:'thin'   },
    ];
    default: return [ // Ч — chair: short vertical + base bracket
      { type:'line', x1:74+d(), y1:22,  x2:74+d(), y2:78, weight:'medium' },
      { type:'curve', x1:30+d(), y1:22, x2:74+d(), y2:50, cx:30+d(), cy:50, weight:'medium' },
      serif(74, 22), serif(74, 78),
    ];
  }
}

function latinChar(tpl: number, rnd: () => number): TStroke[] {
  // Hawaiian / Swahili / Finnish / Turkish / Latin — alphabetic forms
  // with optional accent marks (umlaut, macron, ring, ogonek-style hooks).
  const d = () => v(0, 3, rnd);
  // Accent helpers (for Turkish/Finnish/Hawaiian style): place above x=50, y=12
  const macron = (cx: number): TStroke =>
    ({ type:'line', x1: cx-10+d(), y1:14, x2: cx+10+d(), y2:14, weight:'thick' });
  const umlaut = (cx: number): TStroke[] => [
    { type:'dot', cx: cx-8+d(), cy:14+d(), r: 2.6, weight:'thick' },
    { type:'dot', cx: cx+8+d(), cy:14+d(), r: 2.6, weight:'thick' },
  ];
  const okina = (cx: number): TStroke =>  // Hawaiian glottal
    ({ type:'curve', x1: cx+d(), y1:8, x2: cx-3+d(), y2:18, cx: cx-4+d(), cy: 10, weight:'thick' });
  switch (tpl % 19) {
    case 0: return [ // O
      { type:'arc', cx:50+d(), cy:50, r:28, startAngle:-90, endAngle:270, weight:'medium' },
    ];
    case 1: return [ // A
      { type:'line', x1:50+d(), y1:18, x2:18+d(), y2:80, weight:'thick' },
      { type:'line', x1:50+d(), y1:18, x2:82+d(), y2:80, weight:'thick' },
      { type:'line', x1:30+d(), y1:54, x2:70+d(), y2:54, weight:'thin' },
    ];
    case 2: return [ // d
      { type:'arc', cx:46+d(), cy:54, r:20, startAngle:-90, endAngle:270, weight:'medium' },
      { type:'line', x1:66+d(), y1:18, x2:66+d(), y2:78, weight:'medium' },
    ];
    case 3: return [ // B
      { type:'line', x1:22+d(), y1:22, x2:22+d(), y2:78, weight:'thick' },
      { type:'arc', cx:46+d(), cy:38, r:18, startAngle:-90, endAngle:90, weight:'medium' },
      { type:'arc', cx:46+d(), cy:62, r:18, startAngle:-90, endAngle:90, weight:'medium' },
    ];
    case 4: return [ // H
      { type:'line', x1:22+d(), y1:22, x2:22+d(), y2:78, weight:'medium' },
      { type:'line', x1:78+d(), y1:22, x2:78+d(), y2:78, weight:'medium' },
      { type:'line', x1:22+d(), y1:50, x2:78+d(), y2:50, weight:'thick' },
    ];
    case 5: return [ // h
      { type:'arc', cx:50+d(), cy:42, r:20, startAngle:-180, endAngle:0, weight:'medium' },
      { type:'line', x1:30+d(), y1:18, x2:30+d(), y2:80, weight:'thick' },
      { type:'line', x1:70+d(), y1:42, x2:70+d(), y2:80, weight:'medium' },
    ];
    case 6: return [ // Ä — A with umlaut accent (Turkish/Finnish flavor)
      { type:'line', x1:50+d(), y1:24, x2:20+d(), y2:80, weight:'thick' },
      { type:'line', x1:50+d(), y1:24, x2:80+d(), y2:80, weight:'thick' },
      { type:'line', x1:32+d(), y1:56, x2:68+d(), y2:56, weight:'thin' },
      ...umlaut(50),
    ];
    case 7: return [ // K
      { type:'line', x1:22+d(), y1:22, x2:22+d(), y2:78, weight:'medium' },
      { type:'line', x1:22+d(), y1:50, x2:78+d(), y2:22, weight:'thick' },
      { type:'line', x1:22+d(), y1:50, x2:78+d(), y2:78, weight:'thick' },
    ];
    case 8: return [ // X
      { type:'line', x1:22+d(), y1:22, x2:78+d(), y2:78, weight:'thick' },
      { type:'line', x1:78+d(), y1:22, x2:22+d(), y2:78, weight:'thick' },
    ];
    case 9: return [ // Q
      { type:'arc', cx:50+d(), cy:48, r:24, startAngle:-90, endAngle:270, weight:'medium' },
      { type:'line', x1:55+d(), y1:60, x2:78+d(), y2:84, weight:'thick' },
    ];
    case 10: return [ // F
      { type:'line', x1:22+d(), y1:22, x2:22+d(), y2:78, weight:'thick' },
      { type:'line', x1:22+d(), y1:22, x2:78+d(), y2:22, weight:'medium' },
      { type:'line', x1:22+d(), y1:50, x2:62+d(), y2:50, weight:'medium' },
    ];
    case 11: return [ // V
      { type:'line', x1:18+d(), y1:22, x2:50+d(), y2:80, weight:'thick' },
      { type:'line', x1:82+d(), y1:22, x2:50+d(), y2:80, weight:'thick' },
    ];
    case 12: return [ // P
      { type:'line', x1:22+d(), y1:22, x2:22+d(), y2:78, weight:'thick' },
      { type:'arc', cx:42+d(), cy:38, r:18, startAngle:-90, endAngle:90, weight:'medium' },
      { type:'line', x1:22+d(), y1:56, x2:42+d(), y2:56, weight:'thin' },
    ];
    case 13: return [ // Ō — O with macron (Hawaiian/Maori)
      { type:'arc', cx:50+d(), cy:54, r:24, startAngle:-90, endAngle:270, weight:'medium' },
      macron(50),
    ];
    case 14: return [ // Á style — A with acute accent (no ring/loop)
      // Replaces the previous Å (A with closed ring above). The closed
      // ring sitting above an angular stem read as the unwanted hangman-
      // with-circle shape, so we use a single acute stroke (a Polish ć
      // / Spanish á diacritic) instead.
      { type:'line', x1:50+d(), y1:26, x2:20+d(), y2:80, weight:'thick' },
      { type:'line', x1:50+d(), y1:26, x2:80+d(), y2:80, weight:'thick' },
      { type:'line', x1:32+d(), y1:58, x2:68+d(), y2:58, weight:'thin' },
      { type:'line', x1:46+d(), y1:18, x2:56+d(), y2:8, weight:'medium' },
    ];
    case 15: return [ // ʻO — Hawaiian okina + O
      { type:'arc', cx:55+d(), cy:54, r:22, startAngle:-90, endAngle:270, weight:'medium' },
      okina(20),
    ];
    case 16: return [ // S
      { type:'curve', x1:74+d(), y1:30, x2:26+d(), y2:50, cx:74+d(), cy:18, weight:'medium' },
      { type:'curve', x1:26+d(), y1:50, x2:74+d(), y2:80, cx:26+d(), cy:80, weight:'medium' },
    ];
    case 17: return [ // E
      { type:'line', x1:22+d(), y1:22, x2:22+d(), y2:78, weight:'thick' },
      { type:'line', x1:22+d(), y1:22, x2:78+d(), y2:22, weight:'medium' },
      { type:'line', x1:22+d(), y1:50, x2:62+d(), y2:50, weight:'medium' },
      { type:'line', x1:22+d(), y1:78, x2:78+d(), y2:78, weight:'medium' },
    ];
    default: return [ // D
      { type:'line', x1:22+d(), y1:22, x2:22+d(), y2:78, weight:'thick' },
      { type:'arc', cx:42+d(), cy:50, r:28, startAngle:-90, endAngle:90, weight:'medium' },
    ];
  }
}

// ── Additional script families ─────────────────────────────────────────────
// These give visually-distinct glyphs to inspirations that previously all
// fell into 'latin' and looked like the same Roman alphabet. Each generator
// shares the TStroke/v() helpers and produces strokes that read as belonging
// to a specific cultural script tradition.

// runicChar — Norse / Anglo-Saxon / Germanic runes: pure angular strokes
// (vertical staves with diagonal branches), no curves. Inspired by ᚠᚢᚦᚨᚱᚲ.
function runicChar(tpl: number, rnd: () => number): TStroke[] {
  const d = () => v(0, 2, rnd);
  const stave = (x: number, w: 'thin'|'medium'|'thick' = 'thick'): TStroke =>
    ({ type:'line', x1: x+d(), y1: 18, x2: x+d(), y2: 82, weight: w });
  switch (tpl % 16) {
    case 0: return [ // ᛁ — single stave
      stave(50),
    ];
    case 1: return [ // ᚠ — fehu (two upward branches off a stave)
      stave(34),
      { type:'line', x1: 34+d(), y1: 28, x2: 70+d(), y2: 18, weight:'thick' },
      { type:'line', x1: 34+d(), y1: 48, x2: 66+d(), y2: 38, weight:'thick' },
    ];
    case 2: return [ // ᚢ — uruz (slanted top)
      stave(30),
      { type:'line', x1: 30+d(), y1: 18, x2: 70+d(), y2: 26, weight:'thick' },
      { type:'line', x1: 70+d(), y1: 26, x2: 70+d(), y2: 82, weight:'thick' },
    ];
    case 3: return [ // ᚦ — thurisaz (triangle on a stave)
      stave(28),
      { type:'line', x1: 28+d(), y1: 36, x2: 70+d(), y2: 50, weight:'thick' },
      { type:'line', x1: 28+d(), y1: 64, x2: 70+d(), y2: 50, weight:'thick' },
    ];
    case 4: return [ // ᚨ — ansuz (two downward branches)
      stave(34),
      { type:'line', x1: 34+d(), y1: 28, x2: 70+d(), y2: 36, weight:'thick' },
      { type:'line', x1: 34+d(), y1: 36, x2: 66+d(), y2: 50, weight:'thick' },
    ];
    case 5: return [ // ᚱ — raidho (R-rune)
      stave(30),
      { type:'line', x1: 30+d(), y1: 18, x2: 68+d(), y2: 32, weight:'thick' },
      { type:'line', x1: 68+d(), y1: 32, x2: 30+d(), y2: 50, weight:'thick' },
      { type:'line', x1: 30+d(), y1: 50, x2: 70+d(), y2: 82, weight:'thick' },
    ];
    case 6: return [ // ᚲ — kenaz (sideways V)
      { type:'line', x1: 30+d(), y1: 18, x2: 70+d(), y2: 50, weight:'thick' },
      { type:'line', x1: 70+d(), y1: 50, x2: 30+d(), y2: 82, weight:'thick' },
    ];
    case 7: return [ // ᚷ — gebo (X)
      { type:'line', x1: 22+d(), y1: 18, x2: 78+d(), y2: 82, weight:'thick' },
      { type:'line', x1: 78+d(), y1: 18, x2: 22+d(), y2: 82, weight:'thick' },
    ];
    case 8: return [ // ᛟ — othala (diamond on legs)
      { type:'line', x1: 50+d(), y1: 18, x2: 26+d(), y2: 44, weight:'thick' },
      { type:'line', x1: 50+d(), y1: 18, x2: 74+d(), y2: 44, weight:'thick' },
      { type:'line', x1: 26+d(), y1: 44, x2: 50+d(), y2: 60, weight:'thick' },
      { type:'line', x1: 74+d(), y1: 44, x2: 50+d(), y2: 60, weight:'thick' },
      { type:'line', x1: 50+d(), y1: 60, x2: 22+d(), y2: 84, weight:'thick' },
      { type:'line', x1: 50+d(), y1: 60, x2: 78+d(), y2: 84, weight:'thick' },
    ];
    case 9: return [ // ᛏ — tiwaz (arrow up)
      stave(50),
      { type:'line', x1: 50+d(), y1: 18, x2: 32+d(), y2: 32, weight:'thick' },
      { type:'line', x1: 50+d(), y1: 18, x2: 68+d(), y2: 32, weight:'thick' },
    ];
    case 10: return [ // ᛒ — berkanan (B-rune, two triangles)
      stave(28),
      { type:'line', x1: 28+d(), y1: 18, x2: 70+d(), y2: 36, weight:'thick' },
      { type:'line', x1: 28+d(), y1: 50, x2: 70+d(), y2: 36, weight:'thick' },
      { type:'line', x1: 28+d(), y1: 50, x2: 70+d(), y2: 68, weight:'thick' },
      { type:'line', x1: 28+d(), y1: 82, x2: 70+d(), y2: 68, weight:'thick' },
    ];
    case 11: return [ // ᛇ — eihwaz (zigzag stave)
      { type:'line', x1: 30+d(), y1: 18, x2: 50+d(), y2: 18, weight:'thick' },
      { type:'line', x1: 50+d(), y1: 18, x2: 50+d(), y2: 82, weight:'thick' },
      { type:'line', x1: 50+d(), y1: 82, x2: 70+d(), y2: 82, weight:'thick' },
    ];
    case 12: return [ // ᛗ — mannaz (M)
      stave(26), stave(74),
      { type:'line', x1: 26+d(), y1: 18, x2: 74+d(), y2: 50, weight:'thick' },
      { type:'line', x1: 74+d(), y1: 18, x2: 26+d(), y2: 50, weight:'thick' },
    ];
    case 13: return [ // ᛚ — laguz (L-rune)
      stave(34),
      { type:'line', x1: 34+d(), y1: 18, x2: 66+d(), y2: 32, weight:'thick' },
    ];
    case 14: return [ // ᛜ — ingwaz (diamond)
      { type:'line', x1: 50+d(), y1: 22, x2: 26+d(), y2: 50, weight:'thick' },
      { type:'line', x1: 50+d(), y1: 22, x2: 74+d(), y2: 50, weight:'thick' },
      { type:'line', x1: 26+d(), y1: 50, x2: 50+d(), y2: 78, weight:'thick' },
      { type:'line', x1: 74+d(), y1: 50, x2: 50+d(), y2: 78, weight:'thick' },
    ];
    default: return [ // ᚺ — hagalaz (two staves with crossbar)
      stave(30), stave(70),
      { type:'line', x1: 30+d(), y1: 38, x2: 70+d(), y2: 62, weight:'thick' },
    ];
  }
}

// celticChar — Welsh / Irish / Cornish / Breton: ogham-style notches on a
// long center spine, plus knot-style loops. Inspired by the ogham alphabet
// (ᚁᚂᚃᚄᚅ) and Celtic interlace.
function celticChar(tpl: number, rnd: () => number): TStroke[] {
  const d = () => v(0, 2, rnd);
  const spine = (): TStroke =>
    ({ type:'line', x1: 50+d(), y1: 14, x2: 50+d(), y2: 86, weight:'thick' });
  const notchLeft = (y: number, len = 22): TStroke =>
    ({ type:'line', x1: 50+d(), y1: y, x2: 50-len+d(), y2: y, weight:'medium' });
  const notchRight = (y: number, len = 22): TStroke =>
    ({ type:'line', x1: 50+d(), y1: y, x2: 50+len+d(), y2: y, weight:'medium' });
  const slash = (y: number): TStroke[] => [
    { type:'line', x1: 50-22+d(), y1: y-10, x2: 50+22+d(), y2: y+10, weight:'medium' },
  ];
  switch (tpl % 14) {
    case 0: return [ // beith ᚁ — one notch right
      spine(), notchRight(50),
    ];
    case 1: return [ // luis ᚂ — two notches right
      spine(), notchRight(40), notchRight(60),
    ];
    case 2: return [ // fearn ᚃ — three notches right
      spine(), notchRight(34), notchRight(50), notchRight(66),
    ];
    case 3: return [ // sail ᚄ — four notches right
      spine(), notchRight(30), notchRight(44), notchRight(58), notchRight(72),
    ];
    case 4: return [ // huath — one notch left
      spine(), notchLeft(50),
    ];
    case 5: return [ // duir — two notches left
      spine(), notchLeft(40), notchLeft(60),
    ];
    case 6: return [ // tinne — three notches left
      spine(), notchLeft(34), notchLeft(50), notchLeft(66),
    ];
    case 7: return [ // muin — one slash through spine
      spine(), ...slash(50),
    ];
    case 8: return [ // gort — two slashes
      spine(), ...slash(38), ...slash(62),
    ];
    case 9: return [ // ngétal — three slashes
      spine(), ...slash(32), ...slash(50), ...slash(68),
    ];
    case 10: return [ // celtic style — spine with two notches each side (no loop)
      // Replaces the previous (spine + closed circular loop at top + right
      // notch). The closed circle attached to a vertical stem read as the
      // unwanted curly-P / treble clef shape, so we use opposing notches
      // (a recognizable ogham pattern) instead.
      spine(),
      notchLeft(30), notchRight(30),
      notchLeft(70), notchRight(70),
    ];
    case 11: return [ // celtic style — spine with three slashes (no loop)
      // Replaces the previous (spine + closed circular loop at middle).
      // The closed loop bisected by a vertical read as the unwanted
      // vertical-through-loop shape, so we use three diagonal slashes
      // (an ogham ngétal pattern) instead.
      spine(),
      ...slash(32), ...slash(50), ...slash(68),
    ];
    case 12: return [ // double spine (Welsh ll/dd)
      { type:'line', x1: 38+d(), y1: 14, x2: 38+d(), y2: 86, weight:'thick' },
      { type:'line', x1: 62+d(), y1: 14, x2: 62+d(), y2: 86, weight:'thick' },
      { type:'line', x1: 38+d(), y1: 50, x2: 62+d(), y2: 50, weight:'thin' },
    ];
    default: return [ // notch on both sides at center
      spine(), notchLeft(50), notchRight(50),
    ];
  }
}

// polynesianChar — Hawaiian / Maori / Samoan / Tongan: tapa-cloth motifs
// built from triangles, dots and short bars rather than letterforms. Reads
// as a woven/etched mark, not an alphabet glyph.
function polynesianChar(tpl: number, rnd: () => number): TStroke[] {
  const d = () => v(0, 2, rnd);
  const tri = (cx: number, cy: number, r: number, up = true): TStroke[] => up ? [
    { type:'line', x1: cx-r+d(), y1: cy+r, x2: cx+r+d(), y2: cy+r, weight:'medium' },
    { type:'line', x1: cx-r+d(), y1: cy+r, x2: cx+d(),   y2: cy-r, weight:'medium' },
    { type:'line', x1: cx+r+d(), y1: cy+r, x2: cx+d(),   y2: cy-r, weight:'medium' },
  ] : [
    { type:'line', x1: cx-r+d(), y1: cy-r, x2: cx+r+d(), y2: cy-r, weight:'medium' },
    { type:'line', x1: cx-r+d(), y1: cy-r, x2: cx+d(),   y2: cy+r, weight:'medium' },
    { type:'line', x1: cx+r+d(), y1: cy-r, x2: cx+d(),   y2: cy+r, weight:'medium' },
  ];
  const dot = (cx: number, cy: number, r = 3): TStroke =>
    ({ type:'dot', cx: cx+d(), cy: cy+d(), r, weight:'thick' });
  const bar = (x1: number, x2: number, y: number): TStroke =>
    ({ type:'line', x1: x1+d(), y1: y, x2: x2+d(), y2: y, weight:'thick' });
  switch (tpl % 14) {
    case 0: return [ // single dot inside a triangle (was: lone floating dot)
      // Previous template emitted a single isolated dot which read as a
      // stray punctuation mark, not a glyph. Surround it with a small
      // triangle so it has structural strokes.
      ...tri(50, 52, 18),
      dot(50, 56, 4),
    ];
    case 1: return [ // three dots threaded by a horizontal bar
      // Previous template was 3 detached dots in a row that read as a
      // lone "..." ellipsis. Connect them with a bar so the strokes form
      // a coherent shape.
      bar(20, 80, 50),
      dot(28, 50, 4), dot(50, 50, 4), dot(72, 50, 4),
    ];
    case 2: return [ // triangle
      ...tri(50, 50, 22),
    ];
    case 3: return [ // inverted triangle
      ...tri(50, 50, 22, false),
    ];
    case 4: return [ // diamond from two triangles (tapa motif)
      ...tri(50, 38, 18, true),
      ...tri(50, 62, 18, false),
    ];
    case 5: return [ // three stacked bars (tapa border)
      bar(20, 80, 30), bar(20, 80, 50), bar(20, 80, 70),
    ];
    case 6: return [ // four corner dots connected by an X (woven mark)
      // Previous template was 4 detached corner dots that read as a
      // floating quincunx of marks. Connect them with diagonals so the
      // strokes form a recognizable woven X with corner accents.
      { type:'line', x1: 28+d(), y1: 28, x2: 72+d(), y2: 72, weight:'medium' },
      { type:'line', x1: 72+d(), y1: 28, x2: 28+d(), y2: 72, weight:'medium' },
      dot(28, 28, 3), dot(72, 28, 3), dot(28, 72, 3), dot(72, 72, 3),
    ];
    case 7: return [ // chevron (V)
      { type:'line', x1: 22+d(), y1: 30, x2: 50+d(), y2: 70, weight:'thick' },
      { type:'line', x1: 78+d(), y1: 30, x2: 50+d(), y2: 70, weight:'thick' },
    ];
    case 8: return [ // double chevron (mountain)
      { type:'line', x1: 22+d(), y1: 40, x2: 50+d(), y2: 22, weight:'thick' },
      { type:'line', x1: 50+d(), y1: 22, x2: 78+d(), y2: 40, weight:'thick' },
      { type:'line', x1: 22+d(), y1: 70, x2: 50+d(), y2: 52, weight:'thick' },
      { type:'line', x1: 50+d(), y1: 52, x2: 78+d(), y2: 70, weight:'thick' },
    ];
    case 9: return [ // sun / koru (circle + dot)
      { type:'arc', cx: 50+d(), cy: 50, r: 24, startAngle: 0, endAngle: 360, weight:'medium' },
      dot(50, 50, 5),
    ];
    case 10: return [ // koru spiral (Maori) — single inward curve
      { type:'curve', x1: 22+d(), y1: 78, x2: 70+d(), y2: 50, cx: 22+d(), cy: 22, weight:'thick' },
      dot(60, 50, 4),
    ];
    case 11: return [ // triangle row (tapa)
      ...tri(28, 50, 12), ...tri(50, 50, 12), ...tri(72, 50, 12),
    ];
    case 12: return [ // crossed bars (woven)
      bar(20, 80, 38), bar(20, 80, 62),
      { type:'line', x1: 50+d(), y1: 22, x2: 50+d(), y2: 78, weight:'thick' },
    ];
    default: return [ // dot in triangle (sacred)
      ...tri(50, 50, 22),
      dot(50, 56, 4),
    ];
  }
}

// africanChar — Swahili / Zulu / Yoruba / Akan: adinkra-inspired bold
// concentric arcs and geometric fills. Reads as cloth/wood-stamped marks.
function africanChar(tpl: number, rnd: () => number): TStroke[] {
  const d = () => v(0, 2, rnd);
  const ring = (r: number, w: 'thin'|'medium'|'thick' = 'thick'): TStroke =>
    ({ type:'arc', cx: 50+d(), cy: 50, r, startAngle: 0, endAngle: 360, weight: w });
  const dot = (cx: number, cy: number, r = 3.5): TStroke =>
    ({ type:'dot', cx: cx+d(), cy: cy+d(), r, weight:'thick' });
  switch (tpl % 14) {
    case 0: return [ // gye nyame — concentric circles
      ring(28, 'thick'), ring(18, 'medium'), ring(8, 'thick'),
    ];
    case 1: return [ // sankofa — circle with arrow
      ring(24),
      { type:'line', x1: 50+d(), y1: 22, x2: 60+d(), y2: 14, weight:'thick' },
      { type:'line', x1: 50+d(), y1: 22, x2: 60+d(), y2: 30, weight:'thick' },
    ];
    case 2: return [ // dwennimmen — two interlocked horns
      { type:'arc', cx: 36+d(), cy: 50, r: 18, startAngle: -90, endAngle: 270, weight:'thick' },
      { type:'arc', cx: 64+d(), cy: 50, r: 18, startAngle: -90, endAngle: 270, weight:'thick' },
    ];
    case 3: return [ // adinkrahene — three concentric rings (chief of all)
      ring(30, 'thick'), ring(20, 'thick'), ring(10, 'thick'),
    ];
    case 4: return [ // compass cross (X with center accent, no scatter dots)
      // The previous template was 5 isolated dots at corners + center,
      // which the renderer turns into 5 floating diamond/+ marks with no
      // connecting structure. The user reported that as glyphs that look
      // like scattered punctuation rather than letters. Rewritten as a
      // connected diagonal cross + a small center mark so the strokes
      // actually form a coherent shape.
      { type:'line', x1: 22+d(), y1: 22, x2: 78+d(), y2: 78, weight:'thick' },
      { type:'line', x1: 78+d(), y1: 22, x2: 22+d(), y2: 78, weight:'thick' },
      dot(50, 50, 4),
    ];
    case 5: return [ // bold X
      { type:'line', x1: 22+d(), y1: 22, x2: 78+d(), y2: 78, weight:'thick' },
      { type:'line', x1: 78+d(), y1: 22, x2: 22+d(), y2: 78, weight:'thick' },
      ring(30, 'medium'),
    ];
    case 6: return [ // crescent (Islamic Swahili coast)
      { type:'arc', cx: 50+d(), cy: 50, r: 28, startAngle: 30, endAngle: 330, weight:'thick' },
    ];
    case 7: return [ // dual half-moons (yin-style)
      { type:'arc', cx: 50+d(), cy: 50, r: 26, startAngle: -90, endAngle: 90,  weight:'thick' },
      { type:'arc', cx: 50+d(), cy: 50, r: 26, startAngle: 90,  endAngle: 270, weight:'medium' },
    ];
    case 8: return [ // bold half + dot (eye)
      { type:'arc', cx: 50+d(), cy: 50, r: 28, startAngle: 0, endAngle: 180, weight:'thick' },
      dot(50, 50, 8),
    ];
    case 9: return [ // bow-tie (eban)
      { type:'line', x1: 22+d(), y1: 28, x2: 78+d(), y2: 72, weight:'thick' },
      { type:'line', x1: 78+d(), y1: 28, x2: 22+d(), y2: 72, weight:'thick' },
      { type:'line', x1: 22+d(), y1: 28, x2: 22+d(), y2: 72, weight:'thick' },
      { type:'line', x1: 78+d(), y1: 28, x2: 78+d(), y2: 72, weight:'thick' },
    ];
    case 10: return [ // square + inscribed circle (epa)
      { type:'line', x1: 22+d(), y1: 22, x2: 78+d(), y2: 22, weight:'thick' },
      { type:'line', x1: 78+d(), y1: 22, x2: 78+d(), y2: 78, weight:'thick' },
      { type:'line', x1: 78+d(), y1: 78, x2: 22+d(), y2: 78, weight:'thick' },
      { type:'line', x1: 22+d(), y1: 78, x2: 22+d(), y2: 22, weight:'thick' },
      ring(20, 'medium'),
    ];
    case 11: return [ // 3-pointed star (earth) - ring + 3 connected spokes
      // Previous template emitted a ring + 3 detached dots that read as
      // floating marks instead of a coherent star. Replaced with a ring
      // plus three radial spokes that visually connect to it.
      ring(28),
      { type:'line', x1: 50+d(), y1: 22, x2: 50+d(), y2: 50, weight:'thick' },
      { type:'line', x1: 28+d(), y1: 64, x2: 50+d(), y2: 50, weight:'thick' },
      { type:'line', x1: 72+d(), y1: 64, x2: 50+d(), y2: 50, weight:'thick' },
    ];
    case 12: return [ // half-circle on bar (calabash)
      { type:'line', x1: 18+d(), y1: 60, x2: 82+d(), y2: 60, weight:'thick' },
      { type:'arc', cx: 50+d(), cy: 60, r: 24, startAngle: 180, endAngle: 360, weight:'thick' },
    ];
    default: return [ // ring + center cross (asase)
      ring(26),
      { type:'line', x1: 24+d(), y1: 50, x2: 76+d(), y2: 50, weight:'thick' },
      { type:'line', x1: 50+d(), y1: 24, x2: 50+d(), y2: 76, weight:'thick' },
    ];
  }
}

// seasiaChar — Thai / Lao / Burmese / Khmer: rounded loop-and-tail glyphs
// with circular heads. Inspired by Thai/Lao script's distinctive rolled-up
// loop start (ก ข ค) — reads as flowing curves, never angular.
//
// Loops are drawn as OPEN arcs (about 300°, leaving a small gap) rather
// than full circles. Closed circles at small scale read as ink-blobs in
// the UI cards, while a ~300° arc keeps the rolled-loop character of the
// real Thai/Lao letterforms while reading as a stroke instead of a dot.
function seasiaChar(tpl: number, rnd: () => number): TStroke[] {
  const d = () => v(0, 2, rnd);
  // Open hook: ~210° arc going clockwise from lower-right through bottom
  // to top. Reads as a clear "C" hook (like a Thai head-loop opening
  // rightward) at any radius — never a closed circle. Sweep stays under
  // 300° so the renderer never substitutes it with a petal/tick ring.
  const loop = (cx: number, cy: number, r = 9): TStroke =>
    ({ type:'arc', cx: cx+d(), cy: cy+d(), r, startAngle: 60, endAngle: 270, weight:'medium' });
  switch (tpl % 14) {
    case 0: return [ // ก — loop on the left, tail rises right
      loop(28, 70, 11),
      { type:'curve', x1: 36+d(), y1: 70, x2: 76+d(), y2: 24, cx: 76+d(), cy: 70, weight:'thick' },
    ];
    case 1: return [ // ข — double loop
      loop(28, 70, 11), loop(50, 70, 11),
      { type:'curve', x1: 58+d(), y1: 70, x2: 78+d(), y2: 30, cx: 78+d(), cy: 70, weight:'thick' },
    ];
    case 2: return [ // ค — left loop with curl on top
      loop(30, 70, 11),
      { type:'curve', x1: 38+d(), y1: 70, x2: 78+d(), y2: 70, cx: 58+d(), cy: 18, weight:'thick' },
    ];
    case 3: return [ // ง — sharp upward hook
      loop(70, 30, 11),
      { type:'curve', x1: 70+d(), y1: 38, x2: 22+d(), y2: 78, cx: 22+d(), cy: 38, weight:'thick' },
    ];
    case 4: return [ // จ — tall vertical descender with top-left hook (no big arc)
      { type:'line', x1: 60+d(), y1: 22, x2: 60+d(), y2: 82, weight:'thick' },
      { type:'curve', x1: 60+d(), y1: 22, x2: 28+d(), y2: 30, cx: 40+d(), cy: 16, weight:'thick' },
      { type:'curve', x1: 60+d(), y1: 78, x2: 78+d(), y2: 86, cx: 74+d(), cy: 86, weight:'medium' },
      { type:'line', x1: 30+d(), y1: 50, x2: 50+d(), y2: 50, weight:'thin' },
    ];
    case 5: return [ // ด — loop + descending tail
      loop(35, 40, 12),
      { type:'curve', x1: 47+d(), y1: 40, x2: 78+d(), y2: 80, cx: 78+d(), cy: 40, weight:'thick' },
      { type:'line', x1: 22+d(), y1: 78, x2: 78+d(), y2: 78, weight:'thin' },
    ];
    case 6: return [ // ส — horizontal S-wave (sideways zigzag, no big arc)
      { type:'curve', x1: 22+d(), y1: 38, x2: 78+d(), y2: 38, cx: 50+d(), cy: 18, weight:'thick' },
      { type:'curve', x1: 22+d(), y1: 70, x2: 78+d(), y2: 70, cx: 50+d(), cy: 90, weight:'thick' },
      { type:'line', x1: 50+d(), y1: 38, x2: 50+d(), y2: 70, weight:'medium' },
      { type:'line', x1: 78+d(), y1: 22, x2: 86+d(), y2: 18, weight:'thin' },
    ];
    case 7: return [ // ห — figure-8 (open arcs, not full circles)
      loop(50, 32, 13), loop(50, 68, 13),
      { type:'line', x1: 50+d(), y1: 45, x2: 50+d(), y2: 55, weight:'thin' },
    ];
    case 8: return [ // ม — double hump
      { type:'arc', cx: 35+d(), cy: 60, r: 16, startAngle: 180, endAngle: 360, weight:'thick' },
      { type:'arc', cx: 65+d(), cy: 60, r: 16, startAngle: 180, endAngle: 360, weight:'thick' },
      loop(20, 60, 8),
    ];
    case 9: return [ // น — wave with end loop
      { type:'curve', x1: 22+d(), y1: 60, x2: 78+d(), y2: 60, cx: 50+d(), cy: 20, weight:'thick' },
      loop(22, 60, 8), loop(78, 60, 8),
    ];
    case 10: return [ // tonal mark above + base loop
      loop(50, 65, 16),
      { type:'curve', x1: 30+d(), y1: 24, x2: 70+d(), y2: 24, cx: 50+d(), cy: 14, weight:'medium' },
      { type:'line', x1: 30+d(), y1: 85, x2: 70+d(), y2: 85, weight:'thin' },
    ];
    case 11: return [ // ผ — baseline + two interlocked humps with stem
      { type:'line', x1: 18+d(), y1: 78, x2: 82+d(), y2: 78, weight:'thick' },
      { type:'arc', cx: 35+d(), cy: 78, r: 14, startAngle: 180, endAngle: 360, weight:'thick' },
      { type:'arc', cx: 65+d(), cy: 78, r: 14, startAngle: 180, endAngle: 360, weight:'thick' },
      { type:'line', x1: 50+d(), y1: 30, x2: 50+d(), y2: 64, weight:'medium' },
    ];
    case 12: return [ // ภ — vertical with two stacked loops
      { type:'line', x1: 50+d(), y1: 18, x2: 50+d(), y2: 82, weight:'thick' },
      loop(40, 38, 8), loop(60, 62, 8),
    ];
    default: return [ // angular peak with two descending feet (Lao ໂ-inspired, no big arc)
      { type:'line', x1: 22+d(), y1: 70, x2: 50+d(), y2: 22, weight:'thick' },
      { type:'line', x1: 50+d(), y1: 22, x2: 78+d(), y2: 70, weight:'thick' },
      { type:'line', x1: 30+d(), y1: 56, x2: 30+d(), y2: 84, weight:'medium' },
      { type:'line', x1: 70+d(), y1: 56, x2: 70+d(), y2: 84, weight:'medium' },
      { type:'line', x1: 38+d(), y1: 50, x2: 62+d(), y2: 50, weight:'thin' },
    ];
  }
}

// ── Style family picker ────────────────────────────────────────────────────

type StyleFamily =
  | 'cjk' | 'indic' | 'arabic' | 'slavic' | 'latin' | 'mixed'
  | 'runic' | 'celtic' | 'polynesian' | 'african' | 'seasia';

function getStyleFamily(inspirations: string[]): StyleFamily {
  // Each list captures the inspirations whose visual script tradition
  // shares a generator. Order matters only for readability — classification
  // is by membership, and ties between families fall through to 'mixed'.
  const cjk        = ['chinese','mandarin','cantonese','japanese','korean',
                      'nüshu','nushu','tangut','manchu','yi',
                      'mayan','egyptian hieroglyphs','cuneiform','linear b','sumerian',
                      'hittite hieroglyphs','khitan small script','jurchen',
                      'hokkien','hakka','shanghainese','min nan','teochew','taiwanese',
                      'meroitic hieroglyphs','old persian','ugaritic',
                      // Tungusic written in Manchu/CJK-related scripts
                      'sibe','daur','jurchen',
                      // Sui has its own logographic "water script"
                      'sui',
                      // Hmong-Mien varieties traditionally written with Chinese chars
                      'kim mun','mun','she','bunu',
                      // More Mayan family (modern Latin but classify with Mayan logographic)
                      'mam',"q'eqchi'",'tzotzil','tzeltal','chol','pokomam',
                      "q'anjob'al",'ixil','kaqchikel','tzutujil','achi','awakatek',
                      'lacandon','chuj','tojolabal','mopan','itzaj','huastec',
                      // Cuneiform-tradition ancient languages
                      'hurrian','urartian','eblaite','hattic','palaic','kassite',
                      'elamite','luwian',
                      // South Arabian abjad family (treated as logographic-like)
                      'sabaean','minaean','qatabanic','hadramautic','lihyanite',
                      'thamudic','safaitic'];
  const indic      = ['sanskrit','hindi','devanagari','tamil','bengali','urdu','punjabi',
                      'telugu','malayalam','marathi','sinhala','nepali','gujarati',
                      'kannada','odia','assamese','brahmi','kharosthi',
                      'meitei','lepcha','limbu','chakma','saurashtra','sylheti nagari',
                      'tirhuta','modi','sharada','grantha','bhaiksuki','marchen','newa',
                      'soyombo','zanabazar square','phags-pa','siddham','khudawadi',
                      'multani','mahajani','dogra','takri','konkani','bodo','dogri',
                      'bhojpuri','maithili','magahi','awadhi','rajasthani','marwari',
                      'garhwali','pali','prakrit','old tamil','old khmer',
                      'sora sompeng','santali','ho','warang citi','lisu',
                      'pahawh hmong','pollard miao',
                      // Tibeto-Burman / Himalayan written in Tibetan or Devanagari
                      'dzongkha','sherpa','ladakhi','sikkimese','lhasa tibetan',
                      'amdo tibetan','khams tibetan','spiti','purigi','tamang',
                      'newar','magar','limbu yakthung','rai','kiranti','gurung',
                      'lhomi','lhotshampa',
                      // Northeast India (some written in Bengali/Assamese script)
                      'karbi','mising','tiwa','garo','khasi','pnar','war',
                      'lyngngam','hmar','paite','thadou','ralte',
                      // Naga (most use Latin but classify as Indic for diversity)
                      'ao naga','angami','sema','lotha','konyak','phom','chang',
                      'khiamniungan','yimchunger','zeme','liangmai','rongmei',
                      // More Dravidian (Brahmic-derived scripts)
                      'tulu','kodava','toda','kota','kurukh','malto','gondi',
                      'khond','gadaba','konda',
                      // Tocharian / Khotanese / Saka use Brahmi-derived abugidas
                      'tocharian a','tocharian b','khotanese','tumshuqese','saka','pyu'];
  const arabic     = ['arabic','persian','hebrew','aramaic','farsi','pashto','kurdish',
                      'amharic','akkadian','phoenician','coptic',
                      'sindhi','uyghur','yiddish','syriac',"n'ko",'adlam',
                      'kashmiri','mandaic','manichaean','sogdian','old sogdian',
                      'old uyghur','avestan','meroitic cursive',
                      'hatran','nabataean','palmyrene','imperial aramaic',
                      'old north arabian','old south arabian','punic',
                      'inscriptional parthian','inscriptional pahlavi','psalter pahlavi',
                      'elymaic','chorasmian','tigrinya','tigre',
                      // Modern South Arabian + Semitic written with Arabic-related scripts
                      'mehri','soqotri','hobyot','bathari','harsusi','jibbali',
                      'mandaean','samaritan','argobba','harari','zay','balti','brahui',
                      // Bactrian historically used Greek but often grouped with Iranian
                      'bactrian'];
  const slavic     = ['russian','greek','polish','czech','ukrainian','serbian','bulgarian',
                      'macedonian','belarusian','slovak','slovenian','croatian',
                      'armenian','georgian','glagolitic','old church slavonic',
                      'bosnian','montenegrin','yakut','buryat','kalmyk','tatar',
                      'bashkir','chuvash','ossetian','avar','chechen','ingush',
                      'kazakh','kyrgyz','tajik','karakalpak','crimean tatar',
                      'kabardian','adyghe','lezgian','komi','udmurt','mari',
                      'erzya','khanty','mansi','nenets','moksha',
                      'caucasian albanian','old nubian',
                      // Northeast Caucasian (Cyrillic in modern use)
                      'andi','tsez','hinukh','bezhta','dargwa','tabasaran','rutul',
                      'tsakhur','aghul','khinalug','budukh','kryts','udi','khwarshi',
                      'botlikh','karata','bagvalal','akhvakh','tindi','chamalal',
                      'godoberi','hunzib','lak','archi',
                      // Kartvelian (Georgian script)
                      'mingrelian','laz','svan',
                      // Tungusic written in Cyrillic/Manchu
                      'evenki','even','negidal','solon','oroqen','hezhe','nanai',
                      'ulch','orok','oroch','udege','nivkh','yukaghir','chukchi',
                      'koryak','itelmen','aleut western',
                      // Slavic / Baltic minor
                      'polabian','lower sorbian','upper sorbian','kashubian','pomeranian',
                      'old prussian','silesian','rusyn','lemko','boyko','hutsul',
                      'latgalian','samogitian','žemaitian','zemaitian'];
  const runic      = ['old norse','norse','old english','anglo-saxon','german','dutch',
                      'icelandic','swedish','norwegian','danish','frisian','gothic',
                      'younger futhark','anglo-saxon futhorc','old hungarian',
                      'old turkic','old permic','plattdeutsch','bavarian','swiss german',
                      'faroese','luxembourgish','sami',
                      // Old Germanic / Anglo varieties
                      'old saxon','middle dutch','old frisian','old high german',
                      'middle low german','yola','norn','anglo-norman','anglish'];
  const celtic     = ['welsh','irish','gaelic','scottish','cornish','breton','manx','ogham',
                      'romansh','friulian','sardinian','sicilian','neapolitan','venetian',
                      'asturian','galician','aragonese','occitan','corsican','walloon',
                      // Other Romance / Celtic minor
                      'old occitan','mozarabic','galician-portuguese','cumbric','pictish',
                      'galatian','celtiberian','lusitanian','lepontic','gaulish',
                      'oscan','umbrian','faliscan','venetic','messapic','dacian',
                      'thracian','illyrian','camunic'];
  const polynesian = ['hawaiian','maori','samoan','tongan','tahitian','fijian','marshallese',
                      'rapanui','niuean','tongareva','cree','rarotongan','tuvaluan',
                      'tahitian maohi','hawaiian pidgin','tok pisin','bislama',
                      'palauan','kosraean','pohnpeian','yapese','trukese','nauruan',
                      'kiribati','tagalog','cebuano','ilocano','hiligaynon','bicolano',
                      'tetum','aleut','yupik','aleut cyrillic','carrier',
                      // More Polynesian / Micronesian outliers
                      'mokilese','pingelapese','ngatikese','sonsorolese','tobian',
                      'anuta','tikopia','pukapuka','rapa','mangareva','tuamotu',
                      'marquesan','austral','mangaian','penrhyn','aitutaki','manihiki',
                      'rakahanga','wallisian','futunan','uvean','mele-fila','emae',
                      'west futuna','rennellese','bellonese','pileni','ifira-mele',
                      // Papuan
                      'enga','huli','kewa','mendi','wiru','foe','fasu','daribi',
                      'kiwai','motu','toaripi','orokolo','elema','mailu','suau',
                      'buang','yabem','bukawa','manam','kâte','kate','nasioi','buin',
                      'telei','tok boi',
                      // Australian Aboriginal
                      'pitjantjatjara','yolŋu','yolngu','kunwinjku','tiwi',
                      'murrinh-patha','warlpiri','kuku-yalanji','yidiny','dyirbal',
                      'wiradjuri','bundjalung','gumbainggir','kamilaroi','nyungar',
                      'wajarri','martu','pintupi','luritja','yindjibarndi','bidjara',
                      'wagiman','bininj gunwok','anindilyakwa','burarra','iwaidja',
                      'mawng','larrakia','kayardild','lardil','arrernte','anangu'];
  const african    = ['swahili','zulu','yoruba','xhosa','igbo','hausa','akan','wolof',
                      'amharic','somali','tigrinya','shona','kikuyu','sotho','tswana',
                      "ge'ez",'geez','tifinagh','vai','bamum','mende',
                      'bassa vah','medefaidrin','tigre','oromo','twi','ewe','fon',
                      'lingala','kinyarwanda','kirundi','luganda','sesotho','bambara',
                      'mandinka','sango','bemba','chewa','tumbuka','kikongo',
                      'soninke','krio','fula','dyula','khoekhoe',"ju'hoan",'hadza',
                      'sandawe','numidian',
                      // Berber dialects (Tifinagh)
                      'tashelhit','tamazight','riffian','kabyle','mzab','siwi',
                      'zenaga','tuareg',
                      // Nilotic / Cushitic
                      'maasai','samburu','turkana','pokot','kalenjin','luhya','luo',
                      'acholi','lango','karamojong','teso','madi','lugbara','alur',
                      'lendu','bari','toposa','nuer','dinka','shilluk','anuak',
                      'murle','mursi','hamer','konso','sidamo','wolaytta','gurage',
                      'afar','saho','beja','nubian','songhai','zarma','kanuri','tubu',
                      // Bantu extra
                      'tonga','pedi','venda','tsonga','ndebele','lozi','lamba','yao',
                      'makonde','sukuma','nyamwezi','kuria','iraqw','datooga','mossi',
                      'pulaar','sherbro','susu','maninka','jola','serer','konjo',
                      'fang','bulu','duala','bassa','tiv','idoma','igala',
                      'tangale','bole','margi','mafa','kpelle','loma',
                      // Maltese is Semitic but written Latin; classify African-tier
                      'maltese'];
  const seasia     = ['thai','lao','burmese','khmer','vietnamese','tibetan','mongolian',
                      'javanese','balinese','baybayin',
                      'cham','tai le','tai tham','new tai lue','tai viet','shan',
                      'sundanese','buhid','hanunoo','tagbanwa','rejang','batak',
                      'buginese','makasar','mon','karen','hmong','mien',
                      'akha','lahu','wa','mizo','nagamese',
                      // More Tai-Kadai
                      'zhuang','buyi','dong','mulam','maonan','lakkia','hlai',
                      'tay','nung','lao phuan','phuthai','saek','yong','lue','khün',
                      'khun','phake','aiton','khamti','tai ahom','tai nüa','tai nua',
                      'bouyei',
                      // More Hmong-Mien (those that use Latin/Pahawh)
                      'white hmong','green hmong','hmu','a-hmao','iu mien'];

  const scores: Record<StyleFamily, number> = {
    cjk:0, indic:0, arabic:0, slavic:0, latin:0, mixed:0,
    runic:0, celtic:0, polynesian:0, african:0, seasia:0,
  };
  for (const raw of inspirations) {
    const insp = raw.toLowerCase();
    if (cjk.includes(insp))             scores.cjk++;
    else if (seasia.includes(insp))     scores.seasia++;
    else if (indic.includes(insp))      scores.indic++;
    else if (arabic.includes(insp))     scores.arabic++;
    else if (slavic.includes(insp))     scores.slavic++;
    else if (runic.includes(insp))      scores.runic++;
    else if (celtic.includes(insp))     scores.celtic++;
    else if (polynesian.includes(insp)) scores.polynesian++;
    else if (african.includes(insp))    scores.african++;
    else                                scores.latin++;
  }
  const top = (Object.entries(scores) as [StyleFamily, number][]).sort((a,b) => b[1]-a[1])[0];
  const highest = top[1];
  const winners = (Object.entries(scores) as [StyleFamily, number][]).filter(([,v]) => v === highest && v > 0);
  if (winners.length > 1) return 'mixed';
  // Even when a single family wins, if the user picked 2+ inspirations from
  // an "alphabetic" tradition (slavic / runic / celtic / latin / polynesian
  // / african), route through 'mixed' so the alphabet draws from multiple
  // complementary generators. Without this, picking Russian + Polish +
  // Ukrainian would render every glyph through `slavicChar` only and the
  // 40 characters all looked like the same triangular silhouette. CJK /
  // Indic / Arabic / Sea-Asia stay single-family because their scripts
  // really are visually homogeneous and mixing them would feel wrong.
  const winner = top[0];
  if (highest >= 2 && (winner === 'slavic' || winner === 'runic' || winner === 'celtic' || winner === 'latin' || winner === 'polynesian' || winner === 'african')) {
    return 'mixed';
  }
  return highest > 0 ? winner : 'latin';
}

// ── Per-language style differentiation ─────────────────────────────────────
// Two languages within the same family (e.g. Chinese vs Japanese, both CJK)
// previously produced identical-looking glyphs. These helpers inject a
// deterministic per-inspiration "fingerprint" so different language picks
// rotate through different templates AND get a distinct visual treatment
// (slant, scale, weight bias) — without leaving their family.

type MarkShape =
  | 'diamond' | 'teardrop' | 'tick' | 'crescent' | 'star4'
  | 'bar' | 'ring' | 'wedge' | 'cross' | 'swirl' | 'dot';

type StyleHint = {
  weightBias: 'thin' | 'medium' | 'thick';  // pushes 'medium' strokes toward this weight
  slantDeg: number;                          // horizontal shear in degrees (-12..+12)
  widen: number;                             // x-scale around center (0.85..1.15)
  tall: number;                              // y-scale around center (0.85..1.15)
  markShape: MarkShape;                      // ornament glyph used in place of plain dots
  markScale: number;                         // size multiplier for ornament marks (0.6..1.2)
};

// Hand-tuned hints for canonical single-language picks so each one feels right.
// Each language gets its OWN ornament shape so variations look completely
// different even within the same script family. Examples:
//   chinese  → teardrop (brush dian)
//   japanese → tick     (kana-style comma)
//   korean   → bar      (rectilinear hangul)
//   arabic   → diamond  (Arabic i'jam)
//   persian  → swirl    (Persian flourish)
//   hebrew   → wedge    (square-block accent)
//   russian  → ring     (open circle)
//   greek    → star4    (sparkle)
//   latin    → ring     (subtle outline)
//   hindi    → crescent
const CANONICAL_HINTS: Record<string, StyleHint> = {
  'chinese':   { weightBias: 'medium', slantDeg:  0,    widen: 1.00, tall: 1.00, markShape: 'teardrop', markScale: 1.05 },
  'mandarin':  { weightBias: 'medium', slantDeg:  0,    widen: 1.00, tall: 1.00, markShape: 'teardrop', markScale: 1.05 },
  'cantonese': { weightBias: 'medium', slantDeg:  0,    widen: 1.05, tall: 0.98, markShape: 'wedge',    markScale: 0.95 },
  'japanese':  { weightBias: 'thin',   slantDeg:  4.5,  widen: 0.94, tall: 1.06, markShape: 'tick',     markScale: 0.85 },
  'korean':    { weightBias: 'thick',  slantDeg:  0,    widen: 1.08, tall: 0.94, markShape: 'bar',      markScale: 0.95 },
  'sanskrit':  { weightBias: 'medium', slantDeg:  0,    widen: 1.00, tall: 1.00, markShape: 'bar',      markScale: 0.90 },
  'hindi':     { weightBias: 'medium', slantDeg:  2,    widen: 1.04, tall: 0.98, markShape: 'crescent', markScale: 0.95 },
  'devanagari':{ weightBias: 'thick',  slantDeg:  0,    widen: 1.00, tall: 1.02, markShape: 'crescent', markScale: 0.90 },
  'arabic':    { weightBias: 'medium', slantDeg:  0,    widen: 1.00, tall: 1.00, markShape: 'diamond',  markScale: 0.85 },
  'persian':   { weightBias: 'thin',   slantDeg: -5,    widen: 1.10, tall: 0.92, markShape: 'swirl',    markScale: 0.95 },
  'hebrew':    { weightBias: 'thick',  slantDeg:  0,    widen: 0.92, tall: 0.96, markShape: 'wedge',    markScale: 0.90 },
  'russian':   { weightBias: 'medium', slantDeg:  0,    widen: 1.00, tall: 1.00, markShape: 'ring',     markScale: 0.95 },
  'greek':     { weightBias: 'thin',   slantDeg:  0,    widen: 0.96, tall: 1.04, markShape: 'star4',    markScale: 0.90 },
  'latin':     { weightBias: 'medium', slantDeg:  0,    widen: 1.00, tall: 1.00, markShape: 'ring',     markScale: 0.85 },
  'hawaiian':  { weightBias: 'thin',   slantDeg:  0,    widen: 1.06, tall: 1.00, markShape: 'cross',    markScale: 0.90 },
  'swahili':   { weightBias: 'medium', slantDeg:  3,    widen: 1.00, tall: 1.00, markShape: 'cross',    markScale: 0.85 },
  'finnish':   { weightBias: 'thin',   slantDeg:  0,    widen: 0.98, tall: 1.04, markShape: 'star4',    markScale: 0.85 },
  'turkish':   { weightBias: 'medium', slantDeg: -2,    widen: 1.02, tall: 0.98, markShape: 'crescent', markScale: 0.90 },
  // ── New non-Latin scripts: each gets its own visual fingerprint so two
  //    Brahmic picks (e.g. Kannada vs Odia) or two Arabic-script picks
  //    (Sindhi vs Uyghur) don't render identically.
  // Brahmic / Indic-extended
  'kannada':           { weightBias: 'medium', slantDeg:  0,    widen: 1.06, tall: 0.96, markShape: 'swirl',    markScale: 1.00 },
  'odia':              { weightBias: 'thick',  slantDeg:  0,    widen: 1.10, tall: 0.92, markShape: 'ring',     markScale: 1.00 },
  'assamese':          { weightBias: 'medium', slantDeg:  0,    widen: 1.00, tall: 1.04, markShape: 'crescent', markScale: 0.95 },
  'brahmi':            { weightBias: 'thick',  slantDeg:  0,    widen: 0.96, tall: 1.06, markShape: 'bar',      markScale: 1.00 },
  'kharosthi':         { weightBias: 'medium', slantDeg: -3,    widen: 1.04, tall: 0.96, markShape: 'tick',     markScale: 0.95 },
  // Arabic-script & Semitic
  'sindhi':            { weightBias: 'thin',   slantDeg: -4,    widen: 1.08, tall: 0.94, markShape: 'diamond',  markScale: 0.85 },
  'uyghur':            { weightBias: 'medium', slantDeg: -3,    widen: 1.06, tall: 0.96, markShape: 'teardrop', markScale: 0.95 },
  'yiddish':           { weightBias: 'thick',  slantDeg:  0,    widen: 0.94, tall: 0.98, markShape: 'wedge',    markScale: 0.90 },
  'syriac':            { weightBias: 'medium', slantDeg: -2,    widen: 1.02, tall: 1.00, markShape: 'tick',     markScale: 0.90 },
  "ge'ez":             { weightBias: 'thick',  slantDeg:  0,    widen: 1.00, tall: 1.04, markShape: 'cross',    markScale: 0.90 },
  'geez':              { weightBias: 'thick',  slantDeg:  0,    widen: 1.00, tall: 1.04, markShape: 'cross',    markScale: 0.90 },
  // West African scripts
  "n'ko":              { weightBias: 'medium', slantDeg:  0,    widen: 1.00, tall: 1.02, markShape: 'crescent', markScale: 0.95 },
  'adlam':             { weightBias: 'thin',   slantDeg:  0,    widen: 1.04, tall: 1.00, markShape: 'swirl',    markScale: 0.95 },
  'tifinagh':          { weightBias: 'medium', slantDeg:  0,    widen: 1.02, tall: 1.02, markShape: 'star4',    markScale: 1.00 },
  'vai':               { weightBias: 'medium', slantDeg:  0,    widen: 1.04, tall: 1.00, markShape: 'ring',     markScale: 0.95 },
  'bamum':             { weightBias: 'thick',  slantDeg:  0,    widen: 1.04, tall: 1.00, markShape: 'wedge',    markScale: 0.95 },
  'mende':             { weightBias: 'medium', slantDeg: -2,    widen: 1.00, tall: 1.02, markShape: 'tick',     markScale: 0.90 },
  // Sinitic / East Asian rare
  'nüshu':             { weightBias: 'thin',   slantDeg:  6,    widen: 0.92, tall: 1.08, markShape: 'tick',     markScale: 0.80 },
  'nushu':             { weightBias: 'thin',   slantDeg:  6,    widen: 0.92, tall: 1.08, markShape: 'tick',     markScale: 0.80 },
  'tangut':            { weightBias: 'thick',  slantDeg:  0,    widen: 1.00, tall: 1.00, markShape: 'bar',      markScale: 1.00 },
  'manchu':            { weightBias: 'medium', slantDeg:  0,    widen: 0.92, tall: 1.10, markShape: 'teardrop', markScale: 0.95 },
  'yi':                { weightBias: 'medium', slantDeg:  0,    widen: 1.04, tall: 1.00, markShape: 'diamond',  markScale: 0.95 },
  // Ancient logographic
  'mayan':                { weightBias: 'thick',  slantDeg: 0,  widen: 1.06, tall: 0.98, markShape: 'wedge',    markScale: 1.05 },
  'egyptian hieroglyphs': { weightBias: 'medium', slantDeg: 0,  widen: 1.04, tall: 1.00, markShape: 'star4',    markScale: 1.00 },
  'cuneiform':            { weightBias: 'thick',  slantDeg: 0,  widen: 1.00, tall: 1.00, markShape: 'wedge',    markScale: 1.10 },
  'linear b':             { weightBias: 'medium', slantDeg: 0,  widen: 1.02, tall: 1.00, markShape: 'cross',    markScale: 0.95 },
  // Insular SE Asian
  'javanese':          { weightBias: 'medium', slantDeg:  0,    widen: 1.00, tall: 1.02, markShape: 'swirl',    markScale: 1.00 },
  'balinese':          { weightBias: 'thin',   slantDeg:  2,    widen: 1.04, tall: 1.00, markShape: 'crescent', markScale: 0.95 },
  'baybayin':          { weightBias: 'medium', slantDeg:  0,    widen: 1.02, tall: 1.02, markShape: 'tick',     markScale: 0.95 },
  // Indigenous syllabaries
  'cree':              { weightBias: 'thick',  slantDeg:  0,    widen: 1.00, tall: 1.00, markShape: 'cross',    markScale: 1.00 },
  // Caucasus / early Slavic
  'armenian':          { weightBias: 'medium', slantDeg:  0,    widen: 1.00, tall: 1.00, markShape: 'ring',     markScale: 0.95 },
  'georgian':          { weightBias: 'thin',   slantDeg:  0,    widen: 1.00, tall: 1.04, markShape: 'swirl',    markScale: 0.95 },
  'glagolitic':        { weightBias: 'thick',  slantDeg:  0,    widen: 0.96, tall: 1.04, markShape: 'cross',    markScale: 1.00 },
};

const ALL_MARK_SHAPES: MarkShape[] = [
  'diamond', 'teardrop', 'tick', 'crescent', 'star4',
  'bar', 'ring', 'wedge', 'cross', 'swirl',
];

function getStyleHint(family: StyleFamily, inspirations: string[]): StyleHint {
  // Single-inspiration: use canonical hint if we have one
  if (inspirations.length === 1) {
    const key = inspirations[0].toLowerCase();
    if (CANONICAL_HINTS[key]) return CANONICAL_HINTS[key];
  }
  // Multi-inspiration (or unknown single): blend canonical hints when possible,
  // fall back to deterministic hash so every distinct inspiration set gets a
  // distinct fingerprint.
  const known = inspirations.map(i => CANONICAL_HINTS[i.toLowerCase()]).filter(Boolean) as StyleHint[];
  if (known.length >= 2) {
    // Average numeric dimensions; majority-vote the weight bias and the mark shape.
    const slantDeg = known.reduce((s, h) => s + h.slantDeg, 0) / known.length;
    const widen    = known.reduce((s, h) => s + h.widen,    0) / known.length;
    const tall     = known.reduce((s, h) => s + h.tall,     0) / known.length;
    const markScale = known.reduce((s, h) => s + h.markScale, 0) / known.length;
    const counts: Record<string, number> = { thin: 0, medium: 0, thick: 0 };
    for (const h of known) counts[h.weightBias]++;
    const weightBias = (Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]) as 'thin' | 'medium' | 'thick';
    // Majority-vote the mark shape; ties broken deterministically by the inspiration set hash.
    const shapeCounts = new Map<MarkShape, number>();
    for (const h of known) shapeCounts.set(h.markShape, (shapeCounts.get(h.markShape) || 0) + 1);
    const sortedShapes = [...shapeCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const markShape = sortedShapes[0][0];
    return { weightBias, slantDeg, widen, tall, markShape, markScale };
  }
  // Fully unknown: deterministic hash so each unique combo still differs.
  const seed = hashString('hint:' + family + ':' + inspirations.slice().sort().join('|').toLowerCase());
  const rng = seededRng(seed);
  const weights: ('thin' | 'medium' | 'thick')[] = ['thin', 'medium', 'thick'];
  const allShapes: MarkShape[] = ['diamond', 'teardrop', 'tick', 'crescent', 'star4', 'bar', 'ring', 'wedge', 'cross', 'swirl'];
  return {
    weightBias: weights[Math.floor(rng() * 3)],
    slantDeg: (rng() - 0.5) * 16,
    widen: 0.9 + rng() * 0.2,
    tall: 0.9 + rng() * 0.2,
    markShape: allShapes[Math.floor(rng() * allShapes.length)],
    markScale: 0.85 + rng() * 0.3, // 0.85..1.15
  };
}

// Per-inspiration template-index offset so that, even within the same family,
// two different language picks select a different subset of templates from the
// family pool (e.g. Japanese-only starts at template 7 while Chinese-only
// starts at template 0, so the same `index` produces visually distinct glyphs).
// hashString already returns an unsigned 32-bit int, so no Math.abs is needed.
function inspirationOffset(family: StyleFamily, inspirations: string[]): number {
  if (inspirations.length === 0) return 0;
  const key = family + '::' + inspirations.slice().sort().join('|').toLowerCase();
  return hashString(key);
}

// Apply a StyleHint as a deterministic post-process over the strokes:
//   • shear x by (50 - y) * tan(slant) so the glyph tilts as a whole
//   • scale around the (50, 50) center by `widen` (x) and `tall` (y)
//   • for primitives whose footprint depends on a radius (arc, loop, dot), also
//     scale `r` by the average of widen/tall so the shape resizes consistently
//     with surrounding lines
//   • for 'sweep', the bulge magnitude (`cy`) is scaled by `tall` so curvature
//     stays proportional to the now-stretched vertical extent
//   • promote 'medium' strokes to the hint's preferred weight (leave explicit
//     'thin'/'thick' weights from the templates alone — they encode intent)
// IMPORTANT: for 'sweep', `cx`/`cy` are NOT absolute coordinates — `cy` is a
// bulge magnitude in the +Y direction, so we explicitly scale instead of
// translating it through the shear.
function applyStyleHint(strokes: ConlangStroke[], hint: StyleHint): ConlangStroke[] {
  const shear = Math.tan((hint.slantDeg * Math.PI) / 180);
  const radiusScale = (hint.widen + hint.tall) / 2;
  const tx = (x?: number, y?: number) => {
    if (x === undefined || y === undefined) return { x, y };
    const yCentered = y - 50;
    const xCentered = x - 50;
    const xSheared  = xCentered + (-yCentered) * shear;
    return { x: 50 + xSheared * hint.widen, y: 50 + yCentered * hint.tall };
  };

  return strokes.map((s) => {
    const a = tx(s.x1, s.y1);
    const b = tx(s.x2, s.y2);
    const out: ConlangStroke = { ...s };
    if (a.x !== undefined) out.x1 = a.x;
    if (a.y !== undefined) out.y1 = a.y;
    if (b.x !== undefined) out.x2 = b.x;
    if (b.y !== undefined) out.y2 = b.y;

    if (s.type === 'curve') {
      const c1 = tx(s.cx, s.cy);
      if (c1.x !== undefined) out.cx = c1.x;
      if (c1.y !== undefined) out.cy = c1.y;
      const c2 = tx(s.cx2, s.cy2);
      if (c2.x !== undefined) out.cx2 = c2.x;
      if (c2.y !== undefined) out.cy2 = c2.y;
    } else if (s.type === 'dot' || s.type === 'loop' || s.type === 'arc' || s.type === 'mark') {
      const c = tx(s.cx, s.cy);
      if (c.x !== undefined) out.cx = c.x;
      if (c.y !== undefined) out.cy = c.y;
      if (s.r !== undefined) out.r = s.r * radiusScale;
    } else if (s.type === 'sweep') {
      // cx is unused by compileSvgPath for sweep; cy is bulge magnitude (+Y),
      // so scale it by `tall` to keep curvature proportional to the new height.
      if (s.cy !== undefined) out.cy = s.cy * hint.tall;
    }

    if (s.weight === 'medium') out.weight = hint.weightBias;

    // ── Replace ALL legacy "dot" blobs with the language's signature
    //    ornament. This is what makes Chinese vs Japanese vs Korean
    //    (etc.) actually look distinct, and removes the heavy black dots
    //    the user complained about.
    if (out.type === 'dot') {
      out.type = 'mark';
      out.shape = hint.markShape;
      // Marks are smaller and crisper than the old blobs; rescale.
      const safeMarkScale = Number.isFinite(hint.markScale) ? hint.markScale : 0.9;
      const safeR = Number.isFinite(out.r) ? (out.r as number) : 2.4;
      const baseR = safeR * 0.75 * safeMarkScale;
      out.r = Math.max(1.4, Math.min(baseR, 3.4));
    } else if (out.type === 'mark' && !out.shape) {
      out.shape = hint.markShape;
    }
    return out;
  });
}

// Map each inspiration to the script style that best matches its real
// historical writing system. Used by `pickAutoScriptStyle` and `auto` mode
// so that picking e.g. "Sumerian" yields cuneiform glyphs without forcing
// the user to also manually pick the matching style.
const INSPIRATION_TO_SCRIPT: Record<string, string> = {
  // Logographic CJK
  'chinese':'logographic','mandarin':'logographic','cantonese':'logographic',
  'nüshu':'logographic','nushu':'logographic','tangut':'logographic','yi':'logographic',
  // Japanese - flowing kana (distinct from hanzi block strokes)
  'japanese':'kana',
  // Korean - hangul block
  'korean':'hangul',
  // Devanagari-family Brahmic
  'sanskrit':'devanagari','hindi':'devanagari','marathi':'devanagari','nepali':'devanagari',
  // Generic abugida (Brahmic, no top bar)
  'tamil':'abugida','bengali':'abugida','punjabi':'abugida','telugu':'abugida',
  'malayalam':'abugida','sinhala':'abugida','gujarati':'abugida','kannada':'abugida',
  'odia':'abugida','assamese':'abugida','brahmi':'abugida','kharosthi':'abugida',
  'tibetan':'abugida','burmese':'abugida','khmer':'abugida','thai':'abugida','lao':'abugida',
  'javanese':'abugida','balinese':'abugida','baybayin':'abugida','ge\'ez':'abugida','geez':'abugida',
  // Square-block Hebrew + similar
  'hebrew':'square-hebrew','aramaic':'square-hebrew','yiddish':'square-hebrew',
  // Arabic-script (cursive abjad)
  'arabic':'cursive','persian':'cursive','urdu':'cursive','pashto':'cursive','kurdish':'cursive',
  'sindhi':'cursive','uyghur':'cursive','syriac':'cursive',
  // Older abjads (consonant-only, no cursive base)
  'phoenician':'abjad','akkadian':'cuneiform',
  // Cuneiform tradition
  'sumerian':'cuneiform','cuneiform':'cuneiform',
  // Egyptian-tradition pictographic
  'egyptian hieroglyphs':'hieroglyphic','coptic':'hieroglyphic',
  // Mayan / Linear / pre-Columbian
  'mayan':'mayan-block','linear b':'mayan-block',
  // Cyrillic / Greek / European alphabets
  'russian':'alphabetic','ukrainian':'alphabetic','polish':'alphabetic','czech':'alphabetic',
  'serbian':'alphabetic','bulgarian':'alphabetic','macedonian':'alphabetic',
  'belarusian':'alphabetic','slovak':'alphabetic','slovenian':'alphabetic','croatian':'alphabetic',
  'greek':'alphabetic','latin':'alphabetic','italian':'alphabetic','spanish':'alphabetic',
  'french':'alphabetic','portuguese':'alphabetic','romanian':'alphabetic','catalan':'alphabetic',
  'german':'alphabetic','dutch':'alphabetic','norwegian':'alphabetic','swedish':'alphabetic',
  'danish':'alphabetic','icelandic':'alphabetic','finnish':'alphabetic','estonian':'alphabetic',
  'hungarian':'alphabetic','turkish':'alphabetic','basque':'alphabetic','albanian':'alphabetic',
  'esperanto':'alphabetic','vietnamese':'alphabetic',
  'armenian':'alphabetic','georgian':'alphabetic','glagolitic':'alphabetic',
  // Runic
  'old norse':'runic','old english':'runic','anglo-saxon':'runic','gothic':'runic',
  // Celtic / ogham
  'ogham':'runic','welsh':'alphabetic','irish':'alphabetic','scottish gaelic':'alphabetic',
  // Mongolian (vertical cursive)
  'mongolian':'cursive','manchu':'cursive',
  // West-African scripts (syllabic / featural)
  'vai':'syllabic','bamum':'syllabic','mende':'syllabic',
  'n\'ko':'cursive','adlam':'cursive','tifinagh':'runic',
  // North American syllabaries
  'cherokee':'syllabic','cree':'syllabic','inuktitut':'syllabic',
  // Other
  'amharic':'abugida','somali':'alphabetic','swahili':'alphabetic','zulu':'alphabetic',
  'xhosa':'alphabetic','yoruba':'alphabetic','hausa':'alphabetic','igbo':'alphabetic',
  'wolof':'alphabetic','navajo':'alphabetic','quechua':'alphabetic','nahuatl':'alphabetic',
  'guarani':'alphabetic','hawaiian':'alphabetic','maori':'alphabetic','samoan':'alphabetic',
  'tongan':'alphabetic','fijian':'alphabetic','tahitian':'alphabetic','chamorro':'alphabetic',
  'etruscan':'alphabetic',

  // ── 200+ additional script-style mappings ──
  // Ancient hieroglyphic / cuneiform / logographic
  'hittite hieroglyphs':'hieroglyphic','meroitic hieroglyphs':'hieroglyphic',
  'old persian':'cuneiform','ugaritic':'cuneiform',
  'khitan small script':'logographic','jurchen':'logographic',
  'hokkien':'logographic','hakka':'logographic','shanghainese':'logographic',
  'min nan':'logographic','teochew':'logographic','taiwanese':'logographic',
  // Aegean / Cypriot syllabaries (rounded mark-cluster glyphs)
  'linear a':'syllabic','cypriot':'syllabic','cypro-minoan':'syllabic',
  // Anatolian / Iberian alphabets
  'carian':'alphabetic','lycian':'alphabetic','lydian':'alphabetic',
  'old italic':'alphabetic','phrygian':'alphabetic','iberian':'alphabetic',
  'tartessian':'alphabetic','numidian':'alphabetic','punic':'abjad',
  // Runic family
  'gothic':'runic','younger futhark':'runic','anglo-saxon futhorc':'runic',
  'old hungarian':'runic','old turkic':'runic','old permic':'runic',
  // Aramaic / abjad family
  'caucasian albanian':'alphabetic','hatran':'abjad','nabataean':'abjad',
  'palmyrene':'abjad','imperial aramaic':'abjad',
  'old north arabian':'abjad','old south arabian':'abjad',
  'inscriptional parthian':'abjad','inscriptional pahlavi':'abjad',
  'psalter pahlavi':'abjad','elymaic':'abjad','chorasmian':'abjad',
  // Iranian / Sogdian cursive
  'mandaic':'cursive','manichaean':'cursive','sogdian':'cursive',
  'old sogdian':'cursive','old uyghur':'cursive','avestan':'cursive',
  'meroitic cursive':'cursive',
  // Old Nubian uses a Coptic-like alphabet
  'old nubian':'alphabetic',
  // Brahmic extended (abugidas)
  'meitei':'abugida','lepcha':'abugida','limbu':'abugida','chakma':'abugida',
  'sora sompeng':'alphabetic','saurashtra':'abugida','sylheti nagari':'abugida',
  'tirhuta':'abugida','modi':'abugida','sharada':'abugida','grantha':'abugida',
  'bhaiksuki':'abugida','marchen':'abugida','newa':'abugida','soyombo':'abugida',
  'zanabazar square':'abugida','phags-pa':'abugida','siddham':'abugida',
  'khudawadi':'abugida','multani':'abugida','mahajani':'abugida',
  'dogra':'abugida','takri':'abugida','pali':'abugida','prakrit':'abugida',
  'old tamil':'abugida','old khmer':'abugida',
  // Indic featural / syllabic (Pahawh, Pollard, Ol Chiki, Lisu, Warang)
  'pahawh hmong':'syllabic','pollard miao':'alphabetic',
  'lisu':'alphabetic','santali':'alphabetic','ho':'alphabetic',
  'warang citi':'alphabetic',
  // South Asian languages mostly Devanagari/Indic
  'kashmiri':'cursive','konkani':'devanagari','bodo':'devanagari',
  'dogri':'devanagari','bhojpuri':'devanagari','maithili':'devanagari',
  'magahi':'devanagari','awadhi':'devanagari','rajasthani':'devanagari',
  'marwari':'devanagari','garhwali':'devanagari',
  'mizo':'alphabetic','nagamese':'alphabetic',
  // Southeast Asian abugidas
  'cham':'abugida','tai le':'abugida','tai tham':'abugida',
  'new tai lue':'abugida','tai viet':'abugida','shan':'abugida',
  'sundanese':'abugida','buhid':'abugida','hanunoo':'abugida',
  'tagbanwa':'abugida','rejang':'abugida','batak':'abugida',
  'buginese':'abugida','makasar':'abugida','mon':'abugida','karen':'abugida',
  'hmong':'alphabetic','mien':'alphabetic','akha':'alphabetic',
  'lahu':'alphabetic','wa':'alphabetic',
  'tagalog':'alphabetic','cebuano':'alphabetic','ilocano':'alphabetic',
  'hiligaynon':'alphabetic','bicolano':'alphabetic','tetum':'alphabetic',
  // African extended
  'bassa vah':'alphabetic','medefaidrin':'alphabetic',
  'tigrinya':'abugida','tigre':'abugida','oromo':'alphabetic',
  'akan':'alphabetic','twi':'alphabetic','ewe':'alphabetic','fon':'alphabetic',
  'lingala':'alphabetic','kinyarwanda':'alphabetic','kirundi':'alphabetic',
  'luganda':'alphabetic','shona':'alphabetic','sesotho':'alphabetic',
  'tswana':'alphabetic','bambara':'alphabetic','mandinka':'alphabetic',
  'sango':'alphabetic','bemba':'alphabetic','chewa':'alphabetic',
  'tumbuka':'alphabetic','kikuyu':'alphabetic','kikongo':'alphabetic',
  'soninke':'alphabetic','krio':'alphabetic','fula':'alphabetic','dyula':'alphabetic',
  // Pacific
  'tok pisin':'alphabetic','bislama':'alphabetic','marshallese':'alphabetic',
  'kiribati':'alphabetic','niuean':'alphabetic','rarotongan':'alphabetic',
  'palauan':'alphabetic','kosraean':'alphabetic','pohnpeian':'alphabetic',
  'yapese':'alphabetic','trukese':'alphabetic','nauruan':'alphabetic',
  'tuvaluan':'alphabetic','tahitian maohi':'alphabetic','hawaiian pidgin':'alphabetic',
  // American Indigenous
  'osage':'alphabetic','deseret':'alphabetic','shavian':'alphabetic',
  'aymara':'alphabetic','mapudungun':'alphabetic',
  'lakota':'alphabetic','dakota':'alphabetic',
  'ojibwe':'syllabic','mohawk':'alphabetic','choctaw':'alphabetic',
  'hopi':'alphabetic','yucatec maya':'alphabetic',"k'iche'":'alphabetic',
  'mixtec':'alphabetic','zapotec':'alphabetic','tupi':'alphabetic',
  'apache':'alphabetic','creek':'alphabetic','chickasaw':'alphabetic',
  'aleut':'alphabetic','yupik':'syllabic','aleut cyrillic':'alphabetic',
  'carrier':'syllabic',
  // Caucasian / Central Asian Cyrillic
  'yakut':'alphabetic','buryat':'alphabetic','kalmyk':'alphabetic',
  'tatar':'alphabetic','bashkir':'alphabetic','chuvash':'alphabetic',
  'ossetian':'alphabetic','avar':'alphabetic','chechen':'alphabetic',
  'ingush':'alphabetic','kazakh':'alphabetic','kyrgyz':'alphabetic',
  'turkmen':'alphabetic','uzbek':'alphabetic','tajik':'alphabetic',
  'karakalpak':'alphabetic','crimean tatar':'alphabetic',
  'kabardian':'alphabetic','adyghe':'alphabetic','lezgian':'alphabetic',
  // European extended
  'belarusian':'alphabetic','old church slavonic':'alphabetic',
  'faroese':'alphabetic','frisian':'alphabetic','luxembourgish':'alphabetic',
  'romansh':'alphabetic','friulian':'alphabetic','sardinian':'alphabetic',
  'sicilian':'alphabetic','neapolitan':'alphabetic','venetian':'alphabetic',
  'asturian':'alphabetic','galician':'alphabetic','aragonese':'alphabetic',
  'occitan':'alphabetic','corsican':'alphabetic',
  'manx':'alphabetic','cornish':'alphabetic','breton':'alphabetic',
  'walloon':'alphabetic','bosnian':'alphabetic','montenegrin':'alphabetic',
  // Uralic / Siberian
  'karelian':'alphabetic','komi':'alphabetic','udmurt':'alphabetic',
  'mari':'alphabetic','erzya':'alphabetic','khanty':'alphabetic',
  'mansi':'alphabetic','nenets':'alphabetic','sami':'alphabetic',
  'veps':'alphabetic','moksha':'alphabetic',
  // Germanic regional
  'plattdeutsch':'alphabetic','bavarian':'alphabetic','swiss german':'alphabetic',
  // Khoisan
  'khoekhoe':'alphabetic',"ju'hoan":'alphabetic','hadza':'alphabetic','sandawe':'alphabetic',

  // ── 300+ further script-style mappings ──
  // Tibeto-Burman / Himalayan (Tibetan abugida or Devanagari)
  'dzongkha':'abugida','sherpa':'devanagari','ladakhi':'abugida','balti':'cursive',
  'sikkimese':'abugida','lhasa tibetan':'abugida','amdo tibetan':'abugida',
  'khams tibetan':'abugida','spiti':'abugida','purigi':'abugida',
  'tamang':'devanagari','newar':'devanagari','magar':'devanagari',
  'limbu yakthung':'abugida','rai':'devanagari','kiranti':'devanagari',
  'gurung':'devanagari','lhomi':'devanagari','lhotshampa':'devanagari',
  // Naga / Northeast India (mostly Latin alphabetic)
  'ao naga':'alphabetic','angami':'alphabetic','sema':'alphabetic','lotha':'alphabetic',
  'konyak':'alphabetic','phom':'alphabetic','chang':'alphabetic',
  'khiamniungan':'alphabetic','yimchunger':'alphabetic','zeme':'alphabetic',
  'liangmai':'alphabetic','rongmei':'alphabetic','karbi':'alphabetic',
  'mising':'alphabetic','tiwa':'alphabetic','garo':'alphabetic','khasi':'alphabetic',
  'pnar':'alphabetic','war':'alphabetic','lyngngam':'alphabetic','hmar':'alphabetic',
  'paite':'alphabetic','thadou':'alphabetic','ralte':'alphabetic',
  // More Tai-Kadai
  'zhuang':'logographic','buyi':'alphabetic','dong':'alphabetic','sui':'logographic',
  'mulam':'alphabetic','maonan':'alphabetic','lakkia':'alphabetic','hlai':'alphabetic',
  'tay':'alphabetic','nung':'alphabetic','lao phuan':'abugida','phuthai':'abugida',
  'saek':'abugida','yong':'abugida','lue':'abugida','khün':'abugida','khun':'abugida',
  'phake':'abugida','aiton':'abugida','khamti':'abugida','tai ahom':'abugida',
  'tai nüa':'abugida','tai nua':'abugida','bouyei':'alphabetic',
  // Hmong-Mien varieties
  'white hmong':'alphabetic','green hmong':'alphabetic','hmu':'alphabetic',
  'a-hmao':'syllabic','iu mien':'alphabetic','kim mun':'logographic',
  'mun':'logographic','she':'logographic','bunu':'logographic',
  // More Dravidian
  'tulu':'abugida','kodava':'abugida','toda':'abugida','kota':'abugida',
  'brahui':'cursive','kurukh':'devanagari','malto':'devanagari','gondi':'devanagari',
  'khond':'devanagari','gadaba':'abugida','konda':'abugida',
  // More Caucasian
  'mingrelian':'alphabetic','laz':'alphabetic','svan':'alphabetic',
  'andi':'alphabetic','tsez':'alphabetic','hinukh':'alphabetic','bezhta':'alphabetic',
  'dargwa':'alphabetic','tabasaran':'alphabetic','rutul':'alphabetic',
  'tsakhur':'alphabetic','aghul':'alphabetic','khinalug':'alphabetic',
  'budukh':'alphabetic','kryts':'alphabetic','udi':'alphabetic',
  'khwarshi':'alphabetic','botlikh':'alphabetic','karata':'alphabetic',
  'bagvalal':'alphabetic','akhvakh':'alphabetic','tindi':'alphabetic',
  'chamalal':'alphabetic','godoberi':'alphabetic','hunzib':'alphabetic',
  'lak':'alphabetic','archi':'alphabetic',
  // Tungusic / Northeast Asia (mostly Cyrillic or Manchu vertical)
  'evenki':'alphabetic','even':'alphabetic','negidal':'alphabetic',
  'solon':'alphabetic','oroqen':'alphabetic','hezhe':'alphabetic',
  'nanai':'alphabetic','ulch':'alphabetic','orok':'alphabetic','oroch':'alphabetic',
  'udege':'alphabetic','sibe':'cursive','daur':'logographic',
  'nivkh':'alphabetic','yukaghir':'alphabetic','chukchi':'alphabetic',
  'koryak':'alphabetic','itelmen':'alphabetic','aleut western':'alphabetic',
  // More Mayan family (modern Latin)
  'mam':'alphabetic',"q'eqchi'":'alphabetic','tzotzil':'alphabetic',
  'tzeltal':'alphabetic','chol':'alphabetic','pokomam':'alphabetic',
  "q'anjob'al":'alphabetic','ixil':'alphabetic','kaqchikel':'alphabetic',
  'tzutujil':'alphabetic','achi':'alphabetic','awakatek':'alphabetic',
  'lacandon':'alphabetic','chuj':'alphabetic','tojolabal':'alphabetic',
  'mopan':'alphabetic','itzaj':'alphabetic','huastec':'alphabetic',
  // South American (Latin)
  'aguaruna':'alphabetic','shuar':'alphabetic','wayuu':'alphabetic','kuna':'alphabetic',
  'embera':'alphabetic','pirahã':'alphabetic','yanomami':'alphabetic',
  'tikuna':'alphabetic','bororo':'alphabetic','kayapo':'alphabetic',
  'karajá':'alphabetic','xavante':'alphabetic','mundurukú':'alphabetic',
  'asháninka':'alphabetic','shipibo':'alphabetic','tehuelche':'alphabetic',
  'kawesqar':'alphabetic','yámana':'alphabetic','mapuche':'alphabetic',
  'aymara highland':'alphabetic','quechua cusco':'alphabetic',
  'quechua ayacucho':'alphabetic','quechua bolivian':'alphabetic',
  'wayampi':'alphabetic','tukano':'alphabetic','desano':'alphabetic',
  'cubeo':'alphabetic','witoto':'alphabetic','bora':'alphabetic',
  'tsachila':'alphabetic','cofán':'alphabetic',
  // North American Indigenous (some syllabic, mostly Latin)
  "mi'kmaq":'alphabetic','maliseet':'alphabetic','penobscot':'alphabetic',
  'abenaki':'alphabetic','innu':'syllabic','naskapi':'syllabic',
  'atikamekw':'syllabic','algonquin':'alphabetic','potawatomi':'alphabetic',
  'menominee':'alphabetic','cheyenne':'alphabetic','arapaho':'alphabetic',
  'pawnee':'alphabetic','wichita':'alphabetic','caddo':'alphabetic',
  'omaha':'alphabetic','ponca':'alphabetic','mandan':'alphabetic',
  'hidatsa':'alphabetic','crow':'alphabetic','comanche':'alphabetic',
  'shoshone':'alphabetic','paiute':'alphabetic','ute':'alphabetic',
  'yurok':'alphabetic','karuk':'alphabetic','klamath':'alphabetic','modoc':'alphabetic',
  'nez perce':'alphabetic','salish':'alphabetic','squamish':'alphabetic',
  'halkomelem':'alphabetic','tlingit':'alphabetic','haida':'alphabetic',
  'tsimshian':'alphabetic','kwakwala':'alphabetic','nuxalk':'alphabetic',
  'heiltsuk':'alphabetic','slavey':'syllabic','dene':'syllabic','hupa':'alphabetic',
  'pomo':'alphabetic','wintu':'alphabetic','sahaptin':'alphabetic',
  "coeur d'alene":'alphabetic','spokane':'alphabetic','blackfoot':'syllabic',
  'nuu-chah-nulth':'alphabetic','tutchone':'alphabetic','tagish':'alphabetic',
  "gwich'in":'alphabetic','innu-aimun':'syllabic',
  // African (Berber Tifinagh-runic, Nilotic/Cushitic Latin or Ge'ez)
  'tashelhit':'runic','tamazight':'runic','riffian':'runic','kabyle':'runic',
  'mzab':'runic','siwi':'runic','zenaga':'runic','tuareg':'runic',
  'maasai':'alphabetic','samburu':'alphabetic','turkana':'alphabetic',
  'pokot':'alphabetic','kalenjin':'alphabetic','luhya':'alphabetic','luo':'alphabetic',
  'acholi':'alphabetic','lango':'alphabetic','karamojong':'alphabetic',
  'teso':'alphabetic','madi':'alphabetic','lugbara':'alphabetic','alur':'alphabetic',
  'lendu':'alphabetic','bari':'alphabetic','toposa':'alphabetic','nuer':'alphabetic',
  'dinka':'alphabetic','shilluk':'alphabetic','anuak':'alphabetic',
  'murle':'alphabetic','mursi':'alphabetic','hamer':'alphabetic',
  'konso':'alphabetic','sidamo':'abugida','wolaytta':'abugida','gurage':'abugida',
  'afar':'alphabetic','saho':'alphabetic','beja':'alphabetic','nubian':'alphabetic',
  'songhai':'alphabetic','zarma':'alphabetic','kanuri':'alphabetic','tubu':'alphabetic',
  'tonga':'alphabetic','pedi':'alphabetic','venda':'alphabetic','tsonga':'alphabetic',
  'ndebele':'alphabetic','lozi':'alphabetic','lamba':'alphabetic','yao':'alphabetic',
  'makonde':'alphabetic','sukuma':'alphabetic','nyamwezi':'alphabetic',
  'kuria':'alphabetic','iraqw':'alphabetic','datooga':'alphabetic',
  'mossi':'alphabetic','pulaar':'alphabetic','sherbro':'alphabetic',
  'susu':'alphabetic','maninka':'alphabetic','jola':'alphabetic','serer':'alphabetic',
  'konjo':'alphabetic','fang':'alphabetic','bulu':'alphabetic','duala':'alphabetic',
  'bassa':'alphabetic','tiv':'alphabetic','idoma':'alphabetic','igala':'alphabetic',
  'tangale':'alphabetic','bole':'alphabetic','margi':'alphabetic','mafa':'alphabetic',
  'kpelle':'alphabetic','loma':'alphabetic',
  // Semitic
  'maltese':'alphabetic','mandaean':'cursive','samaritan':'abjad',
  'mehri':'cursive','soqotri':'cursive','hobyot':'cursive','bathari':'cursive',
  'harsusi':'cursive','jibbali':'cursive','argobba':'abugida','harari':'abugida',
  'zay':'abugida',
  // Slavic / Baltic
  'polabian':'alphabetic','lower sorbian':'alphabetic','upper sorbian':'alphabetic',
  'kashubian':'alphabetic','pomeranian':'alphabetic','old prussian':'alphabetic',
  'silesian':'alphabetic','rusyn':'alphabetic','lemko':'alphabetic',
  'boyko':'alphabetic','hutsul':'alphabetic','latgalian':'alphabetic',
  'samogitian':'alphabetic','žemaitian':'alphabetic','zemaitian':'alphabetic',
  // European historic / minor
  'old saxon':'runic','middle dutch':'alphabetic','old frisian':'runic',
  'old high german':'alphabetic','middle low german':'alphabetic',
  'yola':'alphabetic','norn':'runic','anglo-norman':'alphabetic',
  'old occitan':'alphabetic','mozarabic':'alphabetic',
  'galician-portuguese':'alphabetic','anglish':'alphabetic',
  'cumbric':'alphabetic','pictish':'runic','galatian':'alphabetic',
  'celtiberian':'alphabetic','lusitanian':'alphabetic','lepontic':'alphabetic',
  'gaulish':'alphabetic','oscan':'alphabetic','umbrian':'alphabetic',
  'faliscan':'alphabetic','venetic':'alphabetic','messapic':'alphabetic',
  'dacian':'alphabetic','thracian':'alphabetic','illyrian':'alphabetic',
  'camunic':'runic',
  // Romani
  'vlax romani':'alphabetic','carpathian romani':'alphabetic',
  'sinte romani':'alphabetic','welsh romani':'alphabetic','erromintxela':'alphabetic',
  // Sign languages (no native script, default alphabetic-style glyphs)
  'asl':'alphabetic','bsl':'alphabetic','french sign language':'alphabetic',
  'japanese sign language':'alphabetic','auslan':'alphabetic','nzsl':'alphabetic',
  'irish sign language':'alphabetic','international sign':'alphabetic',
  'plains indian sign':'alphabetic','nicaraguan sign language':'alphabetic',
  'al-sayyid bedouin sign':'alphabetic',
  // Creoles & Pidgins (all Latin)
  'haitian creole':'alphabetic','jamaican patois':'alphabetic',
  'cape verdean creole':'alphabetic','mauritian creole':'alphabetic',
  'seychellois creole':'alphabetic','reunion creole':'alphabetic',
  'louisiana creole':'alphabetic','sranan tongo':'alphabetic',
  'saramaccan':'alphabetic','papiamento':'alphabetic','chavacano':'alphabetic',
  'singlish':'alphabetic','manglish':'alphabetic',
  'cameroonian pidgin':'alphabetic','liberian english':'alphabetic',
  'gullah':'alphabetic','bajan':'alphabetic','trinidadian creole':'alphabetic',
  'belizean creole':'alphabetic','guyanese creole':'alphabetic',
  'kituba':'alphabetic','fanagalo':'alphabetic','tsotsitaal':'alphabetic',
  'russenorsk':'alphabetic','naga pidgin':'alphabetic','nigerian pidgin':'alphabetic',
  // Constructed languages
  'lojban':'alphabetic','toki pona':'syllabic','klingon':'featural',
  'quenya':'cursive','sindarin':'cursive','dothraki':'alphabetic',
  'high valyrian':'alphabetic',"na'vi":'alphabetic','volapük':'alphabetic',
  'interlingua':'alphabetic','ido':'alphabetic','slovio':'alphabetic',
  'solresol':'syllabic','loglan':'alphabetic','lingua franca nova':'alphabetic',
  'folkspraak':'alphabetic','talossan':'alphabetic','brithenig':'alphabetic',
  'verdurian':'alphabetic','láadan':'alphabetic','aui':'alphabetic',
  'ithkuil':'featural','kelen':'alphabetic','tsolyáni':'alphabetic',
  "mando'a":'alphabetic','marain':'featural','atlantean':'alphabetic',
  'trigedasleng':'alphabetic','belter creole':'alphabetic',
  // Polynesian / Micronesian / Austronesian
  'mokilese':'alphabetic','pingelapese':'alphabetic','ngatikese':'alphabetic',
  'sonsorolese':'alphabetic','tobian':'alphabetic','anuta':'alphabetic',
  'tikopia':'alphabetic','pukapuka':'alphabetic','rapa':'alphabetic',
  'mangareva':'alphabetic','tuamotu':'alphabetic','marquesan':'alphabetic',
  'austral':'alphabetic','mangaian':'alphabetic','penrhyn':'alphabetic',
  'aitutaki':'alphabetic','manihiki':'alphabetic','rakahanga':'alphabetic',
  'wallisian':'alphabetic','futunan':'alphabetic','uvean':'alphabetic',
  'mele-fila':'alphabetic','emae':'alphabetic','west futuna':'alphabetic',
  'rennellese':'alphabetic','bellonese':'alphabetic','pileni':'alphabetic',
  'ifira-mele':'alphabetic',
  // Papuan
  'enga':'alphabetic','huli':'alphabetic','kewa':'alphabetic','mendi':'alphabetic',
  'wiru':'alphabetic','foe':'alphabetic','fasu':'alphabetic','daribi':'alphabetic',
  'kiwai':'alphabetic','motu':'alphabetic','toaripi':'alphabetic',
  'orokolo':'alphabetic','elema':'alphabetic','mailu':'alphabetic',
  'suau':'alphabetic','buang':'alphabetic','yabem':'alphabetic',
  'bukawa':'alphabetic','manam':'alphabetic','kâte':'alphabetic','kate':'alphabetic',
  'nasioi':'alphabetic','buin':'alphabetic','telei':'alphabetic',
  'tok boi':'alphabetic',
  // Australian Aboriginal
  'pitjantjatjara':'alphabetic','yolŋu':'alphabetic','yolngu':'alphabetic',
  'kunwinjku':'alphabetic','tiwi':'alphabetic','murrinh-patha':'alphabetic',
  'warlpiri':'alphabetic','kuku-yalanji':'alphabetic','yidiny':'alphabetic',
  'dyirbal':'alphabetic','wiradjuri':'alphabetic','bundjalung':'alphabetic',
  'gumbainggir':'alphabetic','kamilaroi':'alphabetic','nyungar':'alphabetic',
  'wajarri':'alphabetic','martu':'alphabetic','pintupi':'alphabetic',
  'luritja':'alphabetic','yindjibarndi':'alphabetic','bidjara':'alphabetic',
  'wagiman':'alphabetic','bininj gunwok':'alphabetic','anindilyakwa':'alphabetic',
  'burarra':'alphabetic','iwaidja':'alphabetic','mawng':'alphabetic',
  'larrakia':'alphabetic','kayardild':'alphabetic','lardil':'alphabetic',
  'arrernte':'alphabetic','anangu':'alphabetic',
  // Ancient (Sabaean and friends use South Arabian / Cuneiform)
  'sabaean':'abjad','minaean':'abjad','qatabanic':'abjad','hadramautic':'abjad',
  'lihyanite':'abjad','thamudic':'abjad','safaitic':'abjad',
  "ge'ez old":'abugida','eblaite':'cuneiform','hurrian':'cuneiform',
  'urartian':'cuneiform','hattic':'cuneiform','luwian':'hieroglyphic',
  'palaic':'cuneiform','elamite':'cuneiform','kassite':'cuneiform',
  'tocharian a':'abugida','tocharian b':'abugida',
  'bactrian':'alphabetic','khotanese':'abugida','tumshuqese':'abugida',
  'saka':'abugida','pyu':'abugida',
};

// Picks the most representative real-world script style for a set of
// inspirations. Used when scriptStyle is 'auto' or unset. Falls back to
// 'logographic' if no inspiration has a known mapping.
export function pickAutoScriptStyle(inspirations: string[]): string {
  if (!inspirations || inspirations.length === 0) return 'logographic';
  const counts: Record<string, number> = {};
  for (const raw of inspirations) {
    const k = raw.toLowerCase().trim();
    const style = INSPIRATION_TO_SCRIPT[k];
    if (style) counts[style] = (counts[style] ?? 0) + 1;
  }
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return sorted[0]?.[0] ?? 'logographic';
}

// ── Per-alphabet template deduplication ───────────────────────────────────
//
// Without this, an alphabet of N letters drawn from a family that has only M
// hand-authored templates (M < N) ends up with the same template repeated
// (N - M) times. Users see "the same upside-down V" or "the same Arabic
// three-dot star" several times across one alphabet.
//
// AlphabetDedupState tracks, per family, which case-ids we've already used
// in this alphabet plus how many full "rounds" we've gone through. The
// generator bumps `tpl` until it lands on an unused case-id; on overflow
// rounds (alphabet > template count) it applies a deterministic geometric
// transform so the repeat doesn't read as a duplicate.
export type AlphabetDedupState = Map<string, { used: Set<number>; round: number }>;

export function createAlphabetDedup(): AlphabetDedupState {
  return new Map();
}

// Number of switch-case templates each char generator exposes. Must stay in
// sync with the `switch (tpl % N)` constant inside each *Char function above.
function familyTemplateCount(family: string): number {
  switch (family) {
    case 'cjk':         return 20;
    case 'indic':       return 19;
    case 'arabic':      return 19;
    case 'slavic':      return 19;
    case 'latin':       return 19;
    case 'runic':       return 16;
    case 'celtic':      return 14;
    case 'polynesian':  return 14;
    case 'african':     return 14;
    case 'seasia':      return 14;
    default:            return 14;
  }
}

// Helpers to flip / rotate a stroke list around the (50, 50) glyph center.
// Used as the "variation transform" for overflow rounds when an alphabet has
// more letters than the family has templates. Even if the underlying case-id
// repeats, the mirrored / rotated / mirrored+rotated copy reads as a visibly
// different glyph instead of an obvious duplicate.
function mirrorStrokesH(strokes: ConlangStroke[]): ConlangStroke[] {
  const fx = (x?: number) => (x === undefined ? x : 100 - x);
  return strokes.map((s) => {
    const out: ConlangStroke = { ...s };
    if (s.x1  !== undefined) out.x1  = fx(s.x1);
    if (s.x2  !== undefined) out.x2  = fx(s.x2);
    if (s.cx  !== undefined) out.cx  = fx(s.cx);
    if (s.cx2 !== undefined) out.cx2 = fx(s.cx2);
    // Hooks have a fixed curl direction baked into the type. Swap so a
    // right-curling hook becomes a left-curling one when mirrored.
    if (s.type === 'hook_r')      out.type = 'hook_l';
    else if (s.type === 'hook_l') out.type = 'hook_r';
    // Arc angles are measured CCW from +X. Mirroring across x=50 maps
    // angle θ → 180-θ AND reverses sweep direction, so swap start/end.
    if (s.type === 'arc' && s.startAngle !== undefined && s.endAngle !== undefined) {
      out.startAngle = 180 - s.endAngle;
      out.endAngle   = 180 - s.startAngle;
    }
    return out;
  });
}

function rotateStrokes180(strokes: ConlangStroke[]): ConlangStroke[] {
  const f = (v?: number) => (v === undefined ? v : 100 - v);
  return strokes.map((s) => {
    const out: ConlangStroke = { ...s };
    if (s.x1  !== undefined) out.x1  = f(s.x1);
    if (s.y1  !== undefined) out.y1  = f(s.y1);
    if (s.x2  !== undefined) out.x2  = f(s.x2);
    if (s.y2  !== undefined) out.y2  = f(s.y2);
    if (s.cx  !== undefined) out.cx  = f(s.cx);
    if (s.cy  !== undefined) out.cy  = f(s.cy);
    if (s.cx2 !== undefined) out.cx2 = f(s.cx2);
    if (s.cy2 !== undefined) out.cy2 = f(s.cy2);
    if (s.type === 'arc' && s.startAngle !== undefined && s.endAngle !== undefined) {
      out.startAngle = s.startAngle + 180;
      out.endAngle   = s.endAngle + 180;
    }
    return out;
  });
}

// Resolve the actual char-generator family for an index, including the
// per-index family rotation done by the 'mixed' branch (so dedup tracks
// each sub-family independently and overflow transforms apply correctly).
// Single source of truth for the ordered family list used by the 'mixed'
// branch. Both the actual symbol generator AND the dedup bookkeeping must
// see the SAME list, otherwise dedup tracks one family while glyphs are
// drawn from another and the duplicate-suppression / overflow-round
// transforms misfire. Returns family-name strings (matching the keys
// `familyTemplateCount` understands).
function resolveMixedFamilies(inspirations: string[]): string[] {
  const insp = inspirations.map(i => i.toLowerCase());
  const any = (arr: string[]) => arr.some(k => insp.includes(k));
  const subs: string[] = [];
  if (any(['chinese','mandarin','cantonese','japanese','korean','nüshu','nushu','tangut','manchu','yi',
           'mayan','egyptian hieroglyphs','cuneiform','linear b','sumerian'])) subs.push('cjk');
  if (any(['thai','lao','burmese','khmer','vietnamese','tibetan','mongolian','javanese','balinese','baybayin'])) subs.push('seasia');
  if (any(['sanskrit','hindi','devanagari','tamil','bengali','urdu','punjabi','telugu','malayalam','marathi','sinhala','nepali','gujarati','kannada','odia','assamese','brahmi','kharosthi'])) subs.push('indic');
  if (any(['arabic','persian','hebrew','aramaic','farsi','pashto','kurdish','amharic','akkadian','phoenician','coptic','sindhi','uyghur','yiddish','syriac',"n'ko",'adlam'])) subs.push('arabic');
  if (any(['russian','greek','polish','czech','ukrainian','serbian','bulgarian','macedonian','belarusian','slovak','slovenian','croatian','armenian','georgian','glagolitic'])) subs.push('slavic');
  if (any(['old norse','norse','old english','anglo-saxon','german','dutch','icelandic','swedish','norwegian','danish','frisian','gothic'])) subs.push('runic');
  if (any(['welsh','irish','gaelic','scottish','cornish','breton','manx','ogham'])) subs.push('celtic');
  if (any(['hawaiian','maori','samoan','tongan','tahitian','fijian','marshallese','rapanui','niuean','tongareva','cree'])) subs.push('polynesian');
  if (any(['swahili','zulu','yoruba','xhosa','igbo','hausa','akan','wolof','somali','tigrinya','shona','kikuyu','sotho','tswana',"ge'ez",'geez','tifinagh','vai','bamum','mende'])) subs.push('african');
  if (subs.length === 0) subs.push('latin');
  // When only ONE alphabetic-tradition family was matched (e.g. Russian +
  // Polish + Ukrainian — all slavic), pad with up to 2 complementary
  // generators so the alphabet renders with visible variety. Mirror of the
  // padding logic in `generateSymbolSVG` — must stay in sync.
  if (subs.length === 1) {
    const only = subs[0];
    const alphabetic = ['latin','slavic','runic','celtic','polynesian','african'];
    if (alphabetic.includes(only)) {
      for (const cand of alphabetic) {
        if (subs.length >= 3) break;
        if (cand === only) continue;
        subs.push(cand);
      }
    }
  }
  return subs;
}

function effectiveFamilyForIndex(family: string, index: number, inspirations: string[]): string {
  if (family !== 'mixed') return family;
  const subs = resolveMixedFamilies(inspirations);
  return subs[index % subs.length];
}

// ── Phoneme-driven stroke layer (v12) ──────────────────────────────────────
//
// Adds 2-4 strokes per glyph derived from the romanization, so each glyph
// reads as if Eva improvised it on the fly to match its sound. Vowels emit
// soft curves, plosives a sharp angular kink, fricatives a wavy zigzag,
// nasals a small loop, liquids an S-curve. Position and size are hashed
// off the romanization so "ka" and "ki" look distinct even when the base
// template happens to match.
//
// All strokes land in the inner safe zone (x: 14..86, y: 22..82) so the
// phoneme layer never collides with the structural frame (top bar at y~6..18,
// outer cartouche at the cell edges).
function djb2Hash(s: string): number {
  let h = 5381 >>> 0;
  for (let i = 0; i < s.length; i++) h = (((h << 5) + h) ^ s.charCodeAt(i)) >>> 0;
  return h >>> 0;
}

function classifyPhoneme(ch: string): 'vowel' | 'plosive' | 'fricative' | 'nasal' | 'liquid' | 'other' {
  if ('aeiouäöüáéíóúàèìòùâêîôûãõåœyø'.includes(ch)) return 'vowel';
  if ('ptkbdgqc'.includes(ch)) return 'plosive';
  if ('sfvzhxjþðß'.includes(ch)) return 'fricative';
  if ('mnñ'.includes(ch)) return 'nasal';
  if ('lrwŋ'.includes(ch)) return 'liquid';
  return 'other';
}

// Returns 2-4 strokes whose shape, position, and orientation are deterministic
// functions of `romanization`. Same input always returns the same strokes.
function phonemeStrokes(romanization: string, rnd: () => number): ConlangStroke[] {
  if (!romanization) return [];
  const r = romanization.toLowerCase().replace(/[^a-zäöüáéíóúàèìòùâêîôûãõåœñþðßŋyø]/g, '');
  if (r.length === 0) return [];
  const h = djb2Hash(r);
  const out: ConlangStroke[] = [];
  // Sample window: inner safe zone so phoneme strokes never overlap the
  // structural frame layered later by composeForStyle.
  const innerX = (off: number) => 22 + ((h >> off) % 56);  // 22..78
  const innerY = (off: number) => 30 + ((h >> off) % 44);  // 30..74

  // Stroke 1: PRIMARY - driven by the first phoneme, defines the glyph's
  // dominant gesture. Vowel-initial glyphs feel open / curved; plosives feel
  // sharp; fricatives feel turbulent; nasals feel rounded; liquids feel
  // flowing.
  const first = classifyPhoneme(r[0]);
  const px = innerX(0);
  const py = innerY(4);
  const tilt = ((h >> 8) % 7) - 3;  // -3..3
  switch (first) {
    case 'vowel': {
      // Open arc that sweeps through the body
      const r1 = 14 + ((h >> 12) % 10);
      const startA = (h >> 16) % 360;
      const span = 140 + ((h >> 20) % 100);
      out.push({ type: 'arc', cx: px, cy: py, r: r1, startAngle: startA, endAngle: startA + span, weight: 'medium' });
      break;
    }
    case 'plosive': {
      // Sharp 2-segment kink (^ shape rotated by tilt)
      const w = 14 + ((h >> 12) % 10);
      const x1 = px - w, x2 = px, x3 = px + w;
      const y1 = py + tilt, y2 = py - 14 + tilt, y3 = py + tilt;
      out.push({ type: 'line', x1, y1, x2, y2, weight: 'thick' });
      out.push({ type: 'line', x1: x2, y1: y2, x2: x3, y2: y3, weight: 'thick' });
      break;
    }
    case 'fricative': {
      // Wavy zigzag built from two opposing curves
      const w = 12 + ((h >> 12) % 8);
      out.push({ type: 'curve', x1: px - w, y1: py, x2: px, y2: py, cx: px - w / 2, cy: py - 7, weight: 'medium' });
      out.push({ type: 'curve', x1: px, y1: py, x2: px + w, y2: py, cx: px + w / 2, cy: py + 7, weight: 'medium' });
      break;
    }
    case 'nasal': {
      // Small full loop
      const r1 = 7 + ((h >> 12) % 5);
      out.push({ type: 'arc', cx: px, cy: py, r: r1, startAngle: 0, endAngle: 359, weight: 'medium' });
      break;
    }
    case 'liquid': {
      // S-curve sweep
      const w = 14 + ((h >> 12) % 8);
      out.push({ type: 'curve', x1: px - w, y1: py - 6, x2: px + w, y2: py + 6, cx: px, cy: py, cx2: px, cy2: py, weight: 'medium' });
      break;
    }
    default: {
      // Diagonal slash
      const w = 12 + ((h >> 12) % 10);
      out.push({ type: 'line', x1: px - w, y1: py + w / 2, x2: px + w, y2: py - w / 2, weight: 'medium' });
    }
  }

  // Stroke 2: VOWEL ACCENT - every glyph with a vowel gets a small accent
  // mark whose position is hashed off the vowel character. This is what
  // makes "ka" / "ki" / "ko" / "ku" visually distinct even with the same
  // template (the accent lands in 4 different quadrants).
  const vowel = r.split('').find(c => classifyPhoneme(c) === 'vowel');
  if (vowel) {
    // Map a/e/i/o/u to 5 distinct positions so each vowel gives its own
    // signature mark on the glyph. Languages with non-Latin vowels fall
    // back to a hashed position.
    const vowelMap: Record<string, [number, number, number]> = {
      a: [76, 30, 4],
      e: [78, 50, 3],
      i: [76, 70, 3],
      o: [22, 50, 5],
      u: [24, 70, 4],
    };
    const slot = vowelMap[vowel];
    if (slot) {
      const [vx, vy, vr] = slot;
      out.push({ type: 'dot', cx: vx, cy: vy, r: vr, weight: 'thick' });
    } else {
      out.push({ type: 'dot', cx: innerX(24), cy: innerY(28), r: 3, weight: 'thick' });
    }
  }

  // Stroke 3: TAIL FLOURISH - last phoneme decides whether to add a tail
  // stroke. Plosive endings ("-k", "-t") get a sharp tick. Liquid endings
  // ("-l", "-r") get a curl. Nasal endings ("-n", "-m") get a small bar.
  // Vowel/fricative endings get nothing - the glyph stays open. This means
  // monosyllables ending in a vowel are deliberately simpler, matching
  // their phonetic openness.
  const last = classifyPhoneme(r[r.length - 1]);
  if (last === 'plosive') {
    const tx = innerX(20);
    const ty = 78;
    out.push({ type: 'line', x1: tx - 6, y1: ty, x2: tx + 6, y2: ty - 6, weight: 'medium' });
  } else if (last === 'liquid') {
    const tx = innerX(20);
    const ty = 70 + ((h >> 24) % 8);
    out.push({ type: 'curve', x1: tx - 8, y1: ty, x2: tx + 8, y2: ty, cx: tx, cy: ty + 8, weight: 'medium' });
  } else if (last === 'nasal') {
    const tx = innerX(20);
    const ty = 76;
    out.push({ type: 'line', x1: tx - 8, y1: ty, x2: tx + 8, y2: ty, weight: 'medium' });
  }

  // Apply a small per-glyph wobble using rnd so the same romanization in
  // different alphabets (different regenSeed) drifts slightly. Without this
  // the phoneme layer would be byte-identical across regenerations of the
  // same language. The wobble is bounded (±2 px) so it never breaks the
  // intentional vowel-accent quadrant placement above.
  const wob = (n: number | undefined) =>
    typeof n === 'number' ? n + (rnd() * 4 - 2) : n;
  return out.map(s => ({
    ...s,
    x1: wob(s.x1), y1: wob(s.y1),
    x2: wob(s.x2), y2: wob(s.y2),
    cx: wob(s.cx), cy: wob(s.cy),
  }));
}

// ── Alphabet-level visual signature (v15) ───────────────────────────────────
//
// The user reported that glyphs in a single alphabet looked like they were
// drawn from different writing systems instead of cousins from the same
// script. Real alphabets (Arabic, Devanagari, Hangul, Latin) all share a
// "house style": baseline height, stroke weight, ornament vocabulary, and
// curvature bias are consistent across letters even though each letter is
// distinct. This signature captures that house style ONCE per alphabet and
// is consulted by the family renderers (currently arabicChar baseline /
// flatBase, indicChar topBar) and by the invent-from-scratch branch in
// `generateSymbolSVG` so all glyphs in one alphabet visually agree.
//
// The signature is set via `setAlphabetSignature` immediately before the
// synchronous symbol-render loop in routes.ts and reset to null in finally.
// Same proven race-safety pattern as `setHandwriteWobbleMultiplier` in
// conlang-engine.ts: Node's single-threaded event loop guarantees that no
// other request can interleave a different signature into the loop because
// `.map()` over `generateSymbolSVG` contains no awaits.
export interface AlphabetStyleSignature {
  // Pinned family for invent-from-scratch alphabets so all glyphs come from
  // the same generator (cjk + indic + runic mash-up was the worst offender).
  // Picked deterministically from regenSeed so each "Regenerate" rolls a
  // fresh family, but every glyph WITHIN one regen shares it.
  houseFamily:
    | 'cjk' | 'indic' | 'arabic' | 'slavic' | 'runic'
    | 'celtic' | 'polynesian' | 'african' | 'seasia' | 'latin';
  // Arabic family: per-alphabet baseline center, glyphs jitter inside a
  // narrow ± band so they share a visible baseline instead of scattering
  // across the full 52..64 vertical range.
  baselineY: number;
  baselineBand: number;
  // Indic family: per-alphabet top-bar (shirorekha) center + jitter band.
  topBarY: number;
  topBarBand: number;
  // Pinned probability of arched/bowed top bars and arched flat baselines.
  // Either 0 (alphabet stays flat) or 0.4..0.6 (most glyphs are arched), so
  // an alphabet doesn't mix flat-bar and arc-bar glyphs randomly.
  bowProb: number;
  // Pinned tilt direction for indic top bars: -1 = all lean down-right,
  // +1 = all lean up-right, 0 = no preferred tilt (random per glyph).
  tiltSign: -1 | 0 | 1;
  // Reserved for future per-alphabet ornament-vocabulary biasing.
  accentSeed: number;
}

let _alphabetSignature: AlphabetStyleSignature | null = null;

export function setAlphabetSignature(s: AlphabetStyleSignature | null): void {
  _alphabetSignature = s;
}

export function getAlphabetSignature(): AlphabetStyleSignature | null {
  return _alphabetSignature;
}

export function computeAlphabetStyleSignature(opts: {
  inspirations: string[];
  scriptStyle: string;
  regenSeed: number;
  languageName?: string;
}): AlphabetStyleSignature {
  const seedKey = `${opts.languageName ?? ''}|${opts.scriptStyle}|${(opts.inspirations || []).join(',')}`;
  const seed = (djb2Hash(seedKey) ^ ((opts.regenSeed | 0) * 104729)) >>> 0;
  const rng = seededRng(seed);
  const families = [
    'cjk', 'indic', 'arabic', 'slavic', 'runic',
    'celtic', 'polynesian', 'african', 'seasia', 'latin',
  ] as const;
  const houseFamily = families[Math.floor(rng() * families.length)];
  const tiltDie = rng();
  const tiltSign: -1 | 0 | 1 = tiltDie < 0.33 ? -1 : tiltDie < 0.66 ? 1 : 0;
  return {
    houseFamily,
    baselineY: 54 + rng() * 8,
    baselineBand: 2 + rng() * 2,
    topBarY: 18 + rng() * 8,
    topBarBand: 2 + rng() * 2,
    bowProb: rng() < 0.4 ? 0.5 + rng() * 0.2 : 0,
    tiltSign,
    accentSeed: Math.floor(rng() * 0xffffff),
  };
}

export function generateSymbolSVG(
  index: number,
  inspirations: string[],
  scriptStyle: string = 'logographic',
  scriptModifier?: string,
  regenSeed = 0,
  // When provided, the generator deduplicates template choices within an
  // alphabet (no two symbols hit the same case-id in the same round) and
  // applies a flip/rotate transform on overflow rounds so visible repeats
  // disappear even when the alphabet is larger than the template pool.
  dedup?: AlphabetDedupState,
  // When true, this alphabet was designed by Eva (the user hit "Let Eva
  // decide" at setup). Eva-designed alphabets skip composeForStyle and
  // applyScriptModifier so every glyph reads as its own unique hand-drawn
  // shape, no matter which inspirations Eva picked. Same treatment as
  // invent-from-scratch, but Eva's chosen family / style still drive the
  // body strokes (so an Eva Indic-inspired script still has Indic strokes,
  // it just no longer wears the shared shirorekha bar / square block).
  evaDesigned?: boolean,
  // v12: optional romanization, used to derive the phoneme-driven stroke
  // layer so each glyph reads as a unique hand-drawn shape that matches
  // its sound. Defaults to '' for backward compatibility (no phoneme
  // strokes get added when the romanization isn't known).
  romanization: string = '',
): { strokes: ConlangStroke[]; svgPath: string } {
  // Resolve 'auto' (or empty) into a concrete style based on the inspirations
  // chosen. This is the default in the UI - user picks "Sumerian" and gets
  // cuneiform glyphs without needing to also manually pick the script style.
  if (!scriptStyle || scriptStyle === 'auto') {
    scriptStyle = pickAutoScriptStyle(inspirations);
  }
  const family = getStyleFamily(inspirations);
  const offset = inspirationOffset(family, inspirations);
  const hint   = getStyleHint(family, inspirations);
  // v14: tracks the per-glyph source family generator so an Arabic-slot
  // glyph in a 'mixed' alphabet still gets the phoneme-overlay carve-out
  // (the v12 doodle layer breaks calligraphic Naskh letters even when
  // they're sitting next to non-Arabic glyphs in a blended alphabet).
  // Defaults to the top-level family; the mixed branch overwrites it
  // with the actual sub-family chosen for THIS glyph.
  let glyphSourceFamily: string = family;
  // `regenSeed` rotates the template index AND scrambles per-stroke jitter,
  // so each "Regenerate alphabet" click yields a visually different alphabet
  // while every glyph in a single regeneration stays unique (the per-index
  // `tpl` and `rnd` still differ across symbols within one batch).
  const regenSalt = regenSeed * 104729; // a prime keeps spacing varied

  // Mix the offset AND the script style into both the template index AND the
  // rng seed so that:
  //   - picking a different language combo deterministically rotates template
  //     selection AND varies stroke jitter, and
  //   - changing the script style (logographic / syllabic / alphabetic) gives
  //     fully different glyphs, not just truncated versions of the same glyph.
  // Each script style maps to a unique salt so changing the style
  // deterministically rotates template selection AND varies stroke jitter,
  // giving fully different glyphs (not truncated versions of the same one).
  const styleSalt = scriptStyle === 'syllabic'      ? 12491
                  : scriptStyle === 'alphabetic'    ? 27361
                  : scriptStyle === 'abugida'       ? 41213
                  : scriptStyle === 'devanagari'    ? 33863
                  : scriptStyle === 'abjad'         ? 53947
                  : scriptStyle === 'featural'      ? 67421
                  : scriptStyle === 'pictographic'  ? 71993
                  : scriptStyle === 'runic'         ? 88817
                  : scriptStyle === 'cursive'       ? 91291
                  : scriptStyle === 'hieroglyphic'  ? 97127
                  : scriptStyle === 'cuneiform'     ? 103993
                  : scriptStyle === 'kana'          ? 108881
                  : scriptStyle === 'hangul'        ? 112141
                  : scriptStyle === 'mayan-block'   ? 116737
                  : scriptStyle === 'square-hebrew' ? 122071
                  : 0; // logographic / auto (auto resolves below)
  let tpl = index + offset + styleSalt + regenSalt;
  const rnd = seededRng(index * 6521 + 98317 + offset + styleSalt + regenSalt);

  // ── Dedup: bump tpl until its `% N` lands on a case-id we haven't used
  //    yet for this family in this round, then record the choice. On
  //    overflow rounds (alphabet > template count) we'll apply a flip /
  //    rotate transform after the char generator runs so the visible glyph
  //    can't be confused with the round-0 version.
  let variationRound = 0;
  if (dedup) {
    const fam = effectiveFamilyForIndex(family, index, inspirations);
    const N = familyTemplateCount(fam);
    let entry = dedup.get(fam);
    if (!entry) {
      entry = { used: new Set<number>(), round: 0 };
      dedup.set(fam, entry);
    }
    if (entry.used.size >= N) {
      // We've exhausted every case in this round — start a fresh round
      // (same templates again) but with a different geometric transform.
      entry.used.clear();
      entry.round += 1;
    }
    let bump = 0;
    while (bump < N) {
      const caseId = (((tpl + bump) % N) + N) % N;
      if (!entry.used.has(caseId)) {
        entry.used.add(caseId);
        tpl = tpl + bump;
        break;
      }
      bump += 1;
    }
    variationRound = entry.round;
  }

  let strokes: ConlangStroke[];

  if (family === 'cjk') {
    strokes = cjkChar(tpl, rnd);
  } else if (family === 'indic') {
    strokes = indicChar(tpl, rnd);
  } else if (family === 'arabic') {
    strokes = arabicChar(tpl, rnd);
  } else if (family === 'slavic') {
    strokes = slavicChar(tpl, rnd);
  } else if (family === 'runic') {
    strokes = runicChar(tpl, rnd);
  } else if (family === 'celtic') {
    strokes = celticChar(tpl, rnd);
  } else if (family === 'polynesian') {
    strokes = polynesianChar(tpl, rnd);
  } else if (family === 'african') {
    strokes = africanChar(tpl, rnd);
  } else if (family === 'seasia') {
    strokes = seasiaChar(tpl, rnd);
  } else if (family === 'mixed') {
    // v14: track which sub-family generator THIS glyph was drawn from so
    // the phoneme-overlay carve-out for arabic can fire even when the
    // alphabet's top-level family is 'mixed'. Without this, an Arabic-
    // slot glyph in a mixed alphabet (e.g. "Arabic + Welsh + Hindi")
    // still gets the disconnected doodle layer that the user complained
    // about. Set inside the chosen branch below.
    // (The variable is declared at function scope further down via
    //  `glyphSourceFamily`; see below.)
    // Alternate between every matched generator so a blend like
    // "Welsh + Hawaiian" or "Russian + Greek + Latin" actually shows
    // glyphs from BOTH traditions rather than collapsing to one.
    const families: ((t: number, r: () => number) => ConlangStroke[])[] = [];
    const insp = inspirations.map(i => i.toLowerCase());
    const any = (arr: string[]) => arr.some(k => insp.includes(k));
    if (any(['chinese','mandarin','cantonese','japanese','korean',
             'nüshu','nushu','tangut','manchu','yi',
             'mayan','egyptian hieroglyphs','cuneiform','linear b','sumerian'])) families.push(cjkChar);
    if (any(['thai','lao','burmese','khmer','vietnamese','tibetan','mongolian',
             'javanese','balinese','baybayin'])) families.push(seasiaChar);
    if (any(['sanskrit','hindi','devanagari','tamil','bengali','urdu','punjabi',
             'telugu','malayalam','marathi','sinhala','nepali','gujarati',
             'kannada','odia','assamese','brahmi','kharosthi'])) families.push(indicChar);
    if (any(['arabic','persian','hebrew','aramaic','farsi','pashto','kurdish',
             'amharic','akkadian','phoenician','coptic',
             'sindhi','uyghur','yiddish','syriac',"n'ko",'adlam'])) families.push(arabicChar);
    if (any(['russian','greek','polish','czech','ukrainian','serbian','bulgarian',
             'macedonian','belarusian','slovak','slovenian','croatian',
             'armenian','georgian','glagolitic'])) families.push(slavicChar);
    if (any(['old norse','norse','old english','anglo-saxon','german','dutch',
             'icelandic','swedish','norwegian','danish','frisian','gothic'])) families.push(runicChar);
    if (any(['welsh','irish','gaelic','scottish','cornish','breton','manx','ogham'])) families.push(celticChar);
    if (any(['hawaiian','maori','samoan','tongan','tahitian','fijian','marshallese',
             'rapanui','niuean','tongareva','cree'])) families.push(polynesianChar);
    if (any(['swahili','zulu','yoruba','xhosa','igbo','hausa','akan','wolof',
             'somali','tigrinya','shona','kikuyu','sotho','tswana',
             "ge'ez",'geez','tifinagh','vai','bamum','mende'])) families.push(africanChar);
    if (families.length === 0) families.push(latinChar);
    // Use the shared `resolveMixedFamilies` ordering as the source of truth
    // so the actual generator picked here matches what `effectiveFamilyForIndex`
    // tells the dedup tracker. Without this the two could disagree (e.g.
    // dedup thinks "slavic" while we draw from latinChar) and cause wrong
    // overflow-round transforms or duplicate glyphs.
    const familyByName: Record<string, (t: number, r: () => number) => ConlangStroke[]> = {
      cjk: cjkChar, indic: indicChar, arabic: arabicChar, slavic: slavicChar,
      runic: runicChar, celtic: celticChar, polynesian: polynesianChar,
      african: africanChar, seasia: seasiaChar, latin: latinChar,
    };
    const resolved = resolveMixedFamilies(inspirations).map(n => familyByName[n] ?? latinChar);
    const orderedFamilies = resolved.length > 0 ? resolved : families;
    const chosenGen = orderedFamilies[index % orderedFamilies.length];
    strokes = chosenGen(tpl, rnd);
    // Reverse-lookup which named sub-family this generator came from so
    // the phoneme-overlay carve-out can fire for Arabic-slot glyphs.
    for (const [name, gen] of Object.entries(familyByName)) {
      if (gen === chosenGen) { glyphSourceFamily = name; break; }
    }
  } else {
    strokes = latinChar(tpl, rnd);
  }

  // Eva-original / invent-from-scratch mode: when the user picked NO real
  // inspirations, Eva is inventing the language. The user reported that
  // shared structural frames (the top "shirorekha" bar, the block square,
  // the cartouche, etc.) plus the signature ornament made every glyph
  // look like a slight variation of the same letter. They want each
  // invented glyph to read as its OWN unique hand-drawn shape.
  //
  // To do that, in invent-from-scratch mode we:
  //   1. Override the family pick with a per-glyph rotation through the
  //      entire generator pool, so glyph 0 might be cjk-derived, glyph 1
  //      indic-derived, glyph 2 runic-derived, etc. Each glyph effectively
  //      gets its own "font" instead of all sharing one tradition.
  //   2. Skip composeForStyle entirely (no shared top bar / frame).
  //   3. Skip applyScriptModifier entirely (no orbital, V-chevrons, dots,
  //      tendrils repeating across glyphs).
  // The handwritten wobble in compileSvgPath still applies, so each glyph
  // looks pen-drawn instead of geometric.
  const isInventFromScratch = !inspirations || inspirations.length === 0;
  // v12: phoneme-driven stroke layer. Adds 2-4 strokes whose shape and
  // position are derived from the romanization, so each glyph reads as
  // if Eva improvised it on the fly to match its sound. The phoneme RNG
  // is seeded from the romanization so the same glyph always gets the
  // same wobble across reloads.
  const phonRng = seededRng(djb2Hash(romanization || `idx-${index}`) + 31);
  const phonExtras = phonemeStrokes(romanization, phonRng);
  if (isInventFromScratch) {
    const inventionPool: ((t: number, r: () => number) => ConlangStroke[])[] = [
      cjkChar, indicChar, arabicChar, slavicChar, runicChar,
      celticChar, polynesianChar, africanChar, seasiaChar, latinChar,
    ];
    const inventionPoolNames = [
      'cjk', 'indic', 'arabic', 'slavic', 'runic',
      'celtic', 'polynesian', 'african', 'seasia', 'latin',
    ] as const;
    // v15: when an alphabet-level signature is set, ALL invent-from-scratch
    // glyphs in this alphabet come from the SAME family generator so they
    // read as cousins (same baseline behavior, same stroke vocabulary)
    // instead of a random mash-up where glyph 0 looks Arabic, glyph 1
    // looks CJK, glyph 2 looks runic, etc. The signature picks the family
    // deterministically from regenSeed so each "Regenerate" still rolls
    // a fresh writing system. Without a signature we keep the legacy
    // per-glyph rotation behavior.
    const sig = _alphabetSignature;
    let chosenIdx: number;
    if (sig) {
      const idx = inventionPoolNames.indexOf(sig.houseFamily);
      chosenIdx = idx >= 0 ? idx : inventionPoolNames.indexOf('latin');
    } else {
      chosenIdx = ((index + Math.floor(regenSalt / 1000)) % inventionPool.length + inventionPool.length) % inventionPool.length;
    }
    const slotRng = seededRng(index * 7919 + chosenIdx * 31337 + regenSalt + 17);
    strokes = inventionPool[chosenIdx](tpl, slotRng);
    strokes = applyStyleHint(strokes, hint);
    strokes = applyScriptComplexity(strokes, scriptStyle);
    // v14: when this glyph happens to land on the arabicChar slot, skip
    // the v12 phoneme-stroke overlay. Those wavy / looped extras pile
    // disconnected fragments on top of the calligraphic body and break
    // the abjad rhythm. arabicChar's own templates already carry per-
    // glyph identity through their i'jam dot count and stroke shape.
    if (inventionPoolNames[chosenIdx] === 'arabic') glyphSourceFamily = 'arabic';
    if (glyphSourceFamily !== 'arabic' && phonExtras.length) {
      strokes = [...strokes, ...phonExtras];
    }
    strokes = strokes.filter(s => s.type !== 'arc' && s.type !== 'mark');
    return { strokes, svgPath: compileSvgPath(strokes) };
  }

  // Overflow-round transform: alphabet > template count, so without this
  // we'd repeat the exact same template a second / third time. Mirror or
  // rotate to break the visual repeat. Round 0 is a no-op (the common case).
  if (variationRound === 1) {
    strokes = mirrorStrokesH(strokes);
  } else if (variationRound === 2) {
    strokes = rotateStrokes180(strokes);
  } else if (variationRound >= 3) {
    strokes = mirrorStrokesH(rotateStrokes180(strokes));
  }

  strokes = applyStyleHint(strokes, hint);
  strokes = applyScriptComplexity(strokes, scriptStyle);
  // When Eva designed this language (the user hit "Let Eva decide" at
  // setup), skip composeForStyle and applyScriptModifier so every glyph
  // reads as its own unique hand-drawn shape rather than wearing a shared
  // square block / cartouche / shirorekha bar / repeated ornament. The
  // body strokes from the inspiration-aware family generator still carry
  // the chosen flavour (Indic strokes if Eva picked Indic inspirations,
  // CJK strokes if she picked Asian, etc.). What changes is that the
  // alphabet no longer gets a uniform script frame stamped on top.
  if (evaDesigned) {
    // v14: same arabic-family carve-out as the invent-from-scratch path.
    // The phoneme overlay turns calligraphic Naskh letters into a soup
    // of disconnected fragments; arabicChar templates already encode
    // per-glyph identity in their i'jam dot pattern. Uses the per-glyph
    // source family so Arabic-slot glyphs in mixed alphabets are also
    // covered (not just pure-Arabic alphabets).
    if (glyphSourceFamily !== 'arabic' && phonExtras.length) {
      strokes = [...strokes, ...phonExtras];
    }
    strokes = strokes.filter(s => s.type !== 'arc' && s.type !== 'mark');
    return { strokes, svgPath: compileSvgPath(strokes) };
  }
  // Final pass: layer on the script-style "frame" - the structural element
  // that visually defines the chosen writing-system class (top connecting
  // bar for abugida, dots for abjad, block-square for featural, oval
  // cartouche for hieroglyphic, vertical stave for runic, baseline for
  // cursive, etc.). This is where the chosen script style stops being a
  // template-selection knob and becomes a visible compositional layer
  // that pairs every glyph with its style identity.
  strokes = composeForStyle(strokes, scriptStyle, rnd, family, inspirations);
  // v12: phoneme layer goes BETWEEN the structural frame and the optional
  // signature ornament. The frame still defines the script identity at a
  // glance, the phoneme strokes give per-glyph uniqueness in the body, and
  // the script modifier (if Eva picked one) runs last so it sits on top.
  // v14: arabic-family carve-out. The phoneme overlay was rendering as
  // disconnected wavy / looped fragments piled on top of the calligraphic
  // baseline, which the user reported as "looks nothing like the Arabic
  // alphabet". arabicChar already varies per-glyph through its 19 distinct
  // Naskh templates and structural i'jam dot patterns, so the phoneme
  // layer is not needed there to keep glyphs distinct. Uses the per-glyph
  // source family so Arabic-slot glyphs in mixed alphabets are covered too.
  if (glyphSourceFamily !== 'arabic' && phonExtras.length) {
    strokes = [...strokes, ...phonExtras];
  }
  // Eva-invented modifier (when the user opted into "Let Eva design"):
  // a signature ornament that decorates EVERY glyph the same way (orbital
  // halo, spiral tail, tendril, etc.). This is what makes Eva's script
  // visually unique beyond the 11 base style families.
  if (scriptModifier) {
    strokes = applyScriptModifier(strokes, scriptModifier, rnd);
  }
  strokes = strokes.filter(s => s.type !== 'arc' && s.type !== 'mark');
  return { strokes, svgPath: compileSvgPath(strokes) };
}

// ── Script-style structural composition ────────────────────────────────────
//
// Each writing-system CLASS has a defining structural element layered on
// TOP of the body strokes. Where applyScriptComplexity TRIMS the body to
// indicate density, composeForStyle ADDS the style's signature frame so
// the glyph visually reads as belonging to that script class — e.g.:
//
//   abugida      → top "shirorekha" connecting bar + vowel diacritic
//   abjad        → 1-3 i'jam consonant-distinguishing dots
//   featural     → square block frame (Hangul-style jamo cluster)
//   pictographic → silhouette frame (oval/block/wedge — picked by inspiration)
//   runic        → vertical stave + 2-3 angular branches
//   cursive      → connecting baseline that extends past the body
//   hieroglyphic → oval cartouche + interior accent star
//   syllabic     → Cherokee-style under-bar
//   alphabetic   → Latin baseline tick
//   logographic  → no frame (the body IS the meaning)
//
// The composition is INSPIRATION-AWARE: e.g. pictographic+Cuneiform
// renders a wedge cluster instead of a frame; pictographic+Egyptian uses
// an oval cartouche. This is what makes the language×style combination
// system actually combinatorial rather than two independent knobs.
function composeForStyle(
  strokes: ConlangStroke[],
  scriptStyle: string,
  rnd: () => number,
  family: StyleFamily,
  inspirations: string[],
): ConlangStroke[] {
  const insp = inspirations.map(i => i.toLowerCase());
  const has = (k: string) => insp.includes(k);
  const hasAny = (keys: string[]) => keys.some(k => insp.includes(k));

  // Helper: when the body strokes already contain a near-top horizontal
  // line (the indicChar `topBar()` baked into every devanagari template,
  // or the arabicChar `flatBase()` baked into many arabic templates),
  // strip them before the composer lays its own canonical bar on top.
  // Without this, mixing inspirations from different families produces
  // two parallel horizontal lines in the same band, which the user has
  // reported as a clear visual bug.
  const stripHorizontalLinesNear = (
    src: ConlangStroke[],
    yMin: number,
    yMax: number,
  ): ConlangStroke[] =>
    src.filter(s => {
      if (s.type !== 'line') return true;
      const ln = s as Extract<ConlangStroke, { type: 'line' }>;
      const yMid = (ln.y1 + ln.y2) / 2;
      const horizontal = Math.abs(ln.y1 - ln.y2) < 4;
      return !(horizontal && yMid >= yMin && yMid <= yMax);
    });

  switch (scriptStyle) {
    case 'abugida': {
      // Devanagari/Brahmic: top horizontal "shirorekha" connecting bar
      // (suppressed for South-Indian Brahmic like Tamil/Telugu/Kannada
      // which historically don't have it) + a stacked vowel diacritic.
      // Vary the headline per glyph (length, slight tilt, occasional break)
      // so a row of glyphs doesn't read as one continuous identical bar.
      const hasShirorekha = !hasAny(['tamil','telugu','malayalam','kannada','sinhala']);
      // If the body came from indicChar (or any generator that bakes a
      // top bar at y~22), drop it: the composer's headline replaces it.
      const body = hasShirorekha ? stripHorizontalLinesNear(strokes, 14, 30) : strokes;
      const out: ConlangStroke[] = [];
      if (hasShirorekha) {
        // v12: the canonical shirorekha used to land at y=6..10 spanning
        // the full cell width on every glyph, so a row of glyphs read as
        // one identical horizontal stripe. Now the headline varies in:
        //   - y position (3..18, 4x the previous range)
        //   - length (40-100% of the cell, occasionally a half-bar)
        //   - shape (line / gentle arc / two-tier short bar) so the row
        //     reads as a row of distinct hand-drawn letters instead of
        //     a single continuous bar.
        const y = 3 + Math.floor(rnd() * 16);              // 3..18
        const lengthRoll = rnd();
        const widthFrac = lengthRoll < 0.30 ? 0.45 + rnd() * 0.20 // half bar
                       : lengthRoll < 0.65 ? 0.65 + rnd() * 0.20 // 3/4 bar
                       :                     0.92 + rnd() * 0.10; // full bar
        const cellW = 96;
        const totalW = cellW * widthFrac;
        const xOffset = (cellW - totalW) / 2 + (rnd() * 8 - 4);
        const x1 = 2 + xOffset;
        const x2 = x1 + totalW;
        const shapeRoll = rnd();
        if (shapeRoll < 0.30) {
          // Gentle arc instead of a straight line so the headline reads
          // as if hand-drawn by Eva rather than ruled.
          out.push({ type: 'curve', x1, y1: y, x2, y2: y + Math.floor(rnd() * 3 - 1), cx: (x1 + x2) / 2, cy: y - 4 - Math.floor(rnd() * 3), weight: 'thick' });
        } else if (shapeRoll < 0.45) {
          // Two short stacked tiers (rare): top tier short and inset,
          // main tier full, separated by a few px. Reads like a
          // headline + accent on one glyph.
          const topInset = totalW * 0.30;
          out.push({ type: 'line', x1: x1 + topInset, y1: y - 5, x2: x2 - topInset, y2: y - 5, weight: 'medium' });
          out.push({ type: 'line', x1, y1: y, x2, y2: y, weight: 'thick' });
        } else {
          // Standard flat headline, with a small tilt so two adjacent
          // glyphs in a row don't share a perfectly level bar.
          const tilt = Math.floor(rnd() * 5 - 2); // -2..+2
          out.push({ type: 'line', x1, y1: y, x2, y2: y + tilt, weight: 'thick' });
        }
      }
      out.push(...body);
      // Floating vowel diacritics (matras / anusvara) intentionally omitted
      // here. The user reported these as stray "extra symbols" hovering above
      // and around middle-eastern (Indic) glyphs, so the abugida composer
      // now only lays down the canonical shirorekha headline and the body
      // strokes; the consonant shape itself carries the identity.
      return out;
    }
    case 'devanagari': {
      // Specifically Hindi/Sanskrit/Marathi/Nepali Devanagari. Distinct
      // from generic 'abugida' by:
      //  - a BOLD shirorekha (head-line) that runs the full width and
      //    extends past the cell so a row of glyphs visually links into
      //    one continuous horizontal stripe (the defining Devanagari look),
      //  - one of four canonical matra (vowel-sign) positions that mirror
      //    real signs (ि े ो ा), built from real curves/lines instead of
      //    abstract diacritic marks,
      //  - an occasional bottom mark (anusvara/nukta) for dense Indic feel.
      // The shirorekha length and break-point varies per glyph (real
      // Devanagari letters like ध / झ / भ have natural gaps).
      // Strip any baked-in top bar from the body first so the canonical
      // shirorekha below is the only headline (no doubled bar).
      const body = stripHorizontalLinesNear(strokes, 14, 30);
      const out: ConlangStroke[] = [];
      // v12: previously the devanagari shirorekha was a single unbroken
      // line at y=9..11 spanning the full cell width on every glyph, so
      // a row of glyphs read as one continuous identical stripe. Now the
      // headline varies in y (5..16), length (60-110% of the cell, with
      // a slight overhang past the cell on full bars), and shape (line
      // / gentle arc), so the row reads as distinct hand-drawn letters
      // instead of a uniform connected stripe.
      const shY = 5 + Math.floor(rnd() * 12);          // 5..16
      const widthRoll = rnd();
      const widthFrac = widthRoll < 0.35 ? 0.62 + rnd() * 0.18 // medium bar
                     : widthRoll < 0.70 ? 0.85 + rnd() * 0.15 // long bar
                     :                    1.02 + rnd() * 0.10; // overhanging bar
      const shCellW = 100;
      const shTotalW = shCellW * widthFrac;
      const shXOff = (shCellW - shTotalW) / 2 + Math.floor(rnd() * 6 - 3);
      const shX1 = shXOff;
      const shX2 = shX1 + shTotalW;
      const arcRoll = rnd();
      if (arcRoll < 0.28) {
        // Gentle arc instead of straight line so the headline feels
        // hand-drawn rather than ruled.
        out.push({ type: 'curve', x1: shX1, y1: shY, x2: shX2, y2: shY + Math.floor(rnd() * 3 - 1), cx: (shX1 + shX2) / 2, cy: shY - 5 - Math.floor(rnd() * 3), weight: 'thick' });
      } else {
        const shTilt = Math.floor(rnd() * 5 - 2); // -2..+2
        out.push({ type: 'line', x1: shX1, y1: shY, x2: shX2, y2: shY + shTilt, weight: 'thick' });
      }
      // Body strokes pushed below the headline so they descend FROM it,
      // matching how real Devanagari letters hang off the bar.
      out.push(...body);
      // Floating matras (vowel signs) and anusvara/nukta dots intentionally
      // omitted; the user asked for the stray symbols around middle-eastern
      // glyphs to go away. The bold shirorekha headline above still gives
      // every glyph its unmistakable Devanagari silhouette.
      return out;
    }
    case 'abjad': {
      // Arabic / Hebrew consonant body. The user asked for the floating
      // i'jam / nikud dots and shadda wedges to be removed for middle-eastern
      // glyphs, so this style now passes the body through untouched. The
      // consonant shape itself carries the identity.
      return strokes;
    }
    case 'featural': {
      // Hangul-style block: square frame around the body composed of 4
      // straight lines (we have no rect primitive) + an internal divider
      // that mimics Hangul's jamo separator. Per-glyph variations: frame
      // inset shifts ±4, sometimes one side is open (like real Hangul
      // jamo blocks where only 3 sides are drawn), and the divider count
      // (1 or 2) and orientation rotates.
      const inset = 6 + Math.floor(rnd() * 6); // 6..11
      const farInset = 100 - inset;
      const sides: ConlangStroke[] = [
        { type: 'line', x1: inset,    y1: inset,    x2: farInset, y2: inset,    weight: 'medium' },
        { type: 'line', x1: farInset, y1: inset,    x2: farInset, y2: farInset, weight: 'medium' },
        { type: 'line', x1: farInset, y1: farInset, x2: inset,    y2: farInset, weight: 'medium' },
        { type: 'line', x1: inset,    y1: farInset, x2: inset,    y2: inset,    weight: 'medium' },
      ];
      // ~25% of glyphs drop one side so the block reads as an open jamo
      // cell instead of a closed box.
      const openSide = rnd() < 0.25 ? Math.floor(rnd() * 4) : -1;
      const frame = sides.filter((_, i) => i !== openSide);
      // Divider: 1 or 2 dividers, horizontal / vertical / diagonal.
      const dividers: ConlangStroke[] = [];
      const dividerKind = Math.floor(rnd() * 4);
      if (dividerKind === 0) dividers.push({ type: 'line', x1: inset, y1: 50, x2: farInset, y2: 50, weight: 'thin' });
      else if (dividerKind === 1) dividers.push({ type: 'line', x1: 50, y1: inset, x2: 50, y2: farInset, weight: 'thin' });
      else if (dividerKind === 2) {
        dividers.push({ type: 'line', x1: inset, y1: 38, x2: farInset, y2: 38, weight: 'thin' });
        dividers.push({ type: 'line', x1: inset, y1: 64, x2: farInset, y2: 64, weight: 'thin' });
      } else {
        dividers.push({ type: 'line', x1: inset, y1: inset, x2: farInset, y2: farInset, weight: 'thin' });
      }
      return [...frame, ...dividers, ...strokes];
    }
    case 'pictographic': {
      // Picture-glyph silhouette frame. Shape is INSPIRATION-AWARE so
      // pictographic+Cuneiform looks like a wedge cluster, while
      // pictographic+Egyptian uses an oval cartouche, etc.
      const isCuneiform = hasAny(['cuneiform','sumerian','akkadian']);
      const isEgyptian  = hasAny(['egyptian hieroglyphs','coptic']);
      const isMayan     = has('mayan');
      const isOlmecLike = isMayan || hasAny(['linear b','phoenician']);

      if (isCuneiform) {
        // Wedge cluster (no frame): 3 large open chevron marks arranged
        // like a real cuneiform glyph cluster.
        return [
          ...strokes,
          { type: 'mark', shape: 'wedge', cx: 24, cy: 24, r: 6 },
          { type: 'mark', shape: 'wedge', cx: 76, cy: 24, r: 6 },
          { type: 'mark', shape: 'wedge', cx: 50, cy: 76, r: 6 },
        ];
      }
      if (isEgyptian) {
        // Oval cartouche (two arcs joined by short caps).
        return [
          ...strokes,
          { type: 'arc',  cx: 50, cy: 50, r: 46, startAngle: -90, endAngle: 90,  weight: 'thick' },
          { type: 'arc',  cx: 50, cy: 50, r: 46, startAngle: 90,  endAngle: 270, weight: 'thick' },
          { type: 'line', x1: 4,  y1: 50, x2: 8,  y2: 50, weight: 'thick' },
          { type: 'line', x1: 92, y1: 50, x2: 96, y2: 50, weight: 'thick' },
        ];
      }
      if (isOlmecLike) {
        // Mayan/Olmec rounded-square block (4 sides + 4 corner arcs).
        return [
          ...strokes,
          { type: 'line', x1: 14, y1: 6,  x2: 86, y2: 6,  weight: 'thick' },
          { type: 'line', x1: 14, y1: 94, x2: 86, y2: 94, weight: 'thick' },
          { type: 'line', x1: 6,  y1: 14, x2: 6,  y2: 86, weight: 'thick' },
          { type: 'line', x1: 94, y1: 14, x2: 94, y2: 86, weight: 'thick' },
          { type: 'arc',  cx: 14, cy: 14, r: 8, startAngle: 180, endAngle: 270, weight: 'thick' },
          { type: 'arc',  cx: 86, cy: 14, r: 8, startAngle: 270, endAngle: 360, weight: 'thick' },
          { type: 'arc',  cx: 86, cy: 86, r: 8, startAngle: 0,   endAngle: 90,  weight: 'thick' },
          { type: 'arc',  cx: 14, cy: 86, r: 8, startAngle: 90,  endAngle: 180, weight: 'thick' },
        ];
      }
      // Default pictographic: simple rounded rectangle silhouette. Frame
      // proportions vary per glyph (some tall, some wide, some asymmetric)
      // so a row of pictograms reads as varied silhouettes rather than
      // 40 copies of the same square.
      const top = 4 + Math.floor(rnd() * 6);    // 4..9
      const bot = 91 + Math.floor(rnd() * 6);   // 91..96
      const left = 4 + Math.floor(rnd() * 6);   // 4..9
      const right = 91 + Math.floor(rnd() * 6); // 91..96
      return [
        ...strokes,
        { type: 'line', x1: left + 6, y1: top, x2: right - 6, y2: top, weight: 'thick' },
        { type: 'line', x1: left + 6, y1: bot, x2: right - 6, y2: bot, weight: 'thick' },
        { type: 'line', x1: left, y1: top + 6, x2: left, y2: bot - 6, weight: 'thick' },
        { type: 'line', x1: right, y1: top + 6, x2: right, y2: bot - 6, weight: 'thick' },
      ];
    }
    case 'runic': {
      // Vertical stave (the central trunk of every Futhark / Younger
      // Futhark / Anglo-Saxon rune) plus 1-4 angular branches at varying
      // heights. When the family is already 'runic' the body generator
      // (runicChar) ships its own characteristic stave/branches per
      // tpl-case, so we SKIP the overlay entirely to avoid double-staving
      // (which made every rune look like the same vertical bar). For
      // non-runic families adopting the runic style we still add the
      // overlay, but per-glyph randomization (stave x, branch count,
      // branch angles) keeps each glyph visually distinct.
      if (family === 'runic') return strokes;
      const staveX = 46 + Math.floor(rnd() * 9); // 46..54
      const branchCount = 1 + Math.floor(rnd() * 4); // 1..4
      const out: ConlangStroke[] = [
        { type: 'line', x1: staveX, y1: 6, x2: staveX + Math.floor(rnd() * 5) - 2, y2: 94, weight: 'thick' },
      ];
      // Optional foot-base (every rune has different terminal habits).
      if (rnd() < 0.3) {
        out.push({ type: 'line', x1: staveX - 6, y1: 94, x2: staveX + 6, y2: 94, weight: 'medium' });
      }
      for (let i = 0; i < branchCount; i++) {
        const y0 = 18 + Math.floor(rnd() * 60);
        const goRight = rnd() < 0.5;
        const dx = 22 + Math.floor(rnd() * 16);
        const dy = -10 + Math.floor(rnd() * 20);
        out.push({
          type: 'line',
          x1: staveX, y1: y0,
          x2: goRight ? staveX + dx : staveX - dx,
          y2: y0 + dy,
          weight: 'medium',
        });
      }
      return [...out, ...strokes];
    }
    case 'cursive': {
      // Connecting baseline kashida that extends past the body on both
      // sides, plus a small entry hook on the left and exit hook on the
      // right — the visual signature of a connected cursive script.
      //
      // When the family is already 'arabic' the body generator
      // (arabicChar) ships its own baseline + kashida tail per tpl-case,
      // so layering this overlay on top produced a doubled baseline that
      // dominated every glyph and made all four ت / ث / پ / ب look the
      // same. In that case we emit ONLY a thin connecting hint (entry
      // hook) and let the body baseline speak for itself.
      //
      // For non-Arabic families we emit a varied baseline (length, slope,
      // height shift) plus per-glyph optional entry / exit hooks so the
      // overlay isn't identical across the alphabet.
      if (family === 'arabic') {
        if (rnd() < 0.5) {
          return [{ type: 'curve', x1: 0, y1: 80, x2: 22 + Math.floor(rnd() * 6), y2: 64, cx: 6, cy: 72, weight: 'thin' }, ...strokes];
        }
        return strokes;
      }
      const yBase = 76 + Math.floor(rnd() * 5); // 76..80
      const tilt  = Math.floor(rnd() * 5) - 2;  // -2..+2
      const baseLine: ConlangStroke = { type: 'line', x1: 0, y1: yBase, x2: 100, y2: yBase + tilt, weight: 'medium' };
      const out: ConlangStroke[] = [baseLine];
      if (rnd() < 0.7) {
        out.push({ type: 'curve', x1: 0, y1: yBase, x2: 14 + Math.floor(rnd() * 8), y2: 60 + Math.floor(rnd() * 6), cx: 6, cy: 68 + Math.floor(rnd() * 6), weight: 'thin' });
      }
      // Strip any near-baseline horizontal already in the body (e.g. an
      // arabicChar flatBase at y~86 in a mixed alphabet) so we don't draw
      // two parallel baselines stacked on top of each other.
      const bodyNoBase = stripHorizontalLinesNear(strokes, yBase - 6, 92);
      out.push(...bodyNoBase);
      if (rnd() < 0.7) {
        out.push({ type: 'curve', x1: 78 + Math.floor(rnd() * 8), y1: 58 + Math.floor(rnd() * 6), x2: 100, y2: yBase, cx: 94, cy: 66 + Math.floor(rnd() * 6), weight: 'thin' });
      }
      return out;
    }
    case 'hieroglyphic': {
      // Egyptian-style oval cartouche + interior accent. Always frames the
      // body (unlike pictographic which sometimes uses no frame).
      // Per-glyph: cartouche radius and aspect varies, plus 1-3 interior
      // accents at varying positions, so a row of glyphs reads as a real
      // wall of varied hieroglyphs and not 40 copies of the same oval.
      const accentShape: 'star4' | 'cross' | 'tick' =
        rnd() < 0.34 ? 'star4' : (rnd() < 0.5 ? 'cross' : 'tick');
      const r = 38 + Math.floor(rnd() * 10); // 38..47
      const cx = 50 + Math.floor(rnd() * 5) - 2;
      const cy = 50 + Math.floor(rnd() * 5) - 2;
      const out: ConlangStroke[] = [
        { type: 'arc',  cx, cy, r, startAngle: -90, endAngle: 90,  weight: 'thick' },
        { type: 'arc',  cx, cy, r, startAngle: 90,  endAngle: 270, weight: 'thick' },
        { type: 'line', x1: cx - r - 4,  y1: cy, x2: cx - r - 1,  y2: cy, weight: 'thick' },
        { type: 'line', x1: cx + r + 1,  y1: cy, x2: cx + r + 4,  y2: cy, weight: 'thick' },
        ...strokes,
      ];
      const accentCount = 1 + Math.floor(rnd() * 3); // 1..3
      for (let i = 0; i < accentCount; i++) {
        out.push({
          type: 'mark', shape: accentShape,
          cx: 30 + Math.floor(rnd() * 40),
          cy: 10 + Math.floor(rnd() * 14),
          r: 2 + Math.floor(rnd() * 2),
        });
      }
      return out;
    }
    case 'syllabic': {
      // Cherokee/Vai/Cree under-bar, sometimes with a top diacritic.
      // Per-glyph: under-bar length, position, slope vary; top mark
      // shape rotates between tick / dot / crescent so the syllabary
      // doesn't read as 40 carbon-copies of the same under-bar.
      const barX1 = 12 + Math.floor(rnd() * 12); // 12..23
      const barX2 = 76 + Math.floor(rnd() * 12); // 76..87
      const barY  = 88 + Math.floor(rnd() * 5);  // 88..92
      const out: ConlangStroke[] = [
        ...strokes,
        { type: 'line', x1: barX1, y1: barY, x2: barX2, y2: barY + (Math.floor(rnd() * 5) - 2), weight: 'medium' },
      ];
      if (rnd() < 0.6) {
        const topShape: 'tick' | 'dot' | 'crescent' =
          rnd() < 0.34 ? 'tick' : (rnd() < 0.5 ? 'dot' : 'crescent');
        out.push({
          type: 'mark', shape: topShape,
          cx: 30 + Math.floor(rnd() * 40),
          cy: 4 + Math.floor(rnd() * 6),
          r: 2,
        });
      }
      return out;
    }
    case 'alphabetic': {
      // Real Slavic / Latin / Greek diacritics sit ABOVE (or, rarely, just
      // below) the letter as a small isolated mark. They do NOT draw a
      // line through the body. The previous version emitted full baseline
      // bars and through-body slashes that visually merged with whatever
      // strokes the char generator had already drawn, producing cluttered
      // glyphs that looked like a tangle of random lines.
      //
      // New approach: ~45% of glyphs get NO ornament at all so the body
      // can read cleanly. The rest get ONE small mark, always above the
      // glyph (cy <= 14), well clear of body strokes (which live in
      // y = 20..88).
      const ornament = Math.floor(rnd() * 100);
      if (ornament < 45) return strokes; // no diacritic — let the body speak
      const out: ConlangStroke[] = [...strokes];
      const pattern = Math.floor(rnd() * 6);
      switch (pattern) {
        case 0: { // single dot above (Polish ż / Czech ė)
          out.push({ type: 'dot', cx: 50, cy: 8, r: 3 });
          break;
        }
        case 1: { // double-acute / kreska pair above (Hungarian ő)
          out.push({ type: 'line', x1: 42, y1: 4, x2: 47, y2: 12, weight: 'medium' });
          out.push({ type: 'line', x1: 53, y1: 4, x2: 58, y2: 12, weight: 'medium' });
          break;
        }
        case 2: { // hook above (replaces Czech ů ring)
          // The previous ring (closed loop) above a body stem read as the
          // unwanted curly-P / treble clef shape, so we use a small open
          // upward hook (an ogonek-like flick) instead.
          out.push({ type: 'curve', x1: 46, y1: 12, x2: 54, y2: 12, cx: 50, cy: 4, weight: 'medium' });
          break;
        }
        case 3: { // breve above (Slovak / Belarusian й)
          out.push({ type: 'arc', cx: 50, cy: 8, r: 8, startAngle: -160, endAngle: -20, weight: 'medium' });
          break;
        }
        case 4: { // single acute (Polish ć / Spanish á)
          out.push({ type: 'line', x1: 46, y1: 12, x2: 54, y2: 4, weight: 'medium' });
          break;
        }
        case 5: { // diaeresis: two dots above (German ä / Russian ё)
          out.push({ type: 'dot', cx: 42, cy: 8, r: 2 });
          out.push({ type: 'dot', cx: 58, cy: 8, r: 2 });
          break;
        }
      }
      return out;
    }
    case 'cuneiform': {
      // Sumerian / Akkadian cuneiform: a cluster of 4-7 wedge marks
      // arranged in a small pyramid / row / column pattern. Real cuneiform
      // letters are pure compositions of wedges pressed into clay - no
      // curves, no continuous lines. We discard the body strokes entirely
      // and emit only wedges, varying the cluster shape per glyph.
      const out: ConlangStroke[] = [];
      const cluster = Math.floor(rnd() * 4); // 4 patterns
      const wedgeCount = 4 + Math.floor(rnd() * 4); // 4..7 wedges
      const wedgePositions: Array<[number, number, number]> = [];
      if (cluster === 0) {
        // Pyramid: 3 across the top, 2 in the middle, 1 at bottom
        const rows = [[20, 50, 80], [30, 70], [50]];
        for (const [ri, row] of rows.entries()) {
          for (const x of row) wedgePositions.push([x, 22 + ri * 24, 7]);
        }
      } else if (cluster === 1) {
        // Horizontal row: 4-5 wedges across the middle
        const n = 4 + Math.floor(rnd() * 2);
        for (let i = 0; i < n; i++) wedgePositions.push([18 + (64 * i) / (n - 1), 50, 8]);
      } else if (cluster === 2) {
        // Vertical column: 3-4 wedges + 1-2 angled
        const n = 3 + Math.floor(rnd() * 2);
        for (let i = 0; i < n; i++) wedgePositions.push([35, 22 + (56 * i) / (n - 1), 9]);
        wedgePositions.push([72, 30, 7]);
        if (rnd() < 0.5) wedgePositions.push([72, 70, 7]);
      } else {
        // Asymmetric cluster: random scatter of 5-6 wedges
        for (let i = 0; i < wedgeCount; i++) {
          wedgePositions.push([22 + Math.floor(rnd() * 56), 22 + Math.floor(rnd() * 56), 6 + Math.floor(rnd() * 4)]);
        }
      }
      for (const [cx, cy, r] of wedgePositions) {
        // Each "wedge" = 3 short lines forming an arrowhead pointing right
        const tipX = cx + r;
        out.push({ type: 'line', x1: cx - r, y1: cy - r * 0.7, x2: tipX, y2: cy, weight: 'thick' });
        out.push({ type: 'line', x1: cx - r, y1: cy + r * 0.7, x2: tipX, y2: cy, weight: 'thick' });
        out.push({ type: 'line', x1: cx - r, y1: cy - r * 0.7, x2: cx - r, y2: cy + r * 0.7, weight: 'medium' });
      }
      return out;
    }
    case 'kana': {
      // Japanese hiragana: 2-4 flowing brush curves with a characteristic
      // soft start, swelling middle, and tapered exit. We KEEP the body
      // strokes (so the family generator's structure is preserved) and
      // add 1-3 flowing tail curls + an optional separator dot. Distinct
      // from logographic by the brush-flow tails and from syllabic by
      // never adding an under-bar.
      const out: ConlangStroke[] = [...strokes];
      const tailCount = 1 + Math.floor(rnd() * 3); // 1..3 brush tails
      for (let i = 0; i < tailCount; i++) {
        const startX = 20 + Math.floor(rnd() * 60);
        const startY = 20 + Math.floor(rnd() * 30);
        const endX   = startX + 10 + Math.floor(rnd() * 30);
        const endY   = startY + 30 + Math.floor(rnd() * 20);
        const ctrlX  = startX + 20 + Math.floor(rnd() * 10);
        const ctrlY  = startY - 8 + Math.floor(rnd() * 16);
        out.push({
          type: 'curve',
          x1: startX, y1: startY,
          x2: endX,   y2: endY,
          cx: ctrlX,  cy: ctrlY,
          weight: i === 0 ? 'thick' : 'medium',
        });
      }
      // Optional small dakuten/handakuten dot top-right (~25%)
      if (rnd() < 0.25) {
        out.push({ type: 'mark', shape: 'dot', cx: 88 + Math.floor(rnd() * 6), cy: 14 + Math.floor(rnd() * 6), r: 1.8 });
      }
      return out;
    }
    case 'hangul': {
      // Korean hangul: a tight square block formed by 2-3 consonant+vowel
      // jamo arranged in one of the canonical layouts (left+right,
      // top+bottom, top+bottom+bottom). The body strokes are kept SMALL
      // and tucked inside the block. The defining feature is the
      // segmented internal divider that separates jamo regions.
      const out: ConlangStroke[] = [];
      const layout = Math.floor(rnd() * 3);
      // Outer block boundary (light, not a full frame): top + bottom edges
      // hint at the block without enclosing it like a featural box.
      out.push({ type: 'line', x1: 12, y1: 14, x2: 88, y2: 14, weight: 'medium' });
      out.push({ type: 'line', x1: 12, y1: 86, x2: 88, y2: 86, weight: 'medium' });
      if (layout === 0) {
        // Left+right (CV): vertical divider at center, body strokes centered
        out.push({ type: 'line', x1: 50, y1: 18, x2: 50, y2: 82, weight: 'thin' });
        // Add a small left jamo stroke (consonant) + right jamo stroke (vowel)
        out.push({ type: 'line', x1: 22, y1: 50, x2: 42, y2: 50, weight: 'thick' });
        out.push({ type: 'line', x1: 70, y1: 26, x2: 70, y2: 74, weight: 'thick' });
      } else if (layout === 1) {
        // Top+bottom (CV stacked): horizontal divider, jamo above and below
        out.push({ type: 'line', x1: 18, y1: 50, x2: 82, y2: 50, weight: 'thin' });
        out.push({ type: 'line', x1: 26, y1: 32, x2: 74, y2: 32, weight: 'thick' });
        out.push({ type: 'line', x1: 50, y1: 58, x2: 50, y2: 78, weight: 'thick' });
      } else {
        // Top+bottom+bottom (CVC): two horizontal dividers, three jamo
        out.push({ type: 'line', x1: 18, y1: 40, x2: 82, y2: 40, weight: 'thin' });
        out.push({ type: 'line', x1: 18, y1: 66, x2: 82, y2: 66, weight: 'thin' });
        out.push({ type: 'line', x1: 26, y1: 26, x2: 74, y2: 26, weight: 'thick' });
        out.push({ type: 'line', x1: 50, y1: 46, x2: 50, y2: 60, weight: 'thick' });
        out.push({ type: 'line', x1: 30, y1: 76, x2: 70, y2: 76, weight: 'thick' });
      }
      // Tuck the body strokes (scaled small) inside the block as a subtle
      // accent so each glyph still varies even when the block layout repeats.
      for (const s of strokes.slice(0, 2)) {
        out.push(s);
      }
      return out;
    }
    case 'mayan-block': {
      // Mayan glyph block: a rounded square cartouche with 1-3 internal
      // "eye" dots and an optional small accent at one corner. Real Mayan
      // glyphs are dense rounded blocks crammed with small interior shapes.
      const out: ConlangStroke[] = [...strokes];
      // Rounded block frame (4 sides + 4 corner arcs)
      out.push({ type: 'line', x1: 16, y1: 8, x2: 84, y2: 8, weight: 'thick' });
      out.push({ type: 'line', x1: 16, y1: 92, x2: 84, y2: 92, weight: 'thick' });
      out.push({ type: 'line', x1: 8, y1: 16, x2: 8, y2: 84, weight: 'thick' });
      out.push({ type: 'line', x1: 92, y1: 16, x2: 92, y2: 84, weight: 'thick' });
      out.push({ type: 'arc', cx: 16, cy: 16, r: 8, startAngle: 180, endAngle: 270, weight: 'thick' });
      out.push({ type: 'arc', cx: 84, cy: 16, r: 8, startAngle: 270, endAngle: 360, weight: 'thick' });
      out.push({ type: 'arc', cx: 84, cy: 84, r: 8, startAngle: 0,   endAngle: 90,  weight: 'thick' });
      out.push({ type: 'arc', cx: 16, cy: 84, r: 8, startAngle: 90,  endAngle: 180, weight: 'thick' });
      // Interior eye dots (1-3) at varying positions
      const eyeCount = 1 + Math.floor(rnd() * 3);
      for (let i = 0; i < eyeCount; i++) {
        out.push({
          type: 'mark', shape: 'ring',
          cx: 26 + Math.floor(rnd() * 48),
          cy: 26 + Math.floor(rnd() * 48),
          r: 3 + Math.floor(rnd() * 2),
        });
      }
      // Occasional small triangle accent at a corner
      if (rnd() < 0.4) {
        const cx = rnd() < 0.5 ? 22 : 78;
        const cy = rnd() < 0.5 ? 22 : 78;
        out.push({ type: 'mark', shape: 'wedge', cx, cy, r: 3 });
      }
      return out;
    }
    case 'square-hebrew': {
      // Hebrew square script: a strong horizontal top "roof" stroke, a
      // squared body, and 1-2 small nikud (vowel point) dots BELOW the
      // letter. Distinct from generic abjad by the horizontal roof and
      // square footprint.
      const out: ConlangStroke[] = [];
      // Bold horizontal roof at the top (the hallmark of Hebrew letters
      // like ה / ר / ת / ב — every letter has this top edge).
      out.push({ type: 'line', x1: 14, y1: 18, x2: 86, y2: 18, weight: 'thick' });
      // Optional small left or right "tag" / serif descending from the roof
      const tagSide = Math.floor(rnd() * 3); // 0 left, 1 right, 2 none
      if (tagSide === 0) {
        out.push({ type: 'line', x1: 14, y1: 18, x2: 14, y2: 28, weight: 'medium' });
      } else if (tagSide === 1) {
        out.push({ type: 'line', x1: 86, y1: 18, x2: 86, y2: 28, weight: 'medium' });
      }
      // Body strokes from the family generator, shifted DOWN slightly so
      // they hang from the roof
      out.push(...strokes);
      // Nikud (vowel point) dots underneath the letter
      const nikudCount = Math.floor(rnd() * 3); // 0..2 dots
      const nikudY = 92;
      if (nikudCount === 1) {
        out.push({ type: 'mark', shape: 'dot', cx: 50, cy: nikudY, r: 1.8 });
      } else if (nikudCount === 2) {
        out.push({ type: 'mark', shape: 'dot', cx: 38, cy: nikudY, r: 1.6 });
        out.push({ type: 'mark', shape: 'dot', cx: 62, cy: nikudY, r: 1.6 });
      }
      // Optional final-form descending tail (ך / ם / ן / ף / ץ-style) ~20%
      if (rnd() < 0.20) {
        out.push({ type: 'line', x1: 78, y1: 70, x2: 78, y2: 96, weight: 'thick' });
      }
      return out;
    }
    case 'logographic':
    default:
      // The body IS the meaning. No structural frame.
      return strokes;
  }
}

// Trim per-glyph stroke count according to the script style. Logographic
// glyphs carry concept-level meaning and stay full. Syllabic glyphs encode a
// single syllable and carry roughly 60% of the strokes. Alphabetic glyphs
// encode a single phoneme and carry only ~35% — the simplest of the three.
// We always keep at least one structural stroke so a symbol never collapses
// to nothing. Strokes are kept from the start (which is where each char
// generator places its primary structural strokes); ornaments at the end are
// the first to be dropped.
function applyScriptComplexity(strokes: ConlangStroke[], scriptStyle: string): ConlangStroke[] {
  if (!strokes || strokes.length === 0) return strokes;
  let keepFraction: number;
  let minKeep: number;
  switch (scriptStyle) {
    // Concept-per-symbol scripts keep every stroke (most complex).
    case 'logographic':
    case 'pictographic':
    case 'hieroglyphic':
    case 'featural':     return strokes;
    // Syllable / cluster scripts: dense but trimmed.
    case 'abugida':      keepFraction = 0.80; minKeep = 2; break;
    case 'devanagari':   keepFraction = 0.85; minKeep = 2; break;
    case 'syllabic':     keepFraction = 0.60; minKeep = 2; break;
    case 'cursive':      keepFraction = 0.75; minKeep = 2; break;
    // Phoneme scripts: terser, but never trimmed so far that the body
    // collapses to a single line (which used to render as the
    // "F::-" placeholder shape — vertical stem + 2 dots + baseline).
    case 'abjad':        keepFraction = 0.55; minKeep = 3; break;
    case 'runic':        keepFraction = 0.70; minKeep = 3; break;
    case 'alphabetic':   keepFraction = 0.55; minKeep = 3; break;
    default:             return strokes;
  }
  const keep = Math.max(minKeep, Math.min(strokes.length, Math.ceil(strokes.length * keepFraction)));
  return strokes.slice(0, keep);
}

// ── Grok client for structured generation ──────────────────────────────────

function getStudioClient(): OpenAI {
  return new OpenAI({
    baseURL: 'https://api.x.ai/v1',
    apiKey: process.env.XAI_API_KEY,
  });
}

async function askGrokJSON<T>(prompt: string, maxTokens = 4000): Promise<T> {
  const client = getStudioClient();
  const response = await client.chat.completions.create({
    model: 'grok-4-1-fast',
    messages: [
      {
        role: 'system',
        content: 'You are a linguistic expert and conlang designer. Respond ONLY with valid JSON — no prose, no markdown fences, no explanation. Output exactly the JSON structure requested.',
      },
      { role: 'user', content: prompt },
    ],
    max_completion_tokens: maxTokens,
    temperature: 0.8,
  });
  const raw = response.choices[0]?.message?.content?.trim() ?? '[]';
  // Strip markdown fences if present
  const cleaned = raw.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim();
  return JSON.parse(cleaned) as T;
}

// ── Symbol semantic generation ─────────────────────────────────────────────
//
// Deterministic generation: builds 40 unique exotic phonemes from a curated
// phoneme bank, biased by inspiration family. Replaces unreliable LLM calls
// that frequently returned truncated JSON for batches of 40 symbols.
//

// Each phoneme: [romanization, ttsText (Web-Speech friendly), phoneme (IPA-ish)]
type PhonEntry = [string, string, string];

// Style-family-specific phoneme inventories. Each inventory has 60+ entries
// so that 40 picks can be unique with room to spare.
const PHONEMES_CJK: PhonEntry[] = [
  ['kha','khah','/kʰa/'], ['khi','khee','/kʰi/'], ['khu','khoo','/kʰu/'], ['kho','kho','/kʰo/'],
  ['pha','pah','/pʰa/'], ['phi','pee','/pʰi/'], ['phu','poo','/pʰu/'], ['pho','poh','/pʰo/'],
  ['tha','tah','/tʰa/'], ['thi','tee','/tʰi/'], ['thu','too','/tʰu/'], ['tho','toh','/tʰo/'],
  ['cha','chah','/tʃa/'], ['chi','chee','/tʃi/'], ['chu','choo','/tʃu/'], ['cho','choh','/tʃo/'],
  ['kya','kyah','/kja/'], ['kyu','kyoo','/kju/'], ['kyo','kyoh','/kjo/'],
  ['gya','gyah','/gja/'], ['gyu','gyoo','/gju/'], ['gyo','gyoh','/gjo/'],
  ['nya','nyah','/ɲa/'], ['nyu','nyoo','/ɲu/'], ['nyo','nyoh','/ɲo/'],
  ['mya','myah','/mja/'], ['myu','myoo','/mju/'], ['myo','myoh','/mjo/'],
  ['rya','ryah','/rja/'], ['ryu','ryoo','/rju/'], ['ryo','ryoh','/rjo/'],
  ['shi','shee','/ʃi/'], ['sha','shah','/ʃa/'], ['shu','shoo','/ʃu/'], ['sho','shoh','/ʃo/'],
  ['zhi','zhee','/ʒi/'], ['zha','zhah','/ʒa/'], ['zhu','zhoo','/ʒu/'],
  ['tsa','tsah','/tsa/'], ['tsu','tsoo','/tsu/'], ['tsi','tsee','/tsi/'],
  ['ngwi','ngwee','/ŋwi/'], ['ngwa','ngwah','/ŋwa/'], ['ngo','ngoh','/ŋo/'],
  ['fwa','fwah','/fwa/'], ['fwi','fwee','/fwi/'],
  ['hwa','hwah','/hwa/'], ['hwi','hwee','/hwi/'], ['hwu','hwoo','/hwu/'],
  ['lyo','lyoh','/lja/'], ['lya','lyah','/lja/'], ['lyu','lyoo','/lju/'],
  ['vri','vree','/vri/'], ['vra','vrah','/vra/'],
  ['xia','syah','/ɕja/'], ['xie','syeh','/ɕje/'], ['xun','syun','/ɕyn/'],
  ['zoa','zoh-ah','/zoa/'], ['kwo','kwoh','/kwo/'], ['gwa','gwah','/gwa/'],
];
const PHONEMES_INDIC: PhonEntry[] = [
  ['bha','bhah','/bʱa/'], ['bhi','bhee','/bʱi/'], ['bhu','bhoo','/bʱu/'], ['bho','bhoh','/bʱo/'],
  ['dha','dhah','/dʱa/'], ['dhi','dhee','/dʱi/'], ['dhu','dhoo','/dʱu/'], ['dho','dhoh','/dʱo/'],
  ['gha','ghah','/gʱa/'], ['ghi','ghee','/gʱi/'], ['ghu','ghoo','/gʱu/'],
  ['jha','jhah','/dʒʱa/'], ['jhi','jhee','/dʒʱi/'], ['jhu','jhoo','/dʒʱu/'],
  ['tra','trah','/ʈa/'], ['tri','tree','/ʈi/'], ['tru','troo','/ʈu/'],
  ['dra','drah','/ɖa/'], ['dri','dree','/ɖi/'], ['dru','droo','/ɖu/'],
  ['nra','nrah','/ɳa/'], ['nri','nree','/ɳi/'],
  ['shra','shrah','/ʂa/'], ['shri','shree','/ʂi/'],
  ['mri','mree','/mri/'], ['mra','mrah','/mra/'], ['mru','mroo','/mru/'],
  ['kri','kree','/kri/'], ['kra','krah','/kra/'], ['kru','kroo','/kru/'],
  ['pra','prah','/pra/'], ['pri','pree','/pri/'], ['pru','proo','/pru/'],
  ['vra','vrah','/vra/'], ['vri','vree','/vri/'], ['vru','vroo','/vru/'],
  ['hra','hrah','/hra/'], ['hri','hree','/hri/'], ['hru','hroo','/hru/'],
  ['lra','lrah','/lra/'], ['lri','lree','/lri/'],
  ['sva','svah','/sva/'], ['svi','svee','/svi/'], ['svu','svoo','/svu/'],
  ['kshe','kshay','/kʂe/'], ['ksha','kshah','/kʂa/'],
  ['jña','nyah','/ɲa/'], ['ñja','nyjah','/ɲja/'],
  ['rta','rtah','/rta/'], ['rti','rtee','/rti/'],
  ['nga','ngah','/ŋa/'], ['ngi','ngee','/ŋi/'], ['ngu','ngoo','/ŋu/'],
];
const PHONEMES_ARABIC: PhonEntry[] = [
  ['qha','kah','/qa/'], ['qhi','kee','/qi/'], ['qhu','koo','/qu/'], ['qho','koh','/qo/'],
  ['ghra','grah','/ʁa/'], ['ghri','gree','/ʁi/'], ['ghru','groo','/ʁu/'],
  ['khra','khrah','/χa/'], ['khri','khree','/χi/'], ['khru','khroo','/χu/'],
  ['hra','hhah','/ħa/'], ['hri','hhee','/ħi/'], ['hru','hhoo','/ħu/'],
  ['arh','ar-h','/aʕ/'], ['urh','ur-h','/uʕ/'], ['irh','ir-h','/iʕ/'],
  ['sha','shah','/ʃa/'], ['shi','shee','/ʃi/'], ['shu','shoo','/ʃu/'],
  ['dha','dhah','/ðˤa/'], ['dhi','dhee','/ðˤi/'],
  ['tha','thah','/θa/'], ['thi','thee','/θi/'], ['thu','thoo','/θu/'],
  ['saa','sah','/sˤa/'], ['sii','see','/sˤi/'], ['suu','soo','/sˤu/'],
  ['waa','wah','/waː/'], ['wii','wee','/wiː/'], ['wuu','woo','/wuː/'],
  ['yaa','yah','/jaː/'], ['yii','yee','/jiː/'], ['yuu','yoo','/juː/'],
  ['zha','zhah','/ʒa/'], ['zhi','zhee','/ʒi/'],
  ['fra','frah','/fra/'], ['fri','free','/fri/'], ['fru','froo','/fru/'],
  ['mra','mrah','/mra/'], ['mri','mree','/mri/'],
  ['nra','nrah','/nra/'], ['nri','nree','/nri/'],
  ['lha','lhah','/ɫa/'], ['lhi','lhee','/ɫi/'],
  ['rba','r-bah','/rba/'], ['rfi','r-fee','/rfi/'],
  ['kha','khah','/χa/'], ['khi','khee','/χi/'], ['khu','khoo','/χu/'],
  ['hwa','hwah','/ħwa/'], ['hwi','hwee','/ħwi/'],
  ['ayn','ayn','/ʕn/'], ['ghn','ghen','/ʁn/'], ['qra','krah','/qra/'], ['qru','kroo','/qru/'],
  ['shma','shmah','/ʃma/'], ['shmi','shmee','/ʃmi/'], ['kfa','kfah','/kfa/'], ['kfi','kfee','/kfi/'],
  ['mwa','mwah','/mwa/'], ['mwi','mwee','/mwi/'], ['nwa','nwah','/nwa/'], ['nwi','nwee','/nwi/'],
];
const PHONEMES_SLAVIC: PhonEntry[] = [
  ['zhe','zhay','/ʒe/'], ['zhi','zhee','/ʒi/'], ['zha','zhah','/ʒa/'], ['zho','zhoh','/ʒo/'],
  ['cha','chah','/tʃa/'], ['che','chay','/tʃe/'], ['chi','chee','/tʃi/'], ['chu','choo','/tʃu/'],
  ['shra','shrah','/ʃra/'], ['shri','shree','/ʃri/'], ['shru','shroo','/ʃru/'],
  ['skri','skree','/skri/'], ['skra','skrah','/skra/'], ['skru','skroo','/skru/'],
  ['vra','vrah','/vra/'], ['vri','vree','/vri/'], ['vru','vroo','/vru/'],
  ['mra','mrah','/mra/'], ['mri','mree','/mri/'], ['mro','mroh','/mro/'],
  ['nya','nyah','/ɲa/'], ['nye','nyay','/ɲe/'], ['nyo','nyoh','/ɲo/'],
  ['lya','lyah','/lja/'], ['lye','lyay','/lje/'], ['lyo','lyoh','/ljo/'],
  ['tya','tyah','/tja/'], ['tye','tyay','/tje/'], ['tyo','tyoh','/tjo/'],
  ['dya','dyah','/dja/'], ['dye','dyay','/dje/'], ['dyo','dyoh','/djo/'],
  ['kha','khah','/xa/'], ['khe','khay','/xe/'], ['khi','khee','/xi/'], ['khu','khoo','/xu/'],
  ['psya','psyah','/psja/'], ['psye','psyay','/psje/'],
  ['tsra','tsrah','/tsra/'], ['tsri','tsree','/tsri/'],
  ['kvi','kvee','/kvi/'], ['kva','kvah','/kva/'],
  ['stra','strah','/stra/'], ['stri','stree','/stri/'], ['stru','stroo','/stru/'],
  ['ovi','oh-vee','/ovi/'], ['avi','ah-vee','/avi/'],
  ['rzhe','r-zhay','/r̩ʒe/'], ['rzhi','r-zhee','/r̩ʒi/'],
];
const PHONEMES_DEFAULT: PhonEntry[] = [
  ...PHONEMES_CJK.slice(0, 16),
  ...PHONEMES_INDIC.slice(0, 16),
  ...PHONEMES_ARABIC.slice(0, 16),
  ...PHONEMES_SLAVIC.slice(0, 16),
];

// Curated meaning bank organized by category — evocative & poetic
const MEANINGS: Record<string, string[]> = {
  nature:  ['water','fire','stone','tree','wind','river','mountain','rain','snow','star','moon','sun','cloud','earth','flower','leaf','root','seed','wave','mist','sky','lightning','thunder','dawn','dusk'],
  action:  ['walk','run','sit','stand','speak','listen','watch','give','take','build','break','open','close','reach','hold','release','sing','dance','sleep','wake','hunt','gather','cross','climb','flow'],
  concept: ['truth','beauty','order','chaos','memory','dream','mind','spirit','time','space','silence','sound','presence','absence','knowledge','wisdom','question','answer','self','other','being','meaning','pattern','origin','center'],
  emotion: ['joy','sorrow','love','anger','fear','peace','wonder','longing','calm','hope','grief','awe','tenderness','courage','envy','gratitude','pride','shame','curiosity','warmth','loneliness','contentment','passion','serenity','melancholy'],
  quantity:['one','two','three','many','few','all','none','half','whole','some','more','less','enough','empty','full','first','last','every','each','double','triple','single','single','plenty','scarce'],
  grammar: ['and','or','but','if','then','because','of','to','from','with','at','in','on','very','not','yes','perhaps','already','still','again','here','there','now','soon','past'],
  time:    ['day','night','morning','evening','year','month','hour','moment','always','never','before','after','until','since','while','during','today','tomorrow','yesterday','dawn','dusk','season','beginning','ending','cycle'],
  space:   ['inside','outside','above','below','between','near','far','here','there','everywhere','nowhere','left','right','front','back','center','edge','corner','open','closed','wide','narrow','deep','shallow','vast'],
};
const CATEGORIES = ['nature','action','concept','emotion','quantity','grammar','time','space'] as const;

function pickPhonemeBank(inspirations: string[], minTarget = 80): PhonEntry[] {
  const insps = inspirations.map(i => i.toLowerCase());
  const has = (arr: string[]) => arr.some(k => insps.some(i => i.includes(k)));

  // ── Step 1: collect per-language banks for each picked inspiration that
  //   has one. These encode each language's distinctive sound (Japanese CV
  //   only, Hawaiian 13-phoneme inventory, Russian palatalization, etc.) so
  //   single-language picks actually feel like that language and multi-picks
  //   blend recognizable flavors instead of collapsing to a generic family soup.
  // Track which inspirations were satisfied by a per-language bank so we
  // only fall back to a family bank for inspirations that have no specific
  // bank of their own (otherwise picking e.g. Lao would still drag in the
  // entire generic CJK family pool and dilute its Lao flavor).
  const langBanks: PhonEntry[][] = [];
  const inspWithoutLangBank: string[] = [];
  for (const insp of inspirations) {
    const bank = getLangBank(insp);
    if (bank && bank.length > 0) {
      langBanks.push(bank);
    } else {
      inspWithoutLangBank.push(insp.toLowerCase());
    }
  }

  // ── Step 2: only collect family-level banks for inspirations that did
  //   NOT find a specific per-language bank. This way picking Lao yields
  //   Lao+self-composed phonemes, while picking Burmese (no per-lang bank)
  //   still gets the full CJK family pool as the generic fallback.
  const familyBanks: PhonEntry[][] = [];
  // Exact-match check — guards against substring leaks like 'yi' matching
  // 'yiddish'. Every entry in the lists below is a fully-qualified inspiration
  // key as it appears (lowercased) in the user's selection.
  const hasUnspec = (arr: string[]) =>
    arr.some(k => inspWithoutLangBank.includes(k));
  if (hasUnspec(['chinese','mandarin','cantonese','japanese','korean','vietnamese',
                 'thai','lao','burmese','khmer','tibetan','mongolian',
                 'nüshu','nushu','tangut','manchu','yi',
                 'mayan','egyptian hieroglyphs','cuneiform','linear b','sumerian',
                 'javanese','balinese','baybayin'])) familyBanks.push(PHONEMES_CJK);
  if (hasUnspec(['sanskrit','hindi','tamil','bengali','urdu','punjabi','telugu',
                 'malayalam','marathi','sinhala','nepali','gujarati',
                 'kannada','odia','assamese','brahmi','kharosthi'])) familyBanks.push(PHONEMES_INDIC);
  // Note on the African/Semitic split: ge'ez, tifinagh, vai, bamum and mende
  // classify into the AFRICAN visual family (round-bodied, geometric glyphs)
  // but their phoneme inventory is closest to the SEMITIC bank — Ge'ez is
  // literally Semitic, and the West African scripts share many emphatic and
  // pharyngeal consonants with it. Routing them to PHONEMES_ARABIC here is
  // intentional and gives them an authentic phonological feel without
  // requiring a separate (and currently absent) PHONEMES_AFRICAN bank.
  if (hasUnspec(['arabic','persian','hebrew','farsi','aramaic','pashto','kurdish',
                 'amharic','akkadian','phoenician','coptic',
                 'sindhi','uyghur','yiddish','syriac',"n'ko",'adlam',
                 "ge'ez",'geez','tifinagh','vai','bamum','mende'])) familyBanks.push(PHONEMES_ARABIC);
  if (hasUnspec(['russian','greek','polish','czech','ukrainian','serbian','bulgarian',
                 'macedonian','belarusian','slovak','slovenian','croatian',
                 'armenian','georgian','glagolitic'])) familyBanks.push(PHONEMES_SLAVIC);
  // `has` is still used elsewhere — silence the unused-variable warning.
  void has;

  // ── Step 3: build the final inventory. Per-language banks come first
  //   (interleaved so every picked language gets representation in the
  //   first batch of symbols), then family banks fill out the long tail.
  // Dedupe by (romanization|tts|ipa) so two languages can share a spelling
  // when their pronunciation differs — keeps blend fairness intact.
  const seen = new Set<string>();
  const key = (p: PhonEntry) => `${p[0]}|${p[1]}|${p[2]}`;
  const out: PhonEntry[] = [];

  if (langBanks.length > 0) {
    const maxLen = Math.max(...langBanks.map(b => b.length));
    for (let i = 0; i < maxLen; i++) {
      for (const bank of langBanks) {
        if (i < bank.length) {
          const p = bank[i];
          const k = key(p);
          if (!seen.has(k)) { seen.add(k); out.push(p); }
        }
      }
    }
  }
  for (const b of familyBanks) for (const p of b) {
    const k = key(p);
    if (!seen.has(k)) { seen.add(k); out.push(p); }
  }

  // ── Step 4: if we matched per-language banks but the inventory is still
  //   short of the typical 40-symbol target (e.g. Hawaiian has only 13
  //   phonemes, Welsh ~25), pad with 2-syllable compounds composed FROM
  //   THE MATCHED LANGUAGE BANKS THEMSELVES. This keeps the flavor
  //   consistent — Hawaiian gets "kahe", "monu", "lipo" instead of leaking
  //   generic CJK defaults like "qha" or "ghra" into a Polynesian conlang.
  // Symbol count is usually 40, but Asian-only alphabets request thousands.
  // We pad up to `minTarget` (caller-supplied, defaults to 80) so the bank
  // never runs short of unique romanizations for the requested glyph count.
  const TARGET = Math.max(80, minTarget);
  // Source pool for compounds: prefer the matched language banks so the
  // padding stays in-flavor; if no per-language bank matched, fall back to
  // whatever family banks were collected so we still have material to mix.
  const compoundSource = langBanks.length > 0
    ? langBanks.flat()
    : familyBanks.flat();
  if (compoundSource.length > 0 && out.length < TARGET) {
    // Two-syllable compounds first (a+b). For very large targets these
    // alone give compoundSource.length^2 candidates which already covers
    // the 4,096 Asian target with even modest banks (e.g. 70^2 = 4900).
    const flat = compoundSource;
    const cap2 = flat.length * flat.length;
    let i = 0;
    while (out.length < TARGET && i < cap2) {
      const a = flat[i % flat.length];
      const b = flat[Math.floor(i / flat.length) % flat.length];
      const rom = a[0] + b[0];
      const tts = `${a[1]}-${b[1]}`;
      // Crude IPA concat: strip the trailing/leading slash on join.
      const ipa = a[2].replace(/\/$/, '') + b[2].replace(/^\//, '');
      const composed: PhonEntry = [rom, tts, ipa];
      const k = key(composed);
      if (!seen.has(k)) { seen.add(k); out.push(composed); }
      i++;
    }
    // Three-syllable compounds (a+b+c) if we still need more. Gives
    // flat.length^3 additional candidates, plenty for any sane target.
    if (out.length < TARGET) {
      const cap3 = flat.length * flat.length * flat.length;
      let j = 0;
      while (out.length < TARGET && j < cap3) {
        const a = flat[j % flat.length];
        const b = flat[Math.floor(j / flat.length) % flat.length];
        const c = flat[Math.floor(j / (flat.length * flat.length)) % flat.length];
        const rom = a[0] + b[0] + c[0];
        const tts = `${a[1]}-${b[1]}-${c[1]}`;
        const ipa = a[2].replace(/\/$/, '') +
                    b[2].replace(/^\//, '').replace(/\/$/, '') +
                    c[2].replace(/^\//, '');
        const composed: PhonEntry = [rom, tts, ipa];
        const k = key(composed);
        if (!seen.has(k)) { seen.add(k); out.push(composed); }
        j++;
      }
    }
  }

  if (out.length === 0) return PHONEMES_DEFAULT;
  return out;
}

export function generateSymbolSemanticsDeterministic(
  inspirations: string[],
  _scriptStyle: string,
  count = 40,
  regenSeed = 0,
): Array<{ romanization: string; meaning: string; phoneme: string; ttsText: string; category: string }> {
  // Pad the bank to at least 2x the requested count so the deterministic
  // shuffle below has plenty of unique syllables to hand out even when the
  // user asks for thousands of glyphs (Asian-only mode targets ~4,096).
  const bank = pickPhonemeBank(inspirations, Math.max(80, count * 2));
  // `regenSeed` rotates phoneme picks AND meaning picks each time the user
  // hits "Regenerate alphabet", giving a completely different word/meaning
  // assignment without losing per-symbol uniqueness (handled below by the
  // index loop + per-category `usedSet`).
  const seed = hashString(
    'symbols:' + inspirations.slice().sort().join(',') + ':' + count + ':r' + regenSeed
  );
  const rnd = mulberry32(seed);

  // Shuffle phoneme bank deterministically (Fisher-Yates)
  const shuffled = bank.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const picked = shuffled.slice(0, count);

  // Distribute categories roughly evenly, walking through CATEGORIES
  const out: Array<{ romanization: string; meaning: string; phoneme: string; ttsText: string; category: string }> = [];
  const meaningPickedPerCat = new Map<string, Set<number>>();
  // Track real-word meanings already taken so two symbols don't both claim
  // "king" just because the bank yielded the syllable twice.
  const realMeaningsUsed = new Set<string>();
  const me = hasMiddleEasternInspiration(inspirations);
  for (let i = 0; i < count; i++) {
    const [rom, tts, ph] = picked[i] ?? PHONEMES_DEFAULT[i % PHONEMES_DEFAULT.length];
    const category = CATEGORIES[i % CATEGORIES.length];
    const pool = MEANINGS[category];
    if (!meaningPickedPerCat.has(category)) meaningPickedPerCat.set(category, new Set());
    const usedSet = meaningPickedPerCat.get(category)!;

    // For middle-eastern inspirations, prefer the REAL meaning of the picked
    // syllable so e.g. "raja" maps to "king" instead of "tenderness". When the
    // real meaning is already taken (the bank repeated the same real word) we
    // fall through to the random pool so every symbol still ends up with a
    // unique meaning slot.
    if (me) {
      const real = lookupMeaningByRoman(rom, inspirations);
      if (real && !realMeaningsUsed.has(real.english)) {
        realMeaningsUsed.add(real.english);
        out.push({ romanization: rom, meaning: real.english, phoneme: ph, ttsText: tts, category });
        continue;
      }
    }

    let mIdx = Math.floor(rnd() * pool.length);
    let tries = 0;
    while (usedSet.has(mIdx) && tries < pool.length) { mIdx = (mIdx + 1) % pool.length; tries++; }
    let meaning: string;
    if (usedSet.size >= pool.length) {
      // Pool fully exhausted (happens when count > 25 per category, i.e.
      // any Asian-only alphabet of 200+ symbols). Compose a unique
      // two-word meaning from the same category pool plus a cross-category
      // partner so we keep handing out fresh, readable English meanings
      // instead of repeating "meaning" forever. Using i as the seed keeps
      // it deterministic across regenerations with the same regenSeed.
      const partnerCat = CATEGORIES[(i * 13 + 5) % CATEGORIES.length];
      const partnerPool = MEANINGS[partnerCat];
      const a = pool[i % pool.length];
      const b = partnerPool[Math.floor(i / pool.length) % partnerPool.length];
      meaning = `${a}-${b}`;
    } else {
      usedSet.add(mIdx);
      meaning = pool[mIdx] ?? 'meaning';
    }
    out.push({ romanization: rom, meaning, phoneme: ph, ttsText: tts, category });
  }
  return out;
}

export async function generateSymbolSemantics(
  inspirations: string[],
  scriptStyle: string,
  count = 40,
  regenSeed = 0,
): Promise<Array<{ romanization: string; meaning: string; phoneme: string; ttsText: string; category: string }>> {
  // Deterministic path — fast, reliable, style-aware. No LLM dependency.
  return generateSymbolSemanticsDeterministic(inspirations, scriptStyle, count, regenSeed);
}

// ── Grammar generation ─────────────────────────────────────────────────────

export async function generateGrammarRules(
  languageName: string,
  inspirations: string[],
  wordOrder: string,
  toneLanguage: boolean
): Promise<GrammarRule[]> {
  // Deterministic generation — picks 24 rules from a curated bank, parameterized
  // by word order + tone. No LLM dependency, instant, and reliable.
  const wo = (wordOrder || 'SOV').toUpperCase();
  const subj = 'tu', obj = 'kha', verb = 'lo';
  const orderExample = (() => {
    switch (wo) {
      case 'SVO': return `${subj} ${verb} ${obj}.`;
      case 'VSO': return `${verb} ${subj} ${obj}.`;
      case 'VOS': return `${verb} ${obj} ${subj}.`;
      case 'OSV': return `${obj} ${subj} ${verb}.`;
      case 'OVS': return `${obj} ${verb} ${subj}.`;
      default:    return `${subj} ${obj} ${verb}.`; // SOV
    }
  })();

  const bank: GrammarRule[] = [
    { id: 'g001', category: 'word-order', name: 'Default word order', rule: `Sentences follow ${wo} order: subject, then ${wo === 'SOV' ? 'object, then verb' : wo === 'SVO' ? 'verb, then object' : 'as ordered above'}.`, description: `${wo} word order is the unmarked default in ${languageName}. Other orders are reserved for emphasis or poetic effect.`, example: { conlang: orderExample, english: 'I see the cat.' } },
    { id: 'g002', category: 'negation', name: 'Postverbal negation particle', rule: 'Negate a verb by appending the particle "no" after the verb.', description: 'Negation in ${languageName} is suffixal in form but written as a free particle. The negator does not inflect.'.replace('${languageName}', languageName), example: { conlang: `${subj} ${verb} no.`, english: 'I do not see.' } },
    { id: 'g003', category: 'tense', name: 'Past tense via prefix "bha-"', rule: 'Mark past tense by prefixing the verb with "bha-".', description: 'Past tense in ${languageName} attaches as a verbal prefix. The vowel of the prefix never assimilates.'.replace('${languageName}', languageName), example: { conlang: `${subj} bha-${verb} ${obj}.`, english: 'I saw the cat.' } },
    { id: 'g004', category: 'tense', name: 'Future tense via suffix "-ru"', rule: 'Mark future tense by suffixing the verb with "-ru".', description: 'The future suffix is invariant and stress-attracting.', example: { conlang: `${subj} ${verb}-ru ${obj}.`, english: 'I will see the cat.' } },
    { id: 'g005', category: 'aspect', name: 'Continuous aspect via reduplication', rule: 'Reduplicate the first syllable of the verb to mark continuous (ongoing) aspect.', description: 'Reduplication is partial: only the onset+vowel of the first syllable copies. Used heavily in narration.', example: { conlang: `${subj} lolo ${obj}.`, english: 'I am seeing the cat.' } },
    { id: 'g006', category: 'aspect', name: 'Perfective via "-ka" suffix', rule: 'Add "-ka" to mark a completed action.', description: 'Perfective aspect emphasises that the action is complete and its effect persists.', example: { conlang: `${subj} ${verb}-ka ${obj}.`, english: 'I have seen the cat.' } },
    { id: 'g007', category: 'pronouns', name: 'Pronoun system', rule: 'Pronouns: tu (I), shi (you), ra (he/she/it), tuna (we), shina (you-pl), rana (they). No gender distinction.', description: '${languageName} has a six-pronoun system with no grammatical gender. Plural is formed by suffixing -na.'.replace('${languageName}', languageName), example: { conlang: `tuna ${verb} ${obj}.`, english: 'We see the cat.' } },
    { id: 'g008', category: 'pluralization', name: 'Plural via reduplication of final syllable', rule: 'Form plural nouns by repeating the final syllable.', description: 'Plural marking on nouns is morphological and obligatory in counted contexts.', example: { conlang: `${obj}kha`, english: 'cats' } },
    { id: 'g009', category: 'questions', name: 'Yes/no questions via final "ma"', rule: 'Turn any statement into a yes/no question by appending the particle "ma" at the end.', description: 'Question intonation is unnecessary; the particle does the work.', example: { conlang: `${subj} ${verb} ${obj} ma?`, english: 'Do I see the cat?' } },
    { id: 'g010', category: 'questions', name: 'Wh-questions in situ', rule: 'Wh-words (what, where, who) stay in their normal sentence position. Add "ma" at end for emphasis.', description: 'Wh-words do not front. They simply replace the constituent being questioned.', example: { conlang: `${subj} ${verb} kana ma?`, english: 'I see what?' } },
    { id: 'g011', category: 'possession', name: 'Possession via "no" particle', rule: 'Express possession with "X no Y" meaning "Y of X" (X possesses Y).', description: 'The possessor precedes the possessed, joined by the genitive particle "no".', example: { conlang: `tu no ${obj}`, english: 'my cat' } },
    { id: 'g012', category: 'agreement', name: 'No subject-verb agreement', rule: 'Verbs do not agree with their subject in person or number.', description: 'Verbs are uninflected for agreement. Person and number are read off the pronoun or noun.', example: { conlang: `tuna ${verb}.`, english: 'We see.' } },
    { id: 'g013', category: 'comparison', name: 'Comparative via "ki" + adjective', rule: 'Use "ki ADJ" before a noun phrase to express "more ADJ than".', description: 'Comparison uses a free morpheme; the standard of comparison is introduced by "kara" (from).', example: { conlang: `tu ki tira shi kara.`, english: 'I am bigger than you.' } },
    { id: 'g014', category: 'comparison', name: 'Superlative via "kima"', rule: 'Use "kima ADJ" to mean "most ADJ".', description: 'Superlative is built on the comparative morpheme plus the emphatic "ma".', example: { conlang: `ra kima tira.`, english: 'They are the biggest.' } },
    { id: 'g015', category: 'conditionals', name: 'Conditional via "ba" particle', rule: 'Conditional clauses end with "ba" before the main clause.', description: 'The "if" clause comes first and is closed by "ba"; the consequent follows directly.', example: { conlang: `shi ${verb} ba, tu ${verb}.`, english: 'If you see, I see.' } },
    { id: 'g016', category: 'particles', name: 'Topic marker "wa"', rule: 'Mark the topic of a sentence by adding "wa" after it.', description: 'Topics are typically fronted. The marker establishes the discourse topic distinct from the grammatical subject.', example: { conlang: `${obj} wa, tu ${verb}.`, english: 'As for the cat, I see it.' } },
    { id: 'g017', category: 'evidentiality', name: 'Evidential suffix "-mi" for hearsay', rule: 'Suffix "-mi" on a verb indicates the speaker did not witness the action directly.', description: 'Evidential marking is optional but socially expected when reporting second-hand information.', example: { conlang: `ra ${verb}-mi ${obj}.`, english: 'They (allegedly) see the cat.' } },
    { id: 'g018', category: 'evidentiality', name: 'Direct evidence suffix "-da"', rule: 'Suffix "-da" indicates direct sensory evidence.', description: 'Used to add credibility; common in testimony, scientific report, and oath.', example: { conlang: `tu ${verb}-da ${obj}.`, english: 'I saw the cat (with my own eyes).' } },
    { id: 'g019', category: 'case', name: 'Accusative marker "-n"', rule: 'Mark direct objects with "-n" suffix.', description: 'Case marking is suffixal. Animate and inanimate objects are marked identically.', example: { conlang: `${subj} ${verb} ${obj}n.`, english: 'I see the cat (object).' } },
    { id: 'g020', category: 'case', name: 'Dative marker "-ti"', rule: 'Mark indirect objects/recipients with "-ti".', description: 'The dative marks goals, recipients, and benefactives.', example: { conlang: `${subj} gava ${obj}ti.`, english: 'I give to the cat.' } },
    { id: 'g021', category: 'numbers', name: 'Numerals precede the noun', rule: 'Place number words directly before the noun. No measure word needed.', description: 'Numbers do not require a classifier. The number agrees in form with neither the noun nor the verb.', example: { conlang: `sha ${obj}`, english: 'three cats' } },
    { id: 'g022', category: 'particles', name: 'Polite particle "su"', rule: 'Append "su" at the end of a sentence to mark politeness or deference.', description: 'Politeness is encoded morphologically through a sentence-final particle, not through verb morphology.', example: { conlang: `${subj} ${verb} ${obj} su.`, english: 'I see the cat (politely).' } },
    { id: 'g023', category: 'agreement', name: 'Adjectives invariant', rule: 'Adjectives do not inflect for number, gender, or case.', description: 'Adjectival morphology is null. Adjectives precede the noun they modify.', example: { conlang: `tira ${obj}`, english: 'big cat' } },
    { id: 'g024', category: 'tense', name: toneLanguage ? 'Tone marks aspect' : 'Aspect via free particles', rule: toneLanguage
        ? 'High tone on verb root marks completed action; low tone marks habitual.'
        : 'Aspectual nuance is carried by free particles ("ka", "lu", "to") rather than tone.',
      description: toneLanguage
        ? 'In tonal mode, the verb root carries aspectual meaning through pitch contour.'
        : 'In atonal mode, aspectual particles attach optionally before the verb.',
      example: { conlang: `${subj} lu ${verb} ${obj}.`, english: 'I habitually see the cat.' } },

    // ── Articles ────────────────────────────────────────────────────────────
    { id: 'g025', category: 'article', name: 'Indefinite article "ka" before nouns',
      rule: 'Use the indefinite article "ka" before a singular noun to mark "a/an" — an unspecified, first-mention referent.',
      description: `Indefiniteness in ${languageName} is marked overtly. "ka" is invariant, never inflects, and always immediately precedes the noun (or its preceding adjective). Drop it for mass nouns and bare plurals when the meaning is generic.`,
      example: { conlang: `${subj} ${verb} ka ${obj}.`, english: 'I see a cat.' } },
    { id: 'g026', category: 'article', name: 'Definite article "la" before nouns',
      rule: 'Use the definite article "la" before a noun to mark "the" — a known, previously-mentioned, or contextually unique referent.',
      description: `"la" sits in the same slot as "ka" and is mutually exclusive with it. Both fall away in vocative address (calling someone) and in proverbs.`,
      example: { conlang: `${subj} ${verb} la ${obj}.`, english: 'I see the cat.' } },
    { id: 'g027', category: 'article', name: 'Demonstrative articles "to / na"',
      rule: 'Use "to" for proximal "this" and "na" for distal "that" before a noun. They replace (do not stack with) "ka"/"la".',
      description: 'Demonstratives are pure determiners — they do not also serve as standalone pronouns. To say "this one", use the demonstrative + a generic placeholder noun ("ra"-thing).',
      example: { conlang: `tu ${verb} to ${obj}.`, english: 'I see this cat.' } },

    // ── Adverbs ─────────────────────────────────────────────────────────────
    { id: 'g028', category: 'adverbs', name: 'Adverb formation via "-li" suffix',
      rule: 'Form an adverb from any adjective by suffixing "-li" (e.g. "tira" big → "tirali" greatly).',
      description: `Adverb derivation in ${languageName} is fully productive: ANY adjective can become an adverb. The suffix is invariant and stress-neutral. Inherent adverbs (here, now, often) take no suffix.`,
      example: { conlang: `${subj} ${verb}-ru tirali.`, english: 'I will see greatly / very much.' } },
    { id: 'g029', category: 'adverbs', name: 'Adverb placement: immediately after the verb',
      rule: 'Manner adverbs follow the verb directly. Time and place adverbs front the clause; frequency adverbs sit between subject and verb.',
      description: 'Adverb position carries scope. Sentence-initial = sets the scene; pre-verbal = quantifies the action; post-verbal = describes the manner.',
      example: { conlang: `bito, ${subj} mira ${verb} kila ${obj}.`, english: 'Today, I always see the cat quickly.' } },

    // ── Extended tenses ─────────────────────────────────────────────────────
    { id: 'g030', category: 'tense', name: 'Present perfect via prefix "gha-"',
      rule: 'Mark the present perfect ("have done") by prefixing the verb with "gha-".',
      description: 'The present perfect connects a past event to the present moment. Compatible with the perfective suffix "-ka" for emphasis on completion.',
      example: { conlang: `${subj} gha-${verb} ${obj}.`, english: 'I have seen the cat.' } },
    { id: 'g031', category: 'tense', name: 'Pluperfect via "bha-…-ka"',
      rule: 'Combine the past prefix "bha-" with the perfective suffix "-ka" to mark the pluperfect ("had done").',
      description: 'The pluperfect places one past event before another. The two morphemes wrap the verb root and never invert.',
      example: { conlang: `${subj} bha-${verb}-ka ${obj}.`, english: 'I had seen the cat.' } },
    { id: 'g032', category: 'tense', name: 'Future perfect via "-ru-ka"',
      rule: 'Combine the future suffix "-ru" with the perfective suffix "-ka" (in that order) to mark the future perfect ("will have done").',
      description: 'Future perfect projects a completed event into a future reference time. Order is strict: tense suffix first, aspect suffix second.',
      example: { conlang: `${subj} ${verb}-ru-ka ${obj}.`, english: 'I will have seen the cat.' } },
    { id: 'g033', category: 'tense', name: 'Past progressive via "bha-" + reduplication',
      rule: 'Combine the past prefix "bha-" with first-syllable reduplication to mark the past progressive ("was doing").',
      description: 'Reduplication carries continuous aspect; the prefix anchors it in the past. Stacking is the only way to express ongoing past action.',
      example: { conlang: `${subj} bha-lolo ${obj}.`, english: 'I was seeing the cat.' } },
    { id: 'g034', category: 'tense', name: 'Habitual past via free particle "lu" + "bha-"',
      rule: 'Place the habitual particle "lu" before a past-tense verb to mark the habitual past ("used to do").',
      description: 'Habitual aspect in the past is two morphemes deep: "lu" carries the habituality, "bha-" anchors the time. Without "bha-", "lu" reads as present habitual.',
      example: { conlang: `${subj} lu bha-${verb} ${obj}.`, english: 'I used to see the cat.' } },
  ];

  return bank;
}

// ── Particles generation (deterministic, no LLM) ───────────────────────────
//
// 12 particles modeled on Chinese-style sentence-level / grammar particles.
// Each particle takes one symbol from the user's alphabet (deterministically
// chosen) so that the glyph can be rendered in the UI alongside the romanization,
// pronunciation, audio (`ttsText`), function, when-to-use, and worked examples.

interface ParticleTemplate {
  romanization: string;
  pronunciation: string;
  ttsText: string;
  function: string;
  whenToUse: string;
  position: Particle['position'];
  examples: { conlang: string; english: string }[];
}

function buildParticleTemplates(wordOrder: string): ParticleTemplate[] {
  const wo = (wordOrder || 'SOV').toUpperCase();
  // Subject-Verb-Object building blocks for examples
  const SVO = (s: string, v: string, o: string) => {
    switch (wo) {
      case 'SVO': return `${s} ${v} ${o}`;
      case 'VSO': return `${v} ${s} ${o}`;
      case 'VOS': return `${v} ${o} ${s}`;
      case 'OSV': return `${o} ${s} ${v}`;
      case 'OVS': return `${o} ${v} ${s}`;
      default:    return `${s} ${o} ${v}`;
    }
  };
  return [
    {
      romanization: 'de', pronunciation: 'duh', ttsText: 'duh',
      function: 'Possessive / modifier marker',
      whenToUse: 'Place between two nouns to show possession or modification, like English "of" or "\'s". Reads as "Y of X" with X as possessor.',
      position: 'between-words',
      examples: [
        { conlang: 'tu de kha', english: 'my cat (the cat of me)' },
        { conlang: 'shi de mira', english: 'your house' },
      ],
    },
    {
      romanization: 'le', pronunciation: 'leh', ttsText: 'leh',
      function: 'Completion / change-of-state marker',
      whenToUse: 'Add after a verb to mark that the action is completed or that a new state has begun. Like "already" or perfect aspect in English.',
      position: 'verb-suffix',
      examples: [
        { conlang: `${SVO('tu', 'lo le', 'kha')}`, english: 'I have seen the cat.' },
        { conlang: `${SVO('shi', 'kana le', 'mira')}`, english: 'You have built the house.' },
      ],
    },
    {
      romanization: 'ma', pronunciation: 'mah', ttsText: 'mah',
      function: 'Yes/no question particle',
      whenToUse: 'Add at the end of any statement to turn it into a yes/no question. No intonation change required.',
      position: 'sentence-final',
      examples: [
        { conlang: `${SVO('tu', 'lo', 'kha')} ma?`, english: 'Do I see the cat?' },
        { conlang: `${SVO('shi', 'kana', 'mira')} ma?`, english: 'Are you building the house?' },
      ],
    },
    {
      romanization: 'ba', pronunciation: 'bah', ttsText: 'bah',
      function: 'Suggestion / softening particle',
      whenToUse: 'Add at the end to soften a request or make a suggestion ("let\'s ..., "why don\'t we ..."). Less direct than a command.',
      position: 'sentence-final',
      examples: [
        { conlang: `${SVO('tuna', 'lo', 'kha')} ba.`, english: "Let's go see the cat." },
        { conlang: `shi kana ba.`, english: 'Why don\'t you build it?' },
      ],
    },
    {
      romanization: 'ne', pronunciation: 'nay', ttsText: 'nay',
      function: 'Continuing question / "and you?"',
      whenToUse: 'Append at end to bounce a question back to the listener, or to indicate the speaker is mulling something over.',
      position: 'sentence-final',
      examples: [
        { conlang: 'tu lo. shi ne?', english: 'I see. And you?' },
        { conlang: 'kha tira ne?', english: 'The cat is big, right?' },
      ],
    },
    {
      romanization: 'a', pronunciation: 'ah', ttsText: 'ah',
      function: 'Mild exclamation / emphasis',
      whenToUse: 'Adds warmth or emphasis to a statement, like an exclamation point that softens rather than shouts.',
      position: 'sentence-final',
      examples: [
        { conlang: 'tira a!', english: 'How big!' },
        { conlang: `${SVO('tu', 'lo', 'kha')} a!`, english: 'Oh, I see the cat!' },
      ],
    },
    {
      romanization: 'wa', pronunciation: 'wah', ttsText: 'wah',
      function: 'Topic marker',
      whenToUse: 'Place after a noun phrase to mark it as the topic the rest of the sentence comments on. Useful when topic ≠ grammatical subject.',
      position: 'noun-suffix',
      examples: [
        { conlang: `kha wa, ${SVO('tu', 'lo', 'ra')}.`, english: 'As for the cat, I see it.' },
        { conlang: 'mira wa, tira.', english: 'As for the house, it is big.' },
      ],
    },
    {
      romanization: 'mo', pronunciation: 'moh', ttsText: 'moh',
      function: 'Inclusive "also / too"',
      whenToUse: 'Add after a noun phrase to mean "also" or "too". Similar to Japanese も or English "X also".',
      position: 'noun-suffix',
      examples: [
        { conlang: `tu mo ${SVO('', 'lo', 'kha').split(' ').filter(Boolean).join(' ')}.`, english: 'I also see the cat.' },
        { conlang: 'shi mo tira.', english: 'You are big too.' },
      ],
    },
    {
      romanization: 'no', pronunciation: 'noh', ttsText: 'noh',
      function: 'Negation particle',
      whenToUse: 'Place after a verb to negate it. Does not inflect.',
      position: 'verb-suffix',
      examples: [
        { conlang: `${SVO('tu', 'lo no', 'kha')}.`, english: 'I do not see the cat.' },
        { conlang: `shi kana no.`, english: 'You are not building.' },
      ],
    },
    {
      romanization: 'su', pronunciation: 'soo', ttsText: 'soo',
      function: 'Polite / deferential marker',
      whenToUse: 'Append at the end of any sentence to mark politeness, deference, or formal register.',
      position: 'sentence-final',
      examples: [
        { conlang: `${SVO('tu', 'lo', 'kha')} su.`, english: 'I see the cat (politely).' },
        { conlang: 'gava su.', english: 'Please give (it).' },
      ],
    },
    {
      romanization: 'mi', pronunciation: 'mee', ttsText: 'mee',
      function: 'Hearsay / indirect evidence marker',
      whenToUse: 'Suffix on a verb to signal that the speaker did not witness the action — they heard it from someone else.',
      position: 'verb-suffix',
      examples: [
        { conlang: `${SVO('ra', 'lo mi', 'kha')}.`, english: 'They (allegedly) see the cat.' },
        { conlang: `${SVO('shi', 'kana mi', 'mira')}.`, english: 'You reportedly built the house.' },
      ],
    },
    {
      romanization: 'da', pronunciation: 'dah', ttsText: 'dah',
      function: 'Direct evidence marker',
      whenToUse: 'Suffix on a verb to assert that the speaker witnessed the action with their own senses. Used in oaths and testimony.',
      position: 'verb-suffix',
      examples: [
        { conlang: `${SVO('tu', 'lo da', 'kha')}.`, english: 'I saw the cat (with my own eyes).' },
        { conlang: `${SVO('tu', 'kana da', 'mira')}.`, english: 'I built the house myself.' },
      ],
    },
  ];
}

export function generateParticles(
  symbols: StudioSymbol[],
  wordOrder: string,
  inspirations: string[],
  overrides?: Record<string, ParticleOverride>,
): Particle[] {
  if (!symbols || symbols.length === 0) return [];

  const tpls = buildParticleTemplates(wordOrder);
  // Deterministically assign each particle a symbol from the alphabet so its
  // glyph can be displayed. Pick by hashing the particle romanization with the
  // inspiration set so re-generation gives stable, but style-aware mappings.
  // The seed deliberately uses the ORIGINAL Sinitic key (`t.romanization`)
  // so that swapping in Eva-designed particle names later doesn't shuffle
  // which alphabet glyph each particle landed on.
  const insKey = inspirations.slice().sort().join(',');
  const used = new Set<string>();
  const out: Particle[] = [];
  for (let i = 0; i < tpls.length; i++) {
    const t = tpls[i];
    const ov = overrides?.[t.romanization];
    const finalRom  = ov?.romanization  || t.romanization;
    const finalPron = ov?.pronunciation || t.pronunciation;
    // Rewrite each example so the conlang half uses the Eva-chosen
    // romanization wherever the original Sinitic name appeared as a
    // standalone token.
    const rewrittenExamples = ov
      ? t.examples.map(ex => ({
          english: ex.english,
          conlang: ex.conlang.replace(
            new RegExp(`\\b${escapeRegExp(t.romanization)}\\b`, 'g'),
            finalRom,
          ),
        }))
      : t.examples;

    const seed = hashString(`particle:${t.romanization}:${insKey}`);
    let idx = seed % symbols.length;
    let tries = 0;
    while (used.has(symbols[idx].id) && tries < symbols.length) {
      idx = (idx + 1) % symbols.length;
      tries++;
    }
    used.add(symbols[idx].id);
    out.push({
      id: `p${String(i + 1).padStart(3, '0')}`,
      symbolId: symbols[idx].id,
      romanization: finalRom,
      pronunciation: finalPron,
      ttsText: finalPron,
      function: t.function,
      whenToUse: t.whenToUse,
      position: t.position,
      examples: rewrittenExamples,
    });
  }
  return out;
}

// ── Syntax guide generation (deterministic, no LLM) ────────────────────────

export function generateSyntaxGuide(wordOrder: string, toneLanguage: boolean): SyntaxGuide {
  const wo = (wordOrder || 'SOV').toUpperCase();
  const labels: Record<string, string> = {
    SOV: 'Subject + Object + Verb',
    SVO: 'Subject + Verb + Object',
    VSO: 'Verb + Subject + Object',
    VOS: 'Verb + Object + Subject',
    OSV: 'Object + Subject + Verb',
    OVS: 'Object + Verb + Subject',
  };
  const arrange = (s: string, v: string, o: string) => {
    switch (wo) {
      case 'SVO': return `${s} ${v} ${o}`;
      case 'VSO': return `${v} ${s} ${o}`;
      case 'VOS': return `${v} ${o} ${s}`;
      case 'OSV': return `${o} ${s} ${v}`;
      case 'OVS': return `${o} ${v} ${s}`;
      default:    return `${s} ${o} ${v}`;
    }
  };

  const overviews: Record<string, string> = {
    SOV: 'Sentences place the subject first, the object second, and the verb at the very end. This is the most common word order in human languages and creates a build-up effect — listeners hear who and what before they learn what happened.',
    SVO: 'Sentences place the subject first, then the verb, then the object. This is the order English uses, and it puts the action right after the actor for quick comprehension.',
    VSO: 'Sentences begin with the verb, then state the subject, then the object. This makes the action the most prominent element of the sentence.',
    VOS: 'Sentences begin with the verb, then the object, with the subject coming last. The action and what it acts on are tightly bound at the front.',
    OSV: 'Sentences place the object first, then the subject, then the verb. Topic-prominent feel — the thing being acted upon is foregrounded.',
    OVS: 'Sentences place the object first, then the verb, then the subject. Useful for emphasis and dramatic narration.',
  };

  const examples = [
    { s: 'tu', v: 'lo', o: 'kha', sEng: 'I', vEng: 'see', oEng: 'the cat' },
    { s: 'shi', v: 'kana', o: 'mira', sEng: 'you', vEng: 'build', oEng: 'a house' },
    { s: 'ra', v: 'gava', o: 'pira', sEng: 'they', vEng: 'give', oEng: 'a gift' },
  ].map(({ s, v, o, sEng, vEng, oEng }) => ({
    conlang: arrange(s, v, o) + '.',
    english: `${sEng[0].toUpperCase()}${sEng.slice(1)} ${vEng} ${oEng}.`,
    breakdown: arrange(`[${sEng}]`, `[${vEng}]`, `[${oEng}]`),
  }));

  return {
    wordOrder: wo,
    title: `${wo} word order — ${labels[wo] ?? labels.SOV}`,
    pattern: labels[wo] ?? labels.SOV,
    overview: overviews[wo] ?? overviews.SOV,
    rules: [
      `Default order: ${labels[wo] ?? labels.SOV}. Other orders are reserved for emphasis or poetry.`,
      'Adjectives precede the nouns they modify (e.g. "tira kha" = "big cat").',
      'Numbers also precede the noun, with no measure word required (e.g. "sha kha" = "three cats").',
      'Particles (ma, ba, ne, su) attach at the end of the sentence; modifier particles (de, wa, mo) attach to the noun phrase they affect.',
      'Articles precede nouns: "ka" (a/an, indefinite), "la" (the, definite), "to" (this, proximal), "na" (that, distal). Mass nouns and bare generic plurals can drop the article.',
      'Tense morphology stacks predictably: prefix "bha-" (past), "gha-" (present perfect); suffix "-ru" (future); combine to form pluperfect ("bha-…-ka") and future perfect ("-ru-ka"). Aspect rides on top via reduplication (continuous) or "-ka" (perfective).',
      'Adverbs derive from adjectives by suffixing "-li". Manner adverbs follow the verb; frequency adverbs sit between subject and verb; time/place adverbs front the clause.',
      toneLanguage
        ? 'Tone on the verb root carries aspectual nuance — high tone marks completed actions, low tone marks habitual ones.'
        : 'There is no tone — aspect is signaled exclusively through free particles and verb morphology.',
    ],
    examples,
    pitfalls: [
      `Do not place the verb in the wrong slot. ${wo} is strict in unmarked sentences — out-of-order constituents read as poetic, archaic, or emphatic.`,
      'Do not stack articles. "ka la kha" is ungrammatical — pick exactly one of {ka, la, to, na} per noun phrase.',
      'Do not invert tense morpheme order. Past prefix → root → aspect suffix → future suffix; the "bha-…-ka" wrap and the "-ru-ka" sequence are fixed.',
      'Do not stick "-li" on inherent adverbs (here, now, often). The suffix only derives adverbs from adjectives.',
      'Do not omit the topic marker when the topic differs from the grammatical subject — the listener will assume topic = subject.',
    ],
  };
}

// ── Dictionary generation (deterministic, no LLM) ──────────────────────────

// Seeded RNG (Mulberry32) for reproducible word generation
function mulberry32(seed: number) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

// Build a conlang word from English using deterministic syllable composition.
// `toneClass` controls which diacritics decorate the pronunciation guide so
// every language family produces visually-distinct, audibly-tonal pronunciations.
function buildConlangWord(
  english: string,
  symbols: StudioSymbol[],
  pos: string,
  level: number,
  toneClass: ToneClass = 'plain',
  inspirations: string[] = [],
): { word: string; pronunciation: string; symbolIds: string[] } {
  if (symbols.length === 0) {
    return { word: english, pronunciation: english.toUpperCase(), symbolIds: [] };
  }

  const seed = hashString(english + ':' + level + ':' + toneClass);
  const rnd = mulberry32(seed);

  // Real-word override for middle-eastern inspirations. When the user picked
  // Hindi / Sanskrit / Urdu / Arabic / Hebrew / Persian (or a mix), use the
  // actual translation of the English source word instead of stitching
  // random symbol syllables. The symbol IDs are then resolved by matching
  // the real word's syllables against existing alphabet entries (longest
  // prefix wins) so the dictionary entry still has glyphs to render.
  if (hasMiddleEasternInspiration(inspirations)) {
    // Rotate the language pick by hashing the English word so a Hindi+Arabic
    // mix yields a real mix instead of always defaulting to Hindi.
    const rotation = hashString(english) >>> 0;
    const real = lookupRealWord(english, inspirations, rotation);
    if (real) {
      const realSyllables = syllabifyRom(real.rom);
      const tonified = applyTonesToSyllables(realSyllables, toneClass, 0, seed);
      // Map each syllable to the closest existing symbol so the entry still
      // renders glyphs. Match priority: exact rom, then startsWith on the
      // syllable's first letter, then the first symbol as a last resort.
      const ids: string[] = realSyllables.map(syl => {
        const exact = symbols.find(s => s.romanization.toLowerCase() === syl.toLowerCase());
        if (exact) return exact.id;
        const head = syl.charAt(0).toLowerCase();
        const start = symbols.find(s => s.romanization.toLowerCase().startsWith(head));
        return (start ?? symbols[0]).id;
      });
      return {
        word: real.rom,
        pronunciation: tonified.join('-'),
        symbolIds: ids,
      };
    }
  }

  // Number of syllables based on POS and length:
  //   short function words → 1 syllable
  //   common content words → 2 syllables
  //   complex/advanced words → 2-3 syllables
  let numSyl: number;
  if (pos === 'pronoun' || pos === 'preposition' || pos === 'conjunction' || pos === 'particle' || pos === 'number' || pos === 'article' || pos === 'auxiliary') {
    numSyl = 1 + (rnd() < 0.3 ? 1 : 0);
  } else if (english.length <= 4) {
    numSyl = 1 + Math.floor(rnd() * 2); // 1-2
  } else if (english.length <= 7) {
    numSyl = 2 + (rnd() < 0.4 ? 1 : 0); // 2-3
  } else {
    numSyl = 2 + Math.floor(rnd() * 2); // 2-3
  }

  const pickedIdx: number[] = [];
  for (let i = 0; i < numSyl; i++) {
    const idx = Math.floor(rnd() * symbols.length);
    pickedIdx.push(idx);
  }

  const syllables = pickedIdx.map(i => symbols[i].romanization);
  const symbolIds = pickedIdx.map(i => symbols[i].id);
  const word = syllables.join('');

  // Stressed syllable used by acute/macron-on-stress tone classes.
  const stressIdx = numSyl > 1 ? Math.floor(rnd() * numSyl) : 0;
  const tonified = applyTonesToSyllables(syllables, toneClass, stressIdx, seed);
  const pronunciation = tonified.join('-');

  return { word, pronunciation, symbolIds };
}

/**
 * Re-tonify pronunciations on every dictionary entry & symbol ttsText.
 * Idempotent (won't double-tone). Bumps `pronunciationVersion` to 2.
 */
const PRONUNCIATION_VERSION = 3;

export function migratePronunciations(data: ConlangStudioData): boolean {
  if ((data.pronunciationVersion ?? 0) >= PRONUNCIATION_VERSION) return false;
  if (data.dictionary.length === 0 && data.symbols.length === 0) {
    data.pronunciationVersion = PRONUNCIATION_VERSION;
    return true;
  }
  const toneClass = pickToneClass(data.inspirations, data.toneLanguage);

  // Re-tonify dictionary pronunciations. STRIP any existing tone diacritics
  // first so a v2→v3 upgrade (where the tone class might change because the
  // toneLanguage flag is now honoured) actually re-tones the syllables
  // instead of being skipped by the "already has diacritics" guard.
  for (const entry of data.dictionary) {
    if (!entry.pronunciation) continue;
    const syllables = entry.pronunciation.split(/-+/).filter(Boolean);
    if (syllables.length === 0) continue;
    // Detect stress from existing UPPERCASE syllable (legacy convention)
    let stressIdx = syllables.findIndex(s => s === s.toUpperCase() && /[a-z]/i.test(s));
    if (stressIdx < 0) stressIdx = 0;
    const lowered = syllables.map(s => stripDiacritics(s.toLowerCase()));
    const seed = hashString(entry.english + ':' + entry.id);
    const tonified = applyTonesToSyllables(lowered, toneClass, stressIdx, seed);
    entry.pronunciation = tonified.join('-');
  }

  // Re-tonify symbol ttsText so audio playback for individual letters is tonal too.
  for (const sym of data.symbols) {
    const baseTts = stripDiacritics((sym.ttsText || sym.romanization || '').toLowerCase());
    if (!baseTts) continue;
    const seed = hashString('sym:' + sym.id);
    sym.ttsText = applyToneToSyllable(baseTts, toneClass, true, seed);
  }

  data.pronunciationVersion = PRONUNCIATION_VERSION;
  return true;
}

// Deterministic example sentence using simple templates per POS
function buildExample(
  word: string,
  english: string,
  pos: string,
  symbols: StudioSymbol[],
  rnd: () => number
): { conlang: string; english: string } {
  const r1 = symbols.length ? symbols[Math.floor(rnd() * symbols.length)].romanization : 'va';
  const r2 = symbols.length ? symbols[Math.floor(rnd() * symbols.length)].romanization : 'lo';

  switch (pos) {
    case 'verb':
      return {
        conlang: `${r1} ${word}.`,
        english: `I ${english}.`,
      };
    case 'adjective':
      return {
        conlang: `${r1} ${word}.`,
        english: `It is ${english}.`,
      };
    case 'adverb':
      return {
        conlang: `${r1} ${word} ${r2}.`,
        english: `It moves ${english}.`,
      };
    case 'pronoun':
      return {
        conlang: `${word} ${r1}.`,
        english: `${english.charAt(0).toUpperCase() + english.slice(1)} sees.`,
      };
    case 'preposition':
      return {
        conlang: `${r1} ${word} ${r2}.`,
        english: `It rests ${english} the place.`,
      };
    case 'conjunction':
      return {
        conlang: `${r1} ${word} ${r2}.`,
        english: `Day ${english} night.`,
      };
    case 'number':
      return {
        conlang: `${word} ${r1}.`,
        english: `${english.charAt(0).toUpperCase() + english.slice(1)} stars.`,
      };
    case 'interjection':
      return {
        conlang: `${word}!`,
        english: `${english.charAt(0).toUpperCase() + english.slice(1)}!`,
      };
    case 'measure':
      return {
        conlang: `${r1} ${word} ${r2}.`,
        english: `One ${english} of water.`,
      };
    case 'article':
      return {
        conlang: `${word} ${r1}.`,
        english: english === 'a' || english === 'an'
          ? `${english.charAt(0).toUpperCase() + english.slice(1)} thing.`
          : `${english.charAt(0).toUpperCase() + english.slice(1)} thing.`,
      };
    case 'auxiliary':
      return {
        conlang: `${r1} ${word} ${r2}.`,
        english: `I ${english} go.`,
      };
    default: // noun
      return {
        conlang: `${r1} ${word}.`,
        english: `The ${english}.`,
      };
  }
}

// Cap on level-6 (massive WordNet) entries kept in the persisted dictionary.
// The full WordNet bundle is ~78k entries which inflates the studio JSON to
// 30+ MB and freezes/whitescreens the browser when the whole studio document
// is shipped to the client on every page load. Keeping the first 20,000 L6
// entries gives the user roughly 25k+ more words than the original ~13k
// curated dictionary while keeping the on-the-wire payload around 4 MB.
// Generated entries beyond the cap are dropped at generation time and any
// existing oversized save file is trimmed on next load by the migration in
// loadStudio() (migrateCapMassiveDictionary).
export const MASSIVE_DICT_CAP = 20000;

export async function generateDictionary(
  _languageName: string,
  inspirations: string[],
  symbols: StudioSymbol[],
  _wordOrder: string,
  toneLanguage?: boolean,
): Promise<DictionaryEntry[]> {
  const wordlist: HskWord[] = getHskWordlist();
  const out: DictionaryEntry[] = [];
  const toneClass = pickToneClass(inspirations, toneLanguage);

  // Per-level counters for stable IDs
  const levelCounters: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  let l6Kept = 0;
  let l6Dropped = 0;

  for (const hsk of wordlist) {
    // Keep the curated levels (L1-L5) in full; cap the massive WordNet L6
    // bucket so the persisted dictionary stays a manageable size.
    if (hsk.level === 6) {
      if (l6Kept >= MASSIVE_DICT_CAP) { l6Dropped++; continue; }
      l6Kept++;
    }
    const built = buildConlangWord(hsk.en, symbols, hsk.pos, hsk.level, toneClass, inspirations);

    levelCounters[hsk.level] = (levelCounters[hsk.level] ?? 0) + 1;
    const idNum = String(levelCounters[hsk.level]).padStart(4, '0');

    // Skip example sentences for L6: examples roughly double the per-entry
    // payload and aren't useful for obscure WordNet vocabulary like "abamp"
    // or "abelmoschus". Curated L1-L5 entries still get example sentences.
    let example: { conlang: string; english: string } | undefined;
    if (hsk.level <= 5) {
      const exampleRnd = mulberry32(hashString(hsk.en + ':ex'));
      example = buildExample(built.word, hsk.en, hsk.pos, symbols, exampleRnd);
    }

    out.push({
      id: `w${hsk.level}${idNum}`,
      word: built.word,
      english: hsk.en,
      level: hsk.level,
      partOfSpeech: hsk.pos,
      pronunciation: built.pronunciation,
      symbolIds: built.symbolIds,
      example: example as any,
    });
  }

  console.log(`[ConlangStudio] Generated ${out.length} dictionary entries deterministically (L6 capped at ${MASSIVE_DICT_CAP}, dropped ${l6Dropped})`);
  return out;
}

// ── Extended (derived) dictionary page builder ─────────────────────────────
//
// The persisted studio dictionary stays small (cap at MASSIVE_DICT_CAP) to
// keep the JSON shipped to the browser fast to load. The 150k+ derived
// English forms (plurals, -ing/-ed/-ly/-er/-est, re-/un-, -able, -ment,
// etc.) live only in server memory and are paged in on demand by the
// /api/studio/conlang/dictionary-page route, which calls this helper.
//
// `search` (case-insensitive substring on the English source word) is
// applied BEFORE pagination so the user can find any of the 150k+ words
// regardless of where it sits in the pool. When `search` is empty the
// derived pool is returned in its natural derivation order.
export function buildDictionaryPage(
  symbols: StudioSymbol[],
  toneClass: ToneClass,
  derived: HskWord[],
  offset: number,
  limit: number,
  search: string,
  inspirations: string[] = [],
): { entries: DictionaryEntry[]; total: number; offset: number; limit: number } {
  // Filter by search first so `total` reflects matches, not the raw pool size.
  let filtered: HskWord[] = derived;
  const q = (search || '').trim().toLowerCase();
  if (q.length > 0) {
    filtered = derived.filter(w => w.en.toLowerCase().includes(q));
  }

  const total = filtered.length;
  // Clamp offset/limit safely without bitwise coercion (which wraps at 2^31
  // and silently sends a giant offset back to 0 — seen in code review).
  const offNum = Number.isFinite(offset) ? Math.floor(offset) : 0;
  const limNum = Number.isFinite(limit) ? Math.floor(limit) : 500;
  const safeOffset = Math.max(0, Math.min(offNum, total));
  const safeLimit = Math.max(1, Math.min(limNum, 1000));
  const slice = filtered.slice(safeOffset, safeOffset + safeLimit);

  const entries: DictionaryEntry[] = [];
  for (let i = 0; i < slice.length; i++) {
    const hsk = slice[i];
    const built = buildConlangWord(hsk.en, symbols, hsk.pos, 6, toneClass, inspirations);
    // Stable ID derived from the English word so repeat fetches return
    // the same id (and React's `key={entry.id}` stays stable across pages).
    const id = `wx${hashString(hsk.en).toString(36)}`;
    entries.push({
      id,
      word: built.word,
      english: hsk.en,
      level: 6,
      partOfSpeech: hsk.pos,
      pronunciation: built.pronunciation,
      symbolIds: built.symbolIds,
      // Examples skipped for the extended pool — same rationale as L6:
      // payload size & lack of utility for highly-derived forms.
      example: undefined as any,
    });
  }

  return { entries, total, offset: safeOffset, limit: safeLimit };
}

// ── URL content fetcher ────────────────────────────────────────────────────

export async function fetchUrlText(url: string): Promise<string> {
  // Normalize the URL — accept "example.com" without scheme.
  let urlObj: URL;
  try {
    urlObj = new URL(url.match(/^https?:\/\//i) ? url : `https://${url}`);
  } catch {
    throw new Error(`Invalid URL: "${url}"`);
  }

  let res: Response;
  try {
    res = await fetch(urlObj.toString(), {
      headers: {
        // Real Chrome UA — many sites reject simple bot UAs outright.
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 ' +
          '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(20000),
      redirect: 'follow',
    });
  } catch (e: any) {
    if (e?.name === 'TimeoutError' || /timeout/i.test(e?.message || '')) {
      throw new Error(`Timed out fetching ${urlObj.host} (20s limit). Try a smaller page.`);
    }
    throw new Error(`Couldn't reach ${urlObj.host}: ${e?.message || e}`);
  }

  if (!res.ok) {
    throw new Error(`${urlObj.host} returned HTTP ${res.status}. ` +
      (res.status === 403 || res.status === 401 ? 'Site is blocking automated fetches.' : ''));
  }

  const html = await res.text();

  // Prefer the article/main body if present — site nav and footers add a lot
  // of irrelevant tokens.
  const articleMatch =
    html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i) ||
    html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const source = articleMatch ? articleMatch[1] : html;

  const text = source
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<noscript[^>]*>[\s\S]*?<\/noscript>/gi, '')
    .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, '')
    .replace(/<header\b[^>]*>[\s\S]*?<\/header>/gi, '')
    .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, '')
    .replace(/<aside\b[^>]*>[\s\S]*?<\/aside>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&[a-z]+;/gi, ' ')        // strip remaining named entities
    .replace(/&#\d+;/g, ' ')           // strip numeric entities
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) {
    throw new Error(
      `${urlObj.host} returned a page with no readable text — it may rely on JavaScript to render content.`
    );
  }
  return text.slice(0, 3000);
}

// ── Text translator ────────────────────────────────────────────────────────

export interface TranslatedToken {
  original: string;
  conlang: string;
  pronunciation: string;
  english: string;
  symbolIds: string[];
  known: boolean;        // found in dictionary
}

export function translateText(text: string, data: ConlangStudioData): TranslatedToken[] {
  // Lazy-migrate pronunciations to the tonal-mark format on first translation.
  let dictChanged = migratePronunciations(data);

  // Build lookup map
  const byEnglish = new Map<string, DictionaryEntry>();
  for (const entry of data.dictionary) {
    byEnglish.set(entry.english.toLowerCase(), entry);
    // Also index individual words of multi-word entries
    entry.english.toLowerCase().split(/\s+/).forEach(w => {
      if (!byEnglish.has(w)) byEnglish.set(w, entry);
    });
  }

  const toneClass = pickToneClass(data.inspirations, data.toneLanguage);
  // Tokenizer: keep apostrophes and hyphens INSIDE words so contractions
  // ("don't", "we'll") and compound words ("self-aware", "ice-cold") get
  // looked up as a single dictionary key. Previously the splitter included
  // ' and - in the separator class, which broke "don't" into ["don", "'",
  // "t"] and "self-aware" into ["self", "-", "aware"]. That left stray
  // English fragments like "don", "t", and "aware" untranslated in poems
  // (visible as the partial-translation bug the user reported). The lookup
  // key (`/[^a-z]/g → ''` below) strips these characters anyway, so a word
  // like "don't" becomes the lookup key "dont" and matches as one unit.
  const tokens = text.split(/(\s+|[.,!?;:"()[\]{}—])/);
  const result: TranslatedToken[] = [];
  // Cap auto-generation per call. Sized for full webpage translation while
  // still preventing pathological runaway growth on multi-megabyte HTML dumps.
  const MAX_AUTO_GEN = 5000;
  let autoGenCount = 0;

  for (const token of tokens) {
    if (!token || /^\s+$/.test(token)) {
      result.push({ original: token, conlang: token, pronunciation: '', english: '', symbolIds: [], known: false });
      continue;
    }
    if (/^[.,!?;:"()[\]{}\-—']$/.test(token)) {
      result.push({ original: token, conlang: token, pronunciation: '', english: '', symbolIds: [], known: false });
      continue;
    }

    // Strip apostrophes/hyphens for the lookup key so "don't" → "dont" and
    // "self-aware" → "selfaware" still hit the dictionary if a contracted
    // or hyphenated form was registered. The original token (with its
    // apostrophe/hyphen intact) is preserved on the returned TranslatedToken
    // so the UI can still render the source text faithfully.
    const key = token.toLowerCase().replace(/[^a-z]/g, '');
    if (!key) {
      result.push({ original: token, conlang: token, pronunciation: '', english: '', symbolIds: [], known: false });
      continue;
    }

    let match = byEnglish.get(key);

    // Auto-generate a real conlang word for any English token we don't know.
    // This guarantees "all words are translated" — no more letter-soup fallback
    // unless the studio truly has no symbols to compose from.
    if (!match && data.symbols.length > 0 && autoGenCount < MAX_AUTO_GEN) {
      const generated = buildConlangWord(key, data.symbols, 'noun', 3, toneClass, data.inspirations ?? []);
      // Stable, collision-free ID: deterministic from the English source word
      // (so re-translating the same text never creates duplicates) plus a
      // length suffix to handle the rare case of a hash collision.
      const newEntry: DictionaryEntry = {
        id: `auto-${key}-${data.dictionary.length + 1}`,
        word: generated.word,
        english: key,
        level: 3,
        partOfSpeech: 'noun',
        pronunciation: generated.pronunciation,
        symbolIds: generated.symbolIds,
        example: {
          conlang: `${generated.word}.`,
          english: `${key.charAt(0).toUpperCase() + key.slice(1)}.`,
        },
      };
      data.dictionary.push(newEntry);
      byEnglish.set(key, newEntry);
      match = newEntry;
      autoGenCount++;
      dictChanged = true;
    }

    if (match) {
      result.push({
        original: token,
        conlang: match.word,
        pronunciation: match.pronunciation,
        english: match.english,
        symbolIds: match.symbolIds,
        known: true,
      });
    } else {
      // Last-resort fallback (only when there are no symbols at all):
      // map English letters to symbol romanizations.
      const symbolMap = new Map(data.symbols.map(s => [s.romanization[0], s]));
      let transliterated = '';
      for (const ch of key.slice(0, 8)) {
        const sym = symbolMap.get(ch);
        if (sym) transliterated += sym.romanization;
        else transliterated += ch;
      }
      result.push({
        original: token,
        conlang: transliterated || token,
        pronunciation: transliterated,
        english: token,
        symbolIds: [],
        known: false,
      });
    }
  }

  if (dictChanged) {
    saveStudio(data);
  }
  return result;
}
