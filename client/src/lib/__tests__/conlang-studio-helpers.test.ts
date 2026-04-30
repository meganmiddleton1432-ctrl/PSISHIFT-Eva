import { describe, it, expect } from 'vitest';
import {
  categoryChipSlug,
  autoCorrectGrammarCat,
  filterGrammarByCategory,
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
