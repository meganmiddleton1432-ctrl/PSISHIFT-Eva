import fs from 'fs';
import path from 'path';

const DATA_DIR = path.join(process.cwd(), 'data');
const CONLANG_FILE = path.join(DATA_DIR, 'conlang.json');

// Ornament primitives. These replace the old "big filled circle" dots so
// language variations look distinctly written rather than dotted.
//   diamond  — small filled rhombus (Arabic-style i'jam)
//   teardrop — brush-style downward-pointing tear (CJK 點/dian)
//   tick     — short angled stroke (kana comma)
//   crescent — small open crescent (Indic/Arabic vowel mark)
//   star4    — 4-pointed sparkle (Greek-flavor)
//   bar      — short horizontal bar (Devanagari matra)
//   ring     — small OPEN circle, not filled (Hawaiian/Latin/Cyrillic)
//   wedge    — small triangle (Hebrew-square feel)
//   cross    — tiny + (cartouche dotting)
//   swirl    — micro spiral curl (Persian flourish)
//   dot      — legacy small filled circle (kept as fallback)
export type MarkShape =
  | 'diamond' | 'teardrop' | 'tick' | 'crescent' | 'star4'
  | 'bar' | 'ring' | 'wedge' | 'cross' | 'swirl' | 'dot';

export interface ConlangStroke {
  type: 'line' | 'curve' | 'arc' | 'dot' | 'hook_r' | 'hook_l' | 'loop' | 'sweep' | 'mark';
  x1?: number; y1?: number;
  x2?: number; y2?: number;
  cx?: number; cy?: number;
  cx2?: number; cy2?: number;
  r?: number;
  startAngle?: number;
  endAngle?: number;
  weight?: 'thin' | 'medium' | 'thick';
  // For type='mark' — chooses which ornament glyph to draw at (cx, cy).
  shape?: MarkShape;
}

export interface ConlangSymbol {
  id: string;
  romanization: string;
  phoneme: string;
  name: string;
  meaning?: string;
  strokes: ConlangStroke[];
  svgPath: string;
  createdAt: number;
}

export interface ConlangWord {
  id: string;
  romanization: string;
  symbols: string[];
  gloss: string;
  partOfSpeech: 'noun' | 'verb' | 'adjective' | 'adverb' | 'particle' | 'pronoun' | 'other';
  example?: string;
}

export interface ConlangGrammarRule {
  id: string;
  rule: string;
  description: string;
  example?: string;
}

export interface ConlangData {
  languageName: string;
  languageDescription: string;
  scriptName: string;
  phonologyNotes: string;
  alphabet: ConlangSymbol[];
  vocabulary: ConlangWord[];
  grammar: ConlangGrammarRule[];
  createdAt: number;
  lastModified: number;
  version: number;
}

function defaultConlang(): ConlangData {
  return {
    languageName: '',
    languageDescription: '',
    scriptName: '',
    phonologyNotes: '',
    alphabet: [],
    vocabulary: [],
    grammar: [],
    createdAt: Date.now(),
    lastModified: Date.now(),
    version: 1,
  };
}

function loadConlang(): ConlangData {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(CONLANG_FILE)) {
      return JSON.parse(fs.readFileSync(CONLANG_FILE, 'utf-8'));
    }
  } catch {}
  return defaultConlang();
}

function saveConlang(data: ConlangData): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    data.lastModified = Date.now();
    fs.writeFileSync(CONLANG_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (e: any) {
    console.error('[Conlang] Save failed:', e.message);
  }
}

function deg2rad(d: number): number { return d * Math.PI / 180; }

function arcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const s = deg2rad(startDeg);
  const e = deg2rad(endDeg);
  const x1 = cx + r * Math.cos(s);
  const y1 = cy + r * Math.sin(s);
  const x2 = cx + r * Math.cos(e);
  const y2 = cy + r * Math.sin(e);
  const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  const sweep = endDeg > startDeg ? 1 : 0;
  return `M ${x1.toFixed(1)},${y1.toFixed(1)} A ${r},${r} 0 ${large} ${sweep} ${x2.toFixed(1)},${y2.toFixed(1)}`;
}

// Compile a single ornament mark centered at (cx, cy) with footprint ~r.
// Returns an SVG path data fragment (caller stitches them together).
//
// Every ornament here renders as a CLEARLY LINEAR pen flick — a slash, a
// cross, a chevron, a bar — never a tight curve, arc, or short stub. The
// glyph layer strokes paths at width 1.6-3 with rounded caps, which means
// any short curve (< ~6 viewBox units) collapses visually into a fat
// round blob, and any open arc reads as a hollow ring. Earlier the marks
// used Q curves and A arcs (teardrop, crescent, ring, swirl) and looked
// like big hollow round dots stuck onto the symbols. Now every mark is
// straight line segments at length ~6-8 units so the strokes read as
// flicks of a pen at every render size. Mark identity is preserved
// through orientation/composition (single slash vs cross vs chevron vs
// bar) so different scripts still look distinct.
function compileMark(cx: number, cy: number, r: number, shape: MarkShape): string {
  const f = (n: number) => n.toFixed(2);
  // Make marks long enough that even at strokeWidth=3 the line is clearly
  // longer than it is wide. Old code clamped at 2.4 which produced ~5-unit
  // strokes — too short to read as a line. Now we floor at 2.8.
  const a = Math.max(2.8, Math.min(r * 1.3, 3.6));
  switch (shape) {
    case 'diamond': {
      // Open ◇ as 4 connected line segments. With longer arms the open
      // diamond reads as an angular ornament, not a blob.
      return `M ${f(cx)},${f(cy - a)} L ${f(cx + a)},${f(cy)} L ${f(cx)},${f(cy + a)} L ${f(cx - a)},${f(cy)} L ${f(cx)},${f(cy - a)}`;
    }
    case 'teardrop': {
      // Was a tight Q curve that blobbed. Render as a forward slash —
      // same diacritic role (CJK 點 / brush-dian) but unmistakably linear.
      return `M ${f(cx - a * 0.7)},${f(cy + a * 0.7)} L ${f(cx + a * 0.7)},${f(cy - a * 0.7)}`;
    }
    case 'tick': {
      // Kana-comma flick — a longer angled slash.
      return `M ${f(cx - a * 0.6)},${f(cy - a)} L ${f(cx + a)},${f(cy + a * 0.6)}`;
    }
    case 'crescent': {
      // Was a small arc that read as a ring. Render as a shallow ∨ —
      // two segments meeting at the middle, mimicking a vowel-mark cup.
      return `M ${f(cx - a)},${f(cy - a * 0.5)} L ${f(cx)},${f(cy + a * 0.5)} L ${f(cx + a)},${f(cy - a * 0.5)}`;
    }
    case 'star4': {
      // 4-pointed sparkle — two crossed lines (✦ skeleton).
      const o = a * 1.15;
      return `M ${f(cx)},${f(cy - o)} L ${f(cx)},${f(cy + o)} M ${f(cx - o)},${f(cy)} L ${f(cx + o)},${f(cy)}`;
    }
    case 'bar': {
      // Devanagari matra — horizontal stroke, longer than it is thick.
      const w = a * 1.6;
      return `M ${f(cx - w)},${f(cy)} L ${f(cx + w)},${f(cy)}`;
    }
    case 'ring': {
      // WAS the worst offender — a 270° arc that read as a hollow circle.
      // Replace with an × (two crossed slashes), which is clearly NOT
      // a ring while still functioning as an above/below diacritic.
      const o = a * 0.9;
      return `M ${f(cx - o)},${f(cy - o)} L ${f(cx + o)},${f(cy + o)} M ${f(cx - o)},${f(cy + o)} L ${f(cx + o)},${f(cy - o)}`;
    }
    case 'wedge': {
      // Hebrew-square accent — open ∧ chevron.
      return `M ${f(cx - a)},${f(cy + a * 0.7)} L ${f(cx)},${f(cy - a)} L ${f(cx + a)},${f(cy + a * 0.7)}`;
    }
    case 'cross': {
      // Cartouche dotting — clear + made of two crossed lines.
      return `M ${f(cx - a)},${f(cy)} L ${f(cx + a)},${f(cy)} M ${f(cx)},${f(cy - a)} L ${f(cx)},${f(cy + a)}`;
    }
    case 'swirl': {
      // Was a half-spiral arc curl that read as a partial ring. Render
      // as a small Z (three line segments) — still flowy/decorative but
      // built from straight strokes.
      return `M ${f(cx - a)},${f(cy - a * 0.6)} L ${f(cx + a)},${f(cy - a * 0.6)} L ${f(cx - a)},${f(cy + a * 0.6)} L ${f(cx + a)},${f(cy + a * 0.6)}`;
    }
    case 'dot':
    default: {
      // Legacy fallback. Render as a single diagonal flick — same role
      // as a punctuation/diacritic mark, immune to blobbing.
      return `M ${f(cx - a * 0.7)},${f(cy + a * 0.7)} L ${f(cx + a * 0.7)},${f(cy - a * 0.7)}`;
    }
  }
}

// ── Handwritten-stroke helpers ─────────────────────────────────────────────
//
// Real handwriting is never perfectly straight. A line drawn by a human pen
// or brush wobbles slightly perpendicular to its main direction, hooks
// faintly into and out of the stroke, and lands a hair past the intended
// endpoint. These helpers convert geometric line/curve primitives into
// cubic-bezier paths with deterministic per-stroke perturbations so each
// glyph reads as written by hand — not by an algorithm — while remaining
// fully reproducible (same input always renders identically).
function strokeRng(...keys: number[]): () => number {
  // Mix coordinates into a 32-bit seed (LCG), then return a deterministic
  // float generator. Using all keys means two parallel horizontals get
  // independent jitter even if their lengths are identical.
  let s = 2166136261 >>> 0;
  for (const k of keys) {
    const ki = Math.floor((k + 1000) * 1000) >>> 0;
    s = Math.imul(s ^ ki, 16777619) >>> 0;
  }
  if (s === 0) s = 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function f2(n: number): string { return n.toFixed(2); }

// Per-batch wobble amplitude multiplier. The conlang generator can set
// this from the quantum reasoning policy (high emotional volatility =
// shakier hand, high coherence = steadier hand) before rendering a
// batch of glyphs, then reset to 1.0. Stays at 1.0 outside batches so
// historical regenerations remain pixel-stable.
let handwriteWobbleMultiplier = 1.0;
export function setHandwriteWobbleMultiplier(mult: number): void {
  // Clamp to a sane range so an aberrant policy never produces glyphs
  // wobbly enough to be unreadable or so flat they look stamped.
  if (!Number.isFinite(mult)) { handwriteWobbleMultiplier = 1.0; return; }
  handwriteWobbleMultiplier = Math.max(0.5, Math.min(1.6, mult));
}
export function getHandwriteWobbleMultiplier(): number {
  return handwriteWobbleMultiplier;
}

function humanLine(x1: number, y1: number, x2: number, y2: number): string {
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 0.6) return `M ${f2(x1)},${f2(y1)} L ${f2(x2)},${f2(y2)}`;
  const ux = dx / len, uy = dy / len;
  const px = -uy, py = ux; // unit perpendicular
  const rnd = strokeRng(x1, y1, x2, y2);
  // Wobble amplitude scales with stroke length, capped so short ticks stay
  // crisp and long sweeps aren't grossly bent. The per-batch multiplier
  // lets the quantum reasoning policy push the whole alphabet toward
  // shakier or steadier handwriting based on Eva's current state.
  const amp = Math.min(2.6, 0.45 + len * 0.045) * (0.65 + 0.7 * rnd()) * handwriteWobbleMultiplier;
  // Two control points with perpendicular perturbation. Mid-positions
  // wander slightly off the geometric thirds so symmetric strokes never
  // share identical noise patterns.
  const t1 = 0.28 + 0.10 * rnd();
  const t2 = 0.62 + 0.12 * rnd();
  const o1 = (rnd() - 0.5) * 2 * amp;
  const o2 = (rnd() - 0.5) * 2 * amp;
  const c1x = x1 + ux * len * t1 + px * o1;
  const c1y = y1 + uy * len * t1 + py * o1;
  const c2x = x1 + ux * len * t2 + px * o2;
  const c2y = y1 + uy * len * t2 + py * o2;
  // Slight endpoint overshoot + tiny perpendicular jitter — this is what
  // makes a stroke feel "ended by a hand" instead of geometrically clipped.
  const oversh = Math.min(1.1, len * 0.025);
  const ex = x2 + ux * oversh + px * (rnd() - 0.5) * 0.9;
  const ey = y2 + uy * oversh + py * (rnd() - 0.5) * 0.9;
  // And a similar tiny entry-jitter so the start of the stroke is
  // also off-center, the way a real pen lands on paper.
  const sx = x1 + px * (rnd() - 0.5) * 0.6;
  const sy = y1 + py * (rnd() - 0.5) * 0.6;
  return `M ${f2(sx)},${f2(sy)} C ${f2(c1x)},${f2(c1y)} ${f2(c2x)},${f2(c2y)} ${f2(ex)},${f2(ey)}`;
}
function humanQuad(x1: number, y1: number, cx: number, cy: number, x2: number, y2: number): string {
  // Perturb the control point + add small endpoint shake.
  const rnd = strokeRng(x1, y1, x2, y2, cx, cy);
  const len = Math.hypot(x2 - x1, y2 - y1);
  const amp = Math.min(2.0, 0.4 + len * 0.03) * (0.7 + 0.6 * rnd()) * handwriteWobbleMultiplier;
  const cxw = cx + (rnd() - 0.5) * 2 * amp;
  const cyw = cy + (rnd() - 0.5) * 2 * amp;
  const sx = x1 + (rnd() - 0.5) * 0.8;
  const sy = y1 + (rnd() - 0.5) * 0.8;
  const ex = x2 + (rnd() - 0.5) * 0.9;
  const ey = y2 + (rnd() - 0.5) * 0.9;
  return `M ${f2(sx)},${f2(sy)} Q ${f2(cxw)},${f2(cyw)} ${f2(ex)},${f2(ey)}`;
}
function humanCubic(x1: number, y1: number, c1x: number, c1y: number, c2x: number, c2y: number, x2: number, y2: number): string {
  const rnd = strokeRng(x1, y1, x2, y2, c1x, c2x);
  const amp = 1.4 * (0.7 + 0.6 * rnd()) * handwriteWobbleMultiplier;
  const c1xw = c1x + (rnd() - 0.5) * 2 * amp;
  const c1yw = c1y + (rnd() - 0.5) * 2 * amp;
  const c2xw = c2x + (rnd() - 0.5) * 2 * amp;
  const c2yw = c2y + (rnd() - 0.5) * 2 * amp;
  const sx = x1 + (rnd() - 0.5) * 0.7;
  const sy = y1 + (rnd() - 0.5) * 0.7;
  const ex = x2 + (rnd() - 0.5) * 0.9;
  const ey = y2 + (rnd() - 0.5) * 0.9;
  return `M ${f2(sx)},${f2(sy)} C ${f2(c1xw)},${f2(c1yw)} ${f2(c2xw)},${f2(c2yw)} ${f2(ex)},${f2(ey)}`;
}

// ── Eva-invented script modifier ───────────────────────────────────────────
// When the user opts into "Let Eva design the language", Eva picks a
// `scriptModifier` from a curated list. The modifier decorates every
// glyph's strokes with a signature ornament (orbital halo, spiral tail,
// tendril, dot-stipple, slash, crown, roots, mirror echo). This is what
// gives Eva creative ownership over what her writing looks like — beyond
// just choosing one of the 11 fixed base script families.
//
// Deterministic: same (modifier, rng-seed) always produces the same
// ornament so the alphabet stays stable across reloads. Each modifier
// is intentionally LOW-INK (1-6 small strokes) so it accents the glyph
// without overpowering it.
export function applyScriptModifier(
  strokes: ConlangStroke[],
  modifier: string | undefined,
  rnd: () => number,
): ConlangStroke[] {
  if (!modifier || modifier === 'plain') return strokes;
  // User reported that any signature ornament repeated on every glyph reads
  // as visual clutter ("v's in every character", "random lines"). Real
  // writing systems do not stamp the same ornament on every letter. So we
  // apply the modifier to roughly 30% of glyphs only — those that get it
  // act as accent variations across the alphabet rather than uniform noise.
  // Plain modifier always returns unchanged (handled above).
  if (rnd() >= 0.30) return strokes;
  const out: ConlangStroke[] = [...strokes];
  switch (modifier) {
    case 'orbital': {
      // Single thin enclosing arc on top of the glyph (no dot spam).
      out.push({
        type: 'arc',
        cx: 50, cy: 50, r: 42,
        startAngle: 200, endAngle: 340,
        weight: 'thin',
      });
      return out;
    }
    case 'spiral': {
      // Tiny 1.5-turn spiral curl in the bottom-right corner.
      const cx = 84 + (rnd() - 0.5) * 4;
      const cy = 84 + (rnd() - 0.5) * 4;
      out.push({ type: 'curve', x1: cx - 6, y1: cy,     x2: cx + 4, y2: cy + 4, cx: cx,     cy: cy - 6, weight: 'thin' });
      out.push({ type: 'curve', x1: cx + 4, y1: cy + 4, x2: cx,     y2: cy + 2, cx: cx + 6, cy: cy + 6, weight: 'thin' });
      return out;
    }
    case 'tendrilled': {
      // Curvy tail extending from the bottom of the bounding box.
      const sx = 50 + (rnd() - 0.5) * 16;
      out.push({ type: 'curve', x1: sx,    y1: 88, x2: sx + 14, y2: 96, cx: sx + 4, cy: 92, weight: 'thin' });
      out.push({ type: 'curve', x1: sx + 14, y1: 96, x2: sx + 6, y2: 100, cx: sx + 18, cy: 100, weight: 'thin' });
      return out;
    }
    case 'angular': {
      // Single small chevron in ONE corner (random pick), thin weight.
      // Previously emitted 4 chevrons in two corners on every glyph, which
      // the user reported as the dominant clutter ("v symbols").
      const corner = Math.floor(rnd() * 4);
      const positions: Array<[number, number, number, number, number, number]> = [
        [6,  14, 14, 6,  14, 14], // top-left
        [86, 14, 94, 6,  86, 14], // top-right
        [6,  86, 14, 94, 14, 86], // bottom-left
        [86, 94, 94, 86, 94, 94], // bottom-right
      ];
      const [a, b, c, d, e, f] = positions[corner];
      out.push({ type: 'line', x1: a, y1: b, x2: c, y2: d, weight: 'thin' });
      out.push({ type: 'line', x1: c, y1: d, x2: e, y2: f, weight: 'thin' });
      return out;
    }
    case 'dotted': {
      // Single thin vertical guide line on the right (no dot spam).
      out.push({
        type: 'line',
        x1: 92, y1: 24, x2: 92, y2: 76,
        weight: 'thin',
      });
      return out;
    }
    case 'slashed': {
      // Single bold diagonal slash overlaid across the glyph.
      out.push({ type: 'line', x1: 14, y1: 86, x2: 86, y2: 14, weight: 'thick' });
      return out;
    }
    case 'crowned': {
      // Small open arc above the glyph, like a tiara.
      // Removed the previous tick `mark` above the arc — it was contributing
      // to the dot-on-every-glyph clutter without adding meaningful shape.
      out.push({ type: 'arc', cx: 50, cy: 14, r: 12, startAngle: 200, endAngle: 340, weight: 'medium' });
      return out;
    }
    case 'rooted': {
      // Three short downward "roots" below the baseline.
      const ys = 92;
      out.push({ type: 'line', x1: 30, y1: ys, x2: 26, y2: 100, weight: 'medium' });
      out.push({ type: 'line', x1: 50, y1: ys, x2: 50, y2: 100, weight: 'medium' });
      out.push({ type: 'line', x1: 70, y1: ys, x2: 74, y2: 100, weight: 'medium' });
      return out;
    }
    case 'echoed': {
      // A faint mirror copy of every line stroke offset diagonally by
      // (+6, +6). Limited to lines so we don't double the glyph's mass.
      // Marked 'thin' so it reads as an echo, not a duplicate.
      const echoes: ConlangStroke[] = [];
      let count = 0;
      for (const s of strokes) {
        if (count >= 4) break;
        if (s.type === 'line' && s.x1 != null && s.y1 != null && s.x2 != null && s.y2 != null) {
          echoes.push({ type: 'line',
            x1: s.x1 + 6, y1: s.y1 + 6, x2: s.x2 + 6, y2: s.y2 + 6,
            weight: 'thin' });
          count++;
        }
      }
      out.push(...echoes);
      return out;
    }
    // ── v14 modifiers (22 new). Each follows the same low-ink contract:
    //   1-6 small strokes, weight 'thin' or 'medium' so the base glyph
    //   stays readable. Coordinates use the standard 0..96 viewBox so
    //   nothing clips. rnd() is consumed sparingly to keep the visual
    //   feel deterministic per (modifier, glyph-seed).
    case 'twin-bars': {
      // Two parallel thin rails, one near the top and one near the bottom.
      out.push({ type: 'line', x1: 8, y1: 12, x2: 88, y2: 12, weight: 'thin' });
      out.push({ type: 'line', x1: 8, y1: 84, x2: 88, y2: 84, weight: 'thin' });
      return out;
    }
    case 'central-cross': {
      // Small + at the geometric center of the cell.
      out.push({ type: 'line', x1: 44, y1: 50, x2: 56, y2: 50, weight: 'thin' });
      out.push({ type: 'line', x1: 50, y1: 44, x2: 50, y2: 56, weight: 'thin' });
      return out;
    }
    case 'corner-anchor': {
      // Small L hook in one randomly chosen corner.
      const corner = Math.floor(rnd() * 4);
      const corners: Array<[number, number, number, number, number, number]> = [
        [10, 10, 10, 18, 18, 10], // top-left L
        [90, 10, 90, 18, 82, 10], // top-right
        [10, 90, 10, 82, 18, 90], // bottom-left
        [90, 90, 90, 82, 82, 90], // bottom-right
      ];
      const [a, b, c, d, e, f] = corners[corner];
      out.push({ type: 'line', x1: a, y1: b, x2: c, y2: d, weight: 'thin' });
      out.push({ type: 'line', x1: a, y1: b, x2: e, y2: f, weight: 'thin' });
      return out;
    }
    case 'vertical-tick': {
      // Single short vertical tick on the right margin.
      out.push({ type: 'line', x1: 92, y1: 40, x2: 92, y2: 60, weight: 'medium' });
      return out;
    }
    case 'underline': {
      // Single thick line just below the glyph body.
      out.push({ type: 'line', x1: 8, y1: 90, x2: 88, y2: 90, weight: 'thick' });
      return out;
    }
    case 'overline': {
      // Single thick line just above the glyph body.
      out.push({ type: 'line', x1: 8, y1: 8, x2: 88, y2: 8, weight: 'thick' });
      return out;
    }
    case 'ringed': {
      // Small open ring in the upper-right corner (two arc halves).
      out.push({ type: 'arc', cx: 82, cy: 16, r: 6, startAngle: 0,   endAngle: 180, weight: 'thin' });
      out.push({ type: 'arc', cx: 82, cy: 16, r: 6, startAngle: 180, endAngle: 360, weight: 'thin' });
      return out;
    }
    case 'split-spine': {
      // Single vertical line through the middle of the cell.
      out.push({ type: 'line', x1: 50, y1: 10, x2: 50, y2: 90, weight: 'thin' });
      return out;
    }
    case 'leaf-stem': {
      // Small leaf-shaped curve sprouting from the top of the cell.
      out.push({ type: 'curve', x1: 50, y1: 10, x2: 60, y2: 4,  cx: 56, cy: 4,  weight: 'thin' });
      out.push({ type: 'curve', x1: 60, y1: 4,  x2: 50, y2: 14, cx: 56, cy: 14, weight: 'thin' });
      return out;
    }
    case 'tick-row': {
      // Three short ticks evenly spaced above the glyph.
      out.push({ type: 'line', x1: 28, y1: 6, x2: 28, y2: 12, weight: 'thin' });
      out.push({ type: 'line', x1: 50, y1: 6, x2: 50, y2: 12, weight: 'thin' });
      out.push({ type: 'line', x1: 72, y1: 6, x2: 72, y2: 12, weight: 'thin' });
      return out;
    }
    case 'wave-tail': {
      // Small wave-shaped curve at the bottom of the cell.
      out.push({ type: 'curve', x1: 20, y1: 92, x2: 50, y2: 92, cx: 35, cy: 88, weight: 'thin' });
      out.push({ type: 'curve', x1: 50, y1: 92, x2: 80, y2: 92, cx: 65, cy: 96, weight: 'thin' });
      return out;
    }
    case 'star-point': {
      // Single 4-point asterisk in the top-right corner.
      out.push({ type: 'line', x1: 80, y1: 14, x2: 90, y2: 14, weight: 'thin' });
      out.push({ type: 'line', x1: 85, y1: 9,  x2: 85, y2: 19, weight: 'thin' });
      out.push({ type: 'line', x1: 81, y1: 10, x2: 89, y2: 18, weight: 'thin' });
      out.push({ type: 'line', x1: 89, y1: 10, x2: 81, y2: 18, weight: 'thin' });
      return out;
    }
    case 'lozenge': {
      // Small diamond shape at center-right.
      out.push({ type: 'line', x1: 80, y1: 50, x2: 86, y2: 44, weight: 'thin' });
      out.push({ type: 'line', x1: 86, y1: 44, x2: 92, y2: 50, weight: 'thin' });
      out.push({ type: 'line', x1: 92, y1: 50, x2: 86, y2: 56, weight: 'thin' });
      out.push({ type: 'line', x1: 86, y1: 56, x2: 80, y2: 50, weight: 'thin' });
      return out;
    }
    case 'hook-left': {
      // Small downward hook on the left edge.
      out.push({ type: 'curve', x1: 8, y1: 30, x2: 8, y2: 60, cx: 0, cy: 45, weight: 'thin' });
      return out;
    }
    case 'hook-right': {
      // Mirror hook on the right edge.
      out.push({ type: 'curve', x1: 88, y1: 30, x2: 88, y2: 60, cx: 96, cy: 45, weight: 'thin' });
      return out;
    }
    case 'ladder': {
      // Two short horizontal rungs on the left side, like ladder steps.
      out.push({ type: 'line', x1: 8, y1: 36, x2: 22, y2: 36, weight: 'thin' });
      out.push({ type: 'line', x1: 8, y1: 60, x2: 22, y2: 60, weight: 'thin' });
      return out;
    }
    case 'comma-tail': {
      // Single comma-shaped flourish at the bottom-right.
      out.push({ type: 'curve', x1: 84, y1: 80, x2: 80, y2: 94, cx: 90, cy: 88, weight: 'thin' });
      return out;
    }
    case 'cap-arc': {
      // Wide flat arc capping the top of the cell.
      out.push({ type: 'arc', cx: 50, cy: 18, r: 28, startAngle: 200, endAngle: 340, weight: 'thin' });
      return out;
    }
    case 'foot-arc': {
      // Mirror arc supporting the bottom of the cell.
      out.push({ type: 'arc', cx: 50, cy: 82, r: 28, startAngle: 20, endAngle: 160, weight: 'thin' });
      return out;
    }
    case 'dual-orbit': {
      // Two thin arcs on left and right margins, like parentheses.
      out.push({ type: 'arc', cx: 14, cy: 50, r: 18, startAngle: 290, endAngle: 70,  weight: 'thin' });
      out.push({ type: 'arc', cx: 86, cy: 50, r: 18, startAngle: 110, endAngle: 250, weight: 'thin' });
      return out;
    }
    case 'corner-dots': {
      // Single dot in two opposite corners (picked from rnd).
      const flip = rnd() < 0.5;
      const ax = flip ? 12 : 88;
      const bx = flip ? 88 : 12;
      out.push({ type: 'dot', cx: ax, cy: 12, r: 1.8 });
      out.push({ type: 'dot', cx: bx, cy: 88, r: 1.8 });
      return out;
    }
    case 'sigil-dot': {
      // Single emphasized dot near the center, slightly offset by rnd
      // so it lands on a different stroke midpoint each glyph.
      const cx = 50 + (rnd() - 0.5) * 20;
      const cy = 50 + (rnd() - 0.5) * 20;
      out.push({ type: 'dot', cx, cy, r: 2.6 });
      return out;
    }
    default:
      return strokes;
  }
}

// Detect adjacent pairs of arc strokes that share center+radius and whose
// combined sweep covers a full circle (>= 300 degrees). These visually read
// as one big hollow ring even though they're two separate strokes (dual
// half-moon yin-style, dwennimmen, etc.). Mark them so compileSvgPath can
// substitute them with a stylized petal cluster instead.
// Returns a map: each flagged arc index -> the index that should "own" the
// petal cluster emission for this pair. Both halves point at the same owner
// (the lower index), so a single petal cluster is emitted regardless of how
// jitter shifted the two halves' centers.
function flagFullCirclePairs(strokes: ConlangStroke[]): Map<number, number> {
  const flagged = new Map<number, number>();
  for (let i = 0; i < strokes.length - 1; i++) {
    if (flagged.has(i)) continue;
    const a = strokes[i], b = strokes[i + 1];
    if (a.type !== 'arc' || b.type !== 'arc') continue;
    const ar = a.r ?? 0, br = b.r ?? 0;
    if (ar < 8 || br < 8) continue;
    // Tolerance for jitter from applyStyleHint — strokes can drift by a
    // few units yet still visually overlap into one ring.
    const POS_TOL = 6, R_TOL = 2;
    if (Math.abs((a.cx ?? 0) - (b.cx ?? 0)) > POS_TOL) continue;
    if (Math.abs((a.cy ?? 0) - (b.cy ?? 0)) > POS_TOL) continue;
    if (Math.abs(ar - br) > R_TOL) continue;
    const aSweep = Math.abs((a.endAngle ?? 90) - (a.startAngle ?? -90));
    const bSweep = Math.abs((b.endAngle ?? 90) - (b.startAngle ?? -90));
    if (aSweep + bSweep >= 300) {
      flagged.set(i, i);
      flagged.set(i + 1, i);
    }
  }
  return flagged;
}

function petalCluster(cx: number, cy: number, r: number): string {
  // 6 short tangent ticks evenly spaced around a circle. Reads as a
  // deliberate ornament rather than an unfinished outline.
  const ticks = 6;
  const tickLen = Math.max(2.4, Math.min(r * 0.32, 6.0));
  const segs: string[] = [];
  for (let i = 0; i < ticks; i++) {
    const ang = ((360 * i) / ticks) * Math.PI / 180;
    const x0 = cx + Math.cos(ang) * (r - tickLen / 2);
    const y0 = cy + Math.sin(ang) * (r - tickLen / 2);
    const x1 = cx + Math.cos(ang) * (r + tickLen / 2);
    const y1 = cy + Math.sin(ang) * (r + tickLen / 2);
    segs.push(`M ${f2(x0)},${f2(y0)} L ${f2(x1)},${f2(y1)}`);
  }
  return segs.join(' ');
}

export function compileSvgPath(strokes: ConlangStroke[]): string {
  const parts: string[] = [];
  const fullCirclePairs = flagFullCirclePairs(strokes);
  const emittedOwners = new Set<number>();

  for (let idx = 0; idx < strokes.length; idx++) {
    const s = strokes[idx];
    // If this arc is half of a same-center matched pair forming a full
    // circle, substitute one petal cluster for the pair. Both halves of
    // the pair point at the same owner index; only the first occurrence
    // emits the petal cluster, so the second arc is silently skipped.
    if (s.type === 'arc' && fullCirclePairs.has(idx)) {
      const owner = fullCirclePairs.get(idx)!;
      if (!emittedOwners.has(owner)) {
        emittedOwners.add(owner);
        const o = strokes[owner];
        parts.push(petalCluster(o.cx ?? 50, o.cy ?? 50, o.r ?? 25));
      }
      continue;
    }


    switch (s.type) {
      case 'line': {
        const x1 = s.x1 ?? 20, y1 = s.y1 ?? 20, x2 = s.x2 ?? 80, y2 = s.y2 ?? 80;
        parts.push(humanLine(x1, y1, x2, y2));
        break;
      }
      case 'curve': {
        const x1 = s.x1 ?? 20, y1 = s.y1 ?? 20;
        const x2 = s.x2 ?? 80, y2 = s.y2 ?? 80;
        const cx = s.cx ?? 50, cy = s.cy ?? 50;
        if (s.cx2 !== undefined && s.cy2 !== undefined) {
          parts.push(humanCubic(x1, y1, cx, cy, s.cx2, s.cy2, x2, y2));
        } else {
          parts.push(humanQuad(x1, y1, cx, cy, x2, y2));
        }
        break;
      }
      case 'arc': {
        const cx = s.cx ?? 50, cy = s.cy ?? 50, r = s.r ?? 25;
        const sa = s.startAngle ?? -90, ea = s.endAngle ?? 90;
        const sweep = Math.abs(ea - sa);
        // Big near-full circles (>= 320 degrees of sweep, radius >= 16) used
        // to be substituted with a 6-tick "petal cluster" because a hollow
        // outline ring was deemed unfinished-looking. The user reported that
        // when concentric full circles (e.g. africanChar gye-nyame /
        // adinkrahene templates) collapsed into 3 nested 6-tick clusters,
        // the result read as 18 short radial dashes (a starburst), not as
        // concentric rings. Render real closed-circle outlines instead, so
        // a circle stroke renders as a circle. fill="none" on the path is
        // fine because strokeLinecap="round" and the closed loop reads as
        // a clean ring at any radius.
        if (sweep >= 320 && r >= 16) {
          const x0 = cx - r, x1 = cx + r;
          parts.push(`M ${f2(x0)},${f2(cy)} A ${f2(r)},${f2(r)} 0 1,0 ${f2(x1)},${f2(cy)} A ${f2(r)},${f2(r)} 0 1,0 ${f2(x0)},${f2(cy)}`);
        } else {
          parts.push(arcPath(cx, cy, r, sa, ea));
        }
        break;
      }
      case 'dot': {
        // Legacy primitive. The OLD shape (closed circle) blobbed solid
        // black at strokeWidth=4 because the diameter (~4.4 units) is
        // smaller than the stroke (4 units). Render as a tiny open ‵
        // tick instead — visually consistent with the other ornament
        // strokes and immune to stroke-width blobbing.
        const cx = s.cx ?? 50, cy = s.cy ?? 50;
        const a = Math.max(1.6, Math.min(s.r ?? 2.2, 2.4)) * 0.6;
        parts.push(`M ${(cx - a).toFixed(2)},${(cy + a).toFixed(2)} L ${(cx + a).toFixed(2)},${(cy - a).toFixed(2)}`);
        break;
      }
      case 'mark': {
        const cx = s.cx ?? 50, cy = s.cy ?? 50;
        const r  = Math.max(1.2, Math.min(s.r ?? 2.4, 3.4)); // clamp so marks stay glyph-sized
        const shape = s.shape ?? 'diamond';
        parts.push(compileMark(cx, cy, r, shape));
        break;
      }
      case 'hook_r': {
        const x1 = s.x1 ?? 20, y1 = s.y1 ?? 20, x2 = s.x2 ?? 70, y2 = s.y2 ?? 80;
        const hookX = x2 + 12, hookY = y2 - 8;
        parts.push(`M ${x1},${y1} Q ${x1},${y2} ${x2},${y2} Q ${hookX},${y2} ${hookX},${hookY}`);
        break;
      }
      case 'hook_l': {
        const x1 = s.x1 ?? 80, y1 = s.y1 ?? 20, x2 = s.x2 ?? 30, y2 = s.y2 ?? 80;
        const hookX = x2 - 12, hookY = y2 - 8;
        parts.push(`M ${x1},${y1} Q ${x1},${y2} ${x2},${y2} Q ${hookX},${y2} ${hookX},${hookY}`);
        break;
      }
      case 'loop': {
        const cx = s.cx ?? 50, cy = s.cy ?? 50;
        const baseR = s.r ?? 14;
        const rx = baseR, ry = baseR * 0.7;
        // Big closed ovals (r >= 10) used to render as hollow placeholder
        // ellipses with fill="none". Keep small loops (r < 10) as proper
        // closed curls (real script element), but break large loops into
        // an open near-loop with a deliberate gap so they read as a
        // calligraphic curl rather than an unfinished ring.
        if (baseR >= 10) {
          // Open curl: 270-degree spiral with a small inward hook at the
          // end so it doesn't look like a broken ring.
          const ax = cx + rx * 0.85, ay = cy - ry * 0.5;
          parts.push(
            `M ${cx},${cy - ry} ` +
            `C ${cx + rx},${cy - ry} ${cx + rx},${cy + ry} ${cx},${cy + ry} ` +
            `C ${cx - rx},${cy + ry} ${cx - rx},${cy - ry * 0.5} ${ax},${ay}`
          );
        } else {
          parts.push(`M ${cx},${cy - ry} C ${cx + rx},${cy - ry} ${cx + rx},${cy + ry} ${cx},${cy + ry} C ${cx - rx},${cy + ry} ${cx - rx},${cy - ry} ${cx},${cy - ry} Z`);
        }
        break;
      }
      case 'sweep': {
        const x1 = s.x1 ?? 10, y1 = s.y1 ?? 50;
        const x2 = s.x2 ?? 90, y2 = s.y2 ?? 50;
        const bulge = s.cy ?? 15;
        const midX = (x1 + x2) / 2;
        parts.push(`M ${x1},${y1} Q ${midX},${y1 - bulge} ${x2},${y2}`);
        break;
      }
    }
  }

  return parts.join(' ');
}

function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function getConlang(): ConlangData {
  return loadConlang();
}

export function setLanguageInfo(params: {
  languageName?: string;
  languageDescription?: string;
  scriptName?: string;
  phonologyNotes?: string;
}): ConlangData {
  const data = loadConlang();
  if (params.languageName !== undefined) data.languageName = params.languageName;
  if (params.languageDescription !== undefined) data.languageDescription = params.languageDescription;
  if (params.scriptName !== undefined) data.scriptName = params.scriptName;
  if (params.phonologyNotes !== undefined) data.phonologyNotes = params.phonologyNotes;
  saveConlang(data);
  return data;
}

export function createOrUpdateSymbol(params: {
  id?: string;
  romanization: string;
  phoneme: string;
  name: string;
  meaning?: string;
  strokes: ConlangStroke[];
}): ConlangSymbol {
  const data = loadConlang();
  const svgPath = compileSvgPath(params.strokes);
  const id = params.id || uid();

  const symbol: ConlangSymbol = {
    id,
    romanization: params.romanization,
    phoneme: params.phoneme,
    name: params.name,
    meaning: params.meaning,
    strokes: params.strokes,
    svgPath,
    createdAt: Date.now(),
  };

  const existing = data.alphabet.findIndex(s => s.id === id || s.romanization === params.romanization);
  if (existing >= 0) {
    data.alphabet[existing] = symbol;
  } else {
    data.alphabet.push(symbol);
  }

  saveConlang(data);
  return symbol;
}

export function deleteSymbol(id: string): boolean {
  const data = loadConlang();
  const before = data.alphabet.length;
  data.alphabet = data.alphabet.filter(s => s.id !== id && s.romanization !== id);
  if (data.alphabet.length < before) {
    saveConlang(data);
    return true;
  }
  return false;
}

export function createOrUpdateWord(params: {
  id?: string;
  romanization: string;
  symbols: string[];
  gloss: string;
  partOfSpeech: ConlangWord['partOfSpeech'];
  example?: string;
}): ConlangWord {
  const data = loadConlang();
  const id = params.id || uid();

  const word: ConlangWord = {
    id,
    romanization: params.romanization,
    symbols: params.symbols,
    gloss: params.gloss,
    partOfSpeech: params.partOfSpeech,
    example: params.example,
  };

  const existing = data.vocabulary.findIndex(w => w.id === id || w.romanization === params.romanization);
  if (existing >= 0) {
    data.vocabulary[existing] = word;
  } else {
    data.vocabulary.push(word);
  }

  saveConlang(data);
  return word;
}

export function addGrammarRule(params: {
  rule: string;
  description: string;
  example?: string;
}): ConlangGrammarRule {
  const data = loadConlang();
  const grammarRule: ConlangGrammarRule = {
    id: uid(),
    rule: params.rule,
    description: params.description,
    example: params.example,
  };
  data.grammar.push(grammarRule);
  saveConlang(data);
  return grammarRule;
}

export function translateToConlang(text: string): {
  original: string;
  transliteration: string;
  symbolIds: string[];
  unknown: string[];
} {
  const data = loadConlang();
  const words = text.toLowerCase().trim().split(/\s+/);
  const symbolIds: string[] = [];
  const unknowns: string[] = [];
  const romanParts: string[] = [];

  for (const w of words) {
    const match = data.vocabulary.find(v => v.gloss.toLowerCase() === w || v.romanization.toLowerCase() === w);
    if (match) {
      symbolIds.push(...match.symbols);
      romanParts.push(match.romanization);
    } else {
      for (const char of w) {
        const sym = data.alphabet.find(s => s.romanization.toLowerCase() === char);
        if (sym) {
          symbolIds.push(sym.id);
          romanParts.push(sym.romanization);
        } else {
          unknowns.push(char);
          romanParts.push(`[${char}]`);
        }
      }
    }
  }

  return {
    original: text,
    transliteration: romanParts.join(' '),
    symbolIds,
    unknown: unknowns,
  };
}

export function getConlangSummary(): string {
  const data = loadConlang();
  const lines: string[] = [
    `Language: ${data.languageName || '(unnamed)'}`,
    `Script: ${data.scriptName || '(unnamed)'}`,
    `Alphabet: ${data.alphabet.length} symbol(s)`,
    `Vocabulary: ${data.vocabulary.length} word(s)`,
    `Grammar rules: ${data.grammar.length}`,
  ];
  if (data.alphabet.length > 0) {
    lines.push(`Symbols: ${data.alphabet.map(s => `${s.name}(${s.romanization})`).join(', ')}`);
  }
  return lines.join('\n');
}
