// Hand-drawn glyph render profile.
//
// A profile locks the visual character of every glyph in a single conlang
// so they look like they came from the same writer with the same tool on
// the same paper. The profile is generated once when a language is created
// (or deterministically derived from the language name for legacy languages
// that predate this system) and stored on the studio record.
//
// All randomness is seeded so re-rendering the same glyph with the same
// profile is pixel-stable.

export const PEN_TOOLS = [
  "reed",       // Arabic/Hebrew calligraphy reed pen — chisel-tip, dry, sharp
  "qalam",      // Persian/Asian bamboo qalam — chisel-tip with mild flex
  "flex-nib",   // Modern calligraphy flex pen — pressure-driven width
  "brush",      // East Asian brush — pressure + tilt, kasure dry-brush
  "quill",      // Medieval quill — square-cut, occasional ink stutter
  "cuneiform",  // Carved/etched wedge strokes — sharp, no bleed
] as const;
export type PenTool = (typeof PEN_TOOLS)[number];

export const PAPER_STYLES = [
  "cream",      // warm cream stationery
  "parchment",  // aged parchment, runic
  "rice",       // rice paper, soft
  "vellum",     // vellum, smooth tan
  "ledger",     // light ledger, faint blue lines
  "clay",       // clay tablet, warm tan
] as const;
export type PaperStyle = (typeof PAPER_STYLES)[number];

export interface GlyphRenderProfile {
  /** Tool the AI/writer is using for this language. */
  penTool: PenTool;
  /** Pen angle in degrees (chisel tools only). 0 = horizontal cut. */
  penAngleDeg: number;
  /** Baseline pressure (0.4..1.0). Higher = thicker default ink. */
  baselinePressure: number;
  /** Tiny rotation applied to every glyph (-5..5 deg) — natural slant. */
  handTiltDeg: number;
  /** Ink fill color (hex). */
  inkColor: string;
  /** Slightly darker tint used for stroke joins / pen-down dots. */
  inkPool: string;
  /** Saturation jitter amplitude (0..0.2). 0 = constant opacity. */
  inkAlphaJitter: number;
  /** Paper style key. */
  paperStyle: PaperStyle;
  /** Paper background color (hex). */
  paperColor: string;
  /** Paper grain accent color (hex). */
  paperAccent: string;
  /** Master jitter seed (0..1) for Perlin-like noise. */
  jitterSeed: number;
  /** Stroke-speed multiplier (0.6..1.4). Slower = wetter ink. */
  strokeSpeed: number;
  /** Per-language stroke-width scale (0.85..1.25). */
  scale: number;
  /** Schema version so we can migrate old profiles. */
  v: 1;
}

// ── Pen-tool metadata for UI labels and pickers ────────────────────────────

export interface PenToolInfo {
  label: string;
  origin: string;       // short heritage description ("Arabic / Hebrew")
  vibe: string;         // 1-line vibe description
  defaultAngle: number; // chisel tools use this
  /** Multiplier applied to baseline stroke width when rendering. */
  baseWidth: number;
  /** Multiplier applied to pressure -> width mapping. */
  pressureGain: number;
  /** Whether this tool's width depends on stroke-vs-pen-angle (chisel). */
  chisel: boolean;
  /** Whether this tool is rendered as wedge triangles instead of ribbons. */
  wedge: boolean;
}

export const PEN_TOOL_INFO: Record<PenTool, PenToolInfo> = {
  reed: {
    label: "Reed Pen",
    origin: "Arabic / Hebrew",
    vibe: "Sharp, dry, dark — every angle reads like calligraphy.",
    defaultAngle: 45,
    baseWidth: 4.2,
    pressureGain: 0.4,
    chisel: true,
    wedge: false,
  },
  qalam: {
    label: "Bamboo Qalam",
    origin: "Persian / South Asian",
    vibe: "Soft chisel with mild flex; flowing curves with bamboo character.",
    defaultAngle: 35,
    baseWidth: 4.6,
    pressureGain: 0.55,
    chisel: true,
    wedge: false,
  },
  "flex-nib": {
    label: "Flex Nib Pen",
    origin: "Western calligraphy",
    vibe: "Pressure-driven contrast; ornate cursive feel.",
    defaultAngle: 0,
    baseWidth: 3.4,
    pressureGain: 1.05,
    chisel: false,
    wedge: false,
  },
  brush: {
    label: "Sumi Brush",
    origin: "East Asian",
    vibe: "Fluid, expressive, with kasure dry-brush at speed.",
    defaultAngle: 0,
    baseWidth: 5.2,
    pressureGain: 1.25,
    chisel: false,
    wedge: false,
  },
  quill: {
    label: "Feather Quill",
    origin: "Medieval European",
    vibe: "Square-cut nib; occasional skip and sepia warmth.",
    defaultAngle: 30,
    baseWidth: 3.6,
    pressureGain: 0.45,
    chisel: true,
    wedge: false,
  },
  cuneiform: {
    label: "Carved Wedge",
    origin: "Mesopotamian",
    vibe: "Wedge-shaped stylus presses into clay — sacred, lapidary.",
    defaultAngle: 60,
    baseWidth: 4.8,
    pressureGain: 0,
    chisel: false,
    wedge: true,
  },
};

export interface PaperInfo {
  label: string;
  bg: string;       // background fill
  accent: string;   // grain accent
  /** SVG turbulence base frequency for grain texture. */
  grainFreq: number;
  /** Grain opacity (0..1). */
  grainAlpha: number;
}

export const PAPER_INFO: Record<PaperStyle, PaperInfo> = {
  cream:     { label: "Warm Cream",    bg: "#faf6ee", accent: "#c9b079", grainFreq: 0.9, grainAlpha: 0.06 },
  parchment: { label: "Aged Parchment", bg: "#efe4cf", accent: "#7a5a2a", grainFreq: 1.4, grainAlpha: 0.10 },
  rice:      { label: "Rice Paper",    bg: "#f7f1e2", accent: "#a08a55", grainFreq: 1.7, grainAlpha: 0.07 },
  vellum:    { label: "Vellum",        bg: "#f3ead4", accent: "#806440", grainFreq: 1.1, grainAlpha: 0.05 },
  ledger:    { label: "Pale Ledger",   bg: "#f5f5ee", accent: "#7d8b9a", grainFreq: 0.7, grainAlpha: 0.04 },
  clay:      { label: "Clay Tablet",   bg: "#c9b18c", accent: "#5a4a30", grainFreq: 1.3, grainAlpha: 0.18 },
};

// Curated ink palettes per pen tool. Profile generator picks one from the
// associated tool's palette so reed pens reach for iron-gall / oxblood,
// while brushes reach for sumi black / deep walnut, etc.
const INK_BY_TOOL: Record<PenTool, string[]> = {
  reed:        ["#1a1a2e", "#211a14", "#3b1010", "#15151c", "#2a1414"],
  qalam:       ["#0f0f0f", "#1c1610", "#2c1d12", "#1a1a26", "#241a10"],
  "flex-nib":  ["#0c1330", "#161a2e", "#1d1408", "#0a0a0a", "#23161e"],
  brush:       ["#000000", "#0a0a0a", "#10100a", "#181010", "#0a0a08"],
  quill:       ["#5a3a1a", "#3a2410", "#1f1410", "#4a2a14", "#2c1808"],
  cuneiform:   ["#3a3328", "#2a241c", "#3d2e1c", "#2e2e2e", "#2a1f12"],
};

// Recommended paper pairings per pen tool.
const PAPER_BY_TOOL: Record<PenTool, PaperStyle[]> = {
  reed:        ["parchment", "cream", "vellum"],
  qalam:       ["cream", "parchment", "rice"],
  "flex-nib":  ["cream", "ledger", "vellum"],
  brush:       ["rice", "cream", "vellum"],
  quill:       ["parchment", "vellum", "cream"],
  cuneiform:   ["clay"],
};

// Maps a 17-key script style hint (the existing `scriptStyle` field on
// ConlangStudioData) to a *preferred* pen tool. The profile generator
// uses this as a soft hint rather than a strict rule so re-rolling the
// hand still gives you a different-but-coherent feel.
const SCRIPT_STYLE_HINT: Record<string, PenTool[]> = {
  "abjad-arabic":      ["reed", "qalam"],
  "abjad-hebrew":      ["reed", "quill"],
  "abugida-indic":     ["qalam", "flex-nib"],
  "syllabary-jp":      ["brush", "qalam"],
  "logographic-cjk":   ["brush"],
  "alphabetic-latin":  ["flex-nib", "quill"],
  "alphabetic-cyrillic": ["quill", "flex-nib"],
  "alphabetic-greek":  ["reed", "quill"],
  "syllabic-tibetan":  ["qalam", "reed"],
  "syllabic-ethiopic": ["quill", "reed"],
  "featural-block":    ["cuneiform", "reed"],
  "featural-curve":    ["flex-nib", "qalam"],
  "logographic-mayan": ["cuneiform", "brush"],
  "runic":             ["quill", "cuneiform"],
  "cursive-arabic":    ["reed", "qalam"],
  "cursive-roman":     ["flex-nib", "quill"],
};

// Deterministic 32-bit PRNG. Same seed -> same sequence.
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

// FNV-1a-like string hash → 32-bit integer.
export function stringSeed(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function pick<T>(arr: readonly T[], rnd: () => number): T {
  return arr[Math.floor(rnd() * arr.length) % arr.length];
}

/**
 * Generate a coherent render profile from a numeric seed and an optional
 * scriptStyle hint. The profile is fully deterministic for the same seed.
 */
export function generateRenderProfile(seed: number, scriptStyle?: string): GlyphRenderProfile {
  const rnd = mulberry32(seed | 0);
  // burn a few values so similar seeds don't produce nearly-identical profiles
  rnd(); rnd(); rnd();

  const hint = (scriptStyle && SCRIPT_STYLE_HINT[scriptStyle]) || PEN_TOOLS;
  const penTool = pick(hint, rnd);
  const tInfo = PEN_TOOL_INFO[penTool];

  // Pen angle: anchored at the tool default with up to ±15° randomness.
  const penAngleDeg = tInfo.chisel || tInfo.wedge
    ? Math.round(tInfo.defaultAngle + (rnd() - 0.5) * 30)
    : 0;

  const baselinePressure = 0.55 + rnd() * 0.35;             // 0.55..0.9
  const handTiltDeg = (rnd() - 0.5) * 6;                     // ~-3..3
  const inkColor = pick(INK_BY_TOOL[penTool], rnd);
  const inkPool = darken(inkColor, 0.22);
  const inkAlphaJitter = 0.04 + rnd() * 0.10;               // 0.04..0.14

  const paperStyle = pick(PAPER_BY_TOOL[penTool], rnd);
  const paperInfo = PAPER_INFO[paperStyle];

  return {
    penTool,
    penAngleDeg,
    baselinePressure,
    handTiltDeg,
    inkColor,
    inkPool,
    inkAlphaJitter,
    paperStyle,
    paperColor: paperInfo.bg,
    paperAccent: paperInfo.accent,
    jitterSeed: rnd(),
    strokeSpeed: 0.7 + rnd() * 0.7,                          // 0.7..1.4
    scale: 0.88 + rnd() * 0.32,                              // 0.88..1.20
    v: 1,
  };
}

/**
 * Deterministically derive a profile for a language that predates this
 * system (no profile saved on the record). The same languageName always
 * produces the same profile so the visual look stays stable.
 */
export function deriveProfileFromLanguageName(name: string, scriptStyle?: string): GlyphRenderProfile {
  const seed = stringSeed(`${name}::${scriptStyle ?? ""}`);
  return generateRenderProfile(seed, scriptStyle);
}

// Hex color darkening for ink-pool shade.
function darken(hex: string, amount: number): string {
  const m = /^#?([a-f0-9]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  let r = (n >> 16) & 0xff;
  let g = (n >> 8) & 0xff;
  let b = n & 0xff;
  r = Math.max(0, Math.round(r * (1 - amount)));
  g = Math.max(0, Math.round(g * (1 - amount)));
  b = Math.max(0, Math.round(b * (1 - amount)));
  return "#" + ((r << 16) | (g << 8) | b).toString(16).padStart(6, "0");
}

/**
 * Type-guard: confirms a value looks like a v1 GlyphRenderProfile.
 * Used at studio-load time to detect whether to backfill from the language
 * name or trust the saved profile.
 */
export function isRenderProfile(v: unknown): v is GlyphRenderProfile {
  if (!v || typeof v !== "object") return false;
  const p = v as Record<string, unknown>;
  return (
    typeof p.penTool === "string" &&
    PEN_TOOLS.includes(p.penTool as PenTool) &&
    typeof p.paperStyle === "string" &&
    PAPER_STYLES.includes(p.paperStyle as PaperStyle) &&
    typeof p.inkColor === "string" &&
    typeof p.paperColor === "string" &&
    typeof p.jitterSeed === "number"
  );
}
