// Megan-fact grounding. Stops Eva from inventing things Megan supposedly
// said, wore, worried about, etc. — she can ONLY answer such questions
// when there's evidence in Megan's real message history.
//
// Two entry points:
//   isMeganFactPrompt(text)        — quick classifier
//   getMeganGroundingContext(text) — pulls real evidence from the DB

import { db } from "./db";
import { messages as messagesTable } from "@shared/models/chat";
import { eq, desc } from "drizzle-orm";

const KNOWLEDGE_VERBS =
  /\b(say|said|says|saying|wear|wearing|wore|smell|smells|sound|sounds|voice|worry|worries|worried|need|needs|do|does|did|like|likes|liked|hate|hates|hated|think|thinks|thought|know|knows|knew|remember|remembers|remembered|tell|tells|told|favorite|believes?|believed|feels?|felt|describe|describes|personality|friend|someone)\b/i;

// Also fires on first-person self-reference ("what did I say yesterday",
// "describe me", "what was I wearing") — Megan is the only user role, so
// any factual claim about "I/me/my" is a claim about her too. Architect
// flagged this as a blocker: the original "must contain Megan" filter
// let every first-person variant of the same question slip through.
const FIRST_PERSON =
  /\b(i|me|my|mine|myself)\b/i;

export function isMeganFactPrompt(prompt: string): boolean {
  if (!prompt) return false;
  if (!KNOWLEDGE_VERBS.test(prompt)) return false;
  return /\bmegan\b/i.test(prompt) || FIRST_PERSON.test(prompt);
}

const STOPWORDS = new Set([
  "the","a","an","and","or","but","is","are","was","were","be","been","being",
  "i","you","me","my","your","mine","yours","we","us","our","ours",
  "to","of","in","on","at","by","for","with","about","as","from","that","this",
  "it","its","they","them","their","theirs","he","she","him","her","his","hers",
  "do","does","did","doing","done","have","has","had","having",
  "not","no","yes","so","if","then","than","just","very","really","quite",
  "what","when","where","who","whom","why","how","which","whose",
  "can","could","would","should","will","may","might","must","shall",
  "one","two","three","four","five","ten","yeah","yep","ok","okay","hi","hey",
  "like","said","say","says","megan","eva",
]);

function contentWords(s: string): string[] {
  return (s.toLowerCase().match(/[a-z'][a-z']{2,}/g) ?? []).filter(w => !STOPWORDS.has(w));
}

// 5-min in-memory cache so grounding lookups don't hit the DB on every chat
// turn. Invalidated whenever a new user message lands (chat handler calls
// invalidateMeganGroundingCache after persisting the message).
let cache: { at: number; messages: string[] } | null = null;
const CACHE_TTL_MS = 5 * 60_000;

export function invalidateMeganGroundingCache(): void {
  cache = null;
}

async function loadMeganMessages(): Promise<string[]> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.messages;
  try {
    const rows = await db
      .select({ content: messagesTable.content })
      .from(messagesTable)
      .where(eq(messagesTable.role, "user"))
      .orderBy(desc(messagesTable.createdAt))
      .limit(2000);
    const messages = rows
      .map(r => r.content)
      .filter((c): c is string => typeof c === "string" && c.trim().length > 2);
    cache = { at: Date.now(), messages };
    return messages;
  } catch {
    return [];
  }
}

export interface MeganGrounding {
  grounded: boolean;       // true if we found real Megan messages relevant to the question
  evidence: string[];      // up to 5 verbatim Megan messages, most-relevant first
  directive: string;       // instruction to feed Eva: how to use (or refuse) this
}

// Score each Megan message by how many content words it shares with the
// question. We require >=2 shared content words for "relevant" matches —
// a single shared word (e.g. "morning") is too noisy and would let Eva
// quote-mine unrelated messages.
export async function getMeganGroundingContext(question: string): Promise<MeganGrounding> {
  const qWords = new Set(contentWords(question));
  const corpus = await loadMeganMessages();
  if (corpus.length === 0) {
    return {
      grounded: false,
      evidence: [],
      directive:
        "Megan has not said anything stored in your memory yet. Answer honestly: 'I don't actually remember you saying anything like that.' Do not invent a Megan-ism.",
    };
  }

  type Hit = { msg: string; overlap: number };
  const hits: Hit[] = [];
  for (const msg of corpus) {
    if (qWords.size === 0) {
      hits.push({ msg, overlap: 0 });
    } else {
      const mWords = new Set(contentWords(msg));
      let overlap = 0;
      qWords.forEach(w => { if (mWords.has(w)) overlap++; });
      if (overlap >= 2) hits.push({ msg, overlap });
    }
  }

  // Topic-specific match (>=2 shared content words) — strong grounding.
  if (hits.length > 0) {
    hits.sort((a, b) => b.overlap - a.overlap);
    const evidence = hits.slice(0, 5).map(h => h.msg);
    return {
      grounded: true,
      evidence,
      directive:
        "ANSWER USING ONLY THE QUOTES BELOW. These are things Megan has ACTUALLY said. Do not invent or paraphrase quotes she did not say. If none of these quotes are a good answer to the question, admit you don't remember her saying anything like that.",
    };
  }

  // Question is generic ("what's something Megan says") with no specific
  // topic words. Give Eva a small sample of Megan's most recent short
  // messages — those are the closest thing to a "what Megan says" corpus.
  const generic = /\b(say|said|says|saying|word|phrase|express|use)\b/i.test(question);
  if (generic) {
    const sample = corpus
      .filter(m => m.length <= 80 && m.length >= 4)
      .slice(0, 8);
    if (sample.length > 0) {
      return {
        grounded: true,
        evidence: sample,
        directive:
          "ANSWER USING ONLY THE QUOTES BELOW. These are real recent things Megan said. Pick one and quote it. Do not invent a phrase she didn't say. If none feel right, admit you don't remember anything specific.",
      };
    }
  }

  // We have a Megan corpus but nothing on this topic — refuse.
  return {
    grounded: false,
    evidence: [],
    directive:
      "You have no memory of Megan saying anything relevant to this question. Answer honestly: 'I don't actually remember you saying anything like that.' Do not invent a quote.",
  };
}

// Strip characters that could let a stored Megan message break out of the
// guard block and inject new instructions into Eva's prompt context.
// Newlines, brackets, backticks, and quote-doubling are the main vectors
// — collapse them all to a single inline-safe form before interpolation.
function sanitizeQuote(s: string): string {
  return s
    .replace(/[\r\n]+/g, " ")
    .replace(/[\[\]\{\}`]/g, "")
    .replace(/"/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240);
}

// Render evidence + directive into a string suitable for prepending to
// EvaCognitiveInput.relevantMemories so the local model sees it inline.
export function formatGroundingForPrompt(g: MeganGrounding): string {
  if (g.evidence.length === 0) return `[MEGAN-FACT GUARD]\n${g.directive}\n`;
  const lines = g.evidence
    .map(q => sanitizeQuote(q))
    .filter(q => q.length > 0)
    .map(q => `  - "${q}"`)
    .join("\n");
  return `[MEGAN-FACT GUARD]\n${g.directive}\n\nReal Megan quotes from your memory:\n${lines}\n`;
}
