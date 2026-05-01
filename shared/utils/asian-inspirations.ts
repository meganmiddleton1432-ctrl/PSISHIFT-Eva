// Single source of truth for the East / Southeast Asian inspiration list
// used by the conlang studio. Imported by BOTH server (route gating + symbol
// generation) and client (request count selection) so the two sides can
// never drift. If you add a new entry here, both alphabet expansion and
// frontend count selection update automatically.
//
// Languages in this set carry thousands of distinct logographic / syllabic
// characters in their real-world writing systems (Chinese hanzi, Japanese
// kanji, Korean hanja, Taiwanese traditional Chinese, etc.). When the user
// picks ONLY items from this set, the studio expands the alphabet to a
// CJK-scale ~4,096 character target instead of the usual ~40.

export const ASIAN_INSPIRATIONS: ReadonlySet<string> = new Set([
  'chinese', 'mandarin', 'cantonese', 'taiwanese',
  'japanese', 'korean',
  'vietnamese', 'thai', 'lao', 'burmese', 'khmer',
  'tibetan', 'mongolian',
  'nüshu', 'nushu', 'tangut', 'manchu', 'yi',
  'javanese', 'balinese', 'baybayin',
]);

export function isAsianOnly(inspirations: string[] | undefined | null): boolean {
  if (!inspirations || inspirations.length === 0) return false;
  return inspirations.every(i => ASIAN_INSPIRATIONS.has(i.toLowerCase()));
}

// Default symbol count requested when the alphabet is Asian-only and the
// caller did not pick a count. 4,096 keeps us in the same order of
// magnitude as a real CJK character inventory while still being fast to
// generate (each symbol is just stroke math, no LLM call).
export const ASIAN_SYMBOL_TARGET = 4096;

// Hard upper bound for any single generate-symbols call when Asian-only.
// Bumped from 5,000 to 65,536 (2^16) so callers who explicitly opt in via
// the API `count` parameter can generate alphabets that exceed real-world
// CJK depth (~50k unique characters). The default `ASIAN_SYMBOL_TARGET`
// stays at 4,096 so the normal UI experience is unchanged; only callers
// that explicitly pass a larger `count` will get the bigger alphabet.
// Generation cost is roughly linear in the count (each glyph is just
// stroke math, no LLM call). At ~500 bytes per stored symbol, a 65k
// alphabet uses ~32MB of memory which is safely within Node and browser
// limits. We deliberately stop short of 1M+ here because the symbols
// array is JSON-stringified and persisted in one shot via saveStudio,
// and a 1M-symbol payload would OOM the server. The "1M+ scripts"
// promise lives in the script-style space (17 base families x 32
// `EVA_SCRIPT_MODIFIERS` x infinite `regenSeed` variants), not in
// single-alphabet character count.
export const ASIAN_SYMBOL_CAP = 65_536;
