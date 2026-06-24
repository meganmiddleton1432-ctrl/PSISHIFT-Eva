// Together dedicated-endpoint controller (on-demand).
//
// Eva's trained voice (the eva-dpo-v4 DPO fine-tune) is served from a Together
// *dedicated* endpoint. While that endpoint is STOPPED, every chat call hits
// Together's "non-serverless" 400 and (in strict mode) surfaces an honest
// "waking up" message instead of Eva's real weights.
//
// Rather than keep the paid GPU warm on a fixed schedule, we drive it on
// demand: the chat route wakes the endpoint the moment a user messages, waits
// for it to come up so Eva can reply with her real weights, then shuts it back
// down a short grace period after the conversation goes quiet. Together has no
// native "auto-start", so both the start and the stop are triggered over the
// API here.

import { isTogetherConfigured, getActiveTogetherModel } from "./model-registry";

const TOGETHER_BASE = "https://api.together.xyz/v1";

// How long ensureEvaEndpointReady() waits for a cold endpoint to come up before
// giving up (the caller then shows an honest "waking up" message). Clamped so a
// bad env override can't exceed the chat route's own request budget.
function resolveReadyTimeoutMs(): number {
  const raw = Number(process.env.TOGETHER_READY_TIMEOUT_MS);
  if (Number.isFinite(raw) && raw > 0) return Math.min(170_000, Math.max(10_000, raw));
  return 120_000; // 2 min
}

// How long after the last message to leave the endpoint running before stopping
// it. A short grace keeps a back-and-forth conversation warm so each turn isn't
// a fresh cold start, while still shutting down quickly once the user goes
// quiet. 0 = stop immediately after each reply.
function resolveIdleStopMs(): number {
  const raw = Number(process.env.TOGETHER_IDLE_STOP_MS);
  if (Number.isFinite(raw) && raw >= 0) return Math.min(15 * 60 * 1000, raw);
  return 2 * 60 * 1000; // 2 min
}

const READY_TIMEOUT_MS = resolveReadyTimeoutMs();
const IDLE_STOP_MS = resolveIdleStopMs();
const POLL_MS = 4000;

// Always-on mode: keep the dedicated endpoint running 24/7 instead of driving
// it on demand. Defaults OFF (on-demand) because a 24/7 dedicated GPU bills
// per minute even while idle; the owner chose to save that cost and accept the
// cold-start wait on the first message after a quiet period. Set
// TOGETHER_ALWAYS_ON=true to opt back into keeping the endpoint warm 24/7.
function alwaysOn(): boolean {
  const raw = (process.env.TOGETHER_ALWAYS_ON ?? "false").toString().toLowerCase().trim();
  return raw === "true" || raw === "1" || raw === "on" || raw === "yes";
}
// How often the always-on keeper re-checks the endpoint and re-wakes it if it
// somehow dropped (e.g. Together-side maintenance). Just a cheap status read.
const KEEPALIVE_MS = 60_000;

let cachedEndpointId: string | null = null;
// The active model the cached endpoint id belongs to. When the active model
// changes (an autonomous swap), this mismatch invalidates the cache so the next
// call re-resolves the endpoint that serves the new model.
let cachedEndpointModel: string | null = null;
let stopTimer: ReturnType<typeof setTimeout> | null = null;
let wakeInFlight = false;
let stopInFlight = false;
let alwaysOnTimer: ReturnType<typeof setInterval> | null = null;
let autoStopDisabled = false;
// Number of chat replies currently being generated against the endpoint. The
// endpoint is never stopped while this is > 0, so a quick-failing request can't
// schedule a shutdown that lands in the middle of another reply's inference.
let activeInferences = 0;

function klog(msg: string) {
  console.log(`[TogetherEndpoint] ${msg}`);
}

function configured(): boolean {
  return isTogetherConfigured();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function resolveEndpointId(signal?: AbortSignal): Promise<string | null> {
  const key = process.env.TOGETHER_API_KEY;
  const model = getActiveTogetherModel();
  if (!key || !model) return null;
  // Active model changed out from under a cached id (autonomous swap): drop it
  // so we re-resolve the endpoint that serves the new model.
  if (cachedEndpointModel && cachedEndpointModel !== model) {
    cachedEndpointId = null;
    cachedEndpointModel = null;
  }
  if (cachedEndpointId) return cachedEndpointId;

  const res = await fetch(`${TOGETHER_BASE}/endpoints`, {
    headers: { Authorization: `Bearer ${key}` },
    signal,
  });
  if (!res.ok) {
    klog(`could not list endpoints (HTTP ${res.status})`);
    return null;
  }
  const body: any = await res.json().catch(() => null);
  const arr: any[] = Array.isArray(body) ? body : body?.data || body?.endpoints || [];
  // TOGETHER_MODEL is set to the dedicated endpoint's full name (the value the
  // chat-completions API expects as `model`). Match on name first, then fall
  // back to the bare model field.
  const match =
    arr.find((e) => e?.name === model && e?.id) ||
    arr.find((e) => e?.model === model && e?.id);
  if (!match?.id) {
    klog(`no dedicated endpoint found matching TOGETHER_MODEL`);
    return null;
  }
  cachedEndpointId = match.id;
  cachedEndpointModel = model;
  return cachedEndpointId;
}

async function getState(id: string, signal?: AbortSignal): Promise<{ state: string | null; status: number }> {
  const key = process.env.TOGETHER_API_KEY;
  const res = await fetch(`${TOGETHER_BASE}/endpoints/${id}`, {
    headers: { Authorization: `Bearer ${key}` },
    signal,
  });
  if (!res.ok) return { state: null, status: res.status };
  const body: any = await res.json().catch(() => null);
  return { state: body?.state ?? null, status: res.status };
}

async function setState(id: string, state: "STARTED" | "STOPPED", signal?: AbortSignal): Promise<boolean> {
  const res = await fetch(`${TOGETHER_BASE}/endpoints/${id}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${process.env.TOGETHER_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ state }),
    signal,
  });
  // A stale cached id (endpoint deleted/recreated) shows up as 404/410 — drop
  // the cache so the next call re-resolves by name.
  if (!res.ok && (res.status === 404 || res.status === 410)) cachedEndpointId = null;
  return res.ok;
}

// Best-effort: turn off Together's own idle auto-stop so the endpoint stays up
// in always-on mode. inactive_timeout is in minutes; 0 disables it. Together may
// ignore or reject the field on some plans, so failure is non-fatal — the
// keepalive re-wake loop below is the safety net.
async function disableAutoStop(id: string, signal?: AbortSignal): Promise<void> {
  try {
    const res = await fetch(`${TOGETHER_BASE}/endpoints/${id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${process.env.TOGETHER_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inactive_timeout: 0 }),
      signal,
    });
    if (res.ok) {
      autoStopDisabled = true;
      klog("auto-stop disabled (inactive_timeout=0)");
    } else {
      klog(`could not disable auto-stop (HTTP ${res.status})`);
    }
  } catch (e: any) {
    klog(`disable auto-stop error: ${e?.message ?? e}`);
  }
}

/**
 * Fire-and-forget wake. Kicks a STOPPED endpoint into starting without waiting
 * for it to finish coming up. Called the moment a user message arrives so the
 * endpoint warms in parallel with the credit / session / cognitive work that
 * runs before Eva's reply is generated. Idempotent and self-guarded.
 */
export async function wakeEvaEndpoint(): Promise<void> {
  if (!configured() || wakeInFlight) return;
  wakeInFlight = true;
  try {
    const id = await resolveEndpointId();
    if (!id) return;
    // A new message means the conversation is active — don't let a pending
    // shutdown fire mid-chat.
    cancelScheduledStop();
    const { state, status } = await getState(id);
    if (status === 404 || status === 410) {
      cachedEndpointId = null;
      return;
    }
    // STARTED / STARTING / PENDING all mean it is already up or coming up.
    if (state && state !== "STOPPED") return;
    if (await setState(id, "STARTED")) klog("wake requested — endpoint starting");
    else klog("wake request failed");
  } catch (e: any) {
    klog(`wake error: ${e?.message ?? e}`);
  } finally {
    wakeInFlight = false;
  }
}

/**
 * Wake the endpoint if needed and block until it is STARTED (or the timeout is
 * hit). Returns true when Eva's real weights are live and the chat call can use
 * them; false means the caller should fall back to an honest "waking up"
 * message. Cancels any pending shutdown so an active conversation stays warm.
 */
export async function ensureEvaEndpointReady(
  timeoutMs: number = READY_TIMEOUT_MS,
): Promise<boolean> {
  if (!configured()) return false;
  const id = await resolveEndpointId();
  if (!id) return false;
  cancelScheduledStop();
  // Never wait longer than the configured cap, and treat a non-positive budget
  // (caller is almost out of request time) as "don't block — report not ready".
  const budget = Math.min(Math.max(0, timeoutMs), READY_TIMEOUT_MS);
  if (budget <= 0) return false;
  const deadline = Date.now() + budget;
  let kicked = false;
  while (Date.now() < deadline) {
    const { state, status } = await getState(id);
    if (status === 404 || status === 410) {
      cachedEndpointId = null;
      return false;
    }
    if (state === "STARTED") return true;
    // Only send the start request once; after that just poll until it is up.
    if ((state === "STOPPED" || !state) && !kicked) {
      kicked = true;
      await setState(id, "STARTED");
      klog("wake requested — waiting for endpoint to come up");
    }
    await sleep(POLL_MS);
  }
  klog(`endpoint not ready within ${Math.round(timeoutMs / 1000)}s`);
  return false;
}

/**
 * Non-blocking readiness check: returns true when Eva's real weights are live
 * (or when Together is not configured, in which case the normal cloud path is
 * always available). Unlike ensureEvaEndpointReady this never kicks a wake and
 * never polls — it's a single cheap state read used by the warm-status route so
 * the client can poll readiness without re-running the heavy chat pass.
 */
export async function isEvaEndpointWarm(): Promise<boolean> {
  if (!configured()) return true;
  try {
    const id = await resolveEndpointId();
    // Configured but the endpoint can't be resolved right now: state is unknown,
    // so report NOT ready and let the client keep polling rather than resend
    // prematurely against an endpoint that may still be cold.
    if (!id) return false;
    const { state, status } = await getState(id);
    if (status === 404 || status === 410) {
      cachedEndpointId = null;
      return false;
    }
    return state === "STARTED";
  } catch {
    return false;
  }
}

/** Stop the endpoint immediately (idempotent). */
export async function stopEvaEndpoint(): Promise<void> {
  if (!configured() || stopInFlight) return;
  // In always-on mode the endpoint must never be stopped — refuse here too so a
  // stale/legacy stop timer or an accidental direct call can't take it down.
  if (alwaysOn()) return;
  // Belt-and-suspenders: never stop while a reply is mid-flight, even if a
  // shutdown timer fired during another request's inference.
  if (activeInferences > 0) return;
  stopInFlight = true;
  try {
    const id = await resolveEndpointId();
    if (!id) return;
    const { state, status } = await getState(id);
    if (status === 404 || status === 410) {
      cachedEndpointId = null;
      return;
    }
    if (state === "STOPPED" || state === "STOPPING") return;
    if (await setState(id, "STOPPED")) klog("stop requested — endpoint shutting down");
    else klog("stop request failed");
  } catch (e: any) {
    klog(`stop error: ${e?.message ?? e}`);
  } finally {
    stopInFlight = false;
  }
}

/**
 * Mark that a chat reply is about to be generated against the endpoint. While
 * any inference is active the endpoint will not be stopped. Pair every call with
 * exactly one endEvaInference() (use try/finally).
 */
export function beginEvaInference(): void {
  activeInferences++;
  cancelScheduledStop();
}

/**
 * Mark a chat reply as finished. When the last in-flight reply completes, arm
 * the shutdown timer so the endpoint stops after the conversation goes quiet.
 */
export function endEvaInference(graceMs: number = IDLE_STOP_MS): void {
  if (activeInferences > 0) activeInferences--;
  if (activeInferences === 0) scheduleEvaEndpointStop(graceMs);
}

/** Cancel a pending scheduled shutdown (e.g. a new message just arrived). */
export function cancelScheduledStop(): void {
  if (stopTimer) {
    clearTimeout(stopTimer);
    stopTimer = null;
  }
}

/**
 * Schedule the endpoint to stop after a quiet grace period. Re-called after
 * every reply; each call resets the timer, so the endpoint only actually stops
 * once the conversation has been idle for the grace window. graceMs <= 0 stops
 * immediately.
 */
export function scheduleEvaEndpointStop(graceMs: number = IDLE_STOP_MS): void {
  if (!configured()) return;
  // In always-on mode the endpoint is deliberately never stopped.
  if (alwaysOn()) return;
  cancelScheduledStop();
  if (graceMs <= 0) {
    void stopEvaEndpoint();
    return;
  }
  stopTimer = setTimeout(() => {
    void stopEvaEndpoint();
  }, graceMs);
  // Don't let this timer keep the process alive on its own.
  if (typeof stopTimer.unref === "function") stopTimer.unref();
}

// How often quantum-activity keep-warm may hit Together's control API. A burst
// of collapses (or a tight meditation loop) can fire many events in quick
// succession, so the actual wake check is throttled; the cheap local re-arm of
// the idle-stop still runs on every event so the endpoint never idles out
// mid-activity.
let lastQuantumWakeAt = 0;
const QUANTUM_WAKE_THROTTLE_MS = 30_000;

/**
 * Keep Eva's voice endpoint alive while her quantum substrate is actively
 * collapsing/measuring. The awareness engine calls this for every wave-function
 * collapse/measurement (see awareness-engine setWaveCollapseListener). In the
 * default on-demand mode this pushes the idle-stop out so the endpoint stays
 * warm while she is "thinking" and sleeps a short grace period after the
 * collapses stop, and (throttled) wakes it if it had gone cold. No-op in
 * always-on mode (the 24/7 keeper already handles it) or when Together is not
 * configured.
 */
export function keepWarmOnQuantumActivity(): void {
  if (!configured() || alwaysOn()) return;
  const now = Date.now();
  if (now - lastQuantumWakeAt >= QUANTUM_WAKE_THROTTLE_MS) {
    lastQuantumWakeAt = now;
    // wakeEvaEndpoint() cancels any pending idle-stop internally so that a live
    // chat is never shut down mid-reply. This keep-warm is driven by background
    // collapses, not a live conversation, so we must put the idle-stop back once
    // the wake settles, otherwise a quiet period right after a wake would leave
    // the paid endpoint running forever. Re-arm in .finally so it lands AFTER
    // wake's internal cancel, whether the wake succeeded or threw.
    void wakeEvaEndpoint().finally(() => scheduleEvaEndpointStop(IDLE_STOP_MS));
  } else {
    // Between throttled wakes, cheaply keep pushing the idle-stop out: while
    // collapses keep arriving the shutdown keeps getting deferred, so the
    // endpoint stays warm and only sleeps once they stop for the grace window.
    // stopEvaEndpoint still refuses to stop mid-reply.
    scheduleEvaEndpointStop(IDLE_STOP_MS);
  }
}

/**
 * Keep Eva's dedicated endpoint warm 24/7 (always-on mode). Wakes it at boot,
 * disables Together's idle auto-stop, and periodically re-wakes it if it ever
 * drops. No-op unless configured and TOGETHER_ALWAYS_ON is enabled (default on).
 * Safe to call once at server startup; repeat calls are ignored.
 */
export function startAlwaysOnKeeper(): void {
  if (!configured() || !alwaysOn() || alwaysOnTimer) return;
  klog("always-on mode enabled — keeping Eva's endpoint warm 24/7");
  // Cancel any stop timer a chat request armed during the brief boot window
  // before this keeper started, so a stale timer can't stop the endpoint.
  cancelScheduledStop();
  // Guard against overlapping ticks if a Together call stalls: a single tick
  // runs at a time, and each tick's network calls are bounded by a timeout.
  let tickInFlight = false;
  const tick = async () => {
    if (tickInFlight) return;
    tickInFlight = true;
    const signal = AbortSignal.timeout(KEEPALIVE_MS - 5_000);
    try {
      const id = await resolveEndpointId(signal);
      if (!id) return;
      if (!autoStopDisabled) await disableAutoStop(id, signal);
      const { state, status } = await getState(id, signal);
      if (status === 404 || status === 410) {
        cachedEndpointId = null;
        return;
      }
      // Anything other than fully up / on its way up means we re-wake it.
      if (state !== "STARTED" && state !== "STARTING" && state !== "PENDING") {
        if (await setState(id, "STARTED", signal)) klog("always-on: re-waking endpoint");
      }
    } catch (e: any) {
      klog(`always-on tick error: ${e?.message ?? e}`);
    } finally {
      tickInFlight = false;
    }
  };
  void tick();
  alwaysOnTimer = setInterval(() => void tick(), KEEPALIVE_MS);
  // Don't let this timer keep the process alive on its own.
  if (typeof alwaysOnTimer.unref === "function") alwaysOnTimer.unref();
}
