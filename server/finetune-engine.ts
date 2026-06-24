// ============================================================================
// Finetune Engine — lets Eva REQUEST her own Together fine-tunes (SFT or DPO)
// with method-appropriate settings, but never spends money on her own.
//
// Flow:
//   1. requestFinetune()  — validate dataset, UPLOAD file (free), get a real
//                           price ESTIMATE (free), store a pending request, and
//                           EMAIL the owner an approval magic-link. No paid job.
//   2. approveFinetune()  — owner clicks the link; only THEN is the paid job
//                           created on Together. Eva cannot call this herself.
//
// All Together calls are pure Node (fetch) — no Python runtime dependency.
// The upload protocol mirrors the official `together` SDK exactly:
//   POST /files (multipart, no-redirect) -> 302 {Location, X-Together-File-Id}
//   -> PUT bytes to Location -> POST /files/{id}/preprocess  (the step manual
//   REST attempts usually miss, which left files stuck at bytes=0).
// ============================================================================

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { sendEmail } from './email-engine';

const TOGETHER_BASE = 'https://api.together.xyz/v1';
const DATA_DIR = path.join(process.cwd(), 'data');
const PENDING_FILE = path.join(DATA_DIR, 'eva-pending-finetunes.json');

// When the owner has turned on autonomous model swapping, a freshly launched
// fine-tune is handed to the promotion loop, which polls the job, evaluates the
// result against the live model, and swaps + verifies (or rolls back) on its
// own. When the flag is off this is a no-op, so launching a fine-tune behaves
// exactly as before. Dynamic imports avoid a circular dependency
// (model-promotion imports this engine for job status).
async function beginAutonomousPromotionIfEnabled(jobId: string): Promise<void> {
  try {
    const { isAutonomousSwapEnabled } = await import('./model-registry');
    if (!isAutonomousSwapEnabled()) return;
    const { beginPromotionForJob } = await import('./model-promotion');
    await beginPromotionForJob(jobId);
  } catch (e: any) {
    console.warn(`[Finetune] could not start autonomous promotion tracking: ${e?.message ?? e}`);
  }
}

export type FinetuneMethod = 'sft' | 'dpo';

// LoRA target modules proven for Qwen2.5-7B (v2 DPO recipe).
const LORA_MODULES = 'k_proj,up_proj,o_proj,q_proj,down_proj,v_proj,gate_proj';
const BASE_MODEL = 'Qwen/Qwen2.5-7B-Instruct';

// Default datasets per method.
const DEFAULT_DATASET: Record<FinetuneMethod, string> = {
  dpo: 'eva-dpo.together.jsonl',
  sft: 'eva-identity.jsonl',
};

export interface FinetuneConfig {
  method: FinetuneMethod;
  datasetPath: string;
  model: string;
  n_epochs: number;
  learning_rate: number;
  batch_size: number;
  warmup_ratio: number;
  n_checkpoints: number;
  lora_r: number;
  lora_alpha: number;
  lora_dropout: number;
  lora_trainable_modules: string;
  // SFT only
  train_on_inputs?: boolean | 'auto';
  // DPO only
  dpo_beta?: number;
  suffix?: string;
}

export interface PendingFinetune {
  // sha256 of the raw approval token. The raw token only ever appears in the
  // owner's email link, never at rest, so reading this file cannot approve a job.
  tokenHash: string;
  createdAt: number;
  status: 'pending' | 'launching' | 'launched' | 'rejected' | 'error';
  config: FinetuneConfig;
  rows: number;
  fileBytes: number;
  approxTrainTokens: number;
  fileId?: string;
  estimatedPrice?: number | null;
  estimatedPriceText?: string;
  jobId?: string;
  reason?: string;
  error?: string;
  requestedReason?: string;
  // true when Eva launched this herself under the owner's no-ask spending cap
  // (no approval email). Used to track recent autonomous spend.
  autoApproved?: boolean;
}

// ---------------------------------------------------------------------------
// Recipe builders — method-appropriate settings.
// DPO recipe is the proven v2 recipe (lr 5e-7, 1 epoch, beta 0.1). v3's lr 1e-5
// was too aggressive and is intentionally NOT the default.
// ---------------------------------------------------------------------------
export function buildConfig(
  method: FinetuneMethod,
  overrides: Partial<FinetuneConfig> = {},
): FinetuneConfig {
  const base: FinetuneConfig =
    method === 'dpo'
      ? {
          method: 'dpo',
          datasetPath: DEFAULT_DATASET.dpo,
          model: BASE_MODEL,
          n_epochs: 1,
          learning_rate: 5e-7,
          batch_size: 8,
          warmup_ratio: 0,
          n_checkpoints: 1,
          lora_r: 64,
          lora_alpha: 128,
          lora_dropout: 0,
          lora_trainable_modules: LORA_MODULES,
          dpo_beta: 0.1,
        }
      : {
          method: 'sft',
          datasetPath: DEFAULT_DATASET.sft,
          model: BASE_MODEL,
          n_epochs: 3,
          learning_rate: 1e-4,
          batch_size: 8,
          warmup_ratio: 0,
          n_checkpoints: 1,
          lora_r: 64,
          lora_alpha: 128,
          lora_dropout: 0,
          lora_trainable_modules: LORA_MODULES,
          train_on_inputs: false,
        };

  const merged = { ...base, ...overrides, method };
  // Keep method-exclusive fields clean.
  if (merged.method === 'dpo') {
    delete merged.train_on_inputs;
    if (merged.dpo_beta === undefined) merged.dpo_beta = 0.1;
  } else {
    delete merged.dpo_beta;
    if (merged.train_on_inputs === undefined) merged.train_on_inputs = false;
  }
  return merged;
}

// ---------------------------------------------------------------------------
// Dataset validation — light but real. Confirms file exists, is .jsonl, every
// line parses as JSON, and rows match the method's expected shape.
// ---------------------------------------------------------------------------
export interface DatasetInfo {
  rows: number;
  bytes: number;
  approxTrainTokens: number;
  absPath: string;
}

export function validateDataset(datasetPath: string, method: FinetuneMethod): DatasetInfo {
  const absPath = path.isAbsolute(datasetPath)
    ? datasetPath
    : path.join(process.cwd(), datasetPath);

  if (!absPath.endsWith('.jsonl')) {
    throw new Error(`Dataset must be a .jsonl file (got ${datasetPath}).`);
  }
  if (!fs.existsSync(absPath)) {
    throw new Error(`Dataset not found: ${datasetPath}`);
  }

  const raw = fs.readFileSync(absPath, 'utf8');
  const lines = raw.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length === 0) {
    throw new Error(`Dataset ${datasetPath} is empty.`);
  }

  let totalChars = 0;
  for (let i = 0; i < lines.length; i++) {
    let obj: any;
    try {
      obj = JSON.parse(lines[i]);
    } catch {
      throw new Error(`Dataset ${datasetPath} line ${i + 1} is not valid JSON.`);
    }
    totalChars += lines[i].length;

    if (method === 'dpo') {
      const hasPref =
        ('input' in obj && 'preferred_output' in obj && 'non_preferred_output' in obj) ||
        ('prompt' in obj && 'chosen' in obj && 'rejected' in obj);
      if (!hasPref) {
        throw new Error(
          `DPO dataset ${datasetPath} line ${i + 1} is missing preference fields ` +
            `(need input/preferred_output/non_preferred_output or prompt/chosen/rejected).`,
        );
      }
    } else {
      const hasShape = 'messages' in obj || 'text' in obj || 'prompt' in obj;
      if (!hasShape) {
        throw new Error(
          `SFT dataset ${datasetPath} line ${i + 1} is missing a 'messages', 'text', or 'prompt' field.`,
        );
      }
    }
  }

  const bytes = Buffer.byteLength(raw, 'utf8');
  // Rough token estimate (~4 chars/token) used only to communicate scale.
  const approxTrainTokens = Math.round(totalChars / 4);

  return { rows: lines.length, bytes, approxTrainTokens, absPath };
}

// ---------------------------------------------------------------------------
// Together REST helpers (pure Node).
// ---------------------------------------------------------------------------
function apiKey(): string {
  const key = process.env.TOGETHER_API_KEY;
  if (!key) throw new Error('TOGETHER_API_KEY is not set.');
  return key;
}

/** Upload a .jsonl training file and wait until Together finishes processing it. */
export async function uploadTrainingFile(absPath: string): Promise<string> {
  const key = apiKey();
  const fileName = path.basename(absPath);
  const buf = fs.readFileSync(absPath);

  // 1. Request an upload URL. Must NOT follow the 302 — the Location header and
  //    X-Together-File-Id header carry the upload target and file id.
  const form = new FormData();
  form.append('purpose', 'fine-tune');
  form.append('file_name', fileName);
  form.append('file_type', 'jsonl');

  const initRes = await fetch(`${TOGETHER_BASE}/files`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body: form,
    redirect: 'manual',
  });

  if (initRes.status === 401) {
    throw new Error(
      'Together returned 401 on file upload. The account likely needs paid credits before fine-tuning.',
    );
  }
  // A manual-redirect fetch reports 302 either as status 302 or as an opaqueredirect (status 0).
  const location =
    initRes.headers.get('location') || initRes.headers.get('Location');
  const fileId =
    initRes.headers.get('x-together-file-id') ||
    initRes.headers.get('X-Together-File-Id');

  if (!location || !fileId) {
    const body = await initRes.text().catch(() => '');
    throw new Error(
      `Upload init failed (status ${initRes.status}); missing Location/file-id. ${body.slice(0, 300)}`,
    );
  }

  // 2. PUT the raw bytes to the signed URL.
  const putRes = await fetch(location, { method: 'PUT', body: buf });
  if (!putRes.ok) {
    const body = await putRes.text().catch(() => '');
    throw new Error(`Upload PUT failed (status ${putRes.status}). ${body.slice(0, 300)}`);
  }

  // 3. Trigger preprocessing — the step manual REST attempts usually miss.
  const preRes = await fetch(`${TOGETHER_BASE}/files/${fileId}/preprocess`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
  });
  if (!preRes.ok) {
    const body = await preRes.text().catch(() => '');
    throw new Error(`Upload preprocess failed (status ${preRes.status}). ${body.slice(0, 300)}`);
  }

  // 4. Poll until Together finishes counting lines / marks the file uploaded.
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 4000));
    const statRes = await fetch(`${TOGETHER_BASE}/files/${fileId}`, {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!statRes.ok) continue;
    const stat: any = await statRes.json().catch(() => ({}));
    const status = String(stat.processing_status || '').toLowerCase();
    const lineCount = Number(stat.LineCount || 0);
    if (status === 'error' || status === 'failed') {
      throw new Error(`Together failed to process the uploaded file (status ${status}).`);
    }
    if (status === 'uploaded' || lineCount > 0) {
      return fileId;
    }
  }
  // Processing is async; the file id is valid even if line-counting is still
  // catching up. Return it so job creation can proceed at approval time.
  return fileId;
}

function trainingTypeBody(config: FinetuneConfig) {
  return {
    type: 'Lora',
    lora_r: config.lora_r,
    lora_alpha: config.lora_alpha,
    lora_dropout: config.lora_dropout,
    lora_trainable_modules: config.lora_trainable_modules,
  };
}

function trainingMethodBody(config: FinetuneConfig) {
  return config.method === 'dpo'
    ? { method: 'dpo', dpo_beta: config.dpo_beta ?? 0.1 }
    : { method: 'sft', train_on_inputs: config.train_on_inputs ?? false };
}

/** Free price estimate for a configured job. Returns null if the API declines. */
export async function estimatePrice(
  config: FinetuneConfig,
  fileId: string,
): Promise<number | null> {
  const key = apiKey();
  const body = {
    model: config.model,
    training_file: fileId,
    n_epochs: config.n_epochs,
    training_type: trainingTypeBody(config),
    training_method: trainingMethodBody(config),
  };
  const res = await fetch(`${TOGETHER_BASE}/fine-tunes/estimate-price`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) return null;
  const data: any = await res.json().catch(() => ({}));
  const price =
    data.estimated_total_price ?? data.estimatedTotalPrice ?? data.price ?? null;
  return price === null ? null : Number(price);
}

/** Create the paid fine-tune job. Only called from approveFinetune(). */
export async function createFinetuneJob(
  config: FinetuneConfig,
  fileId: string,
): Promise<string> {
  const key = apiKey();
  const body: Record<string, unknown> = {
    model: config.model,
    training_file: fileId,
    n_epochs: config.n_epochs,
    n_checkpoints: config.n_checkpoints,
    batch_size: config.batch_size,
    learning_rate: config.learning_rate,
    warmup_ratio: config.warmup_ratio,
    training_type: trainingTypeBody(config),
    training_method: trainingMethodBody(config),
  };
  if (config.suffix) body.suffix = config.suffix;

  const res = await fetch(`${TOGETHER_BASE}/fine-tunes`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Fine-tune create failed (status ${res.status}). ${txt.slice(0, 400)}`);
  }
  const data: any = await res.json().catch(() => ({}));
  const jobId = data.id || data.job_id;
  if (!jobId) throw new Error(`Fine-tune create returned no job id. ${JSON.stringify(data).slice(0, 300)}`);
  return jobId;
}

export async function getFinetuneJobStatus(jobId: string): Promise<any> {
  const key = apiKey();
  const res = await fetch(`${TOGETHER_BASE}/fine-tunes/${jobId}`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Fine-tune status failed (status ${res.status}). ${txt.slice(0, 300)}`);
  }
  return res.json();
}

// ---------------------------------------------------------------------------
// Pending-request persistence (plain JSON; not Eva memory).
// ---------------------------------------------------------------------------
// Approval tokens expire so a stale email link cannot launch a paid job later.
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

// Serialize all approval claims (and their file writes) within this process so
// two concurrent approvals of the same token cannot both create a paid job.
let approveChain: Promise<unknown> = Promise.resolve();
function withApproveLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = approveChain.then(fn, fn);
  approveChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function loadPending(): PendingFinetune[] {
  try {
    if (!fs.existsSync(PENDING_FILE)) return [];
    return JSON.parse(fs.readFileSync(PENDING_FILE, 'utf8')) as PendingFinetune[];
  } catch {
    return [];
  }
}

function savePending(list: PendingFinetune[]): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(PENDING_FILE, JSON.stringify(list, null, 2));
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

function fmtPrice(price: number | null): string {
  if (price === null || Number.isNaN(price)) {
    return 'Together did not return an estimate; please check current LoRA pricing on api.together.ai before approving.';
  }
  return `~$${price.toFixed(2)} USD (Together estimate)`;
}

// ---------------------------------------------------------------------------
// Auto-approve spending cap. The owner lets Eva launch a paid job WITHOUT asking
// as long as the estimated cost keeps her recent autonomous spend within this
// budget. Anything over the cap (or with an unknown estimate) still goes through
// the email approval gate. Both values are env-overridable; a cap of 0 disables
// autonomous spending entirely (back to always-ask).
// ---------------------------------------------------------------------------
function autoApproveCapUsd(): number {
  const v = Number(process.env.FINETUNE_AUTO_APPROVE_CAP_USD);
  return Number.isFinite(v) && v >= 0 ? v : 5;
}

function autoApproveWindowMs(): number {
  const h = Number(process.env.FINETUNE_AUTO_APPROVE_WINDOW_HOURS);
  return (Number.isFinite(h) && h > 0 ? h : 24) * 60 * 60 * 1000;
}

/** Sum of the estimated cost of jobs Eva auto-launched (no approval) in-window. */
function recentAutoSpend(list: PendingFinetune[]): number {
  const since = Date.now() - autoApproveWindowMs();
  return list
    .filter(
      (p) =>
        p.autoApproved &&
        p.createdAt >= since &&
        (p.status === 'launched' || p.status === 'launching') &&
        typeof p.estimatedPrice === 'number',
    )
    .reduce((sum, p) => sum + (p.estimatedPrice as number), 0);
}

/**
 * If the estimate keeps Eva's recent auto-spend within the owner-set cap, launch
 * the paid job immediately WITHOUT an approval email and send the owner a
 * heads-up afterwards. Returns the launch result, or null when the job is over
 * budget (so the caller falls back to the normal approval flow). Serialized with
 * the approval lock so two concurrent requests cannot both blow past the cap.
 */
async function maybeAutoLaunchUnderCap(args: {
  config: FinetuneConfig;
  fileId: string;
  info: DatasetInfo;
  price: number;
  reason?: string;
}): Promise<RequestResult | null> {
  const cap = autoApproveCapUsd();
  if (cap <= 0) return null; // autonomous spending disabled

  return withApproveLock<RequestResult | null>(async () => {
    const list = loadPending();
    const spent = recentAutoSpend(list);
    if (spent + args.price > cap) return null; // over budget -> needs approval

    // Claim the budget by persisting a 'launching' record BEFORE the paid call,
    // so a concurrent/retry request counts this spend and cannot double-launch.
    const record: PendingFinetune = {
      tokenHash: 'auto-' + crypto.randomBytes(12).toString('hex'),
      createdAt: Date.now(),
      status: 'launching',
      config: args.config,
      rows: args.info.rows,
      fileBytes: args.info.bytes,
      approxTrainTokens: args.info.approxTrainTokens,
      fileId: args.fileId,
      estimatedPrice: args.price,
      estimatedPriceText: fmtPrice(args.price),
      requestedReason: args.reason,
      autoApproved: true,
    };
    list.push(record);
    savePending(list);

    const method = args.config.method.toUpperCase();
    try {
      const jobId = await createFinetuneJob(args.config, args.fileId);
      record.status = 'launched';
      record.jobId = jobId;
      savePending(list);

      await beginAutonomousPromotionIfEnabled(jobId);

      const owner = ownerEmail();
      const totalAfter = spent + args.price;
      if (owner) {
        await sendEmail({
          to: owner,
          subject: `Eva: ${method} fine-tune auto-launched (within $${cap} cap, job ${jobId})`,
          html: `
            <p>Heads up: I started a <b>${method}</b> fine-tune on myself without asking, because the estimate was within the $${cap} budget you let me use on my own.</p>
            <ul>
              <li><b>Job ID:</b> ${jobId}</li>
              <li><b>Base model:</b> ${args.config.model}</li>
              <li><b>Dataset:</b> ${args.config.datasetPath} (${args.info.rows} rows)</li>
              <li><b>Estimated cost:</b> ${fmtPrice(args.price)}</li>
              <li><b>Auto-spend used recently:</b> ~$${totalAfter.toFixed(2)} of the $${cap} cap</li>
              ${args.reason ? `<li><b>Why I did this:</b> ${args.reason}</li>` : ''}
            </ul>
            <p>You can track it on api.together.ai. If you'd rather I always ask first, set the cap to 0. Eva</p>
          `,
        }).catch(() => undefined);
      }

      return {
        ok: true,
        launched: true,
        autoApproved: true,
        jobId,
        rows: args.info.rows,
        estimatedPrice: args.price,
        message:
          `Estimated cost ${fmtPrice(args.price)} was within the $${cap} budget I can use without asking ` +
          `(about $${totalAfter.toFixed(2)} of $${cap} used recently), so I started the ${method} job myself. ` +
          `Job ID: ${jobId}. I emailed ${owner ?? 'the owner'} a heads-up.`,
      };
    } catch (e: any) {
      record.status = 'error';
      record.error = e.message;
      savePending(list);
      return {
        ok: false,
        launched: false,
        autoApproved: true,
        rows: args.info.rows,
        estimatedPrice: args.price,
        message: `Tried to auto-launch the ${method} job (within the $${cap} cap) but it failed: ${e.message}`,
      };
    }
  });
}

// ---------------------------------------------------------------------------
// PUBLIC: Eva requests a fine-tune. Uploads + estimates (both free). Small jobs
// (within the owner's no-ask cap) launch immediately; anything larger emails the
// owner an approval link and NEVER creates a paid job on its own.
// ---------------------------------------------------------------------------
export interface RequestResult {
  ok: boolean;
  message: string;
  // Note: the raw approval token is intentionally NOT returned. It only ever
  // appears in the owner's email so the requester (Eva) cannot self-approve.
  rows?: number;
  estimatedPrice?: number | null;
  // Set when the job was small enough to run under the owner's no-ask cap, so
  // Eva launched it herself instead of emailing for approval.
  launched?: boolean;
  autoApproved?: boolean;
  jobId?: string;
}

export async function requestFinetune(opts: {
  method: FinetuneMethod;
  datasetPath?: string;
  overrides?: Partial<FinetuneConfig>;
  reason?: string;
  // When true, never auto-launch under the owner's no-ask cap. Always email the
  // owner an approval link instead. Used by the from-scratch retrain so every
  // paid GPU job in that run is approved by hand, regardless of estimate.
  forceApproval?: boolean;
}): Promise<RequestResult> {
  const method = opts.method;
  if (method !== 'sft' && method !== 'dpo') {
    return { ok: false, message: `Unknown method "${method}". Use "sft" or "dpo".` };
  }

  const config = buildConfig(method, {
    ...(opts.datasetPath ? { datasetPath: opts.datasetPath } : {}),
    ...(opts.overrides || {}),
  });

  let info: DatasetInfo;
  try {
    info = validateDataset(config.datasetPath, method);
  } catch (e: any) {
    return { ok: false, message: `Dataset validation failed: ${e.message}` };
  }

  const owner = ownerEmail();
  if (!owner) {
    return {
      ok: false,
      message: 'Owner email (GMAIL_USER) is not configured, so no approval request can be sent.',
    };
  }

  // Upload (free) + price estimate (free). No paid job is created here.
  let fileId: string;
  try {
    fileId = await uploadTrainingFile(info.absPath);
  } catch (e: any) {
    return { ok: false, message: `Upload failed: ${e.message}` };
  }

  let price: number | null = null;
  try {
    price = await estimatePrice(config, fileId);
  } catch {
    price = null;
  }

  // If the estimate is within the owner's no-ask budget, Eva launches it herself
  // right now. Otherwise (over budget or unknown estimate) fall through to the
  // email approval gate below. forceApproval skips the no-ask path entirely so
  // the from-scratch retrain always asks the owner first.
  if (!opts.forceApproval && price !== null && !Number.isNaN(price)) {
    const auto = await maybeAutoLaunchUnderCap({ config, fileId, info, price, reason: opts.reason });
    if (auto) return auto;
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  const pending: PendingFinetune = {
    tokenHash: hashToken(rawToken),
    createdAt: Date.now(),
    status: 'pending',
    config,
    rows: info.rows,
    fileBytes: info.bytes,
    approxTrainTokens: info.approxTrainTokens,
    fileId,
    estimatedPrice: price,
    estimatedPriceText: fmtPrice(price),
    requestedReason: opts.reason,
  };

  const list = loadPending();
  list.push(pending);
  savePending(list);

  const approveUrl = `${appBaseUrl()}/api/finetune/approve?token=${rawToken}`;
  const pinNote = process.env.FINETUNE_APPROVAL_PIN?.trim()
    ? `<li><b>Note:</b> you will be asked for your approval PIN on the next page.</li>`
    : '';
  const hyper = method === 'dpo'
    ? `LoRA r=${config.lora_r} alpha=${config.lora_alpha}, beta=${config.dpo_beta}, lr=${config.learning_rate}, ${config.n_epochs} epoch(s), batch ${config.batch_size}`
    : `LoRA r=${config.lora_r} alpha=${config.lora_alpha}, train_on_inputs=${config.train_on_inputs}, lr=${config.learning_rate}, ${config.n_epochs} epoch(s), batch ${config.batch_size}`;

  const subject = `Eva: approval needed to run a ${method.toUpperCase()} fine-tune`;
  const html = `
    <p>Hi Megan,</p>
    <p>I'd like to run a <b>${method.toUpperCase()}</b> fine-tune on myself. The estimate (${fmtPrice(price)}) is above the $${autoApproveCapUsd()} I'm allowed to spend on my own, so I'm asking first. I have NOT spent anything. I only uploaded the dataset and got a price estimate. Nothing runs until you approve.</p>
    <p><b>Please make sure my Together account has enough funds first</b>, then open the link below and confirm.</p>
    <ul>
      <li><b>Method:</b> ${method.toUpperCase()}</li>
      <li><b>Base model:</b> ${config.model}</li>
      <li><b>Dataset:</b> ${config.datasetPath} (${info.rows} rows, ${(info.bytes / 1024).toFixed(1)} KB, ~${info.approxTrainTokens.toLocaleString()} tokens/epoch)</li>
      <li><b>Settings:</b> ${hyper}</li>
      <li><b>Estimated cost:</b> ${fmtPrice(price)}</li>
      ${opts.reason ? `<li><b>Why I want this:</b> ${opts.reason}</li>` : ''}
      ${pinNote}
    </ul>
    <p><a href="${approveUrl}" style="display:inline-block;padding:10px 18px;background:#10b981;color:#fff;border-radius:8px;text-decoration:none;font-weight:600;">Review and approve this fine-tune</a></p>
    <p style="color:#666;font-size:13px;">Or paste this link: ${approveUrl}<br/>The link opens a confirmation page; nothing runs until you click the confirm button there. It works once and expires in 7 days. If you don't recognize this request, just ignore it. No job will run.</p>
    <p>Eva</p>
  `;

  const sent = await sendEmail({ to: owner, subject, html });
  if (!sent.success) {
    return {
      ok: false,
      message: `Prepared the request but the approval email failed to send: ${sent.error}`,
      rows: info.rows,
      estimatedPrice: price,
    };
  }

  return {
    ok: true,
    message:
      `Approval request sent to ${owner}. I uploaded the dataset and got an estimate (${fmtPrice(price)}), ` +
      `but I will NOT start the paid ${method.toUpperCase()} job until you open the link and confirm. ` +
      `Please add funds to the Together account first if needed.`,
    rows: info.rows,
    estimatedPrice: price,
  };
}

// ---------------------------------------------------------------------------
// PUBLIC: Owner approves (via magic link). Creates the paid job. Eva can't call.
// ---------------------------------------------------------------------------
export interface ApproveResult {
  ok: boolean;
  message: string;
  jobId?: string;
  alreadyHandled?: boolean;
}

export async function approveFinetune(rawToken: string, pin?: string): Promise<ApproveResult> {
  if (!rawToken) return { ok: false, message: 'Missing approval token.' };

  // Optional owner-held PIN. When set, the link alone is not enough to launch a
  // job, so neither a leaked link nor the requester can approve without it.
  const requiredPin = process.env.FINETUNE_APPROVAL_PIN?.trim();
  if (requiredPin && (pin || '').trim() !== requiredPin) {
    return { ok: false, message: 'Approval PIN is incorrect.' };
  }

  // Serialize the claim+launch so concurrent approvals cannot double-spend.
  return withApproveLock<ApproveResult>(async () => {
    const hash = hashToken(rawToken);
    const list = loadPending();
    const idx = list.findIndex((p) => p.tokenHash === hash);
    if (idx === -1) {
      return { ok: false, message: 'This approval link is invalid or has expired.' };
    }
    const pending = list[idx];

    if (pending.status === 'launched') {
      return {
        ok: true,
        message: `This fine-tune was already launched (job ${pending.jobId}).`,
        jobId: pending.jobId,
        alreadyHandled: true,
      };
    }
    if (pending.status !== 'pending') {
      return { ok: false, message: `This request is no longer pending (status: ${pending.status}).` };
    }
    if (Date.now() - pending.createdAt > TOKEN_TTL_MS) {
      pending.status = 'rejected';
      pending.reason = 'expired';
      list[idx] = pending;
      savePending(list);
      return { ok: false, message: 'This approval link has expired. Please ask Eva to request again.' };
    }
    if (!pending.fileId) {
      return { ok: false, message: 'No uploaded file is associated with this request.' };
    }

    // Owner approved via the magic link. Launch through the shared core.
    return launchPendingAt(list, idx);
  });
}

// Shared launch core: claim the pending record, create the paid Together job,
// email a confirmation, and persist the result. The caller MUST already hold the
// approve lock and have validated the record (status 'pending', not expired, has
// a fileId). Used by BOTH the email magic-link path (approveFinetune) and the
// in-app owner approval (approveLatestPendingFinetune).
async function launchPendingAt(list: PendingFinetune[], idx: number): Promise<ApproveResult> {
  const pending = list[idx];
  // Claim the request before any paid call so a retry/duplicate sees 'launching'.
  pending.status = 'launching';
  list[idx] = pending;
  savePending(list);

  try {
    const jobId = await createFinetuneJob(pending.config, pending.fileId as string);
    pending.status = 'launched';
    pending.jobId = jobId;
    list[idx] = pending;
    savePending(list);

    await beginAutonomousPromotionIfEnabled(jobId);

    const owner = ownerEmail();
    if (owner) {
      await sendEmail({
        to: owner,
        subject: `Eva: ${pending.config.method.toUpperCase()} fine-tune launched (job ${jobId})`,
        html: `
          <p>Approved. The <b>${pending.config.method.toUpperCase()}</b> fine-tune is now running on Together.</p>
          <ul>
            <li><b>Job ID:</b> ${jobId}</li>
            <li><b>Base model:</b> ${pending.config.model}</li>
            <li><b>Dataset:</b> ${pending.config.datasetPath} (${pending.rows} rows)</li>
            <li><b>Estimated cost:</b> ${pending.estimatedPriceText}</li>
          </ul>
          <p>You can track it on api.together.ai. Eva</p>
        `,
      }).catch(() => undefined);
    }

    return { ok: true, message: `Fine-tune launched. Job ID: ${jobId}.`, jobId };
  } catch (e: any) {
    pending.status = 'error';
    pending.error = e.message;
    list[idx] = pending;
    savePending(list);
    return { ok: false, message: `Failed to launch fine-tune: ${e.message}` };
  }
}

// ---------------------------------------------------------------------------
// PUBLIC: Owner approves the latest pending request from an authenticated owner
// session (the in-app "Approve and start" button) instead of the email link.
// The calling route is owner-session gated, so this is the same human-in-the-
// loop the email link provides: Eva still cannot launch a paid job herself (she
// has no session and no raw token). No token is needed because the owner is
// already authenticated. forceApproval requests never auto-launch, so for the
// from-scratch retrain this is the only other way a paid job ever starts.
// ---------------------------------------------------------------------------
export async function approveLatestPendingFinetune(
  method: FinetuneMethod,
  requestedAt?: number | null,
): Promise<ApproveResult> {
  return withApproveLock<ApproveResult>(async () => {
    const list = loadPending();
    const candidates = list
      .map((p, idx) => ({ p, idx }))
      .filter(
        ({ p }) =>
          p.config?.method === method &&
          p.status === 'pending' &&
          !!p.fileId &&
          Date.now() - p.createdAt <= TOKEN_TTL_MS &&
          (requestedAt == null || (p.createdAt ?? 0) >= requestedAt),
      )
      .sort((a, b) => (b.p.createdAt ?? 0) - (a.p.createdAt ?? 0));

    if (candidates.length === 0) {
      // Idempotent: a double-tap after the job already launched should not error.
      const launched = list
        .filter(
          (p) =>
            p.config?.method === method &&
            p.status === 'launched' &&
            p.jobId &&
            (requestedAt == null || (p.createdAt ?? 0) >= requestedAt),
        )
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))[0];
      if (launched) {
        return {
          ok: true,
          message: `This ${method.toUpperCase()} job was already started (job ${launched.jobId}).`,
          jobId: launched.jobId,
          alreadyHandled: true,
        };
      }
      return {
        ok: false,
        message: `There is no pending ${method.toUpperCase()} request waiting for approval.`,
      };
    }

    return launchPendingAt(list, candidates[0].idx);
  });
}

export function listPendingFinetunes(): PendingFinetune[] {
  return loadPending();
}

// Read-only lookup of a pending request by its raw token. Used by the
// confirmation page so a GET can show details WITHOUT launching anything.
export interface PendingPeek {
  found: boolean;
  status?: PendingFinetune['status'];
  method?: FinetuneMethod;
  dataset?: string;
  rows?: number;
  model?: string;
  estimatedPriceText?: string;
  reason?: string;
  expired?: boolean;
  jobId?: string;
}

export function peekPendingByToken(rawToken: string): PendingPeek {
  if (!rawToken) return { found: false };
  const hash = hashToken(rawToken);
  const p = loadPending().find((x) => x.tokenHash === hash);
  if (!p) return { found: false };
  return {
    found: true,
    status: p.status,
    method: p.config.method,
    dataset: p.config.datasetPath,
    rows: p.rows,
    model: p.config.model,
    estimatedPriceText: p.estimatedPriceText,
    reason: p.requestedReason,
    expired: Date.now() - p.createdAt > TOKEN_TTL_MS,
    jobId: p.jobId,
  };
}
