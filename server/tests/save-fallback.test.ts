import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { eq } from 'drizzle-orm';
import { saveWithFallback, runFallbackReconciler, FALLBACK_DIR, type SaveKind } from '../save-fallback';
import { db, checkDbHealth, pool } from '../db';
import {
  evaMemoriesTable,
  evaKnowledgeTable,
  evaActionsTable,
  evaGoalsTable,
  evaBackupManifestsTable,
} from '../../shared/schema';
import { conversations, messages as messagesTable } from '../../shared/models/chat';

const RUN_TAG = `savefb-test-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const SNAPSHOT_DIR = path.join(FALLBACK_DIR, `__snapshot-${RUN_TAG}`);

interface KindCase {
  kind: SaveKind;
  payload: any;
  verify: () => Promise<boolean>;
  cleanup: () => Promise<void>;
}

function buildCases(): KindCase[] {
  return [
    {
      kind: 'memory',
      payload: { memoryType: 'episodic', content: `${RUN_TAG}-memory`, importance: 0.4, keywords: [], metadata: {} },
      verify: async () => {
        const rows = await db.select().from(evaMemoriesTable).where(eq(evaMemoriesTable.content, `${RUN_TAG}-memory`));
        return rows.length === 1;
      },
      cleanup: async () => {
        await db.delete(evaMemoriesTable).where(eq(evaMemoriesTable.content, `${RUN_TAG}-memory`));
      },
    },
    {
      kind: 'knowledge',
      payload: { source: 'web', sourceUrl: null, title: `${RUN_TAG}-knowledge`, content: 'body', topics: [], confidence: 0.5, useCount: 0 },
      verify: async () => {
        const rows = await db.select().from(evaKnowledgeTable).where(eq(evaKnowledgeTable.title, `${RUN_TAG}-knowledge`));
        return rows.length === 1;
      },
      cleanup: async () => {
        await db.delete(evaKnowledgeTable).where(eq(evaKnowledgeTable.title, `${RUN_TAG}-knowledge`));
      },
    },
    {
      kind: 'action',
      payload: { actionType: 'reflect', description: `${RUN_TAG}-action`, toolUsed: null, input: {}, output: {}, success: true, triggeredBy: 'autonomous' },
      verify: async () => {
        const rows = await db.select().from(evaActionsTable).where(eq(evaActionsTable.description, `${RUN_TAG}-action`));
        return rows.length === 1;
      },
      cleanup: async () => {
        await db.delete(evaActionsTable).where(eq(evaActionsTable.description, `${RUN_TAG}-action`));
      },
    },
    {
      kind: 'chat-message',
      payload: { sessionId: `${RUN_TAG}-chat`, userMsg: 'hello', assistantMsg: 'hi', ownerUserId: null },
      verify: async () => {
        const convs = await db.select().from(conversations).where(eq(conversations.title, `session:${RUN_TAG}-chat`));
        if (convs.length !== 1) return false;
        const msgs = await db.select().from(messagesTable).where(eq(messagesTable.conversationId, convs[0].id));
        return msgs.length === 2;
      },
      cleanup: async () => {
        // Cascade deletes messages.
        await db.delete(conversations).where(eq(conversations.title, `session:${RUN_TAG}-chat`));
      },
    },
    {
      kind: 'goal',
      payload: { goalType: 'learn', description: `${RUN_TAG}-goal`, priority: 0.5, progress: 0, status: 'active', subgoals: [] },
      verify: async () => {
        const rows = await db.select().from(evaGoalsTable).where(eq(evaGoalsTable.description, `${RUN_TAG}-goal`));
        return rows.length === 1;
      },
      cleanup: async () => {
        await db.delete(evaGoalsTable).where(eq(evaGoalsTable.description, `${RUN_TAG}-goal`));
      },
    },
    {
      kind: 'backup-manifest',
      payload: { backupId: `${RUN_TAG}-manifest`, backupType: 'memories', locations: [], checksum: 'abc123', sizeBytes: 0, status: 'active' },
      verify: async () => {
        const rows = await db.select().from(evaBackupManifestsTable).where(eq(evaBackupManifestsTable.backupId, `${RUN_TAG}-manifest`));
        return rows.length === 1;
      },
      cleanup: async () => {
        await db.delete(evaBackupManifestsTable).where(eq(evaBackupManifestsTable.backupId, `${RUN_TAG}-manifest`));
      },
    },
  ];
}

function stashPendingFiles(): string[] {
  if (!fs.existsSync(FALLBACK_DIR)) return [];
  fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
  const moved: string[] = [];
  for (const f of fs.readdirSync(FALLBACK_DIR)) {
    if (!f.endsWith('.json')) continue;
    const src = path.join(FALLBACK_DIR, f);
    const dst = path.join(SNAPSHOT_DIR, f);
    fs.renameSync(src, dst);
    moved.push(f);
  }
  return moved;
}

function restorePendingFiles(): void {
  if (!fs.existsSync(SNAPSHOT_DIR)) return;
  for (const f of fs.readdirSync(SNAPSHOT_DIR)) {
    fs.renameSync(path.join(SNAPSHOT_DIR, f), path.join(FALLBACK_DIR, f));
  }
  fs.rmdirSync(SNAPSHOT_DIR);
}

describe('save-fallback: simulate outage → disk → reconcile → Postgres', () => {
  const cases = buildCases();
  const createdFallbackFiles: string[] = [];

  // Generous timeout: this is a real integration test against serverless
  // Postgres (Neon). A fresh process pays a cold-connection wake-up cost on the
  // first query that can exceed the default 15s, even though the work itself
  // finishes in well under a second once the pool is warm.
  beforeAll(async () => {
    const healthy = await checkDbHealth();
    if (!healthy) throw new Error('DB not reachable; cannot run integration test');
    stashPendingFiles();
  }, 60000);

  afterAll(async () => {
    for (const c of cases) {
      try { await c.cleanup(); } catch {}
    }
    // Remove any migrated-test artifacts we produced. Match on RUN_TAG *and* on
    // the exact basenames we created: the reconciler keeps the original filename
    // when it moves a file into migrated/, and some kinds (action/chat-message)
    // don't embed RUN_TAG in that filename, so a RUN_TAG-only filter leaks them.
    const createdBasenames = new Set(createdFallbackFiles.map((p) => path.basename(p)));
    const migratedDir = path.join(FALLBACK_DIR, 'migrated');
    if (fs.existsSync(migratedDir)) {
      for (const f of fs.readdirSync(migratedDir)) {
        if (f.includes(RUN_TAG) || createdBasenames.has(f)) {
          try { fs.unlinkSync(path.join(migratedDir, f)); } catch {}
        }
      }
    }
    // Wipe any unmigrated test files we created (in case reconcile failed mid-run).
    if (fs.existsSync(FALLBACK_DIR)) {
      for (const f of fs.readdirSync(FALLBACK_DIR)) {
        if (f.includes(RUN_TAG)) {
          try { fs.unlinkSync(path.join(FALLBACK_DIR, f)); } catch {}
        }
      }
    }
    restorePendingFiles();
    await pool.end().catch(() => {});
  }, 60000);

  it('forces each SaveKind through the disk path and reconciles it into Postgres', async () => {
    for (const c of cases) {
      const failingWrite = () => Promise.reject(new Error('simulated outage'));
      const outcome = await saveWithFallback({ kind: c.kind, payload: c.payload, dbWrite: failingWrite });
      expect(outcome.ok, `${c.kind}: saveWithFallback should succeed via disk`).toBe(true);
      expect(outcome.via, `${c.kind}: outcome should be 'disk'`).toBe('disk');
      expect(outcome.fallbackPath, `${c.kind}: fallbackPath should be set`).toBeTruthy();
      expect(fs.existsSync(outcome.fallbackPath!), `${c.kind}: fallback file should exist on disk`).toBe(true);
      createdFallbackFiles.push(outcome.fallbackPath!);
    }

    const result = await runFallbackReconciler();
    expect(result.scanned).toBeGreaterThanOrEqual(cases.length);
    expect(result.failed, 'reconciler should have zero failures for valid payloads').toBe(0);

    for (const fpath of createdFallbackFiles) {
      expect(fs.existsSync(fpath), `original fallback file should be moved out of pending: ${fpath}`).toBe(false);
    }

    for (const c of cases) {
      const ok = await c.verify();
      expect(ok, `${c.kind}: row should be present in Postgres after reconcile`).toBe(true);
    }
  }, 60000);
});
