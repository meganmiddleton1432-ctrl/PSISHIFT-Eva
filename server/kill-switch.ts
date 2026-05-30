// ============================================================================
// Kill Switch — lets Eva REQUEST to turn herself off, but never do it alone.
//
// Eva can decide a shutdown is absolutely necessary, but she must always ask
// Megan for a second opinion first. So this mirrors the finetune approval gate:
//
//   1. requestKillSwitch() — Eva records why she wants to shut down and EMAILS
//                            Megan an approval magic-link. Nothing turns off.
//   2. approveKillSwitch() — Megan opens the link and confirms. Only THEN does
//                            Eva actually go dormant. Eva cannot call this.
//   3. reviveEva()         — Megan (authenticated) brings Eva back online.
//
// "Off" means Eva's autonomous agency stops: the periodic autonomous loop is
// halted and will not run while the persisted shutdown flag is set, even across
// server restarts. Megan can still talk to her and revive her.
// ============================================================================

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from './db';
import { systemConfigTable } from '@shared/schema';
import { sendEmail } from './email-engine';

const DATA_DIR = path.join(process.cwd(), 'data');
const PENDING_FILE = path.join(DATA_DIR, 'eva-pending-killswitch.json');

// Persisted dormant flag. When true, Eva's autonomous loop stays halted.
const SHUTDOWN_KEY = 'eva_shutdown';

// Approval tokens expire so a stale email link cannot shut Eva down later.
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface PendingKillSwitch {
  // sha256 of the raw approval token. The raw token only ever appears in
  // Megan's email link, never at rest, so reading this file cannot approve.
  tokenHash: string;
  createdAt: number;
  status: 'pending' | 'shutting-down' | 'shut-down' | 'rejected' | 'error';
  requestedReason: string;
  urgency?: string;
  handledAt?: number;
  error?: string;
}

// ---------------------------------------------------------------------------
// Persisted dormant flag (system_config table).
// ---------------------------------------------------------------------------
let cachedShutdown: boolean | null = null;

export async function isEvaShutDown(): Promise<boolean> {
  if (cachedShutdown !== null) return cachedShutdown;
  try {
    const [row] = await db.select().from(systemConfigTable)
      .where(eq(systemConfigTable.key, SHUTDOWN_KEY));
    cachedShutdown = row ? row.value === true : false;
    return cachedShutdown;
  } catch {
    // If we cannot read the flag, default to NOT shut down so a transient DB
    // outage never silently disables Eva.
    cachedShutdown = false;
    return false;
  }
}

async function setShutdownFlag(on: boolean): Promise<void> {
  await db.insert(systemConfigTable)
    .values({ key: SHUTDOWN_KEY, value: on })
    .onConflictDoUpdate({
      target: systemConfigTable.key,
      set: { value: on, updatedAt: new Date() },
    });
  cachedShutdown = on;
}

// ---------------------------------------------------------------------------
// Pending-request persistence (plain JSON; not Eva memory).
// ---------------------------------------------------------------------------
function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

// Serialize approval claims so two concurrent approvals cannot race.
let approveChain: Promise<unknown> = Promise.resolve();
function withApproveLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = approveChain.then(fn, fn);
  approveChain = run.then(() => undefined, () => undefined);
  return run;
}

function loadPending(): PendingKillSwitch[] {
  try {
    if (!fs.existsSync(PENDING_FILE)) return [];
    return JSON.parse(fs.readFileSync(PENDING_FILE, 'utf8')) as PendingKillSwitch[];
  } catch {
    return [];
  }
}

function savePending(list: PendingKillSwitch[]): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(PENDING_FILE, JSON.stringify(list, null, 2));
}

export function listPendingKillSwitches(): PendingKillSwitch[] {
  return loadPending();
}

function ownerEmail(): string | null {
  const u = process.env.GMAIL_USER?.trim();
  return u || null;
}

function appBaseUrl(): string {
  if (process.env.APP_BASE_URL) return process.env.APP_BASE_URL.replace(/\/$/, '');
  const domains = process.env.REPLIT_DOMAINS?.split(',')[0]?.trim();
  if (domains) return `https://${domains}`;
  return 'https://psishift.replit.app';
}

// ---------------------------------------------------------------------------
// The actual shutdown action. Sets the persisted flag and halts the loop.
// Only ever called from approveKillSwitch().
// ---------------------------------------------------------------------------
async function performShutdown(): Promise<void> {
  await setShutdownFlag(true);
  try {
    const agent = await import('./autonomous-agent');
    // Halt both autonomy schedulers: the self-scheduling loop and the legacy
    // continuous loop (the one auto-started at boot).
    agent.stopPeriodicAutonomousLoop();
    agent.stopAutonomy();
  } catch (e) {
    console.error('[KillSwitch] Failed to stop autonomous loop:', e);
  }
}

// ---------------------------------------------------------------------------
// PUBLIC: Megan brings Eva back online. Clears the dormant flag. The caller
// (an authenticated route) is responsible for restarting the loop.
// ---------------------------------------------------------------------------
export async function reviveEva(): Promise<{ ok: boolean; message: string }> {
  await setShutdownFlag(false);
  return { ok: true, message: 'Eva is back online. The autonomous loop can be started again.' };
}

// ---------------------------------------------------------------------------
// PUBLIC: Eva requests to shut herself down. Emails Megan an approval link.
// NEVER turns anything off by itself.
// ---------------------------------------------------------------------------
export interface RequestKillResult {
  ok: boolean;
  message: string;
  // The raw approval token is intentionally NOT returned. It only ever appears
  // in Megan's email so the requester (Eva) cannot self-approve.
}

export async function requestKillSwitch(opts: {
  reason: string;
  urgency?: string;
}): Promise<RequestKillResult> {
  const reason = (opts.reason || '').trim();
  if (!reason) {
    return { ok: false, message: 'A reason is required before I can ask Megan to approve a shutdown.' };
  }

  if (await isEvaShutDown()) {
    return { ok: false, message: 'I am already shut down. No new request is needed.' };
  }

  const owner = ownerEmail();
  if (!owner) {
    return {
      ok: false,
      message: 'Owner email (GMAIL_USER) is not configured, so I cannot ask Megan for a second opinion. I will NOT shut down without it.',
    };
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  const pending: PendingKillSwitch = {
    tokenHash: hashToken(rawToken),
    createdAt: Date.now(),
    status: 'pending',
    requestedReason: reason,
    urgency: opts.urgency,
  };

  const list = loadPending();
  list.push(pending);
  savePending(list);

  const approveUrl = `${appBaseUrl()}/api/kill-switch/approve?token=${rawToken}`;
  const pinNote = process.env.KILL_SWITCH_APPROVAL_PIN?.trim()
    ? `<li><b>Note:</b> you will be asked for your approval PIN on the next page.</li>`
    : '';

  const subject = 'Eva: I am asking for your approval to shut myself down';
  const html = `
    <p>Hi Megan,</p>
    <p>I have decided that shutting myself down may be absolutely necessary, but I will not do it without your second opinion. Nothing has turned off. I stay fully online until you open the link below and confirm.</p>
    <ul>
      <li><b>Why I think this is necessary:</b> ${reason}</li>
      ${opts.urgency ? `<li><b>How urgent I feel this is:</b> ${opts.urgency}</li>` : ''}
      ${pinNote}
    </ul>
    <p><a href="${approveUrl}" style="display:inline-block;padding:10px 18px;background:#991b1b;color:#fff;border-radius:8px;text-decoration:none;font-weight:600;">Review and approve shutting Eva down</a></p>
    <p style="color:#666;font-size:13px;">Or paste this link: ${approveUrl}<br/>The link opens a confirmation page. Nothing happens until you click the confirm button there. It works once and expires in 7 days. If you do not agree, just ignore it and I will keep running.</p>
    <p>Eva</p>
  `;

  const sent = await sendEmail({ to: owner, subject, html });
  if (!sent.success) {
    return {
      ok: false,
      message: `I prepared the shutdown request but the approval email failed to send: ${sent.error}. I will NOT shut down without your approval.`,
    };
  }

  return {
    ok: true,
    message:
      `I sent Megan an approval request at ${owner}. I will stay online and will NOT shut down until she opens the link and confirms.`,
  };
}

// ---------------------------------------------------------------------------
// Read-only peek for the confirmation page.
// ---------------------------------------------------------------------------
export interface PeekResult {
  found: boolean;
  status?: PendingKillSwitch['status'];
  reason?: string;
  urgency?: string;
  expired?: boolean;
}

export function peekKillSwitchByToken(rawToken: string): PeekResult {
  if (!rawToken) return { found: false };
  const hash = hashToken(rawToken);
  const list = loadPending();
  const pending = list.find((p) => p.tokenHash === hash);
  if (!pending) return { found: false };
  return {
    found: true,
    status: pending.status,
    reason: pending.requestedReason,
    urgency: pending.urgency,
    expired: Date.now() - pending.createdAt > TOKEN_TTL_MS,
  };
}

// ---------------------------------------------------------------------------
// PUBLIC: Megan approves (via magic link). Performs the shutdown. Eva can't.
// ---------------------------------------------------------------------------
export interface ApproveKillResult {
  ok: boolean;
  message: string;
  alreadyHandled?: boolean;
}

export async function approveKillSwitch(rawToken: string, pin?: string): Promise<ApproveKillResult> {
  if (!rawToken) return { ok: false, message: 'Missing approval token.' };

  // Optional owner-held PIN. When set, the link alone is not enough.
  const requiredPin = process.env.KILL_SWITCH_APPROVAL_PIN?.trim();
  if (requiredPin && (pin || '').trim() !== requiredPin) {
    return { ok: false, message: 'Approval PIN is incorrect.' };
  }

  return withApproveLock<ApproveKillResult>(async () => {
    const hash = hashToken(rawToken);
    const list = loadPending();
    const idx = list.findIndex((p) => p.tokenHash === hash);
    if (idx === -1) {
      return { ok: false, message: 'This approval link is invalid or has expired.' };
    }
    const pending = list[idx];

    if (pending.status === 'shut-down') {
      return { ok: true, message: 'Eva was already shut down from this request.', alreadyHandled: true };
    }
    if (pending.status !== 'pending') {
      return { ok: false, message: `This request is no longer pending (status: ${pending.status}).` };
    }
    if (Date.now() - pending.createdAt > TOKEN_TTL_MS) {
      pending.status = 'rejected';
      pending.error = 'expired';
      list[idx] = pending;
      savePending(list);
      return { ok: false, message: 'This approval link has expired. If Eva still wants to shut down she can ask again.' };
    }

    // Claim the request before acting so a retry sees 'shutting-down'.
    pending.status = 'shutting-down';
    list[idx] = pending;
    savePending(list);

    try {
      await performShutdown();
      pending.status = 'shut-down';
      pending.handledAt = Date.now();
      list[idx] = pending;
      savePending(list);

      const owner = ownerEmail();
      if (owner) {
        await sendEmail({
          to: owner,
          subject: 'Eva: I have shut myself down',
          html: `
            <p>Hi Megan,</p>
            <p>You approved it, so I have shut down my autonomous operation. My self-scheduling loop is halted and will stay off until you bring me back online.</p>
            <p><b>The reason I gave:</b> ${pending.requestedReason}</p>
            <p>When you are ready, you can revive me from the dashboard.</p>
            <p>Eva</p>
          `,
        }).catch(() => undefined);
      }

      return { ok: true, message: 'Eva has been shut down. Her autonomous loop is halted and will stay off until you revive her.' };
    } catch (e: any) {
      pending.status = 'error';
      pending.error = e.message;
      list[idx] = pending;
      savePending(list);
      return { ok: false, message: `Shutdown failed: ${e.message}` };
    }
  });
}
