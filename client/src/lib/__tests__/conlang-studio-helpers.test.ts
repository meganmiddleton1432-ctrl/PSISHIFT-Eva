import { describe, it, expect } from 'vitest';
import {
  categoryChipSlug,
  autoCorrectGrammarCat,
  filterGrammarByCategory,
  autoCorrectDictLevel,
  filterDictionaryByLevel,
} from '../conlang-studio-helpers';

// These tests lock in the auto-correction behavior the Grammar tab promises:
// when the currently active category disappears from the rule list, the
// filter snaps back to "all" so the user is never stranded staring at an
// empty pane. They also pin down the `btn-cat-{slug}` test-id contract that
// any UI-level test would rely on to click chips.

describe('categoryChipSlug', () => {
  it('lowercases and trims plain category names', () => {
    expect(categoryChipSlug('Verbs')).toBe('verbs');
    expect(categoryChipSlug('  Nouns  ')).toBe('nouns');
  });

  it('replaces runs of non-alphanumerics with a single dash', () => {
    expect(categoryChipSlug('Word Order')).toBe('word-order');
    expect(categoryChipSlug('Tense / Aspect')).toBe('tense-aspect');
    expect(categoryChipSlug('!!!Mood???')).toBe('mood');
  });

  it('falls back to "unknown" so the test-id is never empty', () => {
    expect(categoryChipSlug('')).toBe('unknown');
    expect(categoryChipSlug('   ')).toBe('unknown');
    expect(categoryChipSlug('***')).toBe('unknown');
  });

  it('keeps the canonical "all" chip stable', () => {
    expect(categoryChipSlug('all')).toBe('all');
  });
});

describe('autoCorrectGrammarCat', () => {
  const grammar = [
    { category: 'verbs' },
    { category: 'verbs' },
    { category: 'nouns' },
    { category: 'word order' },
  ];

  it('leaves "all" alone regardless of the rule list', () => {
    expect(autoCorrectGrammarCat('all', grammar)).toBe('all');
    expect(autoCorrectGrammarCat('all', [])).toBe('all');
  });

  it('keeps the active category when it still exists in the rules', () => {
    expect(autoCorrectGrammarCat('verbs', grammar)).toBe('verbs');
    expect(autoCorrectGrammarCat('word order', grammar)).toBe('word order');
  });

  it('does not clobber the saved preference while the rule list is empty', () => {
    expect(autoCorrectGrammarCat('verbs', [])).toBe('verbs');
  });

  it('snaps back to "all" when the active category disappears', () => {
    const regenerated = [
      { category: 'adjectives' },
      { category: 'nouns' },
    ];
    expect(autoCorrectGrammarCat('verbs', regenerated)).toBe('all');
  });
});

describe('filterGrammarByCategory', () => {
  const rules = [
    { id: 'r1', category: 'verbs' },
    { id: 'r2', category: 'verbs' },
    { id: 'r3', category: 'nouns' },
    { id: 'r4', category: 'word order' },
  ];

  it('returns the unfiltered set for the "all" sentinel', () => {
    expect(filterGrammarByCategory(rules, 'all')).toEqual(rules);
  });

  it('returns only the rules in the active category', () => {
    expect(filterGrammarByCategory(rules, 'verbs').map(r => r.id)).toEqual(['r1', 'r2']);
    expect(filterGrammarByCategory(rules, 'nouns').map(r => r.id)).toEqual(['r3']);
  });

  it('returns an empty list when no rule matches the active category', () => {
    expect(filterGrammarByCategory(rules, 'adjectives')).toEqual([]);
  });
});

describe('Grammar filter snap-back end-to-end flow', () => {
  // Simulate the exact contract the UI test would exercise:
  //   1. The user clicks `btn-cat-verbs`, picking the "verbs" chip.
  //   2. The studio data later changes so "verbs" no longer exists.
  //   3. The auto-correction effect should reset the active chip to
  //      `btn-cat-all` and the rule list should render the unfiltered set.

  it('snaps back to "all" and renders every rule once the category disappears', () => {
    const initialGrammar = [
      { id: 'g1', category: 'verbs', name: 'Past tense' },
      { id: 'g2', category: 'verbs', name: 'Future tense' },
      { id: 'g3', category: 'nouns', name: 'Plurals' },
    ];

    // Step 1: user "clicks" the verbs chip. The chip's test-id must be the
    // one the click would target.
    const pickedCategory = 'verbs';
    expect(`btn-cat-${categoryChipSlug(pickedCategory)}`).toBe('btn-cat-verbs');

    // The auto-correction is a no-op while the category is still present.
    let activeCat = autoCorrectGrammarCat(pickedCategory, initialGrammar);
    expect(activeCat).toBe('verbs');
    expect(filterGrammarByCategory(initialGrammar, activeCat).map(r => r.id))
      .toEqual(['g1', 'g2']);

    // Step 2: data mutates (e.g. the rules get regenerated) so "verbs" is
    // no longer represented anywhere in `studio.grammar`.
    const regeneratedGrammar = [
      { id: 'g4', category: 'adjectives', name: 'Comparatives' },
      { id: 'g5', category: 'nouns', name: 'Cases' },
      { id: 'g6', category: 'syntax', name: 'Negation' },
    ];

    // Step 3: the auto-correction effect runs and snaps the chip back.
    activeCat = autoCorrectGrammarCat(activeCat, regeneratedGrammar);
    expect(activeCat).toBe('all');
    expect(`btn-cat-${categoryChipSlug(activeCat)}`).toBe('btn-cat-all');

    // The rule list now renders the unfiltered set.
    expect(filterGrammarByCategory(regeneratedGrammar, activeCat))
      .toEqual(regeneratedGrammar);
  });
});

describe('autoCorrectDictLevel', () => {
  const dictionary = [
    { level: 1 },
    { level: 1 },
    { level: 2 },
    { level: 4 },
  ];

  it('leaves "all" alone regardless of the dictionary contents', () => {
    expect(autoCorrectDictLevel('all', dictionary)).toBe('all');
    expect(autoCorrectDictLevel('all', [])).toBe('all');
  });

  it('keeps the active level when entries at that level still exist', () => {
    expect(autoCorrectDictLevel(1, dictionary)).toBe(1);
    expect(autoCorrectDictLevel(4, dictionary)).toBe(4);
  });

  it('does not clobber the saved preference while the dictionary is empty', () => {
    expect(autoCorrectDictLevel(3, [])).toBe(3);
  });

  it('snaps back to "all" when no entry has the active level', () => {
    const regenerated = [
      { level: 2 },
      { level: 5 },
    ];
    expect(autoCorrectDictLevel(1, regenerated)).toBe('all');
  });
});

describe('filterDictionaryByLevel', () => {
  const entries = [
    { id: 'd1', level: 1 },
    { id: 'd2', level: 1 },
    { id: 'd3', level: 2 },
    { id: 'd4', level: 4 },
  ];

  it('returns the unfiltered set for the "all" sentinel', () => {
    expect(filterDictionaryByLevel(entries, 'all')).toEqual(entries);
  });

  it('returns only the entries at the active level', () => {
    expect(filterDictionaryByLevel(entries, 1).map(e => e.id)).toEqual(['d1', 'd2']);
    expect(filterDictionaryByLevel(entries, 4).map(e => e.id)).toEqual(['d4']);
  });

  it('returns an empty list when no entry matches the active level', () => {
    expect(filterDictionaryByLevel(entries, 6)).toEqual([]);
  });
});

describe('Dictionary level snap-back end-to-end flow', () => {
  // Mirrors the Grammar snap-back flow but for the Dictionary tab's level
  // chip:
  //   1. The user clicks `btn-level-1`, picking the "L1" chip.
  //   2. The studio data later changes so no entry has level 1.
  //   3. The auto-correction effect should reset the active chip to
  //      `btn-level-all` and the entry list should render the unfiltered set.

  it('snaps back to "all" and renders every entry once the level disappears', () => {
    const initialDictionary = [
      { id: 'e1', level: 1, word: 'na', english: 'sun' },
      { id: 'e2', level: 1, word: 'mo', english: 'moon' },
      { id: 'e3', level: 2, word: 'ka', english: 'river' },
    ];

    // Step 1: user "clicks" the L1 chip. The chip's test-id must be the
    // one the click would target.
    const pickedLevel: number | 'all' = 1;
    expect(`btn-level-${pickedLevel}`).toBe('btn-level-1');

    // The auto-correction is a no-op while entries at that level are still
    // present.
    let activeLevel: number | 'all' =
      autoCorrectDictLevel(pickedLevel, initialDictionary);
    expect(activeLevel).toBe(1);
    expect(filterDictionaryByLevel(initialDictionary, activeLevel).map(e => e.id))
      .toEqual(['e1', 'e2']);

    // Step 2: data mutates (e.g. dictionary regenerates) so no entry has
    // level 1 anymore.
    const regeneratedDictionary = [
      { id: 'e4', level: 2, word: 'ko', english: 'mountain' },
      { id: 'e5', level: 3, word: 'ti', english: 'forest' },
      { id: 'e6', level: 4, word: 'su', english: 'ocean' },
    ];

    // Step 3: the auto-correction effect runs and snaps the chip back.
    activeLevel = autoCorrectDictLevel(activeLevel, regeneratedDictionary);
    expect(activeLevel).toBe('all');
    expect(`btn-level-${activeLevel}`).toBe('btn-level-all');

    // The entry list now renders the unfiltered set.
    expect(filterDictionaryByLevel(regeneratedDictionary, activeLevel))
      .toEqual(regeneratedDictionary);
  });
});
