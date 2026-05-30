// Together dedicated-endpoint keeper.
//
// Eva's trained voice (the eva-dpo-v4 DPO fine-tune) is served from a Together
// *dedicated* endpoint. That endpoint has a 15-minute idle auto-shutdown to
// keep cost down, so it spends most of its time STOPPED. While it is stopped,
// every chat / autonomous call hits Together's "non-serverless" 400 and falls
// back to base Qwen (see togetherSafeChat in llm-provider.ts) — i.e. Eva stops
// using her own weights.
//
// Together has no native "auto-start" for a stopped dedicated endpoint; the
// start has to be triggered over the API. This keeper wakes the endpoint on a
// fixed schedule (default once every 24 hours) so Eva's real brain comes back online
// periodically without anyone having to start it by hand. After each wake the
// endpoint's own 15-minute idle timer puts it back to sleep when traffic stops.

const TOGETHER_BASE = "https://api.together.xyz/v1";

const DEFAULT_WAKE_MS = 24 * 60 * 60 * 1000; // 24 hours
const MIN_WAKE_MS = 15 * 60 * 1000; // never hammer the API more than every 15 min
const MAX_WAKE_MS = 24 * 60 * 60 * 1000; // a wake at least once a day

// Clamp a (possibly bad) env override into a sane range so a typo can't turn
// this into a tight loop that spins up a paid GPU repeatedly.
function resolveWakeIntervalMs(): number {
  const raw = Number(process.env.TOGETHER_WAKE_INTERVAL_MS);
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_WAKE_MS;
  return Math.min(MAX_WAKE_MS, Math.max(MIN_WAKE_MS, raw));
}

const WAKE_INTERVAL_MS = resolveWakeIntervalMs();

let cachedEndpointId: string | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let inFlight = false;

function klog(msg: string) {
  console.log(`[TogetherKeeper] ${msg}`);
}

function configured(): boolean {
  return !!process.env.TOGETHER_API_KEY && !!process.env.TOGETHER_MODEL;
}

async function resolveEndpointId(): Promise<string | null> {
  if (cachedEndpointId) return cachedEndpointId;
  const key = process.env.TOGETHER_API_KEY;
  const model = process.env.TOGETHER_MODEL;
  if (!key || !model) return null;

  const res = await fetch(`${TOGETHER_BASE}/endpoints`, {
    headers: { Authorization: `Bearer ${key}` },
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
  return cachedEndpointId;
}

async function getState(id: string): Promise<{ state: string | null; status: number }> {
  const key = process.env.TOGETHER_API_KEY;
  const res = await fetch(`${TOGETHER_BASE}/endpoints/${id}`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  if (!res.ok) return { state: null, status: res.status };
  const body: any = await res.json().catch(() => null);
  return { state: body?.state ?? null, status: res.status };
}

export async function wakeEvaEndpoint(): Promise<void> {
  if (!configured()) return;
  // Guard against overlap: if a wake is still running (slow API call), skip
  // this tick rather than firing a second concurrent start.
  if (inFlight) return;
  inFlight = true;
  try {
    const id = await resolveEndpointId();
    if (!id) return;

    const { state, status } = await getState(id);
    // A stale cached id (endpoint deleted/recreated) shows up as 404/410 —
    // drop the cache so the next tick re-resolves by name.
    if (status === 404 || status === 410) {
      klog(`endpoint id stale (HTTP ${status}) — clearing cache to re-resolve`);
      cachedEndpointId = null;
      return;
    }
    // STARTED / STARTING / PENDING all mean it is already coming up or up —
    // nothing to do. Only a STOPPED (or unknown) endpoint needs a kick.
    if (state && state !== "STOPPED") {
      klog(`endpoint already ${state}, no wake needed`);
      return;
    }

    const res = await fetch(`${TOGETHER_BASE}/endpoints/${id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${process.env.TOGETHER_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ state: "STARTED" }),
    });
    if (res.ok) {
      klog(`wake requested — endpoint starting (it will idle-shutdown after 15 min of no traffic)`);
    } else {
      if (res.status === 404 || res.status === 410) cachedEndpointId = null;
      klog(`wake request failed (HTTP ${res.status})`);
    }
  } catch (e: any) {
    klog(`wake error: ${e?.message ?? e}`);
  } finally {
    inFlight = false;
  }
}

/**
 * Start the recurring keeper. Wakes the endpoint once now (so it is warm right
 * after a deploy) and then every WAKE_INTERVAL_MS. Idempotent: calling twice
 * will not stack timers.
 */
export function startTogetherEndpointKeeper(): void {
  if (!configured()) {
    klog("TOGETHER_API_KEY / TOGETHER_MODEL not set — keeper disabled");
    return;
  }
  if (timer) return;

  const hours = Math.round((WAKE_INTERVAL_MS / (60 * 60 * 1000)) * 10) / 10;
  klog(`enabled — waking Eva's dedicated endpoint every ${hours}h`);

  // Wake once at boot so Eva's real brain is live without waiting a full cycle.
  void wakeEvaEndpoint();

  timer = setInterval(() => {
    void wakeEvaEndpoint();
  }, WAKE_INTERVAL_MS);
  // Don't let this timer keep the process alive on its own.
  if (typeof timer.unref === "function") timer.unref();
}
