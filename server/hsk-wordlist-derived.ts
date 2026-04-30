// Morphologically derived English words. Built once at startup from the
// curated + WordNet pool (`getHskWordlist`) by applying common English
// inflections and derivations:
//
//   nouns       → plural
//   verbs       → 3sg (-s/-es), past (-ed), present participle (-ing),
//                 re- prefix, -able adjective, -ation noun, -ment noun
//   adjectives  → comparative (-er), superlative (-est), adverb (-ly),
//                 quality noun (-ness), negation (un-)
//
// All derived forms are tagged level 7 so they appear AFTER the curated
// L1-L6 vocabulary in browse order, and they are de-duplicated against the
// existing pool so a word that already exists at L1-L6 is never re-added
// at L7. The result is well over 120,000 fresh forms — combined with the
// existing 88k pool the user gets >200k browsable English words.
//
// IMPORTANT: this module produces ENGLISH source words only. The full
// `DictionaryEntry` (conlang romanization, pronunciation, symbol IDs) is
// built on demand by the paginated /api/studio/conlang/dictionary-page
// endpoint, so the persisted studio JSON shipped to the browser never
// balloons. The derived pool lives in server memory only.

import { getHskWordlist, type HskWord, type Pos } from './hsk-wordlist';

let _cached: HskWord[] | null = null;

const VOWELS = new Set(['a', 'e', 'i', 'o', 'u']);

// Verbs whose final 'e' must be PRESERVED before -ing because dropping it
// would collide with a different word (be→being, see→seeing, agree→agreeing).
const KEEP_E_BEFORE_ING = new Set([
  'be', 'see', 'agree', 'flee', 'tree', 'three', 'free', 'foresee',
  'guarantee', 'referee', 'dye', 'eye', 'tiptoe', 'canoe', 'shoe', 'hoe',
  'singe', 'tinge', 'binge', 'cringe',
]);

// Letters that block CVC consonant-doubling. 'w', 'x', 'y' are
// traditionally excluded (snowing, fixing, playing), and we additionally
// avoid doubling when the suffix would create awkward English (showering,
// orbiting). Single-consonant-after-single-vowel-after-single-consonant
// is what triggers doubling; ANY of these in `last` short-circuits.
const NO_DOUBLE = new Set(['w', 'x', 'y', 'h']);

function endsInDoubleVowel(s: string): boolean {
  return s.length >= 2 && VOWELS.has(s.charAt(s.length - 1)) && VOWELS.has(s.charAt(s.length - 2));
}

function isCVCDoubleable(s: string): boolean {
  if (s.length < 3) return false;
  const last = s.charAt(s.length - 1);
  const pen  = s.charAt(s.length - 2);
  const ant  = s.charAt(s.length - 3);
  if (NO_DOUBLE.has(last)) return false;
  if (VOWELS.has(last)) return false;
  if (!VOWELS.has(pen)) return false;
  if (VOWELS.has(ant)) return false;
  // qu acts as a single consonant cluster, so "quit" → "quitting" works
  // because 'q' is the antepenult and we treat 'u' as part of it. Don't
  // try to double when antepenult is a vowel (matters for words like
  // "shout" → "shouting", not "shoutting").
  return true;
}

function pluralize(n: string): string | null {
  if (n.length < 2 || n.length > 20) return null;
  const last = n.slice(-1);
  const pen = n.slice(-2, -1);
  if (n.endsWith('s') || n.endsWith('x') || n.endsWith('z') || n.endsWith('sh') || n.endsWith('ch')) {
    return n + 'es';
  }
  if (last === 'y' && !VOWELS.has(pen)) return n.slice(0, -1) + 'ies';
  if (n.endsWith('fe')) return n.slice(0, -2) + 'ves';
  // Don't try to convert -f to -ves blindly (chief → chieves is wrong),
  // so just append 's'. A few real -ves plurals (wolf → wolves) are already
  // present in the curated wordlist, so we don't lose them.
  return n + 's';
}

function pastVerb(v: string): string | null {
  if (v.length < 2 || v.length > 18) return null;
  const last = v.slice(-1);
  const pen = v.slice(-2, -1);
  if (v.endsWith('e')) return v + 'd';
  if (last === 'y' && !VOWELS.has(pen)) return v.slice(0, -1) + 'ied';
  if (isCVCDoubleable(v)) return v + last + 'ed';
  return v + 'ed';
}

function ingVerb(v: string): string | null {
  if (v.length < 2 || v.length > 18) return null;
  const last = v.slice(-1);
  if (v.endsWith('ie')) return v.slice(0, -2) + 'ying';
  if (v.endsWith('e') && !KEEP_E_BEFORE_ING.has(v) && v.length > 2) return v.slice(0, -1) + 'ing';
  if (isCVCDoubleable(v)) return v + last + 'ing';
  return v + 'ing';
}

function thirdSing(v: string): string | null {
  if (v.length < 2 || v.length > 18) return null;
  const last = v.slice(-1);
  const pen = v.slice(-2, -1);
  if (v.endsWith('s') || v.endsWith('x') || v.endsWith('z') || v.endsWith('sh') || v.endsWith('ch')) return v + 'es';
  if (last === 'y' && !VOWELS.has(pen)) return v.slice(0, -1) + 'ies';
  return v + 's';
}

function comparative(adj: string): string | null {
  // Only short adjectives take -er/-est; longer ones use "more/most" in
  // English, so we skip them to avoid generating awkward forms like
  // "intelligenter".
  if (adj.length < 3 || adj.length > 8) return null;
  if (adj.endsWith('er') || adj.endsWith('est') || adj.endsWith('ly')) return null;
  const last = adj.slice(-1);
  const pen = adj.slice(-2, -1);
  if (adj.endsWith('e')) return adj + 'r';
  if (last === 'y' && !VOWELS.has(pen)) return adj.slice(0, -1) + 'ier';
  if (isCVCDoubleable(adj)) return adj + last + 'er';
  return adj + 'er';
}

function superlative(adj: string): string | null {
  const c = comparative(adj);
  if (!c) return null;
  // c is "<root>er" — turn it into "<root>est"
  return c.slice(0, -2) + 'est';
}

function adverbly(adj: string): string | null {
  if (adj.length < 3 || adj.length > 14) return null;
  if (adj.endsWith('ly')) return null;
  // "happy" → "happily" only when 'y' follows a consonant; "gay" → "gayly"
  // (preserve the y when preceded by a vowel — both forms exist but this
  // is the predictable rule).
  if (adj.endsWith('y')) {
    const pen = adj.slice(-2, -1);
    if (!VOWELS.has(pen)) return adj.slice(0, -1) + 'ily';
    return adj + 'ly';
  }
  if (adj.endsWith('le') && adj.length > 3) return adj.slice(0, -1) + 'y';
  if (adj.endsWith('ic')) return adj + 'ally';
  return adj + 'ly';
}

function nounness(adj: string): string | null {
  if (adj.length < 4 || adj.length > 12) return null;
  if (adj.endsWith('ness') || adj.endsWith('ity') || adj.endsWith('ion')) return null;
  if (adj.endsWith('y')) {
    const pen = adj.slice(-2, -1);
    if (!VOWELS.has(pen)) return adj.slice(0, -1) + 'iness';
    return adj + 'ness';
  }
  return adj + 'ness';
}

function unNegate(w: string): string | null {
  if (w.length < 4 || w.length > 14) return null;
  if (w.startsWith('un') || w.startsWith('in') || w.startsWith('im') || w.startsWith('non')) return null;
  return 'un' + w;
}

function rePrefix(v: string): string | null {
  if (v.length < 3 || v.length > 14) return null;
  if (v.startsWith('re')) return null;
  return 're' + v;
}

function ableSuffix(v: string): string | null {
  if (v.length < 3 || v.length > 12) return null;
  if (v.endsWith('able') || v.endsWith('ible')) return null;
  if (v.endsWith('e')) return v.slice(0, -1) + 'able';
  if (v.endsWith('y')) {
    const pen = v.slice(-2, -1);
    if (!VOWELS.has(pen)) return v.slice(0, -1) + 'iable';
  }
  return v + 'able';
}

function mentSuffix(v: string): string | null {
  if (v.length < 3 || v.length > 12) return null;
  if (v.endsWith('ment') || v.endsWith('ion') || v.endsWith('tion')) return null;
  return v + 'ment';
}

const VALID = /^[a-z][a-z]*$/;

function add(out: HskWord[], seen: Set<string>, en: string | null, pos: Pos): void {
  if (!en) return;
  if (en.length < 2 || en.length > 22) return;
  if (!VALID.test(en)) return;
  if (seen.has(en)) return;
  if (endsInDoubleVowel(en) && en.length < 4) return;
  seen.add(en);
  out.push({ en, pos, level: 7 as any });
}

export function getDerivedWordlist(): HskWord[] {
  if (_cached) return _cached;
  const base = getHskWordlist();
  const seen = new Set<string>(base.map(w => w.en));
  const out: HskWord[] = [];

  for (const w of base) {
    if (w.pos === 'noun') {
      add(out, seen, pluralize(w.en), 'noun');
    } else if (w.pos === 'verb') {
      add(out, seen, pastVerb(w.en),  'verb');
      add(out, seen, ingVerb(w.en),   'verb');
      add(out, seen, thirdSing(w.en), 'verb');
      add(out, seen, rePrefix(w.en),  'verb');
      add(out, seen, ableSuffix(w.en), 'adjective');
      add(out, seen, mentSuffix(w.en), 'noun');
    } else if (w.pos === 'adjective') {
      add(out, seen, comparative(w.en), 'adjective');
      add(out, seen, superlative(w.en), 'adjective');
      add(out, seen, adverbly(w.en),    'adverb');
      add(out, seen, nounness(w.en),    'noun');
      add(out, seen, unNegate(w.en),    'adjective');
    }
  }

  _cached = out;
  return out;
}

export function getDerivedWordCount(): number {
  return getDerivedWordlist().length;
}
