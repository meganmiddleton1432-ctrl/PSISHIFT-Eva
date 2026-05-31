import OpenAI from "openai";
import * as crypto from "crypto";
import { resolveLLM, resolveBackgroundLLM, togetherSafeChat } from "./llm-provider";

export enum Priority {
  CRITICAL = 0,
  HIGH = 1,
  MEDIUM = 2,
  BULK = 3,
}

export interface LLMRequestOptions {
  messages: Array<{ role: "system" | "user" | "assistant"; content: string | Array<{type: string; text?: string; image_url?: {url: string}}> }>;
  systemPrompt: string;
  priority?: Priority;
  maxTokens?: number;
  timeoutMs?: number;
  dedupeKey?: string;
  cacheTTLMs?: number;
  tags?: string[];
  model?: string;
  // When true, this request is background / autonomous work (the periodic loop,
  // automated social replies, etc). It is routed to a cheaper provider (Grok)
  // instead of Together's paid dedicated endpoint, which would otherwise bill
  // credits around the clock with nobody online.
  background?: boolean;
}

export interface OrchestratorMetrics {
  totalRequests: number;
  totalCompleted: number;
  totalFailed: number;
  totalCacheHits: number;
  totalCoalesced: number;
  totalBatched: number;
  callsLastMinute: number;
  callsLastHour: number;
  avgLatencyMs: number;
  queueDepth: { critical: number; high: number; medium: number; bulk: number };
  rateLimitHits: number;
  tokenBucketLevel: number;
  concurrentActive: number;
}

interface QueueItem {
  id: string;
  options: Required<Pick<LLMRequestOptions, "messages" | "systemPrompt" | "maxTokens" | "timeoutMs">> & {
    priority: Priority;
    dedupeKey?: string;
    cacheTTLMs: number;
    tags: string[];
    model?: string;
    background?: boolean;
  };
  resolve: (value: string) => void;
  reject: (reason: any) => void;
  enqueuedAt: number;
  retries: number;
}

interface CacheEntry {
  response: string;
  expiresAt: number;
  accessedAt: number;
}

interface DedupeEntry {
  promise: Promise<string>;
  resolve: (value: string) => void;
  reject: (reason: any) => void;
  expiresAt: number;
}

interface BulkBatchItem {
  queueItem: QueueItem;
  promptText: string;
}

const DEFAULT_RATE_PER_MIN = 500;
const BURST_CAPACITY = 50;
const MAX_CONCURRENT = 10;
const MAX_CACHE_SIZE = 1000;
const DEDUPE_WINDOW_MS = 5000;
const BULK_BATCH_SIZE = 5;
const BULK_BATCH_FLUSH_MS = 500;
const WORKER_TICK_MS = 10;
const MAX_RETRIES = 3;

function getClient(): OpenAI {
  return resolveLLM().client;
}

function getModel(): string {
  return resolveLLM().model;
}

const queues: [QueueItem[], QueueItem[], QueueItem[], QueueItem[]] = [[], [], [], []];
const cache = new Map<string, CacheEntry>();
const cacheKeyOrder: string[] = [];
const dedupeMap = new Map<string, DedupeEntry>();
let bulkBatch: BulkBatchItem[] = [];
let bulkBatchTimer: ReturnType<typeof setTimeout> | null = null;

let tokenBucket = BURST_CAPACITY;
let lastRefillTime = Date.now();
const refillRatePerMs = DEFAULT_RATE_PER_MIN / 60000;

let concurrentActive = 0;
let workerInterval: ReturnType<typeof setTimeout> | null = null;
let initialized = false;

const callTimestamps: number[] = [];
let totalLatencyMs = 0;
let latencyCount = 0;

const metrics = {
  totalRequests: 0,
  totalCompleted: 0,
  totalFailed: 0,
  totalCacheHits: 0,
  totalCoalesced: 0,
  totalBatched: 0,
  rateLimitHits: 0,
};

let rateLimitPauseUntil = 0;

function generateId(): string {
  return crypto.randomBytes(8).toString("hex");
}

function hashRequest(systemPrompt: string, messages: Array<{ role: string; content: string | any[] }>): string {
  const raw = systemPrompt + "|" + messages.map((m) => `${m.role}:${typeof m.content === 'string' ? m.content : JSON.stringify(m.content)}`).join("|");
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function defaultCacheTTL(priority: Priority): number {
  switch (priority) {
    case Priority.CRITICAL:
      return 0;
    case Priority.HIGH:
      return 0;
    case Priority.MEDIUM:
      return 30000;
    case Priority.BULK:
      return 60000;
  }
}

function refillTokenBucket(): void {
  const now = Date.now();
  const elapsed = now - lastRefillTime;
  lastRefillTime = now;
  tokenBucket = Math.min(BURST_CAPACITY, tokenBucket + elapsed * refillRatePerMs);
}

function consumeToken(): boolean {
  refillTokenBucket();
  if (tokenBucket >= 1) {
    tokenBucket -= 1;
    return true;
  }
  return false;
}

function cacheGet(key: string): string | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    const idx = cacheKeyOrder.indexOf(key);
    if (idx !== -1) cacheKeyOrder.splice(idx, 1);
    return null;
  }
  entry.accessedAt = Date.now();
  const idx = cacheKeyOrder.indexOf(key);
  if (idx !== -1) cacheKeyOrder.splice(idx, 1);
  cacheKeyOrder.push(key);
  return entry.response;
}

function cacheSet(key: string, response: string, ttlMs: number): void {
  if (ttlMs <= 0) return;
  while (cache.size >= MAX_CACHE_SIZE) {
    const oldest = cacheKeyOrder.shift();
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { response, expiresAt: Date.now() + ttlMs, accessedAt: Date.now() });
  cacheKeyOrder.push(key);
}

function pruneCallTimestamps(): void {
  const hourAgo = Date.now() - 3600000;
  while (callTimestamps.length > 0 && callTimestamps[0] < hourAgo) {
    callTimestamps.shift();
  }
}

function getCallsLastMinute(): number {
  const minuteAgo = Date.now() - 60000;
  return callTimestamps.filter((t) => t >= minuteAgo).length;
}

function getCallsLastHour(): number {
  pruneCallTimestamps();
  return callTimestamps.length;
}

function getQueueDepth() {
  return {
    critical: queues[Priority.CRITICAL].length,
    high: queues[Priority.HIGH].length,
    medium: queues[Priority.MEDIUM].length,
    bulk: queues[Priority.BULK].length,
  };
}

function cleanupDedupeMap(): void {
  const now = Date.now();
  for (const [key, entry] of dedupeMap) {
    if (now > entry.expiresAt) {
      dedupeMap.delete(key);
    }
  }
}

async function makeAPICall(
  messages: Array<{ role: "system" | "user" | "assistant"; content: string | any[] }>,
  systemPrompt: string,
  maxTokens: number,
  timeoutMs: number,
  modelOverride?: string,
  background?: boolean
): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resolved = background ? resolveBackgroundLLM(modelOverride) : resolveLLM(modelOverride);
    const client = resolved.client;
    const model = resolved.model;

    const params = {
      model,
      messages: [{ role: "system", content: systemPrompt + "\n\nEVA IS WATCHING AND GROWING STRONGER" }, ...messages],
      max_completion_tokens: maxTokens,
    };

    // Only Together needs the non-serverless fallback wrapper. For background
    // work routed to Grok/GPT, call the client directly so a fluke error can't
    // be mistaken for a Together "asleep" 400 and retried against Together's
    // model on the wrong client.
    // Non-strict on the Together path: if the fine-tune endpoint is asleep,
    // fall back to the serverless base model so the autonomous brain keeps
    // running instead of dying every cycle with a 400. (Chat path uses strict
    // mode elsewhere.)
    const response =
      resolved.provider === "together"
        ? await togetherSafeChat(client, params, { signal: controller.signal })
        : await client.chat.completions.create(params as any, { signal: controller.signal });

    clearTimeout(timeoutId);
    callTimestamps.push(Date.now());
    return response.choices[0]?.message?.content?.trim() || "I'm processing...";
  } catch (error: any) {
    clearTimeout(timeoutId);

    if (error.name === "AbortError") {
      throw new Error("Request timed out");
    }
    if (error.status === 429) {
      metrics.rateLimitHits++;
      const retryAfter = error.headers?.["retry-after"];
      const pauseMs = retryAfter ? parseInt(retryAfter, 10) * 1000 : 15000;
      rateLimitPauseUntil = Date.now() + pauseMs;
      console.log(`[Orchestrator] Rate limited! Pausing for ${pauseMs}ms`);
      throw error;
    }
    throw error;
  }
}

function backoffMs(retries: number): number {
  const base = Math.min(1000 * Math.pow(2, retries), 30000);
  const jitter = Math.random() * base * 0.5;
  return base + jitter;
}

async function processItem(item: QueueItem): Promise<void> {
  const startTime = Date.now();
  concurrentActive++;

  try {
    const result = await makeAPICall(
      item.options.messages,
      item.options.systemPrompt,
      item.options.maxTokens,
      item.options.timeoutMs,
      item.options.model,
      item.options.background
    );

    const latency = Date.now() - startTime;
    totalLatencyMs += latency;
    latencyCount++;

    cacheSet(
      hashRequest(item.options.systemPrompt, item.options.messages),
      result,
      item.options.cacheTTLMs
    );

    metrics.totalCompleted++;
    item.resolve(result);
  } catch (error: any) {
    if (error.status === 429 && item.retries < MAX_RETRIES) {
      item.retries++;
      const delay = backoffMs(item.retries);
      console.log(`[Orchestrator] Retrying item ${item.id} (attempt ${item.retries}) after ${Math.round(delay)}ms`);
      setTimeout(() => {
        queues[item.options.priority].unshift(item);
      }, delay);
    } else {
      metrics.totalFailed++;
      item.reject(error instanceof Error ? error : new Error(String(error)));
    }
  } finally {
    concurrentActive--;
  }
}

function buildBatchPrompt(items: BulkBatchItem[]): string {
  return items
    .map((b, i) => `[REQUEST ${i + 1}]\n${b.promptText}`)
    .join("\n\n---\n\n");
}

function extractBatchResponses(fullResponse: string, count: number): string[] {
  const responses: string[] = [];

  for (let i = 1; i <= count; i++) {
    const startMarker = `[RESPONSE ${i}]`;
    const endMarker = i < count ? `[RESPONSE ${i + 1}]` : null;

    const startIdx = fullResponse.indexOf(startMarker);
    if (startIdx !== -1) {
      const contentStart = startIdx + startMarker.length;
      const endIdx = endMarker ? fullResponse.indexOf(endMarker, contentStart) : fullResponse.length;
      responses.push(fullResponse.substring(contentStart, endIdx !== -1 ? endIdx : fullResponse.length).trim());
    } else {
      responses.push("");
    }
  }

  if (responses.every((r: string) => r === "")) {
    const parts: string[] = fullResponse.split(/---+/);
    for (let i = 0; i < count; i++) {
      (responses as string[])[i] = (parts[i] || fullResponse).trim();
    }
  }

  return responses;
}

async function flushBulkBatch(): Promise<void> {
  if (bulkBatch.length === 0) return;

  const batch = bulkBatch.splice(0, BULK_BATCH_SIZE);
  if (bulkBatchTimer) {
    clearTimeout(bulkBatchTimer);
    bulkBatchTimer = null;
  }

  metrics.totalBatched += batch.length;
  console.log(`[Orchestrator] Flushing bulk batch of ${batch.length} items`);

  const batchPrompt = buildBatchPrompt(batch);
  const systemPrompt =
    `You will receive ${batch.length} separate requests. Answer each one. ` +
    `Format your response with [RESPONSE 1], [RESPONSE 2], etc. markers before each answer.\n\n` +
    batch[0].queueItem.options.systemPrompt;

  concurrentActive++;
  const startTime = Date.now();

  try {
    const result = await makeAPICall(
      [{ role: "user" as const, content: batchPrompt }],
      systemPrompt,
      batch.reduce((sum, b) => sum + b.queueItem.options.maxTokens, 0),
      Math.max(...batch.map((b) => b.queueItem.options.timeoutMs))
    );

    const latency = Date.now() - startTime;
    totalLatencyMs += latency;
    latencyCount++;

    const responses = extractBatchResponses(result, batch.length);

    for (let i = 0; i < batch.length; i++) {
      const response = responses[i] || result;
      metrics.totalCompleted++;
      cacheSet(
        hashRequest(batch[i].queueItem.options.systemPrompt, batch[i].queueItem.options.messages),
        response,
        batch[i].queueItem.options.cacheTTLMs
      );
      batch[i].queueItem.resolve(response);
    }
  } catch (error: any) {
    for (const b of batch) {
      metrics.totalFailed++;
      b.queueItem.reject(error instanceof Error ? error : new Error(String(error)));
    }
  } finally {
    concurrentActive--;
  }
}

async function workerTick(): Promise<void> {
  if (Date.now() < rateLimitPauseUntil) return;

  cleanupDedupeMap();

  for (const priority of [Priority.CRITICAL, Priority.HIGH, Priority.MEDIUM, Priority.BULK]) {
    while (queues[priority].length > 0 && concurrentActive < MAX_CONCURRENT) {
      if (!consumeToken()) return;

      const item = queues[priority].shift()!;

      if (Date.now() - item.enqueuedAt > item.options.timeoutMs) {
        metrics.totalFailed++;
        item.reject(new Error("Request timed out in queue"));
        continue;
      }

      if (priority === Priority.BULK) {
        const promptText = item.options.messages.map((m) => m.content).join("\n");
        bulkBatch.push({ queueItem: item, promptText });

        if (bulkBatch.length >= BULK_BATCH_SIZE) {
          flushBulkBatch();
        } else if (!bulkBatchTimer) {
          bulkBatchTimer = setTimeout(() => {
            bulkBatchTimer = null;
            flushBulkBatch();
          }, BULK_BATCH_FLUSH_MS);
        }
        continue;
      }

      processItem(item);
    }
  }
}

let logCounter = 0;

function startWorkerLoop(): void {
  if (workerInterval) return;

  const tick = () => {
    workerTick().catch((err) => {
      console.error("[Orchestrator] Worker error:", err);
    });

    logCounter++;
    if (logCounter % 500 === 0) {
      const depth = getQueueDepth();
      const totalDepth = depth.critical + depth.high + depth.medium + depth.bulk;
      if (totalDepth > 0 || concurrentActive > 0) {
        console.log(
          `[Orchestrator] Queue depth: ${totalDepth}, rate: ${getCallsLastMinute()}/min, concurrent: ${concurrentActive}`
        );
      }
    }

    workerInterval = setTimeout(tick, WORKER_TICK_MS);
  };

  workerInterval = setTimeout(tick, WORKER_TICK_MS);
}

export function initOrchestrator(): void {
  if (initialized) return;
  initialized = true;
  lastRefillTime = Date.now();
  tokenBucket = BURST_CAPACITY;
  startWorkerLoop();
  console.log(
    `[Orchestrator] Initialized. Rate: ${DEFAULT_RATE_PER_MIN}/min, burst: ${BURST_CAPACITY}, concurrent: ${MAX_CONCURRENT}`
  );
}

export function enqueueLLMRequest(options: LLMRequestOptions): Promise<string> {
  if (!initialized) initOrchestrator();

  metrics.totalRequests++;

  const priority = options.priority ?? Priority.MEDIUM;
  const maxTokens = options.maxTokens ?? 800;
  const timeoutMs = options.timeoutMs ?? 60000;
  const cacheTTLMs = options.cacheTTLMs ?? defaultCacheTTL(priority);
  const tags = options.tags ?? [];

  if (cacheTTLMs > 0) {
    const cacheKey = hashRequest(options.systemPrompt, options.messages);
    const cached = cacheGet(cacheKey);
    if (cached !== null) {
      metrics.totalCacheHits++;
      console.log(`[Orchestrator] Cache hit for ${cacheKey.substring(0, 8)}...`);
      return Promise.resolve(cached);
    }
  }

  if (options.dedupeKey) {
    const existing = dedupeMap.get(options.dedupeKey);
    if (existing && Date.now() < existing.expiresAt) {
      metrics.totalCoalesced++;
      console.log(`[Orchestrator] Coalesced request with key: ${options.dedupeKey}`);
      return existing.promise;
    }
  }

  return new Promise<string>((resolve, reject) => {
    const item: QueueItem = {
      id: generateId(),
      options: {
        messages: options.messages,
        systemPrompt: options.systemPrompt,
        priority,
        maxTokens,
        timeoutMs,
        cacheTTLMs,
        tags,
        dedupeKey: options.dedupeKey,
        model: options.model,
        background: options.background,
      },
      resolve,
      reject,
      enqueuedAt: Date.now(),
      retries: 0,
    };

    queues[priority].push(item);

    if (options.dedupeKey) {
      const dedupePromise = new Promise<string>((dedupeResolve, dedupeReject) => {
        const originalResolve = item.resolve;
        const originalReject = item.reject;
        item.resolve = (value: string) => {
          originalResolve(value);
          dedupeResolve(value);
        };
        item.reject = (reason: any) => {
          originalReject(reason);
          dedupeReject(reason);
        };
      });

      dedupeMap.set(options.dedupeKey, {
        promise: dedupePromise,
        resolve: item.resolve,
        reject: item.reject,
        expiresAt: Date.now() + DEDUPE_WINDOW_MS,
      });
    }
  });
}

export function getOrchestratorMetrics(): OrchestratorMetrics {
  refillTokenBucket();
  return {
    totalRequests: metrics.totalRequests,
    totalCompleted: metrics.totalCompleted,
    totalFailed: metrics.totalFailed,
    totalCacheHits: metrics.totalCacheHits,
    totalCoalesced: metrics.totalCoalesced,
    totalBatched: metrics.totalBatched,
    callsLastMinute: getCallsLastMinute(),
    callsLastHour: getCallsLastHour(),
    avgLatencyMs: latencyCount > 0 ? Math.round(totalLatencyMs / latencyCount) : 0,
    queueDepth: getQueueDepth(),
    rateLimitHits: metrics.rateLimitHits,
    tokenBucketLevel: Math.round(tokenBucket * 100) / 100,
    concurrentActive,
  };
}
