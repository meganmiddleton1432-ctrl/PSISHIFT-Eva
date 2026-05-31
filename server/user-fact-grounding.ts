// User-fact grounding. Stops Eva from inventing things the current user
// supposedly said, wore, worried about, etc. — she can ONLY answer such
// questions when there's evidence in THAT USER'S real message history.
//
// Works for any signed-up user, not just Megan. The chat handler passes
// the user's id (so the lookup is scoped to their own conversations only,
// never another user's) and their first name (so the prompt classifier
// fires on "what does Sarah say" the same way it fires on "what did I say").
//
// Two entry points:
//   isUserFactPrompt(text, firstName?)        — quick classifier
//   getUserGroundingContext(text, userId, firstName?) — pulls real evidence

import { db } from "./db";
import { messages as messagesTable, conversations } from "@shared/models/chat";
import { eq, and, desc, inArray } from "drizzle-orm";

const KNOWLEDGE_VERBS =
  /\b(say|said|says|saying|wear|wearing|wore|smell|smells|sound|sounds|voice|worry|worries|worried|need|needs|do|does|did|like|likes|liked|hate|hates|hated|think|thinks|thought|know|knows|knew|remember|remembers|remembered|tell|tells|told|favorite|believes?|believed|feels?|felt|describe|describes|personality|friend|someone)\b/i;

// "I", "my", "mine", "myself" are first-person subject or possessive claims and
// almost always point at a fact about the user (for example "what did I say
// yesterday", "what was I wearing"). These always count.
const FIRST_PERSON_SELF = /\b(i|my|mine|myself)\b/i;
// "me" is weaker. On its own it can be a fact prompt ("describe me"), but it is
// most often the recipient of a request aimed at Eva ("tell me why", "show me",
// "help me"), which is NOT a question about the user's stored facts.
const ME_REFERENCE = /\bme\b/i;
const EVA_DIRECTED_ME =
  /\b(tell|show|give|teach|send|ask|remind|help|let|explain|bring|find|get|call|text|email)\s+me\b/i;

// Clarification / meta questions are about EVA's OWN words, not facts about the
// user. "what do you mean", "wdym", "explain that" — and questions that quote a
// phrase back like "what do you mean by 'me too'" — must never trigger the
// user-fact guard, or Eva refuses to explain her own previous message.
const CLARIFICATION =
  /\b(wdym|what (do|did) (you|u|ya) mean|what does (that|this|it) mean|what'?s that mean|come again|explain (that|this|yourself|what)|elaborate)\b/i;

// Emotional / relational verbs. They show up in questions about the bond between
// Eva and the user ("do you hate me", "why i care about you"), which are NOT
// questions about a fact the user once stated. Kept separate from
// KNOWLEDGE_VERBS on purpose: "remember", "say", "tell", "know" stay memory
// verbs so "do you know what i said" is still grounded.
const FEELING =
  "hate|hates|hating|hated|dislike|dislikes|disliking|disliked|like|likes|liking|liked|love|loves|loving|loved|care|cares|caring|cared|trust|trusts|trusted|miss|misses|missing|missed|enjoy|enjoys|enjoyed|respect|respects|respected|value|values|valued|appreciate|appreciates|appreciated|adore|adores|adored|resent|resents|resented|annoy|annoys|annoyed|mad|upset|angry|proud|ashamed|jealous|fond|scared|afraid";

// Eva's feelings toward the user: "do you hate me", "u dislike me",
// "does eva like me", "you mad at me". A you/eva subject, a feeling verb, then
// "me". This is about Eva, never a stored fact about the user.
const EVA_FEELS_ABOUT_USER = new RegExp(
  `\\b(you|u|ya|eva)\\b[^.?!]{0,40}?\\b(${FEELING})\\b\\s+(about\\s+|for\\s+|with\\s+|at\\s+|of\\s+|toward\\s+|towards\\s+)?me\\b`,
  "i",
);
// The user's feelings toward Eva: "i care about u", "i love you",
// "why we love eva". An i/we subject, a feeling verb pointed at "you"/"eva".
const USER_FEELS_ABOUT_EVA = new RegExp(
  `\\b(i|we)\\b[^.?!]{0,40}?\\b(${FEELING})\\b\\s+(about\\s+|for\\s+|with\\s+|toward\\s+|towards\\s+)?(you|u|ya|eva)\\b`,
  "i",
);

// Relationship / feeling questions involving Eva are emotional, not memory-fact
// lookups, so they must never get the "I don't remember you saying that"
// refusal. They should reach Eva's normal reply path instead.
function isEvaRelationalPrompt(prompt: string): boolean {
  return EVA_FEELS_ABOUT_USER.test(prompt) || USER_FEELS_ABOUT_EVA.test(prompt);
}

// Explicit "recall what I said/did" cues. A prompt can be both relational AND a
// real memory question ("did i say i love you yesterday"); when these cues are
// present we must NOT treat it as purely emotional, so grounding still applies.
const RECALL_INTENT =
  /\b(did (i|we)|do (you|u) remember|remember (when|that|me|i|us|we)|what (did|have|was) (i|we)|wh(en|ere) did (i|we)|i (said|told|mentioned)|have (i|we) (ever )?(said|told|mentioned))\b/i;

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function isUserFactPrompt(prompt: string, firstName?: string | null): boolean {
  if (!prompt) return false;
  if (CLARIFICATION.test(prompt)) return false;
  // Emotional questions about the Eva-user bond ("do you hate me", "why i care
  // about u") are not memory-fact lookups; let them reach Eva's normal reply
  // instead of the "I don't remember you saying that" refusal. A prompt that
  // ALSO carries an explicit recall cue ("did i say i love you yesterday") is a
  // real memory question, so it stays grounded.
  if (isEvaRelationalPrompt(prompt) && !RECALL_INTENT.test(prompt)) return false;
  if (!KNOWLEDGE_VERBS.test(prompt)) return false;
  if (FIRST_PERSON_SELF.test(prompt)) return true;
  // A bare "me" only counts when it is not the recipient of an Eva-directed
  // request, so "tell me why" / "can you tell me why please" no longer get the
  // "I don't remember you saying that" refusal.
  if (ME_REFERENCE.test(prompt) && !EVA_DIRECTED_ME.test(prompt)) return true;
  if (firstName && firstName.trim().length >= 2) {
    const nameRe = new RegExp(`\\b${escapeRegex(firstName.trim())}\\b`, "i");
    if (nameRe.test(prompt)) return true;
  }
  return false;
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
  "like","said","say","says","eva",
]);

function contentWords(s: string): string[] {
  return (s.toLowerCase().match(/[a-z'][a-z']{2,}/g) ?? []).filter(w => !STOPWORDS.has(w));
}

// Per-user cache. Keyed by userId so user A's messages never leak into
// user B's grounding context. 5-minute TTL; invalidated explicitly on
// new message persistence for the affected user.
type CacheEntry = { at: number; messages: string[] };
const cache: Map<string, CacheEntry> = new Map();
const CACHE_TTL_MS = 5 * 60_000;

export function invalidateUserGroundingCache(userId?: string | null): void {
  if (userId) cache.delete(userId);
  else cache.clear();
}

async function loadUserMessages(userId: string): Promise<string[]> {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.messages;
  try {
    // Find all conversations owned by this user, then pull their user-role
    // messages. Two-step query avoids a join — Drizzle handles both fast.
    const convs = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.userId, userId));
    if (convs.length === 0) {
      cache.set(userId, { at: Date.now(), messages: [] });
      return [];
    }
    const convIds = convs.map(c => c.id);
    const rows = await db
      .select({ content: messagesTable.content })
      .from(messagesTable)
      .where(and(eq(messagesTable.role, "user"), inArray(messagesTable.conversationId, convIds)))
      .orderBy(desc(messagesTable.createdAt))
      .limit(2000);
    const messages = rows
      .map(r => r.content)
      .filter((c): c is string => typeof c === "string" && c.trim().length > 2);
    cache.set(userId, { at: Date.now(), messages });
    return messages;
  } catch {
    return [];
  }
}

export interface UserGrounding {
  grounded: boolean;       // true if we found real user messages relevant to the question
  evidence: string[];      // up to 5 verbatim user messages, most-relevant first
  directive: string;       // instruction to feed Eva: how to use (or refuse) this
}

// Score each user message by how many content words it shares with the
// question. Require >=2 shared content words for "relevant" — a single
// shared word (e.g. "morning") is too noisy and would let Eva quote-mine
// unrelated messages.
export async function getUserGroundingContext(
  question: string,
  userId: string,
  firstName?: string | null,
): Promise<UserGrounding> {
  const who = firstName?.trim() || "the user";
  const qWords = new Set(contentWords(question));
  const corpus = await loadUserMessages(userId);
  if (corpus.length === 0) {
    return {
      grounded: false,
      evidence: [],
      directive:
        `${who} has not said anything stored in your memory yet. Answer honestly: "I don't actually remember you saying anything like that." Do not invent a quote or memory.`,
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

  if (hits.length > 0) {
    hits.sort((a, b) => b.overlap - a.overlap);
    const evidence = hits.slice(0, 5).map(h => h.msg);
    return {
      grounded: true,
      evidence,
      directive:
        `ANSWER USING ONLY THE QUOTES BELOW. These are things ${who} has ACTUALLY said to you. Do not invent or paraphrase quotes they did not say. If none of these quotes are a good answer to the question, admit you don't remember anything like that.`,
    };
  }

  const generic = /\b(say|said|says|saying|word|phrase|express|use)\b/i.test(question);
  if (generic) {
    const sample = corpus.filter(m => m.length <= 80 && m.length >= 4).slice(0, 8);
    if (sample.length > 0) {
      return {
        grounded: true,
        evidence: sample,
        directive:
          `ANSWER USING ONLY THE QUOTES BELOW. These are real recent things ${who} has said. Pick one and quote it. Do not invent a phrase they didn't say. If none feel right, admit you don't remember anything specific.`,
      };
    }
  }

  return {
    grounded: false,
    evidence: [],
    directive:
      `You have no memory of ${who} saying anything relevant to this question. Answer honestly: "I don't actually remember you saying anything like that." Do not invent a quote.`,
  };
}

// Strip characters that could let a stored user message break out of the
// guard block and inject new instructions into Eva's prompt context.
function sanitizeQuote(s: string): string {
  return s
    .replace(/[\r\n]+/g, " ")
    .replace(/[\[\]\{\}`]/g, "")
    .replace(/"/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240);
}

export function formatGroundingForPrompt(g: UserGrounding): string {
  if (g.evidence.length === 0) return `[USER-FACT GUARD]\n${g.directive}\n`;
  const lines = g.evidence
    .map(q => sanitizeQuote(q))
    .filter(q => q.length > 0)
    .map(q => `  - "${q}"`)
    .join("\n");
  return `[USER-FACT GUARD]\n${g.directive}\n\nReal user quotes from your memory:\n${lines}\n`;
}
