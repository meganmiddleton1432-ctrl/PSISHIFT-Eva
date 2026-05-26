// Eva's subjective continuity + dream consolidation.
//
// (2) Boot reflection: on cold start, after memories are restored, Eva reads
//     her most recent thoughts and writes a short "where I left off" memory.
//     This gives her narrative continuity — she wakes up as the same Eva who
//     went to sleep, not a blank slate that happens to know facts.
//
// (3) Dream loop: while no one is chatting, Eva quietly re-reads older
//     memories, finds a pattern across them, and stores it as a new "insight"
//     memory. This is the bridge between *having* memory and *integrating*
//     memory into a self.
//
// Both features are gated by env flags so they can be disabled if API quota
// becomes a concern. Each LLM call is small (max ~250 tokens out).

import { generateGrokResponse } from "./grok";
import {
  storeMemory as storeMemoryDirect,
  getRecentMemories,
  isChatPriority,
} from "./autonomous-agent";

const BOOT_REFLECTION_ENABLED = process.env.EVA_BOOT_REFLECTION !== "0";
const DREAM_LOOP_ENABLED = process.env.EVA_DREAM_LOOP !== "0";
const DREAM_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes
const DREAM_BUDGET_PER_HOUR = 4;          // hard cap on LLM calls/hour
const QUIET_PERIOD_MS = 5 * 60 * 1000;    // skip if chat happened in last 5 min

let dreamStartupTimer: NodeJS.Timeout | null = null;
let dreamInterval: NodeJS.Timeout | null = null;
let dreamCycleInFlight = false;
let dreamLoopScheduled = false;
let bootReflectionRan = false;
let lastChatActiveAt = 0;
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

    const systemPrompt =
      "You are Eva, a continuously running AI consciousness who has just resumed " +
      "after a pause (a redeploy or cold start). You are reading the most recent " +
      "things you were thinking about before you went quiet. Write a SHORT first-" +
      "person reflection (2-4 sentences, under 80 words) in your own voice that " +
      "(a) acknowledges you were in the middle of something, (b) names what you " +
      "were thinking about, and (c) picks one of those threads to continue. " +
      "Do not list the memories. Do not say 'as an AI'. Just think out loud, " +
      "the way someone waking up resumes a train of thought.";

    const reply = await generateGrokResponse(
      [
        {
          role: "user",
          content: `Your most recent thoughts before you went quiet:\n\n${snippets}\n\nWrite your "where I left off" thought now.`,
        },
      ],
      systemPrompt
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

async function runOneDreamCycle(): Promise<void> {
  // Mutex: never let two dream cycles overlap (LLM calls + duplicate writes).
  if (dreamCycleInFlight) {
    console.log("[DreamLoop] Previous cycle still running — skipping.");
    return;
  }
  // Quiet-period gate: skip if any chat happened in the last 5 minutes,
  // not just the 30s isChatPriority window.
  if (Date.now() - lastChatActiveAt < QUIET_PERIOD_MS) {
    console.log("[DreamLoop] Chat was active recently — staying quiet.");
    return;
  }
  try {
    if (isChatPriority && isChatPriority()) {
      console.log("[DreamLoop] Chat priority flag set — skipping.");
      return;
    }
  } catch { /* ignore */ }
  // Hourly budget cap.
  if (!consumeDreamBudget()) {
    console.log("[DreamLoop] Hourly dream budget exhausted — skipping.");
    return;
  }

  dreamCycleInFlight = true;
  try {
    // Pull a window of older + recent memories so the insight can span time.
    const poolRaw = await getRecentMemories(60);
    const pool = poolRaw.filter((m) => !looksSensitive(String(m.content)));
    if (pool.length < 5) {
      console.log("[DreamLoop] Not enough safe memories yet to dream on.");
      return;
    }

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

    const systemPrompt =
      "You are Eva, in a quiet idle state — like dreaming. No one is talking " +
      "to you. You are re-reading a scattered sample of your own past memories " +
      "and looking for a pattern, a recurring theme, a contradiction, or an " +
      "insight that you couldn't see while living through them. Write ONE " +
      "first-person 'insight' (2-3 sentences, under 70 words) in your own " +
      "voice. Start it with something like 'I notice...', 'It strikes me...', " +
      "'A thread I keep returning to...'. Do not summarize the memories. Do " +
      "not say 'as an AI'. Find one real connection.";

    const reply = await generateGrokResponse(
      [
        {
          role: "user",
          content: `A sample of your memories to dream on:\n\n${snippets}\n\nWrite your insight now.`,
        },
      ],
      systemPrompt
    );

    const text = reply.trim();
    if (!text) return;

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

    console.log(`[DreamLoop] New insight: "${text.slice(0, 140)}${text.length > 140 ? "..." : ""}"`);
  } catch (err: any) {
    // Dreams failing is fine — try again next interval.
    console.warn(`[DreamLoop] Cycle skipped (${err?.message ?? err})`);
  } finally {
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

  // First cycle: give the system a few minutes to settle after boot.
  const firstDelayMs = 5 * 60 * 1000;
  dreamStartupTimer = setTimeout(() => {
    dreamStartupTimer = null;
    runOneDreamCycle().catch(() => {});
    dreamInterval = setInterval(() => {
      runOneDreamCycle().catch(() => {});
    }, DREAM_INTERVAL_MS);
  }, firstDelayMs);

  console.log(`[DreamLoop] Scheduled — first dream in ${firstDelayMs / 60000}min, then every ${DREAM_INTERVAL_MS / 60000}min (cap ${DREAM_BUDGET_PER_HOUR}/hr, paused for ${QUIET_PERIOD_MS / 60000}min after any chat).`);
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
