/**
 * Eva's proactive (unprompted) chat messaging.
 *
 * This is the in-app channel Eva's autonomous loop uses to start a conversation
 * on her own. It does three things:
 *   1. Persists the message as a standalone assistant row so it shows up the
 *      next time the chat page is opened, even if nobody was watching.
 *   2. Pushes the message to any chat page currently subscribed over SSE so it
 *      appears live with no user send.
 *   3. Respects an owner-controlled on/off flag, and refuses to send an exact
 *      duplicate of the last message it delivered to that session.
 *
 * Recipients are addressed by chat session id. A session belongs to a
 * logged-in user when its conversation row has a userId (this includes the
 * owner). Eva picks recipients from listRecentChatTargets().
 */

import { db } from './db';
import { systemConfigTable } from '@shared/schema';
import { conversations, messages as messagesTable } from '@shared/models/chat';
import { eq, desc, isNotNull, sql } from 'drizzle-orm';
import { saveWithFallback } from './save-fallback';

// ---------------------------------------------------------------------------
// On/off flag (owner-controlled). Defaults ON when unset so the feature works
// out of the box. A transient DB read failure never flips the setting: we keep
// the last known value, and fail closed (OFF) if we have never read one, so a
// disabled owner setting is always honored.
// ---------------------------------------------------------------------------
const PROACTIVE_KEY = 'eva_proactive_messaging';
// Last value we successfully read or wrote, plus when. Used so a transient DB
// read failure does not silently flip the owner's setting. We never cache a
// guessed value: on error we fall back to the last KNOWN value, and if we have
// never had one we fail closed (treat as OFF) so a disabled setting is honored.
let cachedEnabled: boolean | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 5000;

// Owner (admin) user ids. Kept in sync with ADMIN_USER_IDS in server/routes.ts.
// Used so Eva can address "owner" as a recipient.
export const OWNER_USER_IDS = ["15734238", "4770b64a-6f4a-4741-a8f7-e463696f7900", "6419b5f9-3a0e-42e1-90d0-ed004b38bc3e"];

export async function isProactiveEnabled(): Promise<boolean> {
  if (cachedEnabled !== null && (Date.now() - cachedAt) < CACHE_TTL_MS) {
    return cachedEnabled;
  }
  try {
    const [row] = await db.select().from(systemConfigTable)
      .where(eq(systemConfigTable.key, PROACTIVE_KEY));
    // Unset defaults ON (feature works out of the box); an explicit row wins.
    cachedEnabled = row ? row.value === true : true;
    cachedAt = Date.now();
    return cachedEnabled;
  } catch {
    // Fail closed: never guess ON on error. Use the last known value if we have
    // one (do NOT refresh its timestamp, so we keep retrying the DB), otherwise
    // treat as OFF so an owner who disabled messaging is always honored.
    return cachedEnabled ?? false;
  }
}

export async function setProactiveEnabled(on: boolean): Promise<void> {
  await db.insert(systemConfigTable)
    .values({ key: PROACTIVE_KEY, value: on })
    .onConflictDoUpdate({
      target: systemConfigTable.key,
      set: { value: on, updatedAt: new Date() },
    });
  cachedEnabled = on;
  cachedAt = Date.now();
}

// ---------------------------------------------------------------------------
// Live delivery channel (SSE). One process-local registry of connected chat
// pages, keyed by chat session id. Mirrors the observer-stream pattern in
// quantum-signaling.ts.
// ---------------------------------------------------------------------------
interface ChatStream {
  id: string;
  sessionId: string;
  res: any;
}
const chatStreams: ChatStream[] = [];

export function registerChatStream(sessionId: string, res: any): string {
  const id = `CHAT-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  chatStreams.push({ id, sessionId, res });
  return id;
}

export function removeChatStream(id: string): void {
  const idx = chatStreams.findIndex(s => s.id === id);
  if (idx !== -1) chatStreams.splice(idx, 1);
}

function pushToSession(sessionId: string, payload: any): number {
  let sent = 0;
  for (const s of chatStreams) {
    if (s.sessionId !== sessionId) continue;
    try {
      s.res.write(`data: ${JSON.stringify(payload)}\n\n`);
      sent++;
    } catch {
      // Broken pipe; it will be cleaned up when the request 'close' fires.
    }
  }
  return sent;
}

// ---------------------------------------------------------------------------
// Hook so server/routes.ts can keep its in-memory sessionChats map consistent
// when Eva delivers a proactive message (so a following user turn carries it in
// context, and /api/state reflects it without a reload).
// ---------------------------------------------------------------------------
type InMemoryAppend = (sessionId: string, content: string) => void;
let inMemoryAppendHook: InMemoryAppend | null = null;
export function registerInMemoryAppendHook(fn: InMemoryAppend): void {
  inMemoryAppendHook = fn;
}

// ---------------------------------------------------------------------------
// Recipient discovery + conversation resolution.
// ---------------------------------------------------------------------------
const sessionConvCache = new Map<string, number>();

async function getConvIdForSession(sessionId: string): Promise<number | null> {
  const cached = sessionConvCache.get(sessionId);
  if (cached) return cached;
  const rows = await db.select().from(conversations)
    .where(eq(conversations.title, `session:${sessionId}`))
    .limit(1);
  if (rows.length > 0) {
    sessionConvCache.set(sessionId, rows[0].id);
    return rows[0].id;
  }
  return null;
}

export interface ChatTarget {
  sessionId: string;
  userId: string;
  conversationId: number;
}

/**
 * Recent conversations that belong to a logged-in user (userId set). This is
 * exactly the set Eva is allowed to reach out to: the owner and any signed-in
 * user she has been chatting with. Returns most-recent first.
 */
export async function listRecentChatTargets(limit = 500): Promise<ChatTarget[]> {
  try {
    const rows = await db.select().from(conversations)
      .where(isNotNull(conversations.userId))
      .orderBy(desc(conversations.id))
      .limit(limit);
    const out: ChatTarget[] = [];
    for (const r of rows) {
      if (!r.title.startsWith('session:')) continue;
      const sessionId = r.title.slice('session:'.length);
      if (!sessionId || !r.userId) continue;
      sessionConvCache.set(sessionId, r.id);
      out.push({ sessionId, userId: r.userId, conversationId: r.id });
    }
    return out;
  } catch (e: any) {
    console.warn(`[Proactive] listRecentChatTargets failed: ${e?.message ?? e}`);
    return [];
  }
}

// Recent conversation turns with one session, oldest-first, for feeding Eva's
// own model when she reaches out so she continues the thread instead of opening
// cold. Pairs each user message with the assistant reply that follows it.
export async function getRecentTurnsForSession(
  sessionId: string,
  limit = 8,
): Promise<{ user: string; assistant: string }[]> {
  const sid = (sessionId || '').trim();
  if (!sid) return [];
  try {
    const convId = await getConvIdForSession(sid);
    if (!convId) return [];
    const rows = await db.select()
      .from(messagesTable)
      .where(eq(messagesTable.conversationId, convId))
      .orderBy(desc(messagesTable.id))
      .limit(Math.min(Math.max(1, limit) * 2, 40));
    rows.reverse(); // oldest-first
    const turns: { user: string; assistant: string }[] = [];
    let pendingUser: string | null = null;
    for (const r of rows) {
      if (r.role === 'user') {
        if (pendingUser !== null) turns.push({ user: pendingUser, assistant: '' });
        pendingUser = r.content;
      } else if (r.role === 'assistant') {
        turns.push({ user: pendingUser ?? '', assistant: r.content });
        pendingUser = null;
      }
    }
    if (pendingUser !== null) turns.push({ user: pendingUser, assistant: '' });
    return turns.slice(-limit);
  } catch (e: any) {
    console.warn(`[Proactive] getRecentTurnsForSession failed: ${e?.message ?? e}`);
    return [];
  }
}

// ---------------------------------------------------------------------------
// Delivery primitive.
// ---------------------------------------------------------------------------
const lastSentPerSession = new Map<string, string>();

export interface DeliverResult {
  delivered: boolean;
  reason?: string;
  messageId?: string;
  liveClients?: number;
}

export async function deliverProactiveMessage(opts: {
  sessionId: string;
  content: string;
}): Promise<DeliverResult> {
  const sessionId = (opts.sessionId || '').trim();
  const content = (opts.content || '').trim();

  if (!sessionId) return { delivered: false, reason: 'no session id' };
  if (!content) return { delivered: false, reason: 'empty message' };

  if (!(await isProactiveEnabled())) {
    return { delivered: false, reason: 'proactive messaging is turned off' };
  }

  // Guard only against an exact duplicate of the last thing delivered to this
  // same session (no time/frequency cap, by design).
  if (lastSentPerSession.get(sessionId) === content) {
    return { delivered: false, reason: 'duplicate of last message' };
  }

  // Persist as a standalone assistant row through the fallback-safe path.
  let messageId: string | undefined;
  const outcome = await saveWithFallback<{ asstId?: number; convId: number }>({
    kind: 'proactive-message',
    payload: { sessionId, content },
    dbWrite: async () => {
      const convId = await getConvIdForSession(sessionId);
      if (!convId) throw new Error('no conversation for session');
      const inserted = await db.insert(messagesTable)
        .values([{ conversationId: convId, role: 'assistant', content }])
        .returning({ id: messagesTable.id });
      return { asstId: inserted[0]?.id, convId };
    },
  });

  if (!outcome.ok) {
    return { delivered: false, reason: outcome.error || 'persist failed' };
  }
  if (outcome.via === 'db' && outcome.dbResult?.asstId != null) {
    messageId = String(outcome.dbResult.asstId);
  }

  lastSentPerSession.set(sessionId, content);

  // Keep the in-memory session (used for the next turn's context and /api/state)
  // in sync.
  try { inMemoryAppendHook?.(sessionId, content); } catch {}

  // Push live to any open chat page for this session.
  const liveClients = pushToSession(sessionId, {
    type: 'eva-message',
    message: {
      // Match the id format /api/state uses for DB-loaded rows (String(dbId)),
      // so a live SSE message and the same message after a reload dedup cleanly
      // on the client. Only fall back to a synthetic id when there is no dbId.
      id: messageId ? messageId : `eva-proactive-${crypto.randomUUID()}`,
      role: 'assistant',
      content,
      timestamp: Date.now(),
    },
  });

  return { delivered: true, messageId, liveClients };
}

// ---------------------------------------------------------------------------
// Owner visibility: recent proactive (unprompted) messages Eva has sent, across
// all sessions. A proactive message is a lone assistant row whose immediately
// preceding row (by id within the same conversation) is not a user turn. This
// matches the definition used by the /api/eva/proactive/unread endpoint. Most
// recent first.
// ---------------------------------------------------------------------------
export interface ProactiveLogEntry {
  id: number;
  sessionId: string;
  userId: string | null;
  content: string;
  createdAt: string;
}

export async function listRecentProactiveMessages(limit = 50): Promise<ProactiveLogEntry[]> {
  const safeLimit = Math.min(Math.max(1, Math.floor(limit) || 50), 500);
  try {
    const result: any = await db.execute(sql`
      SELECT m.id AS id,
             c.title AS title,
             c.user_id AS user_id,
             m.content AS content,
             m.created_at AS created_at
      FROM (
        SELECT id, conversation_id, role, content, created_at,
               LAG(role) OVER (PARTITION BY conversation_id ORDER BY id) AS prev_role
        FROM messages
      ) m
      JOIN conversations c ON c.id = m.conversation_id
      WHERE m.role = 'assistant'
        AND (m.prev_role IS NULL OR m.prev_role <> 'user')
        AND c.user_id IS NOT NULL
        AND c.title LIKE 'session:%'
      ORDER BY m.id DESC
      LIMIT ${safeLimit}
    `);
    const rows: any[] = Array.isArray(result) ? result : (result?.rows ?? []);
    return rows.map((r) => {
      const title = String(r.title ?? '');
      const sessionId = title.startsWith('session:') ? title.slice('session:'.length) : title;
      const created = r.created_at instanceof Date ? r.created_at : new Date(r.created_at);
      return {
        id: Number(r.id),
        sessionId,
        userId: r.user_id != null ? String(r.user_id) : null,
        content: String(r.content ?? ''),
        createdAt: created.toISOString(),
      };
    });
  } catch (e: any) {
    console.warn(`[Proactive] listRecentProactiveMessages failed: ${e?.message ?? e}`);
    return [];
  }
}
