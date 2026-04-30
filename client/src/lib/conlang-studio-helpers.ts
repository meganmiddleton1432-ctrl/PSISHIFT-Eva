// Small, pure helpers shared by the Conlang Studio page. Extracted so the
// auto-correction behavior of the Grammar category chips can be exercised by
// unit tests without spinning up the entire studio component tree.

/**
 * Compute the slug used inside the `btn-cat-{slug}` test-id for a Grammar
 * category chip. Trims, lowercases, and replaces any run of non-alphanumeric
 * characters with a single dash, then strips leading/trailing dashes. Falls
 * back to "unknown" so callers always get a non-empty, selector-safe slug
 * even for weird category names.
 */
export function categoryChipSlug(cat: string): string {
  const slug = cat
    .toString()
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "unknown";
}

/**
 * Decide what the Grammar category filter should be after `grammar` changes.
 *
 * Mirrors the auto-correction effect on the Grammar tab: if the user's
 * currently selected category no longer appears anywhere in the grammar
 * rules, snap back to "all" so they're never stuck staring at an empty list.
 *
 * The "all" sentinel and the empty-grammar case are both treated as no-ops
 * so a brief absence (e.g. between regeneration kicking off and new rules
 * arriving) doesn't clobber the saved preference.
 */
export function autoCorrectGrammarCat(
  currentCat: string,
  grammar: ReadonlyArray<{ category: string }>,
): string {
  if (currentCat === "all") return currentCat;
  if (grammar.length === 0) return currentCat;
  if (!grammar.some(r => r.category === currentCat)) return "all";
  return currentCat;
}

/**
 * Apply the active Grammar category filter to a list of rules. When the
 * active category is "all" (the sentinel used by the chip row), every rule
 * is returned unchanged.
 */
export function filterGrammarByCategory<T extends { category: string }>(
  grammar: ReadonlyArray<T>,
  cat: string,
): T[] {
  return grammar.filter(r => cat === "all" || r.category === cat);
}

/**
 * Decide what the Dictionary level filter should be after `dictionary`
 * changes.
 *
 * Mirrors the auto-correction effect on the Dictionary tab: if the user's
 * currently selected level no longer appears anywhere in the dictionary,
 * snap back to "all" so they're never stuck staring at an empty list.
 *
 * The "all" sentinel and the empty-dictionary case are both treated as
 * no-ops so a brief absence (e.g. between regeneration kicking off and new
 * entries arriving) doesn't clobber the saved preference.
 */
export function autoCorrectDictLevel(
  currentLevel: number | "all",
  dictionary: ReadonlyArray<{ level: number }>,
): number | "all" {
  if (currentLevel === "all") return currentLevel;
  if (dictionary.length === 0) return currentLevel;
  if (!dictionary.some(e => e.level === currentLevel)) return "all";
  return currentLevel;
}

/**
 * Apply the active Dictionary level filter to a list of entries. When the
 * active level is "all" (the sentinel used by the chip row), every entry
 * is returned unchanged.
 */
export function filterDictionaryByLevel<T extends { level: number }>(
  dictionary: ReadonlyArray<T>,
  level: number | "all",
): T[] {
  return dictionary.filter(e => level === "all" || e.level === level);
}
