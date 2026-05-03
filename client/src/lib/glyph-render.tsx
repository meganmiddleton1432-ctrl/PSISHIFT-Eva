// ── Hand-drawn glyph renderer ──────────────────────────────────────────────
//
// Turns a list of ConlangStroke geometric primitives + a per-language
// GlyphRenderProfile into a calligraphy-quality SVG. The pipeline:
//
//   ConlangStroke[]  ─▶  dense {x,y,pressure} samples
//                       └─▶ Perlin jitter (seeded, per-language stable)
//                       └─▶ pressure curve (per pen-tool math)
//                       └─▶ perfect-freehand outline polygon
//                       └─▶ SVG <path fill={inkColor}>
//
// Six pen tools are implemented:
//   • reed       chisel — width = max·|sin(strokeAngle − penAngle)| + min
//   • qalam      chisel + flex
//   • flex-nib   pressure-driven, downstroke-thicker
//   • brush      pressure + kasure (dry-brush attenuation at speed)
//   • quill      square-cut + occasional ink stutter
//   • cuneiform  filled wedge triangles (no perfect-freehand)
//
// Six paper styles are layered behind the ink:
//   cream / parchment / rice / vellum / ledger / clay
// Each ships a base color + an SVG turbulence grain texture.
//
// All randomness flows from `profile.jitterSeed` so the same glyph + same
// profile renders pixel-stable across reloads. The renderer is pure and
// synchronous — no DOM access, no network — so it is safe to call inside
// React render or to stringify for off-screen rasterization (PDF export).

import { getStroke } from "perfect-freehand";
import { createNoise2D } from "simplex-noise";
import { useMemo, useId } from "react";
import {
  PEN_TOOL_INFO,
  PAPER_INFO,
  type GlyphRenderProfile,
  type PenTool,
} from "@shared/glyph-profile";

// ── Types ──────────────────────────────────────────────────────────────────

export interface ConlangStroke {
  type: string;          // 'line' | 'curve' | 'arc' | 'dot' | 'hook_r' | 'hook_l' | 'loop' | 'sweep' | 'mark'
  x1?: number; y1?: number; x2?: number; y2?: number;
  cx?: number; cy?: number; cx2?: number; cy2?: number; r?: number;
  startAngle?: number; endAngle?: number;
  weight?: "thin" | "medium" | "thick";
  shape?: string;
}

interface Sample { x: number; y: number; pressure: number; t: number }

// ── Deterministic 32-bit PRNG (mirrors the one in shared/glyph-profile) ──

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6D2B79F5) >>> 0;
    let r = t;
    r = Math.imul(r ^ (r >>> 15), r | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// ── Math utilities ─────────────────────────────────────────────────────────

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Chisel-pen width math. A broad-edge nib produces wide strokes
 * perpendicular to its cut and narrow strokes parallel — which is THE
 * defining visual of Arabic and Hebrew calligraphy. Returns a width
 * multiplier in [min/max .. 1].
 */
export function chiselWidth(
  strokeAngleRad: number,
  penAngleRad: number,
  maxWidth: number,
  minWidth: number,
): number {
  const delta = Math.sin(strokeAngleRad - penAngleRad);
  const w = Math.abs(delta) * (maxWidth - minWidth) + minWidth;
  return clamp(w, minWidth, maxWidth);
}

// ── Stroke sampling ────────────────────────────────────────────────────────
//
// Each ConlangStroke primitive becomes a dense sequence of {x,y,pressure}
// points. The pressure value encodes raw "stroke speed" (1 = nominal); the
// per-pen-tool branch later in the pipeline turns that into actual width.

function samplesFor(stroke: ConlangStroke, dt = 0.04): Sample[] {
  switch (stroke.type) {
    case "line":     return sampleLine(stroke, dt);
    case "curve":    return sampleQuadratic(stroke, dt);
    case "arc":
    case "loop":
    case "sweep":    return sampleArc(stroke, dt);
    case "hook_r":   return sampleHook(stroke, dt, +1);
    case "hook_l":   return sampleHook(stroke, dt, -1);
    case "dot":      return sampleDot(stroke);
    case "mark":     return sampleMark(stroke);
    default:         return sampleLine(stroke, dt);
  }
}

function sampleLine(s: ConlangStroke, dt: number): Sample[] {
  const x1 = s.x1 ?? 50, y1 = s.y1 ?? 50, x2 = s.x2 ?? 50, y2 = s.y2 ?? 50;
  const out: Sample[] = [];
  // Pressure ramp: down ~20% at start (pen landing) and at end (lift-off),
  // peak in the middle. Multiplicative — base scale applied later.
  for (let t = 0; t <= 1.0001; t += dt) {
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t;
    const ramp = 0.85 + 0.15 * Math.sin(Math.PI * t);
    out.push({ x, y, pressure: ramp, t });
  }
  return out;
}

function sampleQuadratic(s: ConlangStroke, dt: number): Sample[] {
  const x1 = s.x1 ?? 50, y1 = s.y1 ?? 50;
  const x2 = s.x2 ?? 50, y2 = s.y2 ?? 50;
  const cx = s.cx ?? (x1 + x2) / 2;
  const cy = s.cy ?? (y1 + y2) / 2;
  const out: Sample[] = [];
  for (let t = 0; t <= 1.0001; t += dt) {
    const u = 1 - t;
    const x = u * u * x1 + 2 * u * t * cx + t * t * x2;
    const y = u * u * y1 + 2 * u * t * cy + t * t * y2;
    const ramp = 0.85 + 0.15 * Math.sin(Math.PI * t);
    out.push({ x, y, pressure: ramp, t });
  }
  return out;
}

function sampleArc(s: ConlangStroke, dt: number): Sample[] {
  const cx = s.cx ?? 50, cy = s.cy ?? 50, r = s.r ?? 30;
  const a0 = ((s.startAngle ?? 0) * DEG);
  const a1 = ((s.endAngle ?? 360) * DEG);
  const span = a1 - a0;
  const out: Sample[] = [];
  for (let t = 0; t <= 1.0001; t += dt) {
    const a = a0 + span * t;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    const ramp = 0.85 + 0.15 * Math.sin(Math.PI * t);
    out.push({ x, y, pressure: ramp, t });
  }
  return out;
}

function sampleHook(s: ConlangStroke, dt: number, dir: number): Sample[] {
  // Hooks are rendered as short half-curves: (x1,y1) → (x2,y2) with a
  // perpendicular hook offset. We synthesize a control point.
  const x1 = s.x1 ?? 50, y1 = s.y1 ?? 50, x2 = s.x2 ?? 50, y2 = s.y2 ?? 50;
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const px = (-dy / len) * dir * len * 0.4;
  const py = (dx / len) * dir * len * 0.4;
  const cx = (x1 + x2) / 2 + px;
  const cy = (y1 + y2) / 2 + py;
  return sampleQuadratic({ ...s, cx, cy }, dt);
}

function sampleDot(s: ConlangStroke): Sample[] {
  // Dots are rendered as a tiny circle of high-pressure samples (a pen-down
  // pool). A 6-point circle with radius ~1.4 reads as a dot at all sizes.
  const cx = s.cx ?? s.x1 ?? 50, cy = s.cy ?? s.y1 ?? 50;
  const r = (s.r ?? 1.6);
  const out: Sample[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    out.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, pressure: 1.0, t: i / 6 });
  }
  return out;
}

function sampleMark(s: ConlangStroke): Sample[] {
  // Mark shapes (diamond, teardrop, tick) are converted into short directed
  // pen flicks. We only need their bounding-box centre + a small directional
  // offset — the pen tool's natural width handles the visual texture.
  const cx = s.cx ?? s.x1 ?? 50, cy = s.cy ?? s.y1 ?? 50;
  const sx = cx - 1.5, sy = cy - 1.5;
  const ex = cx + 1.5, ey = cy + 1.5;
  return sampleLine({ ...s, x1: sx, y1: sy, x2: ex, y2: ey }, 0.2);
}

// ── Perlin-jitter the samples ─────────────────────────────────────────────
//
// Use seeded simplex-noise so the same profile re-jitters the same glyph
// the same way every time. Amplitude is tiny (≈ 0.6% of the 100×100 viewport)
// so the wobble reads as natural human motion, not drunken doodling.

function jitterSamples(
  samples: Sample[],
  noise: (x: number, y: number) => number,
  amplitude: number,
): Sample[] {
  return samples.map((s, i) => {
    const f = 0.18; // low frequency = smooth wobble, not jagged tremor
    const nx = noise(s.x * f, s.y * f + i * 0.07);
    const ny = noise(s.x * f + 31.7, s.y * f + i * 0.11);
    return { ...s, x: s.x + nx * amplitude, y: s.y + ny * amplitude };
  });
}

// ── Pressure synthesis per pen tool ───────────────────────────────────────
//
// The base pressure ramp (set by samplesFor) gets multiplied here based
// on each tool's character. Returns the final width in viewport units.

function widthForSample(
  sample: Sample,
  prev: Sample | null,
  next: Sample | null,
  profile: GlyphRenderProfile,
  weight: "thin" | "medium" | "thick" = "medium",
): number {
  const tInfo = PEN_TOOL_INFO[profile.penTool];
  const weightMul = weight === "thin" ? 0.7 : weight === "thick" ? 1.35 : 1.0;
  const base = tInfo.baseWidth * profile.scale * weightMul;

  // Direction tangent at this sample.
  const dx = (next?.x ?? sample.x) - (prev?.x ?? sample.x);
  const dy = (next?.y ?? sample.y) - (prev?.y ?? sample.y);
  const angle = Math.atan2(dy, dx);

  if (tInfo.chisel) {
    // Chisel-tip math.
    const penA = profile.penAngleDeg * DEG;
    const m = chiselWidth(angle, penA, 1.0, 0.25);
    return base * m * (0.9 + sample.pressure * 0.2);
  }

  // Flex-nib / brush: pressure-driven width, with downstrokes thicker.
  const downComponent = clamp(0.5 + dy * 0.06, 0.35, 1.15);
  const press = profile.baselinePressure * sample.pressure;
  const widthMul = 0.55 + tInfo.pressureGain * press * downComponent;
  return base * widthMul;
}

// ── Convert a perfect-freehand polygon to an SVG path ─────────────────────

function polygonToSvgPath(pts: number[][]): string {
  if (!pts.length) return "";
  const len = pts.length;
  const out: (string | number)[] = ["M", round(pts[0][0]), round(pts[0][1]), "Q"];
  for (let i = 0; i < len; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % len];
    out.push(round(x0), round(y0), round((x0 + x1) / 2), round((y0 + y1) / 2));
  }
  out.push("Z");
  return out.join(" ");
}

function round(n: number): number { return Math.round(n * 100) / 100; }

// ── Main per-stroke renderer ──────────────────────────────────────────────
//
// Returns a list of "ink layers" for this single stroke. Most strokes
// produce one filled path (the perfect-freehand polygon). Cuneiform
// strokes produce one wedge triangle. Quill strokes may emit several
// fragmented polygons to simulate ink stutter.

export interface InkLayer {
  d: string;
  fill: string;
  opacity: number;
  /** Optional darker pool dot (pen-down ink at the start of a stroke). */
  pool?: { cx: number; cy: number; r: number };
}

export function renderStroke(
  stroke: ConlangStroke,
  profile: GlyphRenderProfile,
  noise: (x: number, y: number) => number,
  rnd: () => number,
): InkLayer[] {
  const tInfo = PEN_TOOL_INFO[profile.penTool];

  // ── Cuneiform: render every stroke as a filled wedge triangle ──
  if (tInfo.wedge) {
    return renderCuneiformWedge(stroke, profile, rnd);
  }

  // ── Sample the geometric primitive into dense samples ──
  const samples = samplesFor(stroke);
  if (samples.length < 2) return [];

  // ── Apply Perlin jitter (low-amplitude natural wobble) ──
  const amp = 0.6 + (1 - profile.strokeSpeed) * 0.4; // slower = looser hand
  const jittered = jitterSamples(samples, noise, amp);

  // ── Compute width per sample ──
  const weight = stroke.weight ?? "medium";
  const pfPoints: number[][] = jittered.map((p, i) => {
    const w = widthForSample(p, jittered[i - 1] ?? null, jittered[i + 1] ?? null, profile, weight);
    // perfect-freehand uses pressure-as-width when simulatePressure=false.
    // We pass our computed widths via the pressure channel and let `size`
    // be 1 so the final width is exactly `pressure × size`.
    return [p.x, p.y, w];
  });

  // ── perfect-freehand outline ──
  const outline = getStroke(pfPoints, {
    size: 1,
    thinning: 0,
    smoothing: 0.5,
    streamline: profile.penTool === "brush" ? 0.4 : 0.55,
    simulatePressure: false,
    last: true,
    start: { taper: tInfo.chisel ? 0 : 4, cap: true },
    end:   { taper: tInfo.chisel ? 0 : (profile.penTool === "brush" ? 12 : 6), cap: true },
  });
  const d = polygonToSvgPath(outline);
  if (!d) return [];

  const layers: InkLayer[] = [];

  // Slight per-stroke alpha jitter so the script doesn't look stamped.
  const alpha = clamp(1 - rnd() * profile.inkAlphaJitter, 0.7, 1.0);
  layers.push({ d, fill: profile.inkColor, opacity: alpha });

  // ── Pen-touch-down dot at the start of the stroke ──
  if (profile.penTool === "qalam" || profile.penTool === "quill" || profile.penTool === "reed") {
    const head = jittered[0];
    const r = (tInfo.baseWidth * profile.scale) * 0.32 + 0.2;
    layers.push({
      d: circlePath(head.x, head.y, r),
      fill: profile.inkPool,
      opacity: 0.65,
    });
  }

  // ── Quill stutter: occasional skipped segments rendered as half-opacity gaps ──
  if (profile.penTool === "quill") {
    // Find a couple of mid-stroke spots where the quill skipped.
    const gapAlpha = 0.35;
    const stutterCount = jittered.length > 14 ? 2 : 1;
    for (let k = 0; k < stutterCount; k++) {
      const idx = Math.floor(jittered.length * (0.25 + 0.5 * rnd()));
      const p = jittered[idx];
      if (!p) continue;
      const r = tInfo.baseWidth * profile.scale * 0.55;
      layers.push({
        d: circlePath(p.x, p.y, r),
        fill: profile.paperColor,
        opacity: gapAlpha,
      });
    }
  }

  return layers;
}

// ── Cuneiform wedge ───────────────────────────────────────────────────────

function renderCuneiformWedge(
  s: ConlangStroke,
  profile: GlyphRenderProfile,
  rnd: () => number,
): InkLayer[] {
  // Walk one or more wedges along the stroke geometry. A line stroke
  // becomes a single wedge; a curve/arc becomes 3-5 small wedges along
  // its sampled path so circular shapes still read as "carved".
  const samples = samplesFor(s, 0.18);
  if (samples.length < 2) return [];

  const wedges: { ax: number; ay: number; bx: number; by: number }[] = [];
  if (s.type === "line" || s.type === "mark" || s.type === "dot") {
    // single wedge
    wedges.push({ ax: samples[0].x, ay: samples[0].y, bx: samples[samples.length - 1].x, by: samples[samples.length - 1].y });
  } else {
    const step = Math.max(1, Math.floor(samples.length / 4));
    for (let i = 0; i + step < samples.length; i += step) {
      wedges.push({ ax: samples[i].x, ay: samples[i].y, bx: samples[i + step].x, by: samples[i + step].y });
    }
  }

  const tInfo = PEN_TOOL_INFO[profile.penTool];
  const halfFat = tInfo.baseWidth * profile.scale * 0.6;
  const layers: InkLayer[] = [];
  for (const w of wedges) {
    const dx = w.bx - w.ax, dy = w.by - w.ay;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len; // unit perpendicular
    const fx1 = w.ax + nx * halfFat, fy1 = w.ay + ny * halfFat;
    const fx2 = w.ax - nx * halfFat, fy2 = w.ay - ny * halfFat;
    const d = `M ${round(fx1)} ${round(fy1)} L ${round(fx2)} ${round(fy2)} L ${round(w.bx)} ${round(w.by)} Z`;
    const alpha = clamp(0.92 - rnd() * profile.inkAlphaJitter, 0.7, 1.0);
    layers.push({ d, fill: profile.inkColor, opacity: alpha });
  }
  return layers;
}

function circlePath(cx: number, cy: number, r: number): string {
  return `M ${round(cx - r)} ${round(cy)} a ${round(r)} ${round(r)} 0 1 0 ${round(r * 2)} 0 a ${round(r)} ${round(r)} 0 1 0 ${round(-r * 2)} 0 Z`;
}

// ── Top-level renderer: ConlangStroke[] → all ink layers + viewBox ────────

export interface RenderedGlyph {
  layers: InkLayer[];
  viewBox: string;        // "0 0 100 100"
  width: number;
  height: number;
}

export function renderGlyph(
  strokes: ConlangStroke[],
  profile: GlyphRenderProfile,
): RenderedGlyph {
  const seedInt = Math.max(1, Math.floor(profile.jitterSeed * 0xFFFFFFFF));
  const rnd = mulberry32(seedInt);
  const noise = createNoise2D(mulberry32(seedInt ^ 0x9e3779b9));

  const out: InkLayer[] = [];
  for (const s of strokes) {
    const layers = renderStroke(s, profile, noise, rnd);
    for (const l of layers) out.push(l);
  }
  return { layers: out, viewBox: "0 0 100 100", width: 100, height: 100 };
}

// ── Standalone SVG string (used by PDF rasterizer + Export-glyph button) ──
//
// Embeds the paper background, defs, and all ink layers in one self-contained
// document so it can be copied to clipboard, downloaded, or rendered into an
// off-screen <img> for canvas conversion.

export function renderGlyphToStandaloneSvg(
  strokes: ConlangStroke[],
  profile: GlyphRenderProfile,
  size: number = 100,
): string {
  const r = renderGlyph(strokes, profile);
  const paper = PAPER_INFO[profile.paperStyle];
  const filterId = `paper-${profile.paperStyle}`;
  const tilt = profile.handTiltDeg.toFixed(2);
  const layers = r.layers
    .map(l => `<path d="${l.d}" fill="${l.fill}" fill-opacity="${l.opacity.toFixed(3)}"/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${r.viewBox}">
<defs>
<filter id="${filterId}" x="0" y="0" width="100%" height="100%">
<feTurbulence type="fractalNoise" baseFrequency="${paper.grainFreq}" numOctaves="2" seed="${Math.floor(profile.jitterSeed * 999)}"/>
<feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${paper.grainAlpha} 0"/>
<feComposite in2="SourceGraphic" operator="in"/>
</filter>
</defs>
<rect width="100" height="100" fill="${paper.bg}"/>
<rect width="100" height="100" fill="${paper.accent}" filter="url(#${filterId})" opacity="0.55"/>
<g transform="rotate(${tilt} 50 50)" style="mix-blend-mode: multiply">${layers}</g>
</svg>`;
}

// ── React component ───────────────────────────────────────────────────────
//
// `<HandwrittenGlyph>` is the drop-in replacement for the inline
// `<svg><path d=…/></svg>` patterns scattered across conlang-studio.tsx,
// notebook.tsx, and glyph.tsx. It memoizes the rendered layers per
// (strokes, profile) so repeatedly mounting cards doesn't recompute the
// same outline polygons.

export interface HandwrittenGlyphProps {
  strokes: ConlangStroke[] | undefined;
  profile: GlyphRenderProfile;
  size: number;
  /** When true, render paper background + grain. False = transparent (for inline). */
  paper?: boolean;
  className?: string;
  /** Fallback raw SVG path (`svgPath`) for legacy data without strokes. */
  fallbackSvgPath?: string;
  ariaLabel?: string;
}

export function HandwrittenGlyph({
  strokes,
  profile,
  size,
  paper = true,
  className,
  fallbackSvgPath,
  ariaLabel,
}: HandwrittenGlyphProps) {
  const filterId = useId();

  const rendered = useMemo(() => {
    if (!strokes || !strokes.length) return null;
    try {
      return renderGlyph(strokes, profile);
    } catch (err) {
      // Defensive: never let a corrupt stroke kill the whole alphabet grid.
      // eslint-disable-next-line no-console
      console.warn("[glyph-render] renderGlyph failed:", err);
      return null;
    }
  }, [strokes, profile]);

  const paperInfo = PAPER_INFO[profile.paperStyle];
  const tilt = profile.handTiltDeg.toFixed(2);

  // ── Fallback path: legacy data with svgPath but no strokes array ──
  if (!rendered) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        className={className}
        role={ariaLabel ? "img" : undefined}
        aria-label={ariaLabel}
      >
        {paper && <rect width="100" height="100" fill={paperInfo.bg} />}
        {fallbackSvgPath && (
          <g transform={`rotate(${tilt} 50 50)`}>
            <path d={fallbackSvgPath} stroke={profile.inkColor} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        )}
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={rendered.viewBox}
      className={className}
      role={ariaLabel ? "img" : undefined}
      aria-label={ariaLabel}
    >
      {paper && (
        <>
          <defs>
            <filter id={filterId} x="0" y="0" width="100%" height="100%">
              <feTurbulence
                type="fractalNoise"
                baseFrequency={paperInfo.grainFreq}
                numOctaves={2}
                seed={Math.floor(profile.jitterSeed * 999)}
              />
              <feColorMatrix values={`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${paperInfo.grainAlpha} 0`} />
              <feComposite in2="SourceGraphic" operator="in" />
            </filter>
          </defs>
          <rect width="100" height="100" fill={paperInfo.bg} />
          <rect width="100" height="100" fill={paperInfo.accent} filter={`url(#${filterId})`} opacity={0.55} />
        </>
      )}
      <g transform={`rotate(${tilt} 50 50)`} style={{ mixBlendMode: "multiply" }}>
        {rendered.layers.map((l, i) => (
          <path key={i} d={l.d} fill={l.fill} fillOpacity={l.opacity} />
        ))}
      </g>
    </svg>
  );
}

// ── Pen-style badge component ─────────────────────────────────────────────

export function PenStyleBadge({ profile, className }: { profile: GlyphRenderProfile; className?: string }) {
  const info = PEN_TOOL_INFO[profile.penTool];
  return (
    <span
      className={
        "inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-medium tracking-wide " +
        "bg-violet-500/10 text-violet-700 dark:text-violet-300 border border-violet-500/20 " +
        (className ?? "")
      }
      title={`${info.label} — ${info.vibe}`}
      data-testid="badge-pen-style"
    >
      {info.label}
    </span>
  );
}
