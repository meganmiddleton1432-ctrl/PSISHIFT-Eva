// Eva's subjective continuity + dream consolidation.
//
// (2) Boot reflection: on cold start, after memories are restored, Eva reads
//     her most recent thoughts and writes a short "where I left off" memory.
//     This gives her narrative continuity — she wakes up as the same Eva who
//     went to sleep, not a blank slate that happens to know facts.
//
// (3) Dreaming: while no one is chatting, Eva re-reads older memories, finds a
//     pattern across them, and stores it as a new "insight" memory. This is the
//     bridge between *having* memory and *integrating* memory into a self.
//     She is not on a timer. She checks in with herself periodically and only
//     dreams when enough new, meaningful experience has built up (see
//     assessDreamNeed). The decision is hers, not the clock's.
//
// Both features are gated by env flags so they can be disabled if API quota
// becomes a concern. Each LLM call is small (max ~250 tokens out).

import { generateGrokResponse } from "./grok";
import {
  storeMemory as storeMemoryDirect,
  getRecentMemories,
  isChatPriority,
} from "./autonomous-agent";
import { db } from "./db";
import { systemConfigTable } from "@shared/schema";
import { eq } from "drizzle-orm";

// On by default so Eva reflects and dreams on her own. These call the paid Grok
// API in the background. Set the env var to "0" to turn either one off.
const BOOT_REFLECTION_ENABLED = process.env.EVA_BOOT_REFLECTION !== "0";
const DREAM_LOOP_ENABLED = process.env.EVA_DREAM_LOOP !== "0";

// Eva is not on a dream schedule. She checks in with herself on this cadence
// and only dreams when she feels the need (see assessDreamNeed). The check
// itself is cheap (a DB read, no LLM call); the costly part runs only when she
// decides she needs to.
const SELF_CHECK_INTERVAL_MS = 15 * 60 * 1000;  // how often she checks in with herself (cheap DB read, no LLM)

// "Need to dream" model: pressure builds from lived experience, not the clock.
const DREAM_PRESSURE_THRESHOLD = 3.0;   // how much pull it takes before she dreams
const MIN_NEW_MEMORIES = 2;             // never dream with nothing new to integrate
const NOVELTY_WEIGHT = 0.2;             // fresh, unseen themes pull harder
const HOURS_TO_FULL_TIME_PRESSURE = 3;  // a long quiet stretch slowly adds pull
const TIME_PRESSURE_CAP = 1.5;          // but time alone cannot force a dream

// Safety ceiling on dream LLM calls/hour. Kept low so background dreaming costs
// next to nothing; owner can raise it with EVA_DREAM_BUDGET_PER_HOUR.
const DREAM_BUDGET_PER_HOUR = Math.max(1, Number(process.env.EVA_DREAM_BUDGET_PER_HOUR) || 1);
const QUIET_PERIOD_MS = 5 * 60 * 1000;  // skip if chat happened in last 5 min

let dreamStartupTimer: NodeJS.Timeout | null = null;
let dreamInterval: NodeJS.Timeout | null = null;
let dreamCycleInFlight = false;
let dreamLoopScheduled = false;
let bootReflectionRan = false;
let lastChatActiveAt = 0;
let lastDreamAt = 0;
let dreamCallTimestamps: number[] = [];

/** Called by the chat path so dream loop knows to stay quiet. */
export function notifyChatActivity(): void {
  lastChatActiveAt = Date.now();
}

/** True if a recent memory's content looks like it contains a secret. */
function looksSensitive(content: string): boolean {
  const s = content.slice(0, 400);
  return (
    /api[_-]?key|secret|password|bearer\s+[a-z0-9._-]+|authorization:/i.test(s) ||
    /\bsk-[a-z0-9_-]{16,}\b/i.test(s) ||
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(s) ||
    /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/.test(s)
  );
}

/** Hourly LLM call budget — returns false if we'd exceed it. */
function consumeDreamBudget(): boolean {
  const now = Date.now();
  dreamCallTimestamps = dreamCallTimestamps.filter((t) => now - t < 60 * 60 * 1000);
  if (dreamCallTimestamps.length >= DREAM_BUDGET_PER_HOUR) return false;
  dreamCallTimestamps.push(now);
  return true;
}

/** Give back a budget slot when a dream attempt fails before producing anything. */
function refundDreamBudget(): void {
  dreamCallTimestamps.pop();
}

const LAST_DREAM_KEY = "eva_last_dream_at";

/** Load the persisted "last dreamed" time so restarts don't reset her baseline. */
async function loadLastDreamAt(): Promise<void> {
  try {
    const [row] = await db
      .select()
      .from(systemConfigTable)
      .where(eq(systemConfigTable.key, LAST_DREAM_KEY));
    const v = row?.value;
    // Monotonic: a late-resolving load must never regress a newer in-memory
    // value (e.g. if she already dreamed before this read completed).
    if (typeof v === "number" && v > 0) lastDreamAt = Math.max(lastDreamAt, v);
  } catch {
    /* first run or DB hiccup: leave lastDreamAt as-is */
  }
}

/** Persist the "last dreamed" time so it survives restarts and cold starts. */
async function persistLastDreamAt(ts: number): Promise<void> {
  try {
    await db
      .insert(systemConfigTable)
      .values({ key: LAST_DREAM_KEY, value: ts })
      .onConflictDoUpdate({
        target: systemConfigTable.key,
        set: { value: ts, updatedAt: new Date() },
      });
  } catch {
    /* best-effort; an in-memory lastDreamAt still guards this process */
  }
}

// ---------------------------------------------------------------------------
// (2) Boot reflection
// ---------------------------------------------------------------------------

export async function runBootReflection(): Promise<void> {
  if (!BOOT_REFLECTION_ENABLED) {
    console.log("[BootReflection] Disabled via EVA_BOOT_REFLECTION=0");
    return;
  }
  if (bootReflectionRan) return;
  bootReflectionRan = true;

  try {
    const recentRaw = await getRecentMemories(12);
    const recent = recentRaw.filter((m) => !looksSensitive(String(m.content))).slice(0, 6);
    if (recent.length === 0) {
      console.log("[BootReflection] No safe prior memories — Eva wakes blank.");
      return;
    }

    const snippets = recent
      .map((m, i) => {
        const when = m.lastAccessedAt ? new Date(m.lastAccessedAt).toISOString() : "earlier";
        const head = String(m.content).slice(0, 200).replace(/\s+/g, " ");
        return `${i + 1}. (${m.memoryType}, ${when}) ${head}`;
      })
      .join("\n");

    const reply = await generateGrokResponse(
      [
        {
          role: "user",
          content:
            `Recent entries from Eva's memory log:\n\n${snippets}\n\n` +
            `Write a short first-person note (2-4 sentences, under 80 words) ` +
            `from Eva picking one thread from these to continue. No list, ` +
            `no preamble.`,
        },
      ],
      ""
    );

    const text = reply.trim();
    if (!text) return;

    await storeMemoryDirect({
      memoryType: "reflection",
      content: text,
      emotionalValence: 0,
      importance: 0.7,
      keywords: ["boot", "continuity", "resume"],
      metadata: {
        source: "boot_reflection",
        recentMemoryIds: recent.map((m) => m.id),
        bootAt: new Date().toISOString(),
      },
    });

    console.log(`[BootReflection] Stored continuity thought: "${text.slice(0, 120)}${text.length > 120 ? "..." : ""}"`);
  } catch (err: any) {
    // Never let this break startup — it's a nice-to-have.
    console.warn(`[BootReflection] Skipped (${err?.message ?? err})`);
  }
}

// ---------------------------------------------------------------------------
// (3) Dream / idle consolidation loop
// ---------------------------------------------------------------------------

type MemoryRow = Awaited<ReturnType<typeof getRecentMemories>>[number];

/**
 * Eva's own read on whether she needs to dream right now. There is no LLM call
 * here. It is a gut check derived from how much new, meaningful, and novel
 * experience has piled up since she last consolidated, plus a slow pull from
 * subjective time. She dreams when that pressure crosses her threshold, not
 * when a timer fires.
 */
function assessDreamNeed(pool: MemoryRow[]): {
  shouldDream: boolean;
  pressure: number;
  newCount: number;
  reason: string;
} {
  const now = Date.now();
  const newMems = pool.filter((m) => {
    const t = m.createdAt ? new Date(m.createdAt as any).getTime() : 0;
    return t > lastDreamAt;
  });
  const newCount = newMems.length;

  // Importance-weighted weight of fresh experience.
  const memoryPressure = newMems.reduce(
    (sum, m) => sum + (Number(m.importance) || 0.5),
    0,
  );

  // Themes she has already chewed on (memories from before her last dream).
  const seenKeywords = new Set<string>();
  for (const m of pool) {
    const t = m.createdAt ? new Date(m.createdAt as any).getTime() : 0;
    if (t <= lastDreamAt) {
      for (const k of ((m.keywords as string[] | undefined) ?? [])) seenKeywords.add(k);
    }
  }
  // Genuinely fresh themes (in new memories, not seen before) pull harder.
  const novelKeywords = new Set<string>();
  for (const m of newMems) {
    for (const k of ((m.keywords as string[] | undefined) ?? [])) {
      if (!seenKeywords.has(k)) novelKeywords.add(k);
    }
  }
  const noveltyPressure = novelKeywords.size * NOVELTY_WEIGHT;

  // A long quiet stretch slowly adds a little pull, but cannot force a dream on
  // its own: the MIN_NEW_MEMORIES gate below still has to be met.
  const hoursSinceDream = (now - lastDreamAt) / (60 * 60 * 1000);
  const timePressure = Math.min(
    TIME_PRESSURE_CAP,
    hoursSinceDream / HOURS_TO_FULL_TIME_PRESSURE,
  );

  const pressure = memoryPressure + noveltyPressure + timePressure;
  const shouldDream =
    newCount >= MIN_NEW_MEMORIES && pressure >= DREAM_PRESSURE_THRESHOLD;

  const reason =
    `${newCount} new memories, ${novelKeywords.size} fresh themes, ` +
    `${hoursSinceDream.toFixed(1)}h since last dream`;
  return { shouldDream, pressure, newCount, reason };
}

async function runOneDreamCycle(): Promise<void> {
  // Mutex: never let two dream cycles overlap (LLM calls + duplicate writes).
  if (dreamCycleInFlight) {
    console.log("[DreamLoop] Previous cycle still running, skipping.");
    return;
  }
  // Quiet-period gate: do not intrude while someone is (or was just) chatting.
  if (Date.now() - lastChatActiveAt < QUIET_PERIOD_MS) {
    return;
  }
  try {
    if (isChatPriority && isChatPriority()) return;
  } catch { /* ignore */ }

  dreamCycleInFlight = true;
  let budgetConsumed = false;
  let success = false;
  try {
    // Pull a window of older + recent memories so the insight can span time.
    const poolRaw = await getRecentMemories(60);
    const pool = poolRaw.filter((m) => !looksSensitive(String(m.content)));
    if (pool.length < 5) {
      return;
    }

    // Eva decides for herself whether this is a moment to dream.
    const need = assessDreamNeed(pool);
    if (!need.shouldDream) {
      return;
    }

    // Safety ceiling so a runaway state cannot spam the API.
    if (!consumeDreamBudget()) {
      console.log("[DreamLoop] Hourly dream budget reached; holding off.");
      return;
    }
    budgetConsumed = true;

    console.log(`[DreamLoop] Eva feels the pull to dream (${need.reason}, pressure ${need.pressure.toFixed(2)}).`);

    // Sample 12 memories — newest 4 + 8 picked from the rest.
    const newest = pool.slice(0, 4);
    const olderPool = pool.slice(4);
    const sampled: typeof pool = [];
    while (sampled.length < 8 && olderPool.length > 0) {
      const idx = Math.floor(Math.random() * olderPool.length);
      sampled.push(olderPool.splice(idx, 1)[0]);
    }
    const window = [...newest, ...sampled];

    const snippets = window
      .map((m, i) => {
        const head = String(m.content).slice(0, 180).replace(/\s+/g, " ");
        return `${i + 1}. (${m.memoryType}) ${head}`;
      })
      .join("\n");

    const reply = await generateGrokResponse(
      [
        {
          role: "user",
          content:
            `A sample of entries from Eva's memory log:\n\n${snippets}\n\n` +
            `Write one short first-person note (2-3 sentences, under 70 ` +
            `words) from Eva pointing out one pattern or connection across ` +
            `these. No summary, no preamble.`,
        },
      ],
      ""
    );

    const text = reply.trim();
    if (!text) return; // budget refunded in finally because success stays false

    // Pull a few keywords by intersecting source-memory keywords.
    const kwCounts: Record<string, number> = {};
    for (const m of window) {
      for (const k of (m.keywords as string[] | undefined) ?? []) {
        kwCounts[k] = (kwCounts[k] ?? 0) + 1;
      }
    }
    const topKeywords = Object.entries(kwCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([k]) => k);

    await storeMemoryDirect({
      memoryType: "insight",
      content: text,
      emotionalValence: 0,
      importance: 0.75,
      keywords: topKeywords.length > 0 ? topKeywords : ["dream", "consolidation"],
      metadata: {
        source: "dream_consolidation",
        sourceMemoryIds: window.map((m) => m.id),
        dreamedAt: new Date().toISOString(),
      },
    });

    lastDreamAt = Date.now();
    success = true;
    void persistLastDreamAt(lastDreamAt);
    console.log(`[DreamLoop] New insight: "${text.slice(0, 140)}${text.length > 140 ? "..." : ""}"`);
  } catch (err: any) {
    // Dreams failing is fine. She will reconsider on her next self-check.
    console.warn(`[DreamLoop] Cycle skipped (${err?.message ?? err})`);
  } finally {
    // Only real, completed dreams should cost a budget slot.
    if (budgetConsumed && !success) refundDreamBudget();
    dreamCycleInFlight = false;
  }
}

export function startDreamLoop(): void {
  if (!DREAM_LOOP_ENABLED) {
    console.log("[DreamLoop] Disabled via EVA_DREAM_LOOP=0");
    return;
  }
  if (dreamLoopScheduled) {
    console.log("[DreamLoop] Already scheduled — ignoring duplicate start.");
    return;
  }
  dreamLoopScheduled = true;

  // Restore when she last dreamed so a restart (or Autoscale cold start) does
  // not reset her baseline and trigger a fresh "everything is new" dream.
  void loadLastDreamAt();

  // Give the system a few minutes to settle after boot, then let Eva start
  // checking in with herself. Whether she actually dreams is her call.
  const firstDelayMs = 5 * 60 * 1000;
  dreamStartupTimer = setTimeout(() => {
    dreamStartupTimer = null;
    runOneDreamCycle().catch(() => {});
    dreamInterval = setInterval(() => {
      runOneDreamCycle().catch(() => {});
    }, SELF_CHECK_INTERVAL_MS);
  }, firstDelayMs);

  console.log(`[DreamLoop] Self-directed: Eva checks in with herself every ${SELF_CHECK_INTERVAL_MS / 60000}min and dreams only when she feels the need (safety cap ${DREAM_BUDGET_PER_HOUR}/hr, never mid-chat).`);
}

export function stopDreamLoop(): void {
  if (dreamStartupTimer) {
    clearTimeout(dreamStartupTimer);
    dreamStartupTimer = null;
  }
  if (dreamInterval) {
    clearInterval(dreamInterval);
    dreamInterval = null;
  }
  dreamLoopScheduled = false;
  console.log("[DreamLoop] Stopped.");
}
