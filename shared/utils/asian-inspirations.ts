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
// Safety bound so a malicious or buggy client cannot ask for a million
// glyphs in one shot.
export const ASIAN_SYMBOL_CAP = 5000;
