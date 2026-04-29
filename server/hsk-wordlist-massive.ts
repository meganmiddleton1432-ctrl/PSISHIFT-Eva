// Massive WordNet-derived wordlist: ~85,000 POS-tagged English lemmas.
// Adds nouns, verbs, adjectives, and adverbs on top of the curated HSK and
// extended lists. Words are bucketed at level 6 (advanced) since they are
// drawn from the broad WordNet 3.1 vocabulary; basic words already present
// at lower levels remain de-duped to their original level by getHskWordlist().

import type { HskWord, Pos } from './hsk-wordlist';
import {
  MASSIVE_NOUNS,
  MASSIVE_VERBS,
  MASSIVE_ADJECTIVES,
  MASSIVE_ADVERBS,
} from './hsk-wordlist-massive-data';

let _cached: HskWord[] | null = null;

function expand(raw: string, pos: Pos): HskWord[] {
  return raw
    .split('|')
    .map(s => s.trim().toLowerCase())
    .filter(en => en.length >= 2 && en.length <= 20 && /^[a-z][-a-z]*$/.test(en))
    .map(en => ({ en, pos, level: 6 as const }));
}

export function getMassiveWordlist(): HskWord[] {
  if (_cached) return _cached;
  _cached = [
    ...expand(MASSIVE_NOUNS,      'noun'),
    ...expand(MASSIVE_VERBS,      'verb'),
    ...expand(MASSIVE_ADJECTIVES, 'adjective'),
    ...expand(MASSIVE_ADVERBS,    'adverb'),
  ];
  return _cached;
}

export function getMassiveWordCount(): number {
  return getMassiveWordlist().length;
}
