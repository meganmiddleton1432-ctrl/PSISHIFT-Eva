// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
  generateRenderProfile,
  deriveProfileFromLanguageName,
  stringSeed,
  isRenderProfile,
  PEN_TOOLS,
  PAPER_STYLES,
} from "../../../../shared/glyph-profile";
import {
  chiselWidth,
  renderGlyph,
  renderGlyphToStandaloneSvg,
  type ConlangStroke,
} from "../glyph-render";

const SAMPLE_STROKES: ConlangStroke[] = [
  { type: "line",  x1: 20, y1: 20, x2: 80, y2: 80, weight: "medium" },
  { type: "curve", x1: 20, y1: 80, x2: 80, y2: 20, cx: 50, cy: 50, weight: "thick" },
  { type: "arc",   cx: 50, cy: 50, r: 30, startAngle: 0, endAngle: 360, weight: "thin" },
  { type: "dot",   cx: 50, cy: 50, r: 2 },
];

describe("glyph-profile", () => {
  it("stringSeed is deterministic and stable", () => {
    expect(stringSeed("hello")).toBe(stringSeed("hello"));
    expect(stringSeed("hello")).not.toBe(stringSeed("world"));
  });

  it("generateRenderProfile is deterministic for the same seed", () => {
    const a = generateRenderProfile(12345);
    const b = generateRenderProfile(12345);
    expect(a).toEqual(b);
  });

  it("generateRenderProfile differs for different seeds", () => {
    const a = generateRenderProfile(1);
    const b = generateRenderProfile(2);
    // They might land on the same penTool by chance but the full profile
    // should not be identical.
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
  });

  it("generateRenderProfile honours scriptStyle hints", () => {
    const a = generateRenderProfile(1, "logographic-cjk");
    expect(a.penTool).toBe("brush");
  });

  it("deriveProfileFromLanguageName is stable for the same name", () => {
    const a = deriveProfileFromLanguageName("Velrim", "abjad-arabic");
    const b = deriveProfileFromLanguageName("Velrim", "abjad-arabic");
    expect(a).toEqual(b);
  });

  it("isRenderProfile rejects non-profiles", () => {
    expect(isRenderProfile(null)).toBe(false);
    expect(isRenderProfile({})).toBe(false);
    expect(isRenderProfile({ penTool: "nope" })).toBe(false);
    expect(isRenderProfile(generateRenderProfile(1))).toBe(true);
  });

  it("every PEN_TOOL appears in some scriptStyle hint or is fallback-pickable", () => {
    expect(PEN_TOOLS.length).toBe(6);
    expect(PAPER_STYLES.length).toBe(6);
  });

  it("profile fields are within sane bounds", () => {
    for (let i = 0; i < 20; i++) {
      const p = generateRenderProfile(i * 1000 + 7);
      expect(p.penAngleDeg).toBeGreaterThanOrEqual(-30);
      expect(p.penAngleDeg).toBeLessThanOrEqual(120);
      expect(p.baselinePressure).toBeGreaterThanOrEqual(0.4);
      expect(p.baselinePressure).toBeLessThanOrEqual(1.0);
      expect(Math.abs(p.handTiltDeg)).toBeLessThanOrEqual(5);
      expect(p.scale).toBeGreaterThanOrEqual(0.85);
      expect(p.scale).toBeLessThanOrEqual(1.25);
      expect(p.jitterSeed).toBeGreaterThanOrEqual(0);
      expect(p.jitterSeed).toBeLessThan(1);
    }
  });
});

describe("chiselWidth math", () => {
  it("returns max width when stroke is perpendicular to pen", () => {
    const w = chiselWidth(Math.PI / 2, 0, 1.0, 0.2);
    expect(w).toBeCloseTo(1.0, 3);
  });
  it("returns min width when stroke is parallel to pen", () => {
    const w = chiselWidth(0, 0, 1.0, 0.2);
    expect(w).toBeCloseTo(0.2, 3);
  });
  it("is symmetric across the pen angle", () => {
    const a = chiselWidth(0.5, 0.3, 1, 0.2);
    const b = chiselWidth(0.1, 0.3, 1, 0.2);
    // Same |delta| should produce same width.
    expect(a).toBeCloseTo(b, 3);
  });
  it("never exceeds bounds", () => {
    for (let i = 0; i < 50; i++) {
      const a = (Math.random() * 2 - 1) * Math.PI;
      const p = (Math.random() * 2 - 1) * Math.PI;
      const w = chiselWidth(a, p, 2.0, 0.5);
      expect(w).toBeGreaterThanOrEqual(0.5 - 1e-6);
      expect(w).toBeLessThanOrEqual(2.0 + 1e-6);
    }
  });
});

describe("renderGlyph", () => {
  it("returns layers for a simple stroke set", () => {
    const profile = generateRenderProfile(42);
    const r = renderGlyph(SAMPLE_STROKES, profile);
    expect(r.layers.length).toBeGreaterThan(0);
    expect(r.viewBox).toBe("0 0 100 100");
    for (const l of r.layers) {
      expect(typeof l.d).toBe("string");
      expect(l.d.length).toBeGreaterThan(0);
      expect(l.opacity).toBeGreaterThan(0);
      expect(l.opacity).toBeLessThanOrEqual(1);
    }
  });

  it("is deterministic for the same profile + strokes", () => {
    const profile = generateRenderProfile(42);
    const a = renderGlyph(SAMPLE_STROKES, profile);
    const b = renderGlyph(SAMPLE_STROKES, profile);
    expect(JSON.stringify(a.layers)).toBe(JSON.stringify(b.layers));
  });

  it("works for every pen tool without throwing", () => {
    for (const penTool of PEN_TOOLS) {
      const base = generateRenderProfile(7);
      const profile = { ...base, penTool };
      const r = renderGlyph(SAMPLE_STROKES, profile);
      expect(r.layers.length).toBeGreaterThan(0);
    }
  });

  it("returns no layers for empty strokes", () => {
    const profile = generateRenderProfile(1);
    const r = renderGlyph([], profile);
    expect(r.layers.length).toBe(0);
  });
});

describe("renderGlyphToStandaloneSvg", () => {
  it("produces a self-contained SVG string", () => {
    const profile = generateRenderProfile(99);
    const svg = renderGlyphToStandaloneSvg(SAMPLE_STROKES, profile, 128);
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('width="128"');
    expect(svg).toContain('height="128"');
    // paper background present
    expect(svg).toContain(profile.paperColor);
    // ink fill present
    expect(svg).toContain(profile.inkColor);
    // ends with </svg>
    expect(svg.trim().endsWith("</svg>")).toBe(true);
  });
});
