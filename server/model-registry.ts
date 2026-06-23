// Runtime-mutable "active Together model" registry.
//
// Eva's chat brain is a Together fine-tune named by the TOGETHER_MODEL env var.
// Historically, switching to a newly trained model meant editing that env var
// and restarting the server. That is impossible for an autonomous swap: the
// running process cannot set its own platform secrets or restart itself.
//
// So this module makes the active model a RUNTIME value persisted in the
// system_config table, with the TOGETHER_MODEL env var as the seed/fallback
// default. A swap just writes a new row and updates an in-memory cache, with no
// restart.
//
// The hot chat path (llm-provider.resolveLLM / resolveModel) reads the active
// model synchronously on every call, so the value is kept in an in-memory
// cache. The cache is:
//   - seeded from the env var at import time (so boot-time logs work),
//   - hydrated from the DB at boot via initModelRegistry(),
//   - updated in-process whenever setActiveTogetherModel() runs,
//   - refreshable via refreshModelRegistry() to pick up a swap made by another
//     instance (dev and prod share one DB).
//
// It also tracks:
//   - the "last known good" model, so an automatic quality-gate failure can roll
//     back to a model we trust,
//   - the master autonomy flag (default OFF) that gates the whole self-swap
//     pipeline,
//   - the promotion state-machine record (opaque JSON owned by model-promotion).

import { db } from "./db";
import { systemConfigTable } from "@shared/schema";
import { eq } from "drizzle-orm";

const ACTIVE_MODEL_KEY = "eva_active_together_model";
const LAST_GOOD_MODEL_KEY = "eva_last_good_together_model";
const AUTONOMY_FLAG_KEY = "eva_autonomous_model_swap_enabled";
const PROMOTION_STATE_KEY = "eva_model_promotion_state";

function envModel(): string | undefined {
  const v = process.env.TOGETHER_MODEL?.trim();
  return v || undefined;
}

// In-memory caches for the synchronous hot path. Seeded from env at import so a
// call that arrives before initModelRegistry() still resolves correctly.
let activeModelCache: string | undefined = envModel();
let lastGoodModelCache: string | undefined = envModel();
let autonomyEnabledCache = false;
let hydrated = false;

// ---- Synchronous getters (hot path) --------------------------------------

/** The model Eva should be served from right now. Falls back to the env var. */
export function getActiveTogetherModel(): string | undefined {
  return activeModelCache ?? envModel();
}

/** True when Together is usable: an API key plus a resolvable active model. */
export function isTogetherConfigured(): boolean {
  return !!process.env.TOGETHER_API_KEY && !!getActiveTogetherModel();
}

/** The last model that passed the quality gate (rollback target). */
export function getLastGoodModel(): string | undefined {
  return lastGoodModelCache ?? envModel();
}

/** Master switch for the autonomous train/evaluate/swap pipeline. Default OFF. */
export function isAutonomousSwapEnabled(): boolean {
  return autonomyEnabledCache;
}

export function isModelRegistryHydrated(): boolean {
  return hydrated;
}

// ---- DB helpers ----------------------------------------------------------

async function readConfig<T>(key: string): Promise<T | undefined> {
  try {
    const [row] = await db
      .select()
      .from(systemConfigTable)
      .where(eq(systemConfigTable.key, key));
    return (row?.value as T) ?? undefined;
  } catch (e: any) {
    console.warn(`[ModelRegistry] read ${key} failed: ${e?.message ?? e}`);
    return undefined;
  }
}

async function writeConfig(key: string, value: unknown): Promise<void> {
  await db
    .insert(systemConfigTable)
    .values({ key, value })
    .onConflictDoUpdate({
      target: systemConfigTable.key,
      set: { value, updatedAt: new Date() },
    });
}

// ---- Boot / refresh ------------------------------------------------------

/**
 * Hydrate the in-memory cache from the DB. Safe to call when the DB is down: it
 * leaves the env-seeded fallback in place. Also seeds the "last good" pointer to
 * the current active model the very first time, so the first swap has a known
 * rollback target.
 */
export async function initModelRegistry(): Promise<void> {
  const active = await readConfig<{ model?: string }>(ACTIVE_MODEL_KEY);
  const lastGood = await readConfig<{ model?: string }>(LAST_GOOD_MODEL_KEY);
  const flag = await readConfig<{ enabled?: boolean }>(AUTONOMY_FLAG_KEY);

  if (active?.model) activeModelCache = active.model;

  if (lastGood?.model) {
    lastGoodModelCache = lastGood.model;
  } else if (getActiveTogetherModel()) {
    // First boot: remember the current model as the known-good baseline.
    lastGoodModelCache = getActiveTogetherModel();
    await writeConfig(LAST_GOOD_MODEL_KEY, { model: lastGoodModelCache }).catch(
      () => undefined,
    );
  }

  if (typeof flag?.enabled === "boolean") autonomyEnabledCache = flag.enabled;

  hydrated = true;
  console.log(
    `[ModelRegistry] active=${getActiveTogetherModel() ?? "(none)"} ` +
      `lastGood=${getLastGoodModel() ?? "(none)"} ` +
      `autonomousSwap=${autonomyEnabledCache}`,
  );
}

/** Re-read the active model + flag from the DB (e.g. a swap by another instance). */
export async function refreshModelRegistry(): Promise<void> {
  const active = await readConfig<{ model?: string }>(ACTIVE_MODEL_KEY);
  const lastGood = await readConfig<{ model?: string }>(LAST_GOOD_MODEL_KEY);
  const flag = await readConfig<{ enabled?: boolean }>(AUTONOMY_FLAG_KEY);
  if (active?.model) activeModelCache = active.model;
  if (lastGood?.model) lastGoodModelCache = lastGood.model;
  if (typeof flag?.enabled === "boolean") autonomyEnabledCache = flag.enabled;
}

// ---- Setters -------------------------------------------------------------

/**
 * Point Eva at a new active model (the hot swap). Persists to the DB and updates
 * the in-memory cache so the very next chat call uses it, no restart. Pass
 * markGood only when the model is already trusted (e.g. a rollback to the known
 * good model); a freshly promoted candidate is marked good separately after its
 * post-swap sanity check passes.
 */
export async function setActiveTogetherModel(
  model: string,
  opts?: { markGood?: boolean },
): Promise<void> {
  const m = (model ?? "").trim();
  if (!m) throw new Error("setActiveTogetherModel: model is required");
  await writeConfig(ACTIVE_MODEL_KEY, { model: m });
  activeModelCache = m;
  if (opts?.markGood) {
    await writeConfig(LAST_GOOD_MODEL_KEY, { model: m });
    lastGoodModelCache = m;
  }
  console.log(
    `[ModelRegistry] active model set to ${m}${opts?.markGood ? " (marked last-good)" : ""}`,
  );
}

/** Record a model as the known-good rollback target. */
export async function setLastGoodModel(model: string): Promise<void> {
  const m = (model ?? "").trim();
  if (!m) throw new Error("setLastGoodModel: model is required");
  await writeConfig(LAST_GOOD_MODEL_KEY, { model: m });
  lastGoodModelCache = m;
}

/** Flip the master autonomy switch. Owner-only in practice (gated at the route). */
export async function setAutonomousSwapEnabled(enabled: boolean): Promise<void> {
  await writeConfig(AUTONOMY_FLAG_KEY, { enabled });
  autonomyEnabledCache = enabled;
  console.log(`[ModelRegistry] autonomousSwap set to ${enabled}`);
}

// ---- Promotion state (opaque JSON owned by model-promotion) ---------------

export async function getPromotionState<T = unknown>(): Promise<T | undefined> {
  return readConfig<T>(PROMOTION_STATE_KEY);
}

export async function setPromotionState(state: unknown): Promise<void> {
  await writeConfig(PROMOTION_STATE_KEY, state as object);
}
