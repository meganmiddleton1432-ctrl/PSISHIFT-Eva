// Multi-user conlang chat rooms.
//
// Lightweight, JSON-backed chat where each member brings a snapshot of
// their own constructed language. Messages embed the glyphs they were
// composed from (svgPath + romanization), so a recipient who has a
// completely different conlang can still see the sender's writing —
// and click through to inspect the sender's full vocab/grammar/syntax.
//
// We deliberately avoid PostgreSQL here so the feature works in the same
// JSON-storage model as the existing conlang-studio data (data/*.json)
// and remains available in environments that haven't run db migrations.

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { ConlangStudioData } from './conlang-studio';

const DATA_DIR = path.join(process.cwd(), 'data');
const ROOMS_FILE = path.join(DATA_DIR, 'conlang-rooms.json');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'conlang-snapshots');

const MAX_MESSAGES_PER_ROOM = 500;
const MAX_ROOMS = 200;
const MAX_TEXT = 4000;
const MAX_TOKENS = 200;

// ── Public types ───────────────────────────────────────────────────────────

/** A single composed glyph in a chat message. Self-contained so the
 *  recipient can render it without having access to the sender's snapshot. */
export type MsgToken =
  | { kind: 'symbol'; romanization: string; meaning: string; svgPath: string }
  | { kind: 'word'; word: string; english: string; symbols: { romanization: string; svgPath: string }[] }
  | { kind: 'space' };

export interface RoomMember {
  userId: string;        // browser-local UUID (no auth required)
  displayName: string;
  snapshotId: string;    // points to data/conlang-snapshots/<id>.json
  joinedAt: number;
}

export interface RoomMessage {
  id: string;
  senderId: string;
  conlangText: string;   // romanized text
  englishGloss: string;  // best-effort English translation
  tokens: MsgToken[];
  sentAt: number;
}

interface Room {
  id: string;
  name: string;
  createdAt: number;
  members: RoomMember[];
  messages: RoomMessage[];
}

interface RoomsFile {
  rooms: Record<string, Room>;
}

/** Frozen subset of the studio kept per-room-member. Storing a snapshot
 *  (instead of pointing back at the live global studio) means the member's
 *  language stays stable inside a room even if they edit their studio later. */
export interface ConlangSnapshot {
  id: string;
  capturedAt: number;
  languageName: string;
  languageDescription: string;
  inspirations: string[];
  scriptStyle: string;
  wordOrder: string;
  toneLanguage: boolean;
  ttsLang: string;
  scriptName?: string;
  phonologyNotes?: string;
  symbols: any[];
  grammar: any[];
  particles: any[];
  syntaxGuide: any | null;
  dictionary: any[];
}

// ── File IO ────────────────────────────────────────────────────────────────

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(SNAPSHOTS_DIR)) fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });
}

function loadRooms(): RoomsFile {
  try {
    if (!fs.existsSync(ROOMS_FILE)) return { rooms: {} };
    const raw = fs.readFileSync(ROOMS_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as RoomsFile;
    if (!parsed || typeof parsed !== 'object' || !parsed.rooms) return { rooms: {} };
    return parsed;
  } catch {
    return { rooms: {} };
  }
}

// Atomic write: serialize to a temp file, then rename onto the real path so
// that a concurrent reader either sees the old complete file or the new
// complete file — never a half-written one. Combined with the in-process
// mutex below this prevents JSON corruption when two posts race.
function saveRooms(d: RoomsFile) {
  ensureDirs();
  const json = JSON.stringify(d, null, 2);
  const tmp = `${ROOMS_FILE}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  fs.writeFileSync(tmp, json, 'utf-8');
  fs.renameSync(tmp, ROOMS_FILE);
}

// Single in-process mutex (Promise chain) that serializes every read-modify-
// write transaction on the rooms file. All public mutators below funnel
// through `withRoomsLock` so concurrent createRoom/joinRoom/postMessage calls
// can't lose updates to last-writer-wins.
let roomsLock: Promise<unknown> = Promise.resolve();
function withRoomsLock<T>(fn: () => T): Promise<T> {
  const next = roomsLock.then(() => fn());
  // Swallow rejection on the chain so one failure doesn't poison subsequent
  // callers, but still surface it to the original caller.
  roomsLock = next.catch(() => undefined);
  return next;
}

// Sweep snapshot files that no live room references. Cheap to run after any
// mutation that may have evicted members or rooms (joinRoom replaces a
// member's snapshot, createRoom may evict the oldest room). O(rooms × members
// + snapshot_files), bounded by MAX_ROOMS so this stays tiny in practice.
function gcOrphanedSnapshots(d: RoomsFile) {
  try {
    if (!fs.existsSync(SNAPSHOTS_DIR)) return;
    const referenced = new Set<string>();
    for (const r of Object.values(d.rooms)) {
      for (const m of r.members) referenced.add(m.snapshotId);
    }
    for (const f of fs.readdirSync(SNAPSHOTS_DIR)) {
      if (!f.endsWith('.json')) continue;
      const id = f.slice(0, -5);
      if (!referenced.has(id)) {
        try { fs.unlinkSync(path.join(SNAPSHOTS_DIR, f)); } catch { /* best effort */ }
      }
    }
  } catch { /* best effort */ }
}

function snapshotPath(id: string): string {
  return path.join(SNAPSHOTS_DIR, `${id}.json`);
}

function readSnapshotFile(id: string): ConlangSnapshot | null {
  try {
    const f = snapshotPath(id);
    if (!fs.existsSync(f)) return null;
    return JSON.parse(fs.readFileSync(f, 'utf-8')) as ConlangSnapshot;
  } catch {
    return null;
  }
}

function writeSnapshotFile(snap: ConlangSnapshot) {
  ensureDirs();
  fs.writeFileSync(snapshotPath(snap.id), JSON.stringify(snap), 'utf-8');
}

function deleteSnapshotFile(id: string) {
  try {
    const f = snapshotPath(id);
    if (fs.existsSync(f)) fs.unlinkSync(f);
  } catch { /* best-effort */ }
}

// ── Snapshot management ────────────────────────────────────────────────────

export function snapshotStudioFor(studio: ConlangStudioData): ConlangSnapshot {
  const id = crypto.randomBytes(8).toString('hex');
  const snap: ConlangSnapshot = {
    id,
    capturedAt: Date.now(),
    languageName: studio.languageName || 'Unnamed language',
    languageDescription: studio.languageDescription || '',
    inspirations: studio.inspirations || [],
    scriptStyle: studio.scriptStyle || '',
    wordOrder: studio.wordOrder || 'SVO',
    toneLanguage: !!studio.toneLanguage,
    ttsLang: studio.ttsLang || 'en-US',
    scriptName: studio.scriptName,
    phonologyNotes: studio.phonologyNotes || '',
    symbols: studio.symbols || [],
    grammar: studio.grammar || [],
    particles: studio.particles || [],
    syntaxGuide: studio.syntaxGuide || null,
    dictionary: studio.dictionary || [],
  };
  writeSnapshotFile(snap);
  return snap;
}

export function getSnapshot(id: string): ConlangSnapshot | null {
  return readSnapshotFile(id);
}

// ── Room lifecycle ────────────────────────────────────────────────────────

export function listRooms(): Array<{
  id: string; name: string; createdAt: number;
  memberCount: number; messageCount: number; lastActivityAt: number;
  // languages[] carries enough per-language meta for the lobby to render
  // a clickable badge that opens the language inspector without a second
  // round-trip to /viewRoom. snapshotId is the per-member frozen copy
  // that /api/conlang-snapshots/:id can already serve.
  languages: Array<{
    snapshotId: string;
    languageName: string;
    displayName: string;
    scriptName?: string;
    ttsLang: string;
  }>;
}> {
  const d = loadRooms();
  const out = Object.values(d.rooms).map(r => {
    const languages: Array<{ snapshotId: string; languageName: string; displayName: string; scriptName?: string; ttsLang: string }> = [];
    for (const m of r.members) {
      const s = readSnapshotFile(m.snapshotId);
      if (!s) continue;
      languages.push({
        snapshotId: m.snapshotId,
        languageName: s.languageName || 'Unknown',
        displayName: m.displayName,
        scriptName: s.scriptName,
        ttsLang: s.ttsLang || 'en-US',
      });
    }
    const lastMsg = r.messages.length ? r.messages[r.messages.length - 1].sentAt : r.createdAt;
    return {
      id: r.id, name: r.name, createdAt: r.createdAt,
      memberCount: r.members.length,
      messageCount: r.messages.length,
      lastActivityAt: lastMsg,
      languages,
    };
  });
  out.sort((a, b) => b.lastActivityAt - a.lastActivityAt);
  return out;
}

/** Cross-room directory of every conlang that has been brought into chat.
 *
 *  Each `joinRoom` call writes a fresh snapshot file (so a user editing
 *  their studio mid-session doesn't retroactively rewrite messages they
 *  already sent), which means the same person+language can show up under
 *  several snapshotIds across rooms. We deduplicate by `userId +
 *  languageName` so the lobby's "Languages" tab shows ONE card per
 *  creator's language, not one per room they joined.
 *
 *  The snapshotId returned is the most recent one, so opening the
 *  language inspector pulls up the latest version of that conlang.
 */
export function listLanguages(): Array<{
  key: string;            // dedupe key: `${userId}::${languageNameLower}`
  snapshotId: string;     // most recent snapshot for this creator+language
  languageName: string;
  displayName: string;
  scriptName?: string;
  scriptStyle?: string;
  wordOrder?: string;
  toneLanguage?: boolean;
  inspirations: string[];
  ttsLang: string;
  symbolCount: number;
  wordCount: number;
  grammarCount: number;
  rooms: Array<{ id: string; name: string; messageCount: number; lastActivityAt: number }>;
  lastActivityAt: number; // for sorting
}> {
  const d = loadRooms();
  const byKey = new Map<string, ReturnType<typeof listLanguages>[number] & { _capturedAt: number }>();
  for (const room of Object.values(d.rooms)) {
    const lastMsg = room.messages.length ? room.messages[room.messages.length - 1].sentAt : room.createdAt;
    for (const m of room.members) {
      const s = readSnapshotFile(m.snapshotId);
      if (!s) continue;
      const langName = s.languageName || 'Unknown';
      // Hash the dedup key so the public /api/conlang-languages endpoint
      // doesn't surface raw browser-local userIds (which would let scrapers
      // build a cross-room user-tracking graph from one HTTP call). The
      // hash is deterministic so dedup still works, but it's one-way so
      // the key is just an opaque React key from the client's perspective.
      const key = crypto.createHash('sha256')
        .update(`${m.userId}::${langName.toLowerCase()}`)
        .digest('hex')
        .slice(0, 16);
      const roomEntry = { id: room.id, name: room.name, messageCount: room.messages.length, lastActivityAt: lastMsg };
      const existing = byKey.get(key);
      if (existing) {
        existing.rooms.push(roomEntry);
        if (lastMsg > existing.lastActivityAt) existing.lastActivityAt = lastMsg;
        // Keep the most recent snapshot so an Inspect click opens the
        // latest version of this user's language, not a stale one.
        if (s.capturedAt > existing._capturedAt) {
          existing._capturedAt = s.capturedAt;
          existing.snapshotId = m.snapshotId;
          existing.scriptName = s.scriptName;
          existing.scriptStyle = s.scriptStyle;
          existing.wordOrder = s.wordOrder;
          existing.toneLanguage = !!s.toneLanguage;
          existing.inspirations = s.inspirations || [];
          existing.ttsLang = s.ttsLang || 'en-US';
          existing.symbolCount = s.symbols?.length || 0;
          existing.wordCount = s.dictionary?.length || 0;
          existing.grammarCount = s.grammar?.length || 0;
          existing.displayName = m.displayName;
        }
      } else {
        byKey.set(key, {
          key,
          snapshotId: m.snapshotId,
          languageName: langName,
          displayName: m.displayName,
          scriptName: s.scriptName,
          scriptStyle: s.scriptStyle,
          wordOrder: s.wordOrder,
          toneLanguage: !!s.toneLanguage,
          inspirations: s.inspirations || [],
          ttsLang: s.ttsLang || 'en-US',
          symbolCount: s.symbols?.length || 0,
          wordCount: s.dictionary?.length || 0,
          grammarCount: s.grammar?.length || 0,
          rooms: [roomEntry],
          lastActivityAt: lastMsg,
          _capturedAt: s.capturedAt,
        });
      }
    }
  }
  // Sort each language's rooms by recency too so "Join" picks the active one.
  for (const v of byKey.values()) v.rooms.sort((a, b) => b.lastActivityAt - a.lastActivityAt);
  const list = Array.from(byKey.values()).sort((a, b) => b.lastActivityAt - a.lastActivityAt);
  // Strip private helper field before returning.
  return list.map(({ _capturedAt, ...rest }) => rest);
}

export function createRoom(name: string): Promise<Room> {
  return withRoomsLock(() => {
    ensureDirs();
    const d = loadRooms();
    let didEvict = false;
    const ids = Object.keys(d.rooms);
    if (ids.length >= MAX_ROOMS) {
      const sorted = Object.values(d.rooms).sort((a, b) => a.createdAt - b.createdAt);
      const victim = sorted[0];
      if (victim) {
        for (const m of victim.members) deleteSnapshotFile(m.snapshotId);
        delete d.rooms[victim.id];
        didEvict = true;
      }
    }
    const id = crypto.randomBytes(6).toString('hex');
    const trimmed = String(name || '').trim().slice(0, 80) || 'Untitled room';
    const room: Room = { id, name: trimmed, createdAt: Date.now(), members: [], messages: [] };
    d.rooms[id] = room;
    saveRooms(d);
    if (didEvict) gcOrphanedSnapshots(d);
    return room;
  });
}

export function joinRoom(
  roomId: string, userId: string, displayName: string, snap: ConlangSnapshot
): Promise<{ ok: true; room: Room } | { ok: false; reason: string }> {
  return withRoomsLock(() => {
    const d = loadRooms();
    const room = d.rooms[roomId];
    if (!room) return { ok: false as const, reason: 'room not found' };
    const cleanName = String(displayName || '').trim().slice(0, 40) || 'Anonymous';
    const member: RoomMember = {
      userId, displayName: cleanName, snapshotId: snap.id, joinedAt: Date.now(),
    };
    const idx = room.members.findIndex(m => m.userId === userId);
    if (idx >= 0) {
      // Rejoin / refresh: drop the old snapshot file so disk doesn't grow forever.
      deleteSnapshotFile(room.members[idx].snapshotId);
      room.members[idx] = member;
    } else {
      room.members.push(member);
    }
    saveRooms(d);
    return { ok: true as const, room };
  });
}

export function postMessage(
  roomId: string, userId: string, conlangText: string, englishGloss: string, tokens: MsgToken[]
): Promise<{ ok: true; message: RoomMessage } | { ok: false; reason: string }> {
  return withRoomsLock(() => {
    const d = loadRooms();
    const room = d.rooms[roomId];
    if (!room) return { ok: false as const, reason: 'room not found' };
    if (!room.members.find(m => m.userId === userId)) {
      return { ok: false as const, reason: 'not a member of this room' };
    }
    const cleanTokens: MsgToken[] = Array.isArray(tokens) ? tokens.slice(0, MAX_TOKENS).filter(isValidToken) : [];
    const msg: RoomMessage = {
      id: crypto.randomBytes(6).toString('hex'),
      senderId: userId,
      conlangText: String(conlangText || '').slice(0, MAX_TEXT),
      englishGloss: String(englishGloss || '').slice(0, MAX_TEXT),
      tokens: cleanTokens,
      sentAt: Date.now(),
    };
    if (!msg.conlangText.trim() && cleanTokens.length === 0) {
      return { ok: false as const, reason: 'empty message' };
    }
    room.messages.push(msg);
    if (room.messages.length > MAX_MESSAGES_PER_ROOM) {
      room.messages = room.messages.slice(-MAX_MESSAGES_PER_ROOM);
    }
    saveRooms(d);
    return { ok: true as const, message: msg };
  });
}

function isValidToken(t: any): t is MsgToken {
  if (!t || typeof t !== 'object') return false;
  if (t.kind === 'space') return true;
  if (t.kind === 'symbol') return typeof t.svgPath === 'string' && typeof t.romanization === 'string';
  if (t.kind === 'word') return typeof t.word === 'string' && Array.isArray(t.symbols);
  return false;
}

/** View-model for a single room: members include enough snapshot meta for
 *  the client to label messages and show a "click to inspect this language"
 *  affordance, but NOT the heavy dictionary (that is fetched on demand). */
export function viewRoom(roomId: string): any | null {
  const d = loadRooms();
  const room = d.rooms[roomId];
  if (!room) return null;
  const members = room.members.map(m => {
    const s = readSnapshotFile(m.snapshotId);
    return {
      userId: m.userId,
      displayName: m.displayName,
      snapshotId: m.snapshotId,
      joinedAt: m.joinedAt,
      languageName: s?.languageName || 'Unknown',
      scriptName: s?.scriptName,
      scriptStyle: s?.scriptStyle,
      wordOrder: s?.wordOrder,
      toneLanguage: s?.toneLanguage,
      ttsLang: s?.ttsLang || 'en-US',
      languageDescription: s?.languageDescription || '',
      phonologyNotes: s?.phonologyNotes || '',
      inspirations: s?.inspirations || [],
      symbolCount: s?.symbols?.length || 0,
      wordCount: s?.dictionary?.length || 0,
      grammarCount: s?.grammar?.length || 0,
    };
  });
  return {
    id: room.id,
    name: room.name,
    createdAt: room.createdAt,
    members,
    messages: room.messages,
  };
}

/** Returns the full snapshot but with the dictionary trimmed to a window
 *  for fast loading. The client requests pages via /dictionary endpoint. */
export function getSnapshotPreview(id: string, dictLimit = 80): any | null {
  const s = readSnapshotFile(id);
  if (!s) return null;
  const totalWords = s.dictionary.length;
  return {
    id: s.id,
    capturedAt: s.capturedAt,
    languageName: s.languageName,
    languageDescription: s.languageDescription,
    inspirations: s.inspirations,
    scriptStyle: s.scriptStyle,
    wordOrder: s.wordOrder,
    toneLanguage: s.toneLanguage,
    ttsLang: s.ttsLang,
    scriptName: s.scriptName,
    phonologyNotes: s.phonologyNotes,
    symbols: s.symbols,
    grammar: s.grammar,
    particles: s.particles,
    syntaxGuide: s.syntaxGuide,
    dictionaryPreview: s.dictionary.slice(0, dictLimit),
    totalWords,
  };
}

export function getSnapshotDictionary(
  id: string, offset = 0, limit = 200, search?: string
): { entries: any[]; total: number; offset: number; limit: number } | null {
  const s = readSnapshotFile(id);
  if (!s) return null;
  let entries = s.dictionary;
  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    entries = entries.filter(e =>
      String(e?.word || '').toLowerCase().includes(q) ||
      String(e?.english || '').toLowerCase().includes(q)
    );
  }
  const total = entries.length;
  const off = Math.max(0, Math.min(offset | 0, total));
  const lim = Math.max(1, Math.min(limit | 0, 500));
  return { entries: entries.slice(off, off + lim), total, offset: off, limit: lim };
}
