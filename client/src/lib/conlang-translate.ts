// Pure client-side phrase translator extracted from conlang-studio so the
// Notebook's Phrases tab and the Studio's Phrases tab can share one impl.
//
// Multi-word dictionary entries are matched longest-first via an n-gram
// sweep, so an entry like {english: "good morning"} is preferred over the
// individual single-word matches for "good" and "morning".
//
// Unlike the Translator tab (which auto-generates new dictionary entries
// for unknown words via a server call), this just falls through to the
// English token so we don't pollute the saved dictionary with one-off
// curated phrases, AND so phrases can render instantly without a network
// round-trip — which is what the Notebook's Phrases tab needs so users
// see translated sentences the moment they open the tab.

export interface PhraseToken {
  english: string;          // the original English token (or punctuation)
  isWord: boolean;          // false for whitespace / punctuation
  conlang: string;          // dictionary word romanization, or fallback English
  pronunciation: string;    // tone-marked pronunciation (or "")
  symbolIds: string[];      // glyphs to render
  known: boolean;           // matched in dictionary
}

export interface PhraseDictEntry {
  english: string;
  word: string;
  pronunciation: string;
  symbolIds: string[];
}

// Shared normalization for both dictionary indexing and lookup so that
// "Hello," in the phrase still matches a dictionary entry stored as "hello",
// and so accented letters survive (e.g. "café"). Strips everything that is
// not a Unicode letter, mark, or interior apostrophe, and lowercases.
export function normalizeEnglishToken(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}']/gu, "")
    .replace(/^'+|'+$/g, "");
}

export function translatePhraseClient(
  phrase: string,
  dictionary: PhraseDictEntry[],
): PhraseToken[] {
  const byNormalizedEnglish = new Map<string, PhraseDictEntry>();
  let maxNgram = 1;
  for (const entry of dictionary) {
    const words = entry.english
      .split(/\s+/)
      .map(normalizeEnglishToken)
      .filter(Boolean);
    if (!words.length) continue;
    const key = words.join(" ");
    if (!byNormalizedEnglish.has(key)) byNormalizedEnglish.set(key, entry);
    if (words.length > maxNgram) maxNgram = Math.min(words.length, 5);
  }

  const rawParts = phrase.split(/(\s+|[.,!?;:"()[\]{}\-\u2014])/);

  type Pre = { kind: "word"; raw: string; norm: string }
           | { kind: "ws"; raw: string }
           | { kind: "punct"; raw: string };

  const pre: Pre[] = [];
  for (const t of rawParts) {
    if (!t) continue;
    if (/^\s+$/.test(t)) { pre.push({ kind: "ws", raw: t }); continue; }
    if (/^[.,!?;:"()[\]{}\-\u2014]$/.test(t)) { pre.push({ kind: "punct", raw: t }); continue; }
    const norm = normalizeEnglishToken(t);
    if (!norm) { pre.push({ kind: "punct", raw: t }); continue; }
    pre.push({ kind: "word", raw: t, norm });
  }

  const out: PhraseToken[] = [];
  let i = 0;
  while (i < pre.length) {
    const p = pre[i];
    if (p.kind !== "word") {
      out.push({ english: p.raw, isWord: false, conlang: p.raw, pronunciation: "", symbolIds: [], known: false });
      i++;
      continue;
    }

    let matched = false;
    for (let n = Math.min(maxNgram, 5); n >= 1 && !matched; n--) {
      const wordIdxs: number[] = [];
      let j = i;
      while (j < pre.length && wordIdxs.length < n) {
        if (pre[j].kind === "word") wordIdxs.push(j);
        else if (pre[j].kind === "punct") break;
        j++;
      }
      if (wordIdxs.length < n) continue;
      const key = wordIdxs.map(k => (pre[k] as { norm: string }).norm).join(" ");
      const match = byNormalizedEnglish.get(key);
      if (!match) continue;

      const raws = wordIdxs.map(k => (pre[k] as { raw: string }).raw).join(" ");
      out.push({
        english: raws,
        isWord: true,
        conlang: match.word,
        pronunciation: match.pronunciation,
        symbolIds: match.symbolIds || [],
        known: true,
      });
      i = wordIdxs[wordIdxs.length - 1] + 1;
      matched = true;
    }

    if (!matched) {
      out.push({
        english: p.raw,
        isWord: true,
        conlang: p.raw,
        pronunciation: "",
        symbolIds: [],
        known: false,
      });
      i++;
    }
  }
  return out;
}
