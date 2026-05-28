import * as fs from 'fs';
import * as path from 'path';
import { db, isDbHealthy } from './db';
import {
  evaMemoriesTable,
  evaKnowledgeTable,
  evaActionsTable,
  evaGoalsTable,
  evaBackupManifestsTable,
} from '../shared/schema';
import { messages as messagesTable, conversations } from '../shared/models/chat';
import { eq } from 'drizzle-orm';

export const FALLBACK_DIR = path.join(process.cwd(), 'data', 'eva-save-fallback');
const MIGRATED_DIR = path.join(FALLBACK_DIR, 'migrated');
const DEFAULT_TIMEOUT_MS = 6000;

export type SaveKind = 'memory' | 'knowledge' | 'action' | 'chat-message' | 'goal' | 'backup-manifest';

export interface SaveOutcome<T = unknown> {
  ok: boolean;
  via: 'db' | 'disk' | 'none';
  dbResult?: T;
  fallbackPath?: string;
  error?: string;
}

function ensureDir(dir: string): void {
  try { fs.mkdirSync(dir, { recursive: true }); } catch {}
}

function slug(s: string, max = 40): string {
  return (s || 'item')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max) || 'item';
}

function payloadSlug(kind: SaveKind, payload: any): string {
  if (kind === 'memory') return slug(payload?.memoryType ? `${payload.memoryType}-${String(payload.content || '').slice(0, 30)}` : String(payload?.content || ''));
  if (kind === 'knowledge') return slug(String(payload?.title || payload?.source || 'kn'));
  if (kind === 'action') return slug(String(payload?.actionType || payload?.toolUsed || 'act'));
  if (kind === 'chat-message') return slug(String(payload?.sessionId || 'msg').slice(0, 30));
  if (kind === 'goal') return slug(String(payload?.description || payload?.goalType || 'goal'));
  if (kind === 'backup-manifest') return slug(String(payload?.backupId || payload?.backupType || 'manifest'));
  return 'item';
}

function writeFallbackFile(kind: SaveKind, payload: any, errMsg?: string): string {
  ensureDir(FALLBACK_DIR);
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const name = `${ts}-${kind}-${payloadSlug(kind, payload)}-${Math.random().toString(36).slice(2, 7)}.json`;
  const full = path.join(FALLBACK_DIR, name);
  const body = {
    kind,
    payload,
    savedAt: new Date().toISOString(),
    reason: errMsg || 'db unreachable',
  };
  fs.writeFileSync(full, JSON.stringify(body, null, 2), 'utf8');
  return full;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`save timeout after ${ms}ms`)), ms);
    p.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

export async function saveWithFallback<T>(opts: {
  kind: SaveKind;
  payload: any;
  dbWrite: () => Promise<T>;
  timeoutMs?: number;
}): Promise<SaveOutcome<T>> {
  const { kind, payload, dbWrite } = opts;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  if (!isDbHealthy()) {
    const fpath = writeFallbackFile(kind, payload, 'db-marked-unhealthy');
    console.warn(`[SaveFallback] DB unhealthy, wrote ${kind} to ${path.relative(process.cwd(), fpath)}`);
    return { ok: true, via: 'disk', fallbackPath: fpath, error: 'db-marked-unhealthy' };
  }

  try {
    const dbResult = await withTimeout(dbWrite(), timeoutMs);
    return { ok: true, via: 'db', dbResult };
  } catch (e: any) {
    const msg = e?.message || String(e);
    const fpath = writeFallbackFile(kind, payload, msg);
    console.warn(`[SaveFallback] DB save failed (${msg.slice(0, 80)}), wrote ${kind} to ${path.relative(process.cwd(), fpath)}`);
    return { ok: true, via: 'disk', fallbackPath: fpath, error: msg };
  }
}

async function replayMemory(payload: any): Promise<void> {
  await db.insert(evaMemoriesTable).values(payload as any);
}
async function replayKnowledge(payload: any): Promise<void> {
  await db.insert(evaKnowledgeTable).values(payload as any);
}
async function replayAction(payload: any): Promise<void> {
  await db.insert(evaActionsTable).values(payload as any);
}
async function replayChatMessage(payload: any): Promise<void> {
  // payload: { sessionId, userMsg, assistantMsg, ownerUserId? }
  const title = `session:${payload.sessionId}`;
  let convId: number;
  const found = await db.select().from(conversations).where(eq(conversations.title, title)).limit(1);
  if (found.length > 0) {
    convId = found[0].id;
  } else {
    const [conv] = await db.insert(conversations).values({ title, userId: payload.ownerUserId ?? null }).returning();
    convId = conv.id;
  }
  await db.insert(messagesTable).values([
    { conversationId: convId, role: 'user', content: payload.userMsg },
    { conversationId: convId, role: 'assistant', content: payload.assistantMsg },
  ]);
}

async function replayGoal(payload: any): Promise<void> {
  await db.insert(evaGoalsTable).values(payload as any);
}
async function replayBackupManifest(payload: any): Promise<void> {
  await db.insert(evaBackupManifestsTable).values(payload as any);
}

const REPLAY_BY_KIND: Record<SaveKind, (p: any) => Promise<void>> = {
  memory: replayMemory,
  knowledge: replayKnowledge,
  action: replayAction,
  'chat-message': replayChatMessage,
  goal: replayGoal,
  'backup-manifest': replayBackupManifest,
};

let reconcilerBusy = false;
const MIGRATED_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

interface LastReconcile {
  scanned: number;
  migrated: number;
  failed: number;
  at: string;
}
let lastReconcile: LastReconcile | null = null;

export function getSaveFallbackStatus(): {
  pendingCount: number;
  oldestPendingAt: string | null;
  lastReconcile: LastReconcile | null;
} {
  let pendingCount = 0;
  let oldestMs: number | null = null;
  try {
    if (fs.existsSync(FALLBACK_DIR)) {
      for (const f of fs.readdirSync(FALLBACK_DIR)) {
        if (!f.endsWith('.json')) continue;
        pendingCount++;
        try {
          const st = fs.statSync(path.join(FALLBACK_DIR, f));
          if (oldestMs === null || st.mtimeMs < oldestMs) oldestMs = st.mtimeMs;
        } catch {}
      }
    }
  } catch {}
  return {
    pendingCount,
    oldestPendingAt: oldestMs !== null ? new Date(oldestMs).toISOString() : null,
    lastReconcile,
  };
}

function pruneOldMigratedFiles(): void {
  try {
    if (!fs.existsSync(MIGRATED_DIR)) return;
    const cutoff = Date.now() - MIGRATED_RETENTION_MS;
    for (const f of fs.readdirSync(MIGRATED_DIR)) {
      const full = path.join(MIGRATED_DIR, f);
      try {
        const st = fs.statSync(full);
        if (st.mtimeMs < cutoff) fs.unlinkSync(full);
      } catch {}
    }
  } catch {}
}

export async function runFallbackReconciler(): Promise<{ scanned: number; migrated: number; failed: number }> {
  if (reconcilerBusy) return { scanned: 0, migrated: 0, failed: 0 };
  reconcilerBusy = true;
  let scanned = 0, migrated = 0, failed = 0;
  try {
    if (!fs.existsSync(FALLBACK_DIR)) return { scanned, migrated, failed };
    ensureDir(MIGRATED_DIR);
    const files = fs.readdirSync(FALLBACK_DIR)
      .filter(f => f.endsWith('.json'))
      .sort();
    for (const f of files) {
      scanned++;
      const full = path.join(FALLBACK_DIR, f);
      try {
        const raw = fs.readFileSync(full, 'utf8');
        const body = JSON.parse(raw);
        const replay = REPLAY_BY_KIND[body.kind as SaveKind];
        if (!replay) { failed++; continue; }
        await withTimeout(replay(body.payload), DEFAULT_TIMEOUT_MS);
        fs.renameSync(full, path.join(MIGRATED_DIR, f));
        migrated++;
      } catch (e: any) {
        failed++;
        if (!/timeout|connection|terminated|ECONN|ETIMEDOUT/i.test(e?.message || '')) {
          console.error(`[SaveFallback] Replay failed for ${f}: ${e?.message?.slice(0, 120)}`);
        }
      }
    }
    if (scanned > 0) {
      console.log(`[SaveFallback] Reconciler: scanned=${scanned} migrated=${migrated} failed=${failed}`);
    }
    pruneOldMigratedFiles();
    lastReconcile = { scanned, migrated, failed, at: new Date().toISOString() };
  } finally {
    reconcilerBusy = false;
  }
  return { scanned, migrated, failed };
}
