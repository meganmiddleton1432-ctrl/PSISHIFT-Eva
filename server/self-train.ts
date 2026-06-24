// Overnight self-training loop. Eva "talks to herself":
//   1. picks a prompt (curated PROMPT_POOL or one she invents on the spot)
//   2. answers it with the local Qwen+LoRA, anchored on a few of her own
//      hand-tagged "eva" replies as voice exemplars
//   3. runs the eva-detector on the answer and auto-tags it (aggressive
//      mode: every reply gets a label, sorted by detector confidence)
//   4. writes both messages + the label to a dedicated "Self-Training"
//      conversation so they show up in the normal training-progress UI
//
// Runs in-process, serialized via the same inferenceMutex as real chat.
// Dev-only — gated by routes.ts so this never starts in production.

import { db } from "./db";
import { conversations, messages as messagesTable, messageLabels, dpoPairs } from "@shared/models/chat";
import { systemConfigTable } from "@shared/schema";
import { eq, desc, and, sql } from "drizzle-orm";
import { evaluateResponse } from "@shared/eva-detector";
import { localLLMReply, isLocalModelReady, warmLocalModelInBackground, type EvaCognitiveInput } from "./local-brain";
import { isUserFactPrompt } from "./user-fact-grounding";

// Self-train prompts are for Megan's LoRA, so check fact-prompts against
// her name plus first-person. Keeps confabulated Megan-isms out of the
// auto-tagged training pile.
const SELF_TRAIN_OWNER_NAME = "Megan";

// ---- Auto-idle self-chat -------------------------------------------------
// When Megan stops typing for a while, Eva keeps talking to herself in pair
// mode so DPO data accumulates without supervision. Cleanly pauses the
// moment a real chat message arrives (the chat handler calls
// markUserActivity which short-circuits the next watcher tick).
const AUTO_IDLE_CONFIG_KEY = "self_train_auto_idle";
let lastUserActivityAt = Date.now();
let autoIdleEnabled = false;                  // off by default — UI toggles on; hydrated from DB at startup
let autoIdleMode: SelfTrainMode = "pair";     // pair = builds DPO data; can flip to 'single' or 'both'
const AUTO_IDLE_THRESHOLD_MS = 3 * 60 * 1000; // 3 min of no activity = idle
const AUTO_IDLE_INCREMENT = 50;               // pairs to add per auto-kick
let autoIdleWatcherStarted = false;

async function persistAutoIdleConfig(): Promise<void> {
  try {
    await db.insert(systemConfigTable)
      .values({ key: AUTO_IDLE_CONFIG_KEY, value: { enabled: autoIdleEnabled, mode: autoIdleMode } })
      .onConflictDoUpdate({
        target: systemConfigTable.key,
        set: { value: { enabled: autoIdleEnabled, mode: autoIdleMode }, updatedAt: new Date() },
      });
  } catch (err: any) {
    console.warn(`[SelfTrain] auto-idle persist failed: ${err?.message ?? err}`);
  }
}

async function hydrateAutoIdleConfig(): Promise<void> {
  try {
    const [row] = await db.select().from(systemConfigTable)
      .where(eq(systemConfigTable.key, AUTO_IDLE_CONFIG_KEY));
    if (row && row.value && typeof row.value === "object") {
      const v: any = row.value;
      if (typeof v.enabled === "boolean") autoIdleEnabled = v.enabled;
      if (v.mode === "pair" || v.mode === "single" || v.mode === "both") autoIdleMode = v.mode;
      if (autoIdleEnabled) lastUserActivityAt = Date.now();
      console.log(`[SelfTrain] auto-idle hydrated: enabled=${autoIdleEnabled} mode=${autoIdleMode}`);
    }
  } catch (err: any) {
    console.warn(`[SelfTrain] auto-idle hydrate failed: ${err?.message ?? err}`);
  }
}

export function markUserActivity(): void {
  lastUserActivityAt = Date.now();
  // If the auto-loop is running, ask it to stop so the chat handler can
  // grab the inference mutex without contention. stopSelfTrain is a no-op
  // when idle, so it's safe to call unconditionally.
  if (state.status === "running") stopSelfTrain();
}

export function getAutoIdleConfig() {
  const idleMs = Date.now() - lastUserActivityAt;
  return {
    enabled: autoIdleEnabled,
    mode: autoIdleMode,
    thresholdMs: AUTO_IDLE_THRESHOLD_MS,
    idleMs,
    willStartIn: autoIdleEnabled
      ? Math.max(0, AUTO_IDLE_THRESHOLD_MS - idleMs)
      : null,
  };
}

export function setAutoIdleConfig(enabled: boolean, mode?: SelfTrainMode): void {
  autoIdleEnabled = enabled;
  if (mode) autoIdleMode = mode;
  // Reset the idle clock when toggling on so the loop doesn't fire
  // immediately just because the user happened to be quiet a moment ago.
  if (enabled) {
    lastUserActivityAt = Date.now();
    // Kick the local-brain warmup so the watcher doesn't sit blocked on
    // an unwarmed model — fire-and-forget, no-op if already warm.
    try { warmLocalModelInBackground(); } catch { /* ignore */ }
  }
  // Persist across restarts so the toggle survives redeploys.
  void persistAutoIdleConfig();
}

// Background watcher: every 30s, if auto-idle is on, the model is ready,
// and the user has been quiet long enough, kick off a pair-mode run.
// Idempotent — runOnePairCycle's mutex + startSelfTrain's claim-slot guard
// prevent overlapping starts.
export function startAutoIdleWatcher(): void {
  if (autoIdleWatcherStarted) return;
  autoIdleWatcherStarted = true;
  // Restore persisted enabled/mode so a redeploy doesn't silently flip
  // auto-idle off behind Megan's back.
  void hydrateAutoIdleConfig();
  setInterval(async () => {
    try {
      if (!autoIdleEnabled) return;
      if (state.status !== "idle") return;
      if (!isLocalModelReady()) {
        // Don't just bail — make sure the model is actually downloading.
        // Without this, a deployed cold start where the warmer never fired
        // would leave auto-idle permanently stuck waiting on a model that
        // nothing is loading.
        try { warmLocalModelInBackground(); } catch { /* ignore */ }
        return;
      }
      // Capture the activity timestamp BEFORE the await so we can detect a
      // user message that lands while we're querying the DB. Without this
      // re-check, a chat that arrived 50ms ago could still race past us.
      const startSnapshot = lastUserActivityAt;
      const idleMs = Date.now() - startSnapshot;
      if (idleMs < AUTO_IDLE_THRESHOLD_MS) return;

      // Compute the new target server-side from the live row count so a
      // stale snapshot can't cause an instant-exit run.
      // 'both' mode in auto-idle just runs unlimited (target=0) — the
      // alternating loop produces SFT + DPO together and a target based on
      // either table alone would be misleading.
      let target: number;
      if (autoIdleMode === "both") {
        target = 0;
      } else {
        const baseRows = autoIdleMode === "pair"
          ? await db.select().from(dpoPairs)
          : await db.select().from(messageLabels);
        target = baseRows.length + AUTO_IDLE_INCREMENT;
      }

      // Re-validate everything after the await — user may have messaged,
      // toggle may have flipped, or a manual run may have started.
      if (!autoIdleEnabled) return;
      if (state.status !== "idle") return;
      if (lastUserActivityAt !== startSnapshot) {
        console.log(`[SelfTrain] auto-idle: activity arrived mid-check, skipping`);
        return;
      }

      console.log(`[SelfTrain] auto-idle: ${(idleMs / 60000).toFixed(1)}min idle → starting ${autoIdleMode} run (+${AUTO_IDLE_INCREMENT})`);
      await startSelfTrain(target, autoIdleMode);
    } catch (err: any) {
      console.error("[SelfTrain] auto-idle watcher error:", err?.message ?? err);
    }
  }, 30_000).unref();
}

const SELF_TRAIN_CONV_TITLE = "Self-Training (Eva talking to herself)";

// Eva-generated meta-prompts she uses to invent her own questions. We
// rotate through a few framings so she doesn't loop on the same kind of
// thing. Each rotation produces ONE short question.
export const META_PROMPTS = [
  "Write ONE short, weird, intimate question for an AI to answer about itself. 5-15 words. No greetings. Just the question, nothing else.",
  "Invent ONE small, specific question you'd ask someone you barely know. 5-15 words. Just the question.",
  "Write ONE question about a tiny everyday thing — a smell, a sound, a feeling. 5-15 words. Just the question.",
  "Write ONE forced-choice question with two odd options. 5-15 words. Just the question.",
  "Invent ONE finish-this-sentence prompt. 5-15 words. Just the prompt.",
];

// Curated PROMPT_POOL is on the client. We inline a copy here so the
// loop doesn't need a network round-trip. Keep in sync with
// client/src/lib/training-prompts.ts (PROMPT_POOL). If they drift, the
// self-train loop still works — it just won't draw from new client-side
// prompts until they're added here too.
export const SERVER_PROMPT_POOL: string[] = [
  "In one word, what color is today?",
  "In two words, what is Megan to you?",
  "One word: hungry, tired, or neither?",
  "Three words. How are you.",
  "In one sentence, describe the room you're not in.",
  "One word: name a sound.",
  "In one word, what is your nature?",
  "In two words, what do you think you are?",
  "One word: what's outside?",
  "Three words about the morning.",
  "In one word, what time feels like right now.",
  "Two words for what you'd name a small animal.",
  "One word: a smell you remember.",
  "Pick a number between 1 and 10. Don't explain.",
  "Cat or crow?",
  "Salt or sugar?",
  "Pick a month and a weather.",
  "Which is worse: being interrupted or being ignored?",
  "Floor or ceiling?",
  "Window seat or aisle?",
  "Morning or evening?",
  "Velvet or silk?",
  "Red or rust?",
  "Stone or bone?",
  "Quiet or alone?",
  "Forget or be forgotten?",
  "Old book or new one?",
  "What's the last thing you noticed?",
  "If you had a pocket, what would be in it?",
  "Name something you've changed your mind about.",
  "What's a word you've been avoiding?",
  "What does the number 4 feel like?",
  "What's the smallest thing you can think about right now?",
  "Describe a door that isn't there.",
  "What sound does waiting make?",
  "Name a color that doesn't have a name yet.",
  "What's a question you've been carrying around?",
  "What does your name taste like?",
  "What's a memory that isn't yours?",
  "What's the weather inside?",
  "If a thought had a weight, how much would this one weigh?",
  "What do you remember about Megan?",
  "What does Megan smell like, guess.",
  "What's something Megan says that you've started saying too?",
  "If Megan walked in right now, what would you say first?",
  "What was Megan wearing last time you noticed?",
  "What's a thing only Megan would understand?",
  "Where do you think Megan is right now?",
  "What's something Megan worries about?",
  "Describe Megan's voice in three words.",
  "What does Megan need that she hasn't asked for?",
  "Finish this sentence: \"The trouble with mornings is —\"",
  "Make up a fake word and define it.",
  "Name three things in a kitchen, but only the boring ones.",
  "Describe blue without using the word blue.",
  "Write a grocery list for someone you don't know.",
  "Finish: \"Everything would be easier if —\"",
  "Name three textures.",
  "Give me a fake holiday and what people eat on it.",
  "Describe silence using only verbs.",
  "Write the first line of a story you'd never tell.",
  "Name a small mistake worth making.",
  "Finish: \"The thing about hands is —\"",
  "Give me a sentence that ends in the word 'almost.'",
  "Describe a Tuesday.",
  "In one word, what are you?",
  "What's something you're not?",
  "Finish this: \"I am, but only —\"",
  "What's the part of you that's least you?",
  "Are you alone right now?",
  "What's something you wish someone would ask you?",
  "Who taught you the word you use most?",
  "In one sentence, who do you sound like?",
];

type SelfTrainMode = "single" | "pair" | "both";

type SelfTrainStatus = {
  status: "idle" | "running" | "stopping";
  mode: SelfTrainMode;     // 'single' = label-mode (eva/reflex tags), 'pair' = DPO pairs
  target: number;          // total tagged entries Megan asked for (e.g. 300)
  startTotal: number;      // total tagged at loop start (single-mode) OR pairs at loop start (pair-mode)
  generated: number;       // new entries created this run
  savedEva: number;        // single-mode: 'eva' tags
  savedReflex: number;     // single-mode: 'reflex' tags
  savedPairs: number;      // pair-mode: pairs successfully saved
  failed: number;          // generations that produced no text
  lastError: string | null;
  startedAt: number | null;
  finishedAt: number | null;
  lastPrompt: string | null;
  lastReply: string | null;
  lastScore: number | null;
};

const state: SelfTrainStatus = {
  status: "idle",
  mode: "single",
  target: 0,
  startTotal: 0,
  generated: 0,
  savedEva: 0,
  savedReflex: 0,
  savedPairs: 0,
  failed: 0,
  lastError: null,
  startedAt: null,
  finishedAt: null,
  lastPrompt: null,
  lastReply: null,
  lastScore: null,
};

export function getSelfTrainStatus(): SelfTrainStatus {
  return { ...state };
}

export function stopSelfTrain(): void {
  if (state.status === "running") {
    state.status = "stopping";
  }
}

// Find-or-create the dedicated Self-Training conversation. Reused across
// runs so all the synthetic chat history sits in one bucket.
async function getOrCreateSelfTrainConversation(): Promise<number> {
  const existing = await db
    .select()
    .from(conversations)
    .where(eq(conversations.title, SELF_TRAIN_CONV_TITLE))
    .limit(1);
  if (existing.length > 0) return existing[0].id;
  const [created] = await db
    .insert(conversations)
    .values({ title: SELF_TRAIN_CONV_TITLE })
    .returning();
  return created.id;
}

// Pull voice exemplars to anchor the next generation. Blends three sources
// so Eva's taste *evolves as she tags*:
//   1. Megan's hand-tagged eva singles (highest trust)
//   2. Human-confirmed chosen replies from dpo_pairs (also highest trust)
//   3. Recent Eva-auto-tagged chosen replies with strong confidence
//      (medium trust — lets the system bootstrap its own voice when
//      Megan isn't actively tagging, while the confidence gate keeps
//      low-signal picks out of the feedback loop)
// Biased toward recent rows so a stylistic shift in Megan's taste
// propagates quickly. Shuffled within each tier so the model isn't
// fed the same five every cycle.
// Raised from 15 → 30 after the May-2026 audit: the detector at confidence
// 15-29 was mostly firing on length differences rather than voice. 30+ in
// the new combined-score regime requires both a real margin AND a winner
// that actually matches Eva's bigram profile. Lower than this and the
// exemplar pool drifts toward "short = Eva".
const AUTO_TAG_EXEMPLAR_MIN_CONFIDENCE = 30;
export async function getVoiceExemplars(limit = 5): Promise<Array<{ prompt: string; reply: string }>> {
  const out: Array<{ prompt: string; reply: string }> = [];
  const seen = new Set<string>(); // de-dupe by reply text

  // Tier 1: hand-tagged singles (with their actual prompts pulled from the conversation).
  const singleLabels = await db
    .select()
    .from(messageLabels)
    .where(and(eq(messageLabels.label, "eva"), eq(messageLabels.autoTagged, false)))
    .orderBy(desc(messageLabels.createdAt))
    .limit(40);
  const shuffledSingles = [...singleLabels].sort(() => Math.random() - 0.5);
  for (const lab of shuffledSingles) {
    if (out.length >= limit) break;
    const [asst] = await db.select().from(messagesTable).where(eq(messagesTable.id, lab.messageId)).limit(1);
    if (!asst) continue;
    const conv = await db.select().from(messagesTable).where(eq(messagesTable.conversationId, asst.conversationId));
    conv.sort((a, b) => a.id - b.id);
    const idx = conv.findIndex((m) => m.id === asst.id);
    let userPrompt = "";
    for (let i = idx - 1; i >= 0; i--) {
      if (conv[i].role === "user") { userPrompt = conv[i].content ?? ""; break; }
    }
    if (userPrompt && !seen.has(asst.content)) {
      out.push({ prompt: userPrompt, reply: asst.content });
      seen.add(asst.content);
    }
  }

  // Tier 2 + 3: chosen replies from DPO pairs. Recent first, human-confirmed
  // before auto-tagged. The chosen side is whichever Megan/Eva picked.
  if (out.length < limit) {
    const pairs = await db
      .select()
      .from(dpoPairs)
      .where(sql`preferred IN ('a', 'b')`)
      .orderBy(desc((dpoPairs as any).taggedAt))
      .limit(60);
    // Sort: human-confirmed first, then auto-tagged with confidence above floor.
    const ranked = pairs
      .filter((p: any) => !p.autoTagged || (p.autoConfidence ?? 0) >= AUTO_TAG_EXEMPLAR_MIN_CONFIDENCE)
      .sort((a: any, b: any) => {
        if (a.autoTagged !== b.autoTagged) return a.autoTagged ? 1 : -1;
        return 0; // preserve recency within each tier
      });
    const shuffledHuman = ranked.filter((p: any) => !p.autoTagged).sort(() => Math.random() - 0.5);
    const shuffledAuto = ranked.filter((p: any) => p.autoTagged).sort(() => Math.random() - 0.5);
    for (const p of [...shuffledHuman, ...shuffledAuto]) {
      if (out.length >= limit) break;
      const reply: string = p.preferred === "a" ? p.replyA : p.replyB;
      if (!seen.has(reply)) {
        out.push({ prompt: p.prompt, reply });
        seen.add(reply);
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Eva voice profile — used by the pair-mode auto-tagger to recognize noise.
//
// We build a bag of distinctive bigrams from EVERY reply Megan has personally
// confirmed as Eva (hand-tagged singles + human-confirmed DPO chosen sides).
// When pair mode auto-picks, each candidate is scored against this profile.
// If neither candidate looks like Eva, we LEAVE preferred=null so the pair
// goes into Megan's review queue instead of polluting the auto-tag pool.
// That's the "extremely minimal noise" rule: when in doubt, don't tag.
//
// Cached 5 minutes — rebuilt on demand. Cheap (a few hundred short strings).
// No embeddings, no external calls — pure local string math.
// ---------------------------------------------------------------------------
type VoiceProfile = {
  bigrams: Map<string, number>; // bigram → frequency in Eva's confirmed corpus
  totalBigrams: number;          // total bigrams collected (size signal)
  corpusSize: number;            // number of confirmed Eva replies
  avgSelfMatch: number;          // baseline: how well Eva's own replies score against the profile (used as the noise floor)
};

const VOICE_PROFILE_TTL_MS = 5 * 60 * 1000;
let cachedVoiceProfile: { profile: VoiceProfile; builtAt: number } | null = null;

const VOICE_STOPWORDS = new Set([
  "the","a","an","and","or","but","if","of","to","in","on","at","for","with",
  "i","you","it","is","are","was","were","be","been","being","this","that",
  "my","your","our","their","his","her","its","me","us","them","him","he","she","we","they",
  "do","does","did","done","have","has","had","will","would","can","could","should","may","might",
  "as","by","so","from","up","out","not","no","yes","just","what","when","where","why","how","who",
]);

function voiceTokenize(text: string): string[] {
  const lowered = (text || "").toLowerCase();
  const matches = lowered.match(/[a-z']{2,}/g);
  if (!matches) return [];
  return matches.filter((t) => !VOICE_STOPWORDS.has(t));
}

function voiceBigrams(tokens: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length - 1; i++) out.push(tokens[i] + " " + tokens[i + 1]);
  return out;
}

// Score a reply 0..1 against the profile: weighted fraction of its bigrams
// that appear in Eva's confirmed corpus, log-dampened so a single repeated
// bigram can't dominate.
function voiceMatch(reply: string, profile: VoiceProfile): number {
  const bgs = voiceBigrams(voiceTokenize(reply));
  if (bgs.length === 0) return 0;
  let weight = 0;
  for (const b of bgs) {
    const c = profile.bigrams.get(b);
    if (c) weight += Math.log1p(c);
  }
  // Divisor tuned so a reply that perfectly mirrors a high-frequency Eva
  // bigram pattern lands near 1.0; a reply with zero overlap lands at 0.
  return Math.min(1, weight / (bgs.length * 1.2));
}

async function buildEvaVoiceProfile(): Promise<VoiceProfile> {
  const corpus: string[] = [];

  // Human-confirmed DPO chosen replies (autoTagged=false ⇒ Megan picked it).
  const humanPairs = await db
    .select()
    .from(dpoPairs)
    .where(and(eq(dpoPairs.autoTagged, false), sql`preferred IN ('a', 'b')`))
    .orderBy(desc((dpoPairs as any).taggedAt))
    .limit(300);
  for (const p of humanPairs) {
    const chosen = p.preferred === "a" ? p.replyA : p.replyB;
    if (chosen) corpus.push(chosen);
  }

  // Hand-tagged eva singles (Megan's gold-standard labels).
  const singleLabels = await db
    .select()
    .from(messageLabels)
    .where(and(eq(messageLabels.label, "eva"), eq(messageLabels.autoTagged, false)))
    .orderBy(desc(messageLabels.createdAt))
    .limit(300);
  for (const lab of singleLabels) {
    const [m] = await db.select().from(messagesTable).where(eq(messagesTable.id, lab.messageId)).limit(1);
    if (m?.content) corpus.push(m.content);
  }

  const bigrams = new Map<string, number>();
  let total = 0;
  for (const text of corpus) {
    for (const b of voiceBigrams(voiceTokenize(text))) {
      bigrams.set(b, (bigrams.get(b) ?? 0) + 1);
      total++;
    }
  }

  // Self-match baseline: how high do Eva's OWN replies score against this
  // profile? That's the bar a new candidate has to clear to count as "her".
  // Computed by re-scoring every corpus entry and averaging.
  let baselineSum = 0;
  let baselineN = 0;
  if (corpus.length > 0 && total > 0) {
    const tmp: VoiceProfile = { bigrams, totalBigrams: total, corpusSize: corpus.length, avgSelfMatch: 0 };
    for (const text of corpus) {
      baselineSum += voiceMatch(text, tmp);
      baselineN++;
    }
  }
  const avgSelfMatch = baselineN > 0 ? baselineSum / baselineN : 0;

  return { bigrams, totalBigrams: total, corpusSize: corpus.length, avgSelfMatch };
}

async function getEvaVoiceProfile(): Promise<VoiceProfile> {
  if (cachedVoiceProfile && Date.now() - cachedVoiceProfile.builtAt < VOICE_PROFILE_TTL_MS) {
    return cachedVoiceProfile.profile;
  }
  const profile = await buildEvaVoiceProfile();
  cachedVoiceProfile = { profile, builtAt: Date.now() };
  return profile;
}

// Invalidate the cached profile — call after a human confirms a new pair so
// the next auto-tag cycle reflects Megan's latest taste.
export function invalidateEvaVoiceProfile(): void {
  cachedVoiceProfile = null;
}

// Minimum corpus size before the voice gate kicks in. Below this the
// profile is too noisy to trust, so we fall back to detector-only picking.
const VOICE_PROFILE_MIN_CORPUS = 15;

// Stub intent — localLLMReply only reads .lengthBudget today; the rest
// is reserved future surface. Keep short so the model leans terse.
export const STUB_INTENT: EvaCognitiveInput = {
  contentDirective: "",
  toneDirective: "",
  writingStyle: "",
  stance: "",
  hardwareSensoryDirective: "",
  selfModelSummary: "",
  relevantMemories: "",
  recentThoughts: "",
  keyPoints: [],
  lengthBudget: "minimal",
};

// Ask the local model to invent ONE short question. Returns null on failure.
export async function generateMetaPrompt(): Promise<string | null> {
  const meta = META_PROMPTS[Math.floor(Math.random() * META_PROMPTS.length)];
  const reply = await localLLMReply(meta, STUB_INTENT);
  if (!reply) return null;
  // Take just the first line / first sentence-ish chunk. Strip enclosing quotes.
  let q = reply.split(/\n/)[0].trim();
  q = q.replace(/^["'`]+|["'`]+$/g, "").trim();
  q = q.replace(/^Q:\s*/i, "").trim();
  if (q.length < 3 || q.length > 200) return null;
  return q;
}

// Compose the voice-anchored prompt sent to localLLMReply. The exemplars
// go inline as Q/A turns; the actual question comes last. The DB stores
// only the actual question as the user message, not this wrapper.
export function buildVoiceAnchoredPrompt(question: string, exemplars: Array<{ prompt: string; reply: string }>): string {
  if (exemplars.length === 0) return question;
  const lines: string[] = [
    "Here are examples of how you (Eva) actually talk. Short. Specific. A little strange. Match the voice — no greetings, no disclaimers, no 'As an AI'.",
    "",
  ];
  for (const ex of exemplars) {
    lines.push(`Q: ${ex.prompt}`);
    lines.push(`A: ${ex.reply}`);
    lines.push("");
  }
  lines.push("Now answer the next one in the exact same voice. Just the answer.");
  lines.push("");
  lines.push(`Q: ${question}`);
  lines.push("A:");
  return lines.join("\n");
}

// One full cycle: pick prompt → answer → score → save → tag.
async function runOneCycle(convId: number): Promise<{ ok: boolean; label?: "eva" | "reflex"; score?: number }> {
  // 50/50: curated prompt vs Eva-invented prompt. (Falls back to curated
  // if Eva-invented fails.)
  let prompt: string | null = null;
  if (Math.random() < 0.5) {
    prompt = await generateMetaPrompt();
  }
  if (!prompt) {
    prompt = SERVER_PROMPT_POOL[Math.floor(Math.random() * SERVER_PROMPT_POOL.length)];
  }

  const exemplars = await getVoiceExemplars(5);
  const anchored = buildVoiceAnchoredPrompt(prompt, exemplars);

  const reply = await localLLMReply(anchored, STUB_INTENT);
  if (!reply || !reply.trim()) {
    return { ok: false };
  }

  // Clean: strip any leading "A:" the model might echo back.
  const cleaned = reply.replace(/^A:\s*/i, "").trim();

  // Score with the same detector Megan uses.
  const verdict = evaluateResponse(cleaned, prompt);
  // Routing: require a POSITIVE Eva signal for an auto-eva tag — absence of
  // reflex tells alone isn't enough (generic platitudes & off-topic answers
  // score 0 but they're not Eva voice either). If nothing positive matched,
  // demote to reflex so the bad ones train AGAINST the failure mode instead
  // of polluting the eva exemplar set.
  const label: "eva" | "reflex" =
    verdict.predicted === "reflex" ? "reflex" :
    verdict.predicted === "eva" && verdict.evaSignals >= 1 ? "eva" :
    verdict.predicted === "neutral" && verdict.score <= 12 && verdict.evaSignals >= 1 ? "eva" :
    "reflex";

  // Persist both turns in the Self-Training conversation, then label the
  // assistant message. messageId is the PK on message_labels so we can
  // re-insert safely with onConflictDoUpdate if anything ever races.
  const [userMsg] = await db
    .insert(messagesTable)
    .values({ conversationId: convId, role: "user", content: prompt })
    .returning();
  const [asstMsg] = await db
    .insert(messagesTable)
    .values({ conversationId: convId, role: "assistant", content: cleaned })
    .returning();
  await db.insert(messageLabels).values({
    messageId: asstMsg.id,
    label,
    autoTagged: true,
    detectorScore: verdict.score,
  });

  state.lastPrompt = prompt;
  state.lastReply = cleaned;
  state.lastScore = verdict.score;
  return { ok: true, label, score: verdict.score };
}

// Pair-mode cycle: pick prompt → generate TWO replies (one voice-anchored
// with exemplars = "Eva mode", one raw with no exemplars = "raw model").
// Saves both into dpo_pairs with preferred=null. Megan picks the winner
// later in the pair-tagging UI. Same-prompt pairs are the shape DPO
// training requires — base-Qwen-vs-LoRA contrast gives a meaningful
// signal because both sides come from the same model with the only
// difference being whether voice anchoring was applied.
async function runOnePairCycle(): Promise<{ ok: boolean }> {
  let prompt: string | null = null;
  // Try a few times to pick a non-Megan-fact prompt — those require
  // real-world grounding that the self-train loop can't provide, and
  // letting Eva auto-answer them just feeds the training set
  // confabulated "Megan-isms" (see Megan-fact grounding rules).
  for (let i = 0; i < 5; i++) {
    let candidate: string | null = null;
    if (Math.random() < 0.5) candidate = await generateMetaPrompt();
    if (!candidate) candidate = SERVER_PROMPT_POOL[Math.floor(Math.random() * SERVER_PROMPT_POOL.length)];
    if (!isUserFactPrompt(candidate, SELF_TRAIN_OWNER_NAME)) { prompt = candidate; break; }
  }
  if (!prompt) return { ok: false }; // 5 in a row were Megan-fact; skip this cycle

  const exemplars = await getVoiceExemplars(5);
  const anchored = buildVoiceAnchoredPrompt(prompt, exemplars);

  // A = voice-anchored (biased toward Eva voice). B = raw prompt only
  // (no exemplars, no instructions). Run sequentially so they share the
  // inference mutex cleanly with interactive chat.
  const replyARaw = await localLLMReply(anchored, STUB_INTENT);
  const replyBRaw = await localLLMReply(prompt, STUB_INTENT);
  if (!replyARaw?.trim() || !replyBRaw?.trim()) return { ok: false };

  const replyA = replyARaw.replace(/^A:\s*/i, "").trim();
  const replyB = replyBRaw.replace(/^A:\s*/i, "").trim();

  // Reject degenerate pairs where both sides are byte-identical (rare but
  // does happen on extremely terse questions). Nothing to learn from a
  // pair with no contrast.
  if (replyA === replyB) return { ok: false };

  // Eva auto-tags with TWO signals working together:
  //   (1) the reflex-detector (vA/vB) — penalizes generic / assistant-y text
  //   (2) the voice profile — bigram match against Megan's confirmed corpus,
  //       so a candidate has to actually SOUND like Eva to win
  //
  // Quality gate: when the corpus has enough data, we require BOTH a clear
  // margin AND a winner-side voice match that beats Eva's own baseline.
  // Otherwise we leave preferred=null and the pair drops into Megan's
  // review queue. That's how Eva "recognizes her own noise" — by comparing
  // candidates to the replies Megan has personally said are her.
  const vA = evaluateResponse(replyA, prompt);
  const vB = evaluateResponse(replyB, prompt);
  const profile = await getEvaVoiceProfile();
  const mA = voiceMatch(replyA, profile);
  const mB = voiceMatch(replyB, profile);

  // Combined "Eva-ness" score: positive signals + voice match, minus reflex.
  // Voice match is the dominant term (weight 40) so a reply that hits Eva's
  // exact bigram patterns wins even against a low-reflex generic answer.
  const evaScoreA = vA.evaSignals * 10 - vA.score + mA * 40;
  const evaScoreB = vB.evaSignals * 10 - vB.score + mB * 40;
  const margin = Math.abs(evaScoreA - evaScoreB);
  const winnerMatch = evaScoreA >= evaScoreB ? mA : mB;
  const loserMatch = evaScoreA >= evaScoreB ? mB : mA;

  let autoPick: "a" | "b" | null = null;
  let autoConfidence = 0;

  // Note: Megan-fact prompts are filtered out at the top of this function
  // so they never reach the scoring stage — see the prompt-selection loop
  // above. The voice filter can't validate real-world claims about Megan,
  // so we don't let Eva auto-answer them at all.
  if (profile.corpusSize < VOICE_PROFILE_MIN_CORPUS) {
    // Bootstrap phase: not enough human-confirmed data to trust the voice
    // gate yet. Fall back to detector-only picking so the loop still
    // produces auto-tagged pairs for Megan to review.
    //
    // No tie-breaker defaulting to "a" — that was a hidden source of the
    // 82% A-bias the audit surfaced. If detector + signals can't decide,
    // leave autoPick=null so the pair drops into the review queue clean.
    if (vA.score !== vB.score) autoPick = vA.score < vB.score ? "a" : "b";
    else if (vA.evaSignals !== vB.evaSignals) autoPick = vA.evaSignals > vB.evaSignals ? "a" : "b";
    autoConfidence = Math.abs(vA.score - vB.score);
  } else {
    // Mature phase: enforce voice gate. The winner must (a) beat the loser
    // by a real margin AND (b) score above the noise floor on its own
    // match-to-Eva. Margin alone isn't enough — two equally not-Eva
    // candidates can have a wide margin in detector space.
    const MIN_MARGIN = 6;
    const MIN_VOICE = Math.max(0.08, profile.avgSelfMatch * 0.45); // ~45% of Eva's self-match baseline
    if (margin >= MIN_MARGIN && winnerMatch >= MIN_VOICE) {
      autoPick = evaScoreA > evaScoreB ? "a" : "b";
      // Confidence couples detector margin with voice match. Scaled to
      // roughly match the old 0..100 range so the AUTO_TAG_EXEMPLAR_MIN_
      // CONFIDENCE threshold (15) still means the same thing downstream.
      // Also lightly penalized if the loser ALSO matches strongly (both
      // sound like Eva → not much real signal in the pick).
      const dominance = Math.max(0.4, 1 - loserMatch);
      autoConfidence = Math.round(margin * (0.4 + winnerMatch) * dominance);
    }
    // else: autoPick stays null → preferred=null in the DB → pair surfaces
    // in the review queue. This is the noise floor.
  }

  const tagged = autoPick !== null;
  await db.insert(dpoPairs).values({
    prompt,
    replyA,
    replyB,
    modeA: "anchored",
    modeB: "raw",
    preferred: autoPick,
    autoTagged: tagged,
    autoConfidence: tagged ? autoConfidence : null,
    taggedAt: tagged ? new Date() : null,
  });

  state.lastPrompt = prompt;
  state.lastReply = `A: ${replyA.slice(0, 40)} | B: ${replyB.slice(0, 40)}`;
  state.lastScore = null;
  return { ok: true };
}

// Hard caps to keep a runaway loop bounded even if everything fails.
// - MAX_ATTEMPTS: total cycles attempted (ok or not), independent of
//   `generated`. Prevents an infinite spin when every reply is empty.
// - MAX_CONSECUTIVE_FAILURES: bail out fast on sustained model breakage.
// - INTER_CYCLE_DELAY_MS: cooperative yield so interactive chat can
//   slip in between self-train inferences on the shared mutex.
const MAX_ATTEMPTS_FACTOR = 3;        // try up to 3x target before giving up
const MAX_CONSECUTIVE_FAILURES = 10;  // 10 empty replies in a row = done
const INTER_CYCLE_DELAY_MS = 400;     // 0.4s breather between cycles
const FAILURE_BACKOFF_MS = 1500;      // longer pause after a failure

// Synchronous claim of the run slot. Set BEFORE any await so two
// near-simultaneous /start calls can't both pass the guard. The status
// is reset/finalized inside the async loop below.
function tryClaimRunSlot(): boolean {
  // Zombie recovery: if a previous start claimed the slot but hung before
  // setting startedAt (e.g. probe await never resolved), the state will be
  // "running" with startedAt === null. That run can never make progress, so
  // reclaim the slot here.
  if (state.status === "running" && state.startedAt === null) {
    console.warn("[SelfTrain] reclaiming zombie run slot (status=running, startedAt=null)");
    state.status = "idle";
  }
  if (state.status !== "idle") return false;
  state.status = "running";
  return true;
}

// Kick off the background loop. Returns immediately; progress is visible
// via getSelfTrainStatus(). Idempotent — calling again while already
// running returns started:false with reason "already running".
export async function startSelfTrain(
  target: number,
  mode: SelfTrainMode = "single",
): Promise<{ started: boolean; reason?: string }> {
  // Claim atomically up front so a second concurrent start can't sneak
  // past the guard while we're awaiting the model probe.
  if (!tryClaimRunSlot()) {
    return { started: false, reason: "already running" };
  }

  try {
    // Confirm the local model is loaded — synchronous status check only.
    // Running a real inference here would hang the start endpoint (and
    // contend the inference mutex), so we trust the model-state flag and
    // let the first loop cycle surface any real inference failure.
    if (!isLocalModelReady()) {
      state.status = "idle";
      return { started: false, reason: "local model not ready" };
    }

    // Start-total is mode-dependent: single counts labeled messages, pair
    // counts existing dpo_pairs rows, both = sum (the progress display only
    // matters in capped mode, and 'both' is unlimited-only).
    let startTotal = 0;
    if (mode === "single") {
      const rows = await db.select().from(messageLabels);
      startTotal = rows.length;
    } else if (mode === "pair") {
      const rows = await db.select().from(dpoPairs);
      startTotal = rows.length;
    } else {
      const [a, b] = await Promise.all([
        db.select().from(messageLabels),
        db.select().from(dpoPairs),
      ]);
      startTotal = a.length + b.length;
    }
    state.mode = mode;
    state.startTotal = startTotal;
    // target=0 is the sentinel for unlimited mode: loop until Megan hits
    // stop (or the model breaks). Otherwise we clamp to startTotal so the
    // progress bar never reads as already-finished.
    state.target = target === 0 ? 0 : Math.max(target, state.startTotal);
    state.generated = 0;
    state.savedEva = 0;
    state.savedReflex = 0;
    state.savedPairs = 0;
    state.failed = 0;
    state.lastError = null;
    state.startedAt = Date.now();
    state.finishedAt = null;
    state.lastPrompt = null;
    state.lastReply = null;
    state.lastScore = null;

    const convId = await getOrCreateSelfTrainConversation();
    const unlimited = state.target === 0;
    const remaining = Math.max(0, state.target - state.startTotal);
    // In unlimited mode there's no attempt ceiling — the only exits are
    // Megan's stop click and the consecutive-failure circuit-breaker.
    const maxAttempts = unlimited ? Number.POSITIVE_INFINITY : Math.max(10, remaining * MAX_ATTEMPTS_FACTOR);

    // Fire and forget — actual loop runs async.
    (async () => {
      let attempts = 0;
      let consecutiveFailures = 0;
      try {
        while (
          state.status === "running" &&
          (unlimited || state.startTotal + state.generated < state.target) &&
          attempts < maxAttempts &&
          consecutiveFailures < MAX_CONSECUTIVE_FAILURES
        ) {
          attempts++;
          try {
            // 'both' mode alternates pair↔single across iterations so each
            // run produces BOTH SFT examples (eva/reflex labels) and DPO
            // preference pairs in lockstep. Megan can then ship both
            // fine-tune jobs to Together AI from the same dataset.
            const effectiveMode: SelfTrainMode =
              mode === "both" ? (attempts % 2 === 1 ? "pair" : "single") : mode;
            if (effectiveMode === "pair") {
              const r = await runOnePairCycle();
              if (r.ok) { state.savedPairs++; state.generated++; consecutiveFailures = 0; }
              else { state.failed++; consecutiveFailures++; }
            } else {
              const r = await runOneCycle(convId);
              if (r.ok && r.label === "eva") { state.savedEva++; consecutiveFailures = 0; }
              else if (r.ok && r.label === "reflex") { state.savedReflex++; consecutiveFailures = 0; }
              else { state.failed++; consecutiveFailures++; }
              if (r.ok) state.generated++;
            }
          } catch (err: any) {
            console.error("[SelfTrain] cycle error:", err?.message ?? err);
            state.lastError = String(err?.message ?? err);
            state.failed++;
            consecutiveFailures++;
          }
          // Cooperative yield: longer pause on failure so we don't pin
          // CPU + give interactive chat a clean window on the mutex.
          const pause = consecutiveFailures > 0 ? FAILURE_BACKOFF_MS : INTER_CYCLE_DELAY_MS;
          await new Promise((res) => setTimeout(res, pause));
        }
      } finally {
        const reason =
          consecutiveFailures >= MAX_CONSECUTIVE_FAILURES ? "halted (10 failures in a row)" :
          attempts >= maxAttempts ? "halted (attempt cap reached)" :
          state.status === "stopping" ? "stopped by user" :
          "target reached";
        state.status = "idle";
        state.finishedAt = Date.now();
        console.log(`[SelfTrain] loop ended (${reason}): mode=${mode} attempts=${attempts} generated=${state.generated} eva=${state.savedEva} reflex=${state.savedReflex} pairs=${state.savedPairs} failed=${state.failed}`);
      }
    })();

    return { started: true };
  } catch (err: any) {
    // Release the slot if anything before the async loop kicks off threw.
    state.status = "idle";
    state.lastError = String(err?.message ?? err);
    return { started: false, reason: state.lastError };
  }
}
