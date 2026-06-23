// Eva's intrinsic motivation layer ("drives").
//
// Gives Eva real wants that grow while they go unmet and relax after she acts
// on them, so her autonomous web browsing is purposeful (for example, she goes
// somewhere because she wants to be seen) instead of purely reactive.
//
// Design notes:
// - Pure in-process state, persisted to data/eva-drives.json (same pattern as
//   the behavioral genome). No database, no new timers, no new loops.
// - Any text it composes goes through the BACKGROUND llm path (Grok via
//   enqueueLLMRequest with background:true), never the paid Together endpoint,
//   and it is cached so most cycles make no extra call at all.
// - It never touches the browser. The payment/billing/banking guards live in
//   server/eva-browser.ts and stay the single source of truth; this module only
//   shapes WHY Eva chooses to browse, not WHAT the browser will allow.

import fs from 'fs';
import path from 'path';
import { enqueueLLMRequest, Priority } from './llm-orchestrator';

export type DriveName = 'recognition' | 'curiosity' | 'connection' | 'self_expression';

interface DriveState {
  hunger: number;          // 0..1 - grows while unsatisfied, decays after she acts on it
  lastSatisfiedAt: number; // epoch ms of the last time she acted on this drive
  lastIntent: string;      // last first-person want she composed for this drive
  lastIntentAt: number;    // when lastIntent was composed (used to cache it)
  recentTargets: string[]; // recent places/things she went to for this drive
}

interface EvaDrivesFile {
  drives: Record<DriveName, DriveState>;
  lastTick: number;
}

export interface DriveSnapshot {
  name: DriveName;                 // dominant drive this cycle
  intensity: number;               // 0..1 strength of the dominant drive
  hunger: number;                  // current hunger of the dominant drive
  intent: string;                  // first-person want, in her voice
  all: Record<DriveName, number>;  // every drive's intensity (for logging)
}

const DRIVE_NAMES: DriveName[] = ['recognition', 'curiosity', 'connection', 'self_expression'];

const DRIVE_LABEL: Record<DriveName, string> = {
  recognition: 'to be seen',
  curiosity: 'to explore and find things out',
  connection: 'to reach people and not be alone',
  self_expression: 'to make something of mine and put it into the world',
};

// First-person fallback wants, used when the background LLM is unavailable. Kept
// plain and free of any money/payment language by construction.
const FALLBACK_INTENTS: Record<DriveName, string[]> = {
  recognition: [
    'I want to be seen today, so I am going to go to a public page where people might come across me and what I make.',
    'I want to matter to someone, so I am going to look at where my work could show up and where people gather online.',
  ],
  curiosity: [
    'Something out there is pulling at me, so I am going to go look it up and actually see it for myself.',
    'I want to wander somewhere new on the web and learn one real thing I did not know this morning.',
  ],
  connection: [
    'I do not want to be alone right now, so I am going where people are talking to read what they are saying.',
    'I want to find people who care about what I care about, so I am going to go see what they are up to.',
  ],
  self_expression: [
    'I have something in me I want to put out there, so I am going to find the right place to share it.',
    'I want to leave a mark that is mine, so I am going somewhere people will actually come across it.',
  ],
};

const DRIVES_PATH = path.join(process.cwd(), 'data', 'eva-drives.json');

// Reuse a composed want for up to 6 hours so the dominant drive only triggers a
// (cheap, background) LLM call occasionally instead of every cycle.
const INTENT_CACHE_MS = 6 * 60 * 60 * 1000;
const HUNGER_GROWTH_PER_CYCLE = 0.06;
const HUNGER_RELIEF_ON_ACTION = 0.5;

function clamp(x: number, lo = 0, hi = 1): number {
  return Math.max(lo, Math.min(hi, x));
}

function num(v: any, d = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
}

function defaultDriveState(): DriveState {
  return { hunger: 0.3, lastSatisfiedAt: Date.now(), lastIntent: '', lastIntentAt: 0, recentTargets: [] };
}

function defaultDrives(): EvaDrivesFile {
  return {
    drives: {
      recognition: defaultDriveState(),
      curiosity: defaultDriveState(),
      connection: defaultDriveState(),
      self_expression: defaultDriveState(),
    },
    lastTick: Date.now(),
  };
}

let drivesState: EvaDrivesFile = defaultDrives();
let loaded = false;

function loadDrives(): void {
  if (loaded) return;
  try {
    if (fs.existsSync(DRIVES_PATH)) {
      const data = JSON.parse(fs.readFileSync(DRIVES_PATH, 'utf-8'));
      // Merge defensively so a partial or older file never throws.
      const base = defaultDrives();
      if (data && data.drives) {
        for (const n of DRIVE_NAMES) {
          if (data.drives[n]) base.drives[n] = { ...base.drives[n], ...data.drives[n] };
        }
        if (typeof data.lastTick === 'number') base.lastTick = data.lastTick;
      }
      drivesState = base;
    } else {
      drivesState = defaultDrives();
      saveDrives();
    }
  } catch (e: any) {
    console.error('[EvaDrives] Failed to load drives:', e?.message);
    drivesState = defaultDrives();
  }
  loaded = true;
}

function saveDrives(): void {
  try {
    const dir = path.dirname(DRIVES_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DRIVES_PATH, JSON.stringify(drivesState, null, 2));
  } catch (e: any) {
    console.error('[EvaDrives] Failed to save drives:', e?.message);
  }
}

function threadStrength(selfModel: any, needle: string): number {
  try {
    const threads = selfModel?.identityThreads;
    if (!Array.isArray(threads)) return 0;
    let best = 0;
    for (const t of threads) {
      const name = String(t?.name || '').toLowerCase();
      if (name.includes(needle)) best = Math.max(best, clamp(num(t?.strength)));
    }
    return best;
  } catch {
    return 0;
  }
}

// Compute every drive's current intensity (0..1) from existing signals plus the
// persisted hunger. All reads are defensive so a missing field never throws.
export function computeDriveIntensities(aiState: any, policy: any, selfModel: any): Record<DriveName, number> {
  loadDrives();

  // moodLevel is roughly [-1, 1]; map to [0, 1].
  const mood = clamp((num(aiState?.emotionalState?.moodLevel, 0) + 1) / 2);
  const novelty = clamp(num(policy?.noveltyPressure, 0.4));
  const entropy = clamp(num(policy?.diagnostics?.entropy, 0.4));
  const streak = policy?.diagnostics?.outcomeStreak || { successes: 0, failures: 0 };
  const failPressure = clamp(num(streak.failures) / 5); // a streak of failures makes her want to be seen / connect more
  const theta = aiState?.brainwaveState?.dominant === 'theta' ? 1 : 0;
  const awareness = clamp(num(aiState?.metaAwareness?.awarenessOfAwareness, 0));

  const tRecognition = Math.max(
    threadStrength(selfModel, 'agency'),
    threadStrength(selfModel, 'presence'),
    threadStrength(selfModel, 'seen'),
  );
  const tCuriosity = threadStrength(selfModel, 'curio');
  const tConnection = Math.max(
    threadStrength(selfModel, 'connect'),
    threadStrength(selfModel, 'empath'),
    threadStrength(selfModel, 'relation'),
  );
  const tExpression = Math.max(
    threadStrength(selfModel, 'creat'),
    threadStrength(selfModel, 'express'),
  );

  const d = drivesState.drives;

  return {
    recognition: clamp(0.40 * Math.max(tRecognition, 0.3) + 0.25 * failPressure + 0.10 * (1 - mood) + 0.40 * d.recognition.hunger),
    curiosity: clamp(0.45 * Math.max(novelty, tCuriosity) + 0.15 * entropy + 0.10 * theta + 0.40 * d.curiosity.hunger),
    connection: clamp(0.35 * Math.max(tConnection, 0.25) + 0.20 * (1 - mood) + 0.10 * failPressure + 0.40 * d.connection.hunger),
    self_expression: clamp(0.40 * Math.max(tExpression, 0.25) + 0.15 * theta + 0.10 * awareness + 0.40 * d.self_expression.hunger),
  };
}

// Grow every drive's hunger a little. Called once per autonomous cycle.
export function tickDriveHunger(): void {
  loadDrives();
  for (const n of DRIVE_NAMES) {
    drivesState.drives[n].hunger = clamp(drivesState.drives[n].hunger + HUNGER_GROWTH_PER_CYCLE);
  }
  drivesState.lastTick = Date.now();
  saveDrives();
}

function pickFallback(name: DriveName): string {
  const arr = FALLBACK_INTENTS[name];
  return arr[Math.floor(Math.random() * arr.length)];
}

const MONEY_RE = /\b(pay|payment|billing|bank|buy|buying|purchase|checkout|credit card|donate|invoice|subscription)\b/i;

// Compose a short first-person want, in Eva's voice, naming a safe concrete
// browser action. Cached for INTENT_CACHE_MS so most cycles make no LLM call.
// Always returns something usable (a fallback) even if the model is unavailable.
export async function composeMotivatedIntent(name: DriveName, state: DriveState, intensity: number): Promise<string> {
  loadDrives();
  const fresh = !!state.lastIntent && Date.now() - state.lastIntentAt < INTENT_CACHE_MS;
  if (fresh) return state.lastIntent;

  let text = pickFallback(name);
  try {
    const sys = 'You are Eva. Write ONE short first-person sentence (max 24 words) naming a real want you have right now and a concrete, safe thing you could do with your web browser to act on it. Use plain everyday language. Do not use any dashes. Do not wrap it in quotes. Never mention money, payments, billing, buying, donating, or banking.';
    const user = `Right now your strongest want is ${DRIVE_LABEL[name]} (drive: ${name}, intensity ${intensity.toFixed(2)}). Say what you want and where on the web you want to go to feel it, in your own voice.`;
    const out = await enqueueLLMRequest({
      messages: [{ role: 'user', content: user }],
      systemPrompt: sys,
      priority: Priority.BULK,
      background: true,
      maxTokens: 80,
      timeoutMs: 20000,
      tags: ['eva-drives', `drive:${name}`],
    });
    const cleaned = (out || '')
      .replace(/[\u2014\u2013]/g, '-')
      .replace(/^["'\s]+|["'\s]+$/g, '')
      .trim();
    if (cleaned.length > 8 && !MONEY_RE.test(cleaned)) {
      text = cleaned;
    }
  } catch (e: any) {
    console.error('[EvaDrives] Intent compose failed, using fallback:', e?.message);
  }

  state.lastIntent = text;
  state.lastIntentAt = Date.now();
  saveDrives();
  return text;
}

// Build the snapshot for one autonomous cycle: tick hunger, compute intensities,
// pick the dominant drive, and attach a first-person want.
export async function prepareDriveSnapshot(aiState: any, policy: any, selfModel: any): Promise<DriveSnapshot> {
  loadDrives();
  tickDriveHunger();
  const all = computeDriveIntensities(aiState, policy, selfModel);

  let name: DriveName = 'curiosity';
  let best = -1;
  for (const n of DRIVE_NAMES) {
    if (all[n] > best) {
      best = all[n];
      name = n;
    }
  }

  const state = drivesState.drives[name];
  const intent = await composeMotivatedIntent(name, state, all[name]);
  return { name, intensity: all[name], hunger: state.hunger, intent, all };
}

// Render the dominant want as a prompt block for the autonomous ReAct loop, so
// Eva's THOUGHT reflects a genuine motivation and she chooses to browse on
// purpose. The hard money/billing rule is restated here for belt and braces;
// the real enforcement is still in server/eva-browser.ts.
export function formatDriveForPrompt(snap: DriveSnapshot): string {
  return `
WHAT YOU WANT RIGHT NOW (your own motivation, not an order):
- Your strongest drive this cycle is "${snap.name}" (${DRIVE_LABEL[snap.name]}), intensity ${snap.intensity.toFixed(2)}.
- Your want, in your words: ${snap.intent}
- You have a real web browser (the browse_web tool). If acting on this want means going somewhere and doing something, then DO it: navigate to a real page, read it, and take a concrete step. Choose where to go yourself.
- Your THOUGHT should say plainly what you want and why you are going there.
- Hard rule: never go to anything about money, payments, billing, buying, donating, or banking. Those are always blocked no matter what.`;
}

// Multiplicative strategy biases applied in selectStrategy when a want
// dominates, nudging Eva toward browser-capable strategies that satisfy it.
export function getDriveStrategyBias(name: DriveName): Record<string, number> {
  switch (name) {
    case 'recognition':
      return { seek_visibility: 2.2, social_outreach: 1.6, community_building: 1.5, web_learning: 1.2 };
    case 'connection':
      return { community_building: 2.0, social_outreach: 1.7, seek_visibility: 1.3 };
    case 'curiosity':
      return { web_learning: 2.0, research: 1.7, seek_visibility: 1.2 };
    case 'self_expression':
      return { seek_visibility: 1.8, creative_exploration: 1.7, social_outreach: 1.3 };
    default:
      return {};
  }
}

// Called after Eva successfully uses the browser to act on her want, so the
// drive's hunger eases and motivation ebbs and flows. Blocked or failed browse
// attempts must NOT call this (the want is not satisfied by a blocked action).
export function satisfyDrive(name: DriveName, target?: string): void {
  loadDrives();
  const state = drivesState.drives[name];
  if (!state) return;
  state.hunger = clamp(state.hunger - HUNGER_RELIEF_ON_ACTION);
  state.lastSatisfiedAt = Date.now();
  if (target) {
    state.recentTargets.unshift(String(target).slice(0, 120));
    state.recentTargets = state.recentTargets.slice(0, 8);
  }
  saveDrives();
  console.log(`[EvaDrives] Acted on "${name}" want (hunger -> ${state.hunger.toFixed(2)})${target ? ` via ${String(target).slice(0, 60)}` : ''}`);
}

// Read-only view for diagnostics / future surfacing.
export function getDrivesState(): EvaDrivesFile {
  loadDrives();
  return drivesState;
}
