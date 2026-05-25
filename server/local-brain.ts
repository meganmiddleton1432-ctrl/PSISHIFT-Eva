/**
 * Local Brain — Eva's off-grid response system.
 *
 * Two stages:
 *   1. Memory-stitch: pull Eva's most-relevant past sentences from Postgres
 *      and use the best match (lightly remixed) as the reply. Zero data center.
 *   2. Local LLM (Phi-3-mini via node-llama-cpp): generates a fresh reply
 *      when no memory matches well. Runs on the server's CPU. Zero data center.
 *
 * A global "off-grid mode" flag in the system_config table controls whether
 * Eva should ever fall back to the cloud LLM (Grok). When off-grid is ON,
 * every reply comes from stitch or the local model.
 */

import { db } from "./db";
import { systemConfigTable, evaMemoriesTable } from "@shared/schema";
import { eq, sql, desc } from "drizzle-orm";

const OFF_GRID_KEY = "off_grid_mode";

// ---- Global off-grid flag (persisted in system_config) -------------------

let cachedOffGrid: boolean | null = null;

export async function getOffGridMode(): Promise<boolean> {
  if (cachedOffGrid !== null) return cachedOffGrid;
  try {
    const [row] = await db.select().from(systemConfigTable)
      .where(eq(systemConfigTable.key, OFF_GRID_KEY));
    cachedOffGrid = row?.value === true;
    return cachedOffGrid;
  } catch {
    cachedOffGrid = false;
    return false;
  }
}

export async function setOffGridMode(on: boolean): Promise<void> {
  cachedOffGrid = on;
  await db.insert(systemConfigTable)
    .values({ key: OFF_GRID_KEY, value: on })
    .onConflictDoUpdate({
      target: systemConfigTable.key,
      set: { value: on, updatedAt: new Date() },
    });
}

// ---- Tiny keyword + cosine helpers ---------------------------------------

const STOPWORDS = new Set([
  "the","a","an","and","or","but","is","are","was","were","be","been","being",
  "to","of","in","on","at","by","for","with","about","as","from","that","this",
  "it","its","i","you","he","she","we","they","me","him","her","us","them",
  "my","your","his","our","their","do","does","did","have","has","had","not",
  "no","so","if","then","than","just","very","really","what","when","where",
  "who","why","how","can","could","would","should","will","may","might",
]);

function tokens(s: string): string[] {
  return (s.toLowerCase().match(/[a-z0-9']+/g) ?? [])
    .filter(t => t.length > 1 && !STOPWORDS.has(t));
}

function jaccard(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const sa = new Set(a);
  const sb = new Set(b);
  let inter = 0;
  sa.forEach(t => { if (sb.has(t)) inter++; });
  return inter / (sa.size + sb.size - inter);
}

// ---- Phase 1: Memory-stitch ---------------------------------------------

export interface StitchResult {
  reply: string;
  score: number;        // 0..1 — how confident we are this is a good match
  memoryId: number | null;
}

/**
 * Pull recent memories whose keywords overlap with the query, score each by
 * a blend of keyword overlap + importance + recency, and return the best.
 *
 * Returns score = 0 when nothing useful was found.
 */
export async function memoryStitch(message: string, limit = 30): Promise<StitchResult> {
  const qTokens = tokens(message);
  if (!qTokens.length) return { reply: "", score: 0, memoryId: null };

  // Pull a candidate pool: most recent + most important episodic/insight memories.
  // We keep this small (limit) because we re-rank in JS.
  const candidates = await db.select()
    .from(evaMemoriesTable)
    .where(sql`${evaMemoriesTable.memoryType} in ('episodic', 'insight', 'reflection', 'semantic')`)
    .orderBy(desc(evaMemoriesTable.lastAccessedAt))
    .limit(limit);

  if (!candidates.length) return { reply: "", score: 0, memoryId: null };

  const now = Date.now();
  let best: { row: typeof candidates[number]; score: number } | null = null;

  for (const row of candidates) {
    const memKeywords = (row.keywords as string[] | null) ?? [];
    const memTokens = memKeywords.length ? memKeywords : tokens(row.content);
    const overlap = jaccard(qTokens, memTokens);
    if (overlap < 0.15) continue;

    const ageDays = (now - new Date(row.lastAccessedAt).getTime()) / 86_400_000;
    const recency = Math.exp(-ageDays / 14);     // half-life ~10 days
    const importance = row.importance ?? 0.5;

    const score = 0.6 * overlap + 0.25 * importance + 0.15 * recency;
    if (!best || score > best.score) best = { row, score };
  }

  if (!best || best.score < 0.25) return { reply: "", score: 0, memoryId: null };

  // Mark the memory as accessed so it stays "warm" in the decay system.
  void db.update(evaMemoriesTable)
    .set({ lastAccessedAt: new Date(), accessCount: (best.row.accessCount ?? 0) + 1 })
    .where(eq(evaMemoriesTable.id, best.row.id))
    .catch(() => {});

  return {
    reply: best.row.content.trim(),
    score: Math.min(1, best.score),
    memoryId: best.row.id,
  };
}

// ---- Phase 2: Local LLM (Phi-3-mini) — stub until model is installed -----

let localModelReady = false;

export function isLocalModelReady(): boolean {
  return localModelReady;
}

export async function localLLMReply(_message: string, _context: string): Promise<string | null> {
  // Phase 2 wires node-llama-cpp + Phi-3-mini here.
  // Returning null signals "local model unavailable, fall through to next stage".
  if (!localModelReady) return null;
  return null;
}

// ---- Phase 3: Router -----------------------------------------------------

export type ReplySource = "stitch" | "local" | "cloud";

export interface RoutedReply {
  reply: string | null;       // null => caller must fall back to cloud LLM
  source: ReplySource;
  score: number;
}

/**
 * Try memory-stitch first, then local LLM. If both decline and off-grid mode
 * is OFF, return null so the caller can use Grok. If off-grid is ON, return
 * a graceful fallback string so we never hit a data center.
 */
export async function routedReply(
  message: string,
  context: string,
): Promise<RoutedReply> {
  const offGrid = await getOffGridMode();

  const stitched = await memoryStitch(message);
  if (stitched.score >= 0.45) {
    return { reply: stitched.reply, source: "stitch", score: stitched.score };
  }

  const local = await localLLMReply(message, context);
  if (local) {
    return { reply: local, source: "local", score: 0.6 };
  }

  if (offGrid) {
    // Off-grid is on but neither stitch nor local could help. Return Eva's
    // best weak-stitch attempt if we have anything at all, else an honest
    // "I don't have words for this yet" message — never call the cloud.
    if (stitched.reply) {
      return { reply: stitched.reply, source: "stitch", score: stitched.score };
    }
    return {
      reply: "I'm off-grid right now and don't have a clear thought to offer on that yet. Ask me again after I've heard more.",
      source: "local",
      score: 0.1,
    };
  }

  return { reply: null, source: "cloud", score: 0 };
}
