import { describe, it, expect } from 'vitest';
import {
  getTabDisabledReason,
  type DisabledTabPrereqs,
} from '../conlang-disabled-tab';

// Pure-logic tests for the prereq rule that drives the friendly disabled-tab
// message. The rendered/clickable behaviour is covered separately by the RTL
// spec in `conlang-disabled-tab.test.tsx`; this file stays in the cheap node
// environment so it can run in tight loops while the rule evolves.

const EMPTY: DisabledTabPrereqs = {
  languageName: '',
  dictionary: [],
  symbols: [],
};
const NAMED_EMPTY: DisabledTabPrereqs = {
  languageName: 'Eldari',
  dictionary: [],
  symbols: [],
};
const NAMED_WITH_ALPHABET: DisabledTabPrereqs = {
  languageName: 'Eldari',
  dictionary: [],
  symbols: [{ id: 'a' }],
};
const NAMED_WITH_DICTIONARY: DisabledTabPrereqs = {
  languageName: 'Eldari',
  dictionary: [{ id: 'd' }],
  symbols: [],
};

const DISABLEABLE_TABS = [
  'alphabet',
  'sounds',
  'characters',
  'grammar',
  'particles',
  'dictionary',
  'function-words',
  'phrases',
  'stories',
  'poems',
  'flashcards',
  'translator',
] as const;

describe('getTabDisabledReason', () => {
  it('never disables the Setup tab itself', () => {
    expect(getTabDisabledReason('setup', EMPTY)).toBeNull();
    expect(getTabDisabledReason('setup', NAMED_EMPTY)).toBeNull();
  });

  it.each(DISABLEABLE_TABS)(
    'returns the "Set up your language first" reason for %s when languageName is empty',
    (tab) => {
      const reason = getTabDisabledReason(tab, EMPTY);
      expect(reason).not.toBeNull();
      expect(reason!.title).toBe('Set up your language first');
      expect(reason!.targetTab).toBe('setup');
      expect(reason!.ctaLabel).toBe('Go to Setup');
      expect(reason!.description.toLowerCase()).toContain('setup');
    },
  );

  it('also fires the setup reason when languageName is null/undefined', () => {
    expect(getTabDisabledReason('alphabet', { languageName: null })?.targetTab)
      .toBe('setup');
    expect(getTabDisabledReason('alphabet', {})?.targetTab).toBe('setup');
  });

  it('shows the tailored "Generate your alphabet first" reason on the translator', () => {
    const reason = getTabDisabledReason('translator', NAMED_EMPTY);
    expect(reason).not.toBeNull();
    expect(reason!.title).toBe('Generate your alphabet first');
    expect(reason!.targetTab).toBe('characters');
    expect(reason!.ctaLabel).toBe('Go to Characters');
    expect(reason!.description.toLowerCase()).toContain('translator');
  });

  it('unlocks the translator once an alphabet exists', () => {
    expect(getTabDisabledReason('translator', NAMED_WITH_ALPHABET)).toBeNull();
  });

  it('unlocks the translator once a dictionary exists, even without symbols', () => {
    expect(getTabDisabledReason('translator', NAMED_WITH_DICTIONARY)).toBeNull();
  });

  it('does NOT show the translator-specific reason on other tabs', () => {
    for (const tab of DISABLEABLE_TABS) {
      if (tab === 'translator') continue;
      expect(getTabDisabledReason(tab, NAMED_EMPTY)).toBeNull();
    }
  });
});
