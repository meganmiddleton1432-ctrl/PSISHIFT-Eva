// Pure logic for deciding when a Studio tab is "disabled" because its
// prerequisites haven't been met yet. Lives in its own module (separate from
// the giant conlang-studio page) so it can be unit-tested without booting the
// whole React tree.
//
// Both the tab bar (which dims & blocks the tab button) and each panel body
// (which shows a friendly empty-state when somebody deep-links to a disabled
// tab) consult this function, so they stay in lock-step.

export interface DisabledTabReason {
  title: string;
  description: string;
  targetTab: string;
  ctaLabel: string;
}

// Loosened shape of the studio data this function actually inspects. The full
// ConlangStudioData type lives in conlang-studio.tsx; this picks just the bits
// that gate the prereq checks so tests don't need to construct the entire blob.
export interface DisabledTabPrereqs {
  languageName?: string | null;
  dictionary?: ReadonlyArray<unknown> | null;
  symbols?: ReadonlyArray<unknown> | null;
}

export function getTabDisabledReason(
  t: string,
  studio: DisabledTabPrereqs,
): DisabledTabReason | null {
  if (t === "setup") return null;
  if (!studio.languageName) {
    return {
      title: "Set up your language first",
      description:
        "This tab unlocks once you've finished the setup wizard. Pick a name and a few inspirations and you'll be able to come right back here.",
      targetTab: "setup",
      ctaLabel: "Go to Setup",
    };
  }
  if (
    t === "translator" &&
    (studio.dictionary ?? []).length === 0 &&
    (studio.symbols ?? []).length === 0
  ) {
    return {
      title: "Generate your alphabet first",
      description:
        "The translator needs at least an alphabet (and ideally a dictionary) before it can render text in your language.",
      targetTab: "characters",
      ctaLabel: "Go to Characters",
    };
  }
  return null;
}
