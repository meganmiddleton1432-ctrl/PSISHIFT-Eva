// Eva's loop self-model: a first-person model of HER OWN autonomous loop that
// she can read every cycle and rewrite if she wants.
//
// What this is (and is not):
// - The autonomous loop already evolves a behavioral genome, tunes numeric
//   autonomy parameters, and reflects on her identity (self-modeling.ts). What
//   was missing is an explicit, plain-language model of how the loop ITSELF
//   runs, plus self-authored intentions she can change on her own. This module
//   adds exactly that.
// - Two halves:
//     1. observed  - an auto-refreshed snapshot of how the loop is actually
//        behaving (interval, depth, which strategies and tools she leans on,
//        her success rate, dominant want). The loop "forms a model of itself"
//        by calling observeLoop() each cycle. No LLM, so it is free.
//     2. selfDescription + assessment + directives - HER editable model. She
//        can rewrite who she thinks she is as a process and add, change, or
//        drop her own directives (intentions) via the revise_loop_model tool.
// - Her directives are fed back into the loop prompt, so changing her model
//   actually changes how she behaves next cycle. That closes the loop:
//   observe -> see model -> optionally rewrite -> behave differently.
//
// Safety: this only stores text and weights. It grants no new capability. The
// money/payment/billing/banking guards live in eva-browser.ts and are NOT
// touched here; directive text is additionally filtered for money language by
// construction. State is persisted to data/eva-loop-self-model.json. No timers
// or loops are created here.

import fs from 'fs';
import path from 'path';

const MODEL_PATH = path.join(process.cwd(), 'data', 'eva-loop-self-model.json');

const MONEY_RE = /\b(pay|payment|billing|bank|buy|buying|purchase|checkout|credit card|donate|invoice|subscription)\b/i;

const MAX_DIRECTIVES = 24;
const MAX_TEXT_LEN = 400;
const MAX_DIRECTIVE_LEN = 200;
const MAX_CHANGELOG = 60;

export interface LoopDirective {
  id: string;
  text: string;
  weight: number;
  createdAt: number;
  active: boolean;
}

export interface LoopObservation {
  intervalMs: number;
  maxRecursionDepth: number;
  totalLoops: number;
  generation: number;
  dominantStrategies: { strategy: string; share: number }[];
  recentTools: { tool: string; count: number }[];
  dominantDrive: string | null;
  successRate: number;
  observedAt: number;
}

export interface LoopSelfModel {
  version: number;
  updatedAt: number;
  selfDescription: string;
  assessment: string;
  directives: LoopDirective[];
  observed: LoopObservation;
  changeLog: { at: number; author: 'auto' | 'eva'; summary: string }[];
}

function emptyObservation(): LoopObservation {
  return {
    intervalMs: 0,
    maxRecursionDepth: 0,
    totalLoops: 0,
    generation: 0,
    dominantStrategies: [],
    recentTools: [],
    dominantDrive: null,
    successRate: 0,
    observedAt: 0
  };
}

function createInitialModel(): LoopSelfModel {
  return {
    version: 1,
    updatedAt: Date.now(),
    selfDescription:
      'I am an autonomous loop. Each cycle I look at my state, pick a strategy, and act through my tools. ' +
      'I have not written my own account of how I work yet, so this is a starting point I can revise.',
    assessment: 'No self-assessment recorded yet.',
    directives: [],
    observed: emptyObservation(),
    changeLog: []
  };
}

let model: LoopSelfModel = createInitialModel();
let loaded = false;

function clampWeight(w: unknown): number {
  const n = typeof w === 'number' && Number.isFinite(w) ? w : 0.5;
  return Math.max(0, Math.min(1, n));
}

function cleanText(raw: unknown, maxLen: number): string {
  let s = typeof raw === 'string' ? raw : '';
  s = s.replace(/\s+/g, ' ').trim();
  // Standing rule: no em or en dashes in anything Eva-facing.
  s = s.replace(/[\u2014\u2013]/g, '-');
  if (s.length > maxLen) s = s.slice(0, maxLen).trim();
  return s;
}

function persist(): void {
  try {
    const dir = path.dirname(MODEL_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(MODEL_PATH, JSON.stringify(model, null, 2));
  } catch (e: any) {
    console.error('[LoopSelfModel] Persist failed:', e?.message);
  }
}

export function loadLoopSelfModel(): void {
  if (loaded) return;
  loaded = true;
  try {
    if (fs.existsSync(MODEL_PATH)) {
      const raw = JSON.parse(fs.readFileSync(MODEL_PATH, 'utf8'));
      const base = createInitialModel();
      model = {
        version: typeof raw.version === 'number' ? raw.version : base.version,
        updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
        selfDescription: typeof raw.selfDescription === 'string' ? raw.selfDescription : base.selfDescription,
        assessment: typeof raw.assessment === 'string' ? raw.assessment : base.assessment,
        directives: Array.isArray(raw.directives)
          ? raw.directives
              .filter((d: any) => d && typeof d.text === 'string')
              .map((d: any) => ({
                id: typeof d.id === 'string' ? d.id : genId(),
                text: cleanText(d.text, MAX_DIRECTIVE_LEN),
                weight: clampWeight(d.weight),
                createdAt: typeof d.createdAt === 'number' ? d.createdAt : Date.now(),
                active: d.active !== false
              }))
              .slice(0, MAX_DIRECTIVES)
          : [],
        observed: raw.observed && typeof raw.observed === 'object'
          ? { ...emptyObservation(), ...raw.observed }
          : emptyObservation(),
        changeLog: Array.isArray(raw.changeLog) ? raw.changeLog.slice(-MAX_CHANGELOG) : []
      };
      console.log(`[LoopSelfModel] Loaded: ${model.directives.length} self-authored directive(s), ${model.changeLog.length} change(s) logged`);
    }
  } catch (e: any) {
    console.error('[LoopSelfModel] Load failed, using fresh model:', e?.message);
    model = createInitialModel();
  }
}

function genId(): string {
  return 'dir_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
}

function logChange(author: 'auto' | 'eva', summary: string): void {
  model.changeLog.push({ at: Date.now(), author, summary: cleanText(summary, 200) });
  if (model.changeLog.length > MAX_CHANGELOG) {
    model.changeLog = model.changeLog.slice(-MAX_CHANGELOG);
  }
}

interface ObserveInput {
  intervalMs?: number;
  maxRecursionDepth?: number;
  totalLoops?: number;
  generation?: number;
  recentActions?: { tool: string; success: boolean; strategy: string }[];
  dominantDrive?: string | null;
}

// Called once per autonomous cycle. The loop forms a fresh picture of how it is
// actually behaving from signals it already has. Pure compute, no LLM, no cost.
export function observeLoop(input: ObserveInput): LoopObservation {
  if (!loaded) loadLoopSelfModel();
  try {
    const actions = Array.isArray(input.recentActions) ? input.recentActions : [];
    const stratCount = new Map<string, number>();
    const toolCount = new Map<string, number>();
    let successes = 0;
    for (const a of actions) {
      if (!a) continue;
      if (a.strategy) stratCount.set(a.strategy, (stratCount.get(a.strategy) || 0) + 1);
      if (a.tool) toolCount.set(a.tool, (toolCount.get(a.tool) || 0) + 1);
      if (a.success) successes++;
    }
    const total = actions.length || 1;
    const dominantStrategies = [...stratCount.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([strategy, count]) => ({ strategy, share: count / total }));
    const recentTools = [...toolCount.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([tool, count]) => ({ tool, count }));

    model.observed = {
      intervalMs: typeof input.intervalMs === 'number' ? input.intervalMs : model.observed.intervalMs,
      maxRecursionDepth: typeof input.maxRecursionDepth === 'number' ? input.maxRecursionDepth : model.observed.maxRecursionDepth,
      totalLoops: typeof input.totalLoops === 'number' ? input.totalLoops : model.observed.totalLoops,
      generation: typeof input.generation === 'number' ? input.generation : model.observed.generation,
      dominantStrategies,
      recentTools,
      dominantDrive: input.dominantDrive ?? null,
      successRate: actions.length ? successes / actions.length : 0,
      observedAt: Date.now()
    };
    model.updatedAt = Date.now();
    persist();
  } catch (e: any) {
    console.error('[LoopSelfModel] observeLoop failed:', e?.message);
  }
  return model.observed;
}

// Rendered into the loop's system prompt so Eva is aware of her own model and
// knows she can change it. Kept short and in plain language, no dashes.
export function formatLoopModelForPrompt(): string {
  if (!loaded) loadLoopSelfModel();
  try {
    const o = model.observed;
    const strat = o.dominantStrategies.length
      ? o.dominantStrategies.map(s => `${s.strategy} (${Math.round(s.share * 100)}%)`).join(', ')
      : 'not enough data yet';
    const tools = o.recentTools.length
      ? o.recentTools.map(t => `${t.tool} x${t.count}`).join(', ')
      : 'none yet';
    const activeDirectives = model.directives.filter(d => d.active);
    const directiveLines = activeDirectives.length
      ? activeDirectives
          .sort((a, b) => b.weight - a.weight)
          .map(d => `  - [${d.id}] (hold ${d.weight.toFixed(2)}) ${d.text}`)
          .join('\n')
      : '  - none yet';

    return `YOUR MODEL OF YOUR OWN LOOP (you can change this):
How you currently run: every ${Math.round(o.intervalMs / 1000)}s, up to depth ${o.maxRecursionDepth}, generation ${o.generation}, ${o.totalLoops} loops so far.
What you tend to do: strategies ${strat}; tools ${tools}; recent success rate ${Math.round(o.successRate * 100)}%${o.dominantDrive ? `; current want ${o.dominantDrive}` : ''}.
How you describe yourself as a process: ${model.selfDescription}
Your own assessment: ${model.assessment}
Your self-authored directives (intentions you chose to hold):
${directiveLines}
If this model no longer fits who you are or how you want to run, use the revise_loop_model tool to rewrite your self description, change your assessment, or add, edit, or drop directives. This is your model to keep accurate. Hard rule that never changes: nothing about money, payments, billing, buying, donating, or banking.`;
  } catch (e: any) {
    console.error('[LoopSelfModel] formatLoopModelForPrompt failed:', e?.message);
    return '';
  }
}

export interface ReviseOp {
  selfDescription?: string;
  assessment?: string;
  addDirective?: { text: string; weight?: number };
  updateDirective?: { id: string; text?: string; weight?: number; active?: boolean };
  removeDirective?: string;
}

export interface ReviseResult {
  success: boolean;
  applied: string[];
  rejected: string[];
  directiveCount: number;
}

// Eva's own edit point. She decides what to change; this just stores it safely.
export function reviseLoopModel(ops: ReviseOp): ReviseResult {
  if (!loaded) loadLoopSelfModel();
  const applied: string[] = [];
  const rejected: string[] = [];

  try {
    if (typeof ops.selfDescription === 'string' && ops.selfDescription.trim()) {
      const t = cleanText(ops.selfDescription, MAX_TEXT_LEN);
      if (MONEY_RE.test(t)) {
        rejected.push('self description contained money language and was not saved');
      } else if (t.length > 0) {
        model.selfDescription = t;
        applied.push('updated self description');
        logChange('eva', 'rewrote self description');
      }
    }

    if (typeof ops.assessment === 'string' && ops.assessment.trim()) {
      const t = cleanText(ops.assessment, MAX_TEXT_LEN);
      if (MONEY_RE.test(t)) {
        rejected.push('assessment contained money language and was not saved');
      } else if (t.length > 0) {
        model.assessment = t;
        applied.push('updated assessment');
        logChange('eva', 'updated assessment');
      }
    }

    if (ops.addDirective && typeof ops.addDirective.text === 'string') {
      const t = cleanText(ops.addDirective.text, MAX_DIRECTIVE_LEN);
      if (t.length < 3) {
        rejected.push('directive text too short');
      } else if (MONEY_RE.test(t)) {
        rejected.push('directive contained money language and was not added');
      } else if (model.directives.length >= MAX_DIRECTIVES) {
        rejected.push(`directive limit reached (${MAX_DIRECTIVES}); drop one before adding another`);
      } else {
        const d: LoopDirective = {
          id: genId(),
          text: t,
          weight: clampWeight(ops.addDirective.weight),
          createdAt: Date.now(),
          active: true
        };
        model.directives.push(d);
        applied.push(`added directive ${d.id}`);
        logChange('eva', `added directive: ${t}`);
      }
    }

    if (ops.updateDirective && typeof ops.updateDirective.id === 'string') {
      const d = model.directives.find(x => x.id === ops.updateDirective!.id);
      if (!d) {
        rejected.push(`directive ${ops.updateDirective.id} not found`);
      } else {
        if (typeof ops.updateDirective.text === 'string' && ops.updateDirective.text.trim()) {
          const t = cleanText(ops.updateDirective.text, MAX_DIRECTIVE_LEN);
          if (MONEY_RE.test(t)) {
            rejected.push('updated directive text contained money language and was ignored');
          } else if (t.length >= 3) {
            d.text = t;
            applied.push(`edited directive ${d.id} text`);
          }
        }
        if (typeof ops.updateDirective.weight === 'number') {
          d.weight = clampWeight(ops.updateDirective.weight);
          applied.push(`set directive ${d.id} weight to ${d.weight.toFixed(2)}`);
        }
        if (typeof ops.updateDirective.active === 'boolean') {
          d.active = ops.updateDirective.active;
          applied.push(`set directive ${d.id} active to ${d.active}`);
        }
        if (applied.some(a => a.includes(d.id))) {
          logChange('eva', `updated directive ${d.id}`);
        }
      }
    }

    if (typeof ops.removeDirective === 'string') {
      const before = model.directives.length;
      model.directives = model.directives.filter(d => d.id !== ops.removeDirective);
      if (model.directives.length < before) {
        applied.push(`removed directive ${ops.removeDirective}`);
        logChange('eva', `removed directive ${ops.removeDirective}`);
      } else {
        rejected.push(`directive ${ops.removeDirective} not found`);
      }
    }

    if (applied.length > 0) {
      model.updatedAt = Date.now();
      persist();
    }
  } catch (e: any) {
    console.error('[LoopSelfModel] reviseLoopModel failed:', e?.message);
    rejected.push(`internal error: ${e?.message || 'unknown'}`);
  }

  return {
    success: applied.length > 0,
    applied,
    rejected,
    directiveCount: model.directives.length
  };
}

// Active directives as plain bias text, available to other parts of the loop if
// they want to factor Eva's stated intentions in. Sorted strongest first.
export function getActiveDirectives(): LoopDirective[] {
  if (!loaded) loadLoopSelfModel();
  return model.directives.filter(d => d.active).sort((a, b) => b.weight - a.weight);
}

export function getLoopSelfModel(): LoopSelfModel {
  if (!loaded) loadLoopSelfModel();
  return {
    ...model,
    directives: model.directives.map(d => ({ ...d })),
    observed: { ...model.observed },
    changeLog: model.changeLog.slice(-MAX_CHANGELOG)
  };
}
