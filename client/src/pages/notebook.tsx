import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  ArrowLeft, Plus, Trash2, ChevronLeft, ChevronRight, Download,
  Pen, Eraser, Brush, Highlighter, Pencil, Undo2, Redo2, FileText,
  Hand, PenTool, BookOpen, MessageCircle, Sparkles, Type, Brain,
  Volume2, Search, Check, X as XIcon, RefreshCcw, Languages,
  Feather, Wind, Edit3, Edit2, Droplet, Send, Library, Quote,
  Loader2, Play, Square,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import jsPDF from "jspdf";
import { CONVERSATIONAL_PHRASE_CATEGORIES } from "@/lib/conlang-phrases";
import { SHORT_STORY_CATEGORIES, type ShortStory } from "@/lib/conlang-stories";
import { SHORT_POEM_CATEGORIES, type ShortPoem } from "@/lib/conlang-poems";
import { speak as speakConlang, speakSequence, type SpeakSequenceHandle } from "@/lib/conlang-tts";
import { apiRequest } from "@/lib/queryClient";

type ToolKind =
  | "calligraphy" | "brush" | "marker" | "pencil" | "eraser"
  // East-Asian calligraphy brushes
  | "sumi" | "kaisho" | "gyosho" | "sosho"
  | "reisho" | "tensho" | "maobi";
type Mode = "write" | "chat" | "alphabet" | "handwriting" | "dictionary" | "phrases" | "stories" | "poems" | "particles" | "quiz";

// ── conlang studio data shapes (mirror of the studio types) ──────────────
interface StudioSymbol {
  id: string; romanization: string; meaning: string; phoneme: string;
  ttsText: string; category: string; svgPath: string;
}
interface DictionaryEntry {
  id: string; word: string; english: string; level: 1|2|3|4|5|6;
  partOfSpeech: string; pronunciation: string; symbolIds: string[];
  example?: { conlang: string; english: string };
}
interface Particle {
  id: string; symbolId: string; romanization: string; pronunciation: string;
  ttsText: string; function: string; whenToUse: string;
  position: string;
  examples?: { conlang: string; english: string }[];
}
interface ConlangStudioData {
  id: string; languageName: string; ttsLang: string;
  symbols: StudioSymbol[]; dictionary: DictionaryEntry[]; particles?: Particle[];
}

interface StrokePoint {
  x: number;
  y: number;
  p: number;     // pressure 0..1
  tx: number;    // tiltX  -90..90
  ty: number;    // tiltY  -90..90
}

interface Stroke {
  tool: ToolKind;
  color: string;
  size: number;
  opacity: number;
  points: StrokePoint[];
}

interface Page {
  id: string;
  strokes: Stroke[];
  redo: Stroke[];
}

// ── persistence ───────────────────────────────────────────────────────────
const STORAGE_KEY = "eva-notebook-v1";
function loadPages(): Page[] {
  if (typeof window === "undefined") return [{ id: pid(), strokes: [], redo: [] }];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [{ id: pid(), strokes: [], redo: [] }];
    const parsed = JSON.parse(raw) as Page[];
    if (!Array.isArray(parsed) || parsed.length === 0) return [{ id: pid(), strokes: [], redo: [] }];
    return parsed.map(p => ({ id: p.id || pid(), strokes: p.strokes || [], redo: [] }));
  } catch {
    return [{ id: pid(), strokes: [], redo: [] }];
  }
}
function pid() {
  return `p_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

// Pages are A4-ish portrait at a sensible logical resolution. Strokes are
// stored in *page coordinates* (CSS pixels of this logical page) so that
// the same drawing renders correctly at any device pixel ratio AND at the
// PDF export size.
const PAGE_W = 1240;   // ~ A4 portrait at 150dpi
const PAGE_H = 1754;

// ── stroke renderer ───────────────────────────────────────────────────────
function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke) {
  if (s.points.length === 0) return;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (s.tool === "eraser") {
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = "rgba(0,0,0,1)";
  } else {
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = s.opacity;
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
  }

  // Broad-nib chisel rendering — used by `calligraphy` (≈ -35° nib) and
  // by `reisho` (clerical script, ≈ 0° horizontal nib, slightly wider).
  if (s.tool === "calligraphy" || s.tool === "reisho") {
    const angleDeg = s.tool === "reisho" ? 0 : -35;
    const widthMul = s.tool === "reisho" ? 1.25 : 1.0;
    const nibAngle = (angleDeg * Math.PI) / 180;
    const cos = Math.cos(nibAngle);
    const sin = Math.sin(nibAngle);
    const baseHalf = (s.size * widthMul) / 2;

    for (let i = 1; i < s.points.length; i++) {
      const a = s.points[i - 1];
      const b = s.points[i];
      const pA = Math.max(0.15, a.p);
      const pB = Math.max(0.15, b.p);
      const hA = baseHalf * (0.5 + 1.5 * pA);
      const hB = baseHalf * (0.5 + 1.5 * pB);
      ctx.beginPath();
      ctx.moveTo(a.x - cos * hA, a.y - sin * hA);
      ctx.lineTo(a.x + cos * hA, a.y + sin * hA);
      ctx.lineTo(b.x + cos * hB, b.y + sin * hB);
      ctx.lineTo(b.x - cos * hB, b.y - sin * hB);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (s.tool === "marker") {
    // Highlighter: square cap, wide, low opacity, multiply for true overlap.
    ctx.globalCompositeOperation = "multiply";
    ctx.lineCap = "butt";
    ctx.lineJoin = "miter";
    ctx.lineWidth = s.size * 2.5;
    ctx.beginPath();
    const pts = s.points;
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) / 2;
      const my = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    if (pts.length > 1) {
      const last = pts[pts.length - 1];
      ctx.lineTo(last.x, last.y);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Round-brush family — variable-width strokes built from many small
  // segments so pressure modulates width along the stroke. The Asian
  // calligraphy brushes (sumi/kaisho/gyosho/sosho/tensho/maobi) are
  // variations on this same pipeline with different pressure curves and
  // optional features (taper to point, uniform width, split tip).
  const pts = s.points;
  type BrushParams = {
    pressureBase: number; pressureRange: number; widthMul: number;
    taper: number;        // 0 = no taper, >0 length (in points) to fade ends to a point
    uniform: boolean;     // ignore pressure entirely (tensho seal-script)
    split: boolean;       // double-track ink at high pressure (Chinese maobi)
    minWidth: number;
  };
  const params: BrushParams = (() => {
    switch (s.tool) {
      case "pencil": return { pressureBase: 0.6,  pressureRange: 0.4, widthMul: 0.7, taper: 0,  uniform: false, split: false, minWidth: 0.5 };
      case "brush":  return { pressureBase: 0.25, pressureRange: 1.0, widthMul: 1.0, taper: 0,  uniform: false, split: false, minWidth: 0.5 };
      case "eraser": return { pressureBase: 0.25, pressureRange: 1.0, widthMul: 1.0, taper: 0,  uniform: false, split: false, minWidth: 0.5 };
      // Sumi-e: very wide pressure dynamics, no taper — wet ink wash.
      case "sumi":   return { pressureBase: 0.10, pressureRange: 1.7, widthMul: 1.45, taper: 0,  uniform: false, split: false, minWidth: 0.5 };
      // Kaisho 楷書: regular script, controlled, mild taper at start/end.
      case "kaisho": return { pressureBase: 0.30, pressureRange: 1.2, widthMul: 1.10, taper: 4,  uniform: false, split: false, minWidth: 0.5 };
      // Gyosho 行書: semi-cursive, longer taper, more pressure swing.
      case "gyosho": return { pressureBase: 0.22, pressureRange: 1.4, widthMul: 1.20, taper: 7,  uniform: false, split: false, minWidth: 0.4 };
      // Sosho 草書: cursive grass script, very thin tails, long taper.
      case "sosho":  return { pressureBase: 0.05, pressureRange: 2.0, widthMul: 1.50, taper: 12, uniform: false, split: false, minWidth: 0.3 };
      // Tensho 篆書: seal script, uniform thickness, rounded.
      case "tensho": return { pressureBase: 1.00, pressureRange: 0.0, widthMul: 1.00, taper: 0,  uniform: true,  split: false, minWidth: 1.0 };
      // Maobi 毛笔: Chinese brush with split-hair tip at high pressure.
      case "maobi":  return { pressureBase: 0.20, pressureRange: 1.3, widthMul: 1.30, taper: 5,  uniform: false, split: true,  minWidth: 0.5 };
      default:       return { pressureBase: 0.25, pressureRange: 1.0, widthMul: 1.0, taper: 0,  uniform: false, split: false, minWidth: 0.5 };
    }
  })();

  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const pAvg = params.uniform ? 1 : Math.max(0.1, (a.p + b.p) / 2);
    let widthMod = params.pressureBase + params.pressureRange * pAvg;
    // Smooth taper toward stroke endpoints — distance is in segments, not
    // pixels, so very fast and very slow strokes both taper the same way.
    if (params.taper > 0 && pts.length > 2) {
      const distFromStart = i;
      const distFromEnd = pts.length - 1 - i;
      const dist = Math.min(distFromStart, distFromEnd);
      const taperFrac = Math.min(1, dist / params.taper);
      widthMod *= 0.18 + 0.82 * taperFrac;
    }
    const w = Math.max(params.minWidth, s.size * params.widthMul * widthMod);
    ctx.lineWidth = w;

    const drawSeg = (offX: number, offY: number) => {
      ctx.beginPath();
      if (i >= 2) {
        const prev = pts[i - 2];
        const mid1x = (prev.x + a.x) / 2 + offX;
        const mid1y = (prev.y + a.y) / 2 + offY;
        const mid2x = (a.x + b.x) / 2 + offX;
        const mid2y = (a.y + b.y) / 2 + offY;
        ctx.moveTo(mid1x, mid1y);
        ctx.quadraticCurveTo(a.x + offX, a.y + offY, mid2x, mid2y);
      } else {
        ctx.moveTo(a.x + offX, a.y + offY);
        ctx.lineTo(b.x + offX, b.y + offY);
      }
      ctx.stroke();
    };

    drawSeg(0, 0);

    // Maobi split-tip — when pressure is high the brush hairs separate
    // and lay down two narrower parallel tracks alongside the main one.
    if (params.split && pAvg > 0.45) {
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len; // unit normal
      const offset = w * 0.35;
      const splitW = w * 0.35;
      const prevAlpha = ctx.globalAlpha;
      ctx.globalAlpha = prevAlpha * 0.55;
      ctx.lineWidth = splitW;
      drawSeg(nx * offset, ny * offset);
      drawSeg(-nx * offset, -ny * offset);
      ctx.globalAlpha = prevAlpha;
      ctx.lineWidth = w;
    }
  }

  ctx.restore();
}

function drawAll(ctx: CanvasRenderingContext2D, page: Page, w: number, h: number) {
  ctx.clearRect(0, 0, w, h);
  // paper background
  ctx.fillStyle = "#fbfbf7";
  ctx.fillRect(0, 0, w, h);
  // faint ruled lines
  ctx.save();
  ctx.strokeStyle = "rgba(60,90,160,0.10)";
  ctx.lineWidth = 1;
  const lineGap = h / 32;
  for (let y = lineGap * 2; y < h - lineGap; y += lineGap) {
    ctx.beginPath(); ctx.moveTo(40, y); ctx.lineTo(w - 40, y); ctx.stroke();
  }
  // left margin line
  ctx.strokeStyle = "rgba(220,40,40,0.18)";
  ctx.beginPath(); ctx.moveTo(96, 0); ctx.lineTo(96, h); ctx.stroke();
  ctx.restore();

  for (const s of page.strokes) drawStroke(ctx, s);
}

// ── tool palette ──────────────────────────────────────────────────────────
const TOOLS: { id: ToolKind; label: string; icon: typeof Pen; defaultSize: number; defaultOpacity: number; maxSize?: number; group?: string }[] = [
  { id: "calligraphy", label: "Calligraphy", icon: PenTool,     defaultSize: 14, defaultOpacity: 1.0, group: "Western" },
  { id: "brush",       label: "Brush",       icon: Brush,       defaultSize: 6,  defaultOpacity: 1.0, group: "Western" },
  { id: "pencil",      label: "Pencil",      icon: Pencil,      defaultSize: 3,  defaultOpacity: 0.85, group: "Western" },
  { id: "marker",      label: "Highlighter", icon: Highlighter, defaultSize: 10, defaultOpacity: 0.35, group: "Western", maxSize: 28 },

  // ── Asian calligraphy brushes (East-Asian fude / maobi family) ──
  { id: "sumi",   label: "Sumi-e",  icon: Droplet, defaultSize: 18, defaultOpacity: 0.95, group: "Asian", maxSize: 60 },
  { id: "kaisho", label: "Kaisho",  icon: Edit3,   defaultSize: 12, defaultOpacity: 1.0,  group: "Asian", maxSize: 48 },
  { id: "gyosho", label: "Gyosho",  icon: Edit2,   defaultSize: 12, defaultOpacity: 0.95, group: "Asian", maxSize: 48 },
  { id: "sosho",  label: "Sosho",   icon: Wind,    defaultSize: 14, defaultOpacity: 0.95, group: "Asian", maxSize: 56 },
  { id: "reisho", label: "Reisho",  icon: Pen,     defaultSize: 14, defaultOpacity: 1.0,  group: "Asian", maxSize: 48 },
  { id: "tensho", label: "Tensho",  icon: Feather, defaultSize: 8,  defaultOpacity: 1.0,  group: "Asian", maxSize: 36 },
  { id: "maobi",  label: "Maobi",   icon: Brush,   defaultSize: 16, defaultOpacity: 0.95, group: "Asian", maxSize: 56 },

  { id: "eraser",      label: "Eraser",      icon: Eraser,      defaultSize: 24, defaultOpacity: 1.0, group: "Western", maxSize: 60 },
];

const SWATCHES = [
  "#1a1a1a", "#1d4ed8", "#0e7490", "#15803d", "#a16207",
  "#b45309", "#b91c1c", "#9333ea", "#db2777", "#475569",
  "#fde047", "#86efac",
];

export default function NotebookPage() {
  const { toast } = useToast();
  const [mode, setMode] = useState<Mode>("write");
  const [pages, setPages] = useState<Page[]>(loadPages);
  const [pageIdx, setPageIdx] = useState(0);
  const [tool, setTool] = useState<ToolKind>("calligraphy");

  // Conlang study data — fetched once and shared by Alphabet, Dictionary,
  // Phrases, Particles and Quiz tabs.
  const { data: studio, isLoading: studioLoading } = useQuery<ConlangStudioData>({
    queryKey: ["/api/studio/conlang"],
    staleTime: 60_000,
  });
  const [color, setColor] = useState("#1a1a1a");
  const [size, setSize] = useState(14);
  const [opacity, setOpacity] = useState(1.0);
  const [stylusOnly, setStylusOnly] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Persist whenever pages change (debounced via localStorage, dropping redo).
  useEffect(() => {
    try {
      const stripped = pages.map(p => ({ id: p.id, strokes: p.strokes, redo: [] }));
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stripped));
    } catch {/* quota exceeded — ignore */}
  }, [pages]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const liveStrokeRef = useRef<Stroke | null>(null);
  const drawingRef = useRef(false);
  const pointerIdRef = useRef<number | null>(null);
  const dprRef = useRef(1);
  const scaleRef = useRef(1); // CSS px / page px

  const page = pages[pageIdx];

  // Fit the canvas to its container (preserving aspect ratio), set DPR.
  const resize = useCallback(() => {
    const wrap = wrapperRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const rect = wrap.getBoundingClientRect();
    const aspect = PAGE_W / PAGE_H;
    let cssW = rect.width;
    let cssH = rect.width / aspect;
    if (cssH > rect.height) {
      cssH = rect.height;
      cssW = rect.height * aspect;
    }
    canvas.style.width  = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width  = Math.round(PAGE_W * dpr);
    canvas.height = Math.round(PAGE_H * dpr);
    dprRef.current = dpr;
    // logical drawing space is PAGE_W × PAGE_H — scale ctx accordingly
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawAll(ctx, page, PAGE_W, PAGE_H);
    }
    // CSS px → page px conversion (used when reading pointer events)
    scaleRef.current = PAGE_W / cssW;
  }, [page]);

  useEffect(() => {
    resize();
    const ro = new ResizeObserver(() => resize());
    if (wrapperRef.current) ro.observe(wrapperRef.current);
    window.addEventListener("orientationchange", resize);
    return () => {
      ro.disconnect();
      window.removeEventListener("orientationchange", resize);
    };
  }, [resize]);

  // Re-render when switching pages.
  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx) drawAll(ctx, page, PAGE_W, PAGE_H);
  }, [page, pageIdx]);

  // Sync size/opacity defaults when tool changes.
  useEffect(() => {
    const t = TOOLS.find(x => x.id === tool);
    if (!t) return;
    setSize(t.defaultSize);
    setOpacity(t.defaultOpacity);
  }, [tool]);

  // ── pointer handlers ───────────────────────────────────────────────────
  function eventToPagePoint(e: React.PointerEvent<HTMLCanvasElement>): StrokePoint {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const sx = (e.clientX - rect.left);
    const sy = (e.clientY - rect.top);
    const x = sx * scaleRef.current;
    const y = sy * scaleRef.current;
    // pressure: pen reports 0..1, mouse always 0.5, touch may be 0
    let p = e.pressure;
    if (e.pointerType === "mouse") p = 0.5;
    if (!p || p <= 0) p = e.pointerType === "pen" ? 0.05 : 0.5;
    return {
      x, y, p,
      tx: (e as any).tiltX ?? 0,
      ty: (e as any).tiltY ?? 0,
    };
  }

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (stylusOnly && e.pointerType !== "pen") return;
    e.preventDefault();
    (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
    pointerIdRef.current = e.pointerId;
    drawingRef.current = true;
    const pt = eventToPagePoint(e);
    const stroke: Stroke = {
      tool, color, size, opacity,
      points: [pt],
    };
    liveStrokeRef.current = stroke;
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx) drawStroke(ctx, stroke);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    if (e.pointerId !== pointerIdRef.current) return;
    if (stylusOnly && e.pointerType !== "pen") return;
    const live = liveStrokeRef.current;
    if (!live) return;

    // Coalesced events give us the "missing" sub-pointer samples Apple
    // Pencil generates between frames — essential for smooth high-speed
    // strokes and accurate pressure curves.
    const events: PointerEvent[] = (e.nativeEvent as any).getCoalescedEvents
      ? (e.nativeEvent as any).getCoalescedEvents()
      : [e.nativeEvent];
    const ctx = canvasRef.current?.getContext("2d");
    for (const ev of events) {
      const fakeReact = {
        clientX: ev.clientX, clientY: ev.clientY,
        pressure: ev.pressure, pointerType: ev.pointerType,
      } as any as React.PointerEvent<HTMLCanvasElement>;
      const pt = eventToPagePoint({
        ...fakeReact,
        currentTarget: e.currentTarget,
      } as any);
      pt.tx = (ev as any).tiltX ?? 0;
      pt.ty = (ev as any).tiltY ?? 0;
      live.points.push(pt);
    }
    if (ctx) {
      // Re-render only the tail of the live stroke, cheaply.
      // Easiest correct approach: redraw last segment using the full stroke.
      // For acceptable performance we redraw last 6 points only.
      const tailStart = Math.max(0, live.points.length - 8);
      const tailStroke: Stroke = { ...live, points: live.points.slice(tailStart) };
      drawStroke(ctx, tailStroke);
    }
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    if (e.pointerId !== pointerIdRef.current) return;
    drawingRef.current = false;
    pointerIdRef.current = null;
    try { (e.currentTarget as HTMLCanvasElement).releasePointerCapture(e.pointerId); } catch {}
    const live = liveStrokeRef.current;
    liveStrokeRef.current = null;
    if (!live || live.points.length === 0) return;
    setPages(prev => prev.map((p, i) =>
      i === pageIdx
        ? { ...p, strokes: [...p.strokes, live], redo: [] }
        : p
    ));
  };

  // ── page management ────────────────────────────────────────────────────
  const addPage = () => {
    setPages(prev => {
      const newPages = [...prev, { id: pid(), strokes: [], redo: [] }];
      return newPages;
    });
    setPageIdx(pages.length); // jump to new page
  };
  const deletePage = () => {
    if (pages.length <= 1) {
      // clearing the only page instead
      setPages([{ id: pid(), strokes: [], redo: [] }]);
      setPageIdx(0);
      return;
    }
    setPages(prev => prev.filter((_, i) => i !== pageIdx));
    setPageIdx(idx => Math.max(0, idx - (pageIdx === pages.length - 1 ? 1 : 0)));
  };
  const undo = () => {
    setPages(prev => prev.map((p, i) => {
      if (i !== pageIdx) return p;
      if (p.strokes.length === 0) return p;
      const last = p.strokes[p.strokes.length - 1];
      return { ...p, strokes: p.strokes.slice(0, -1), redo: [...p.redo, last] };
    }));
  };
  const redo = () => {
    setPages(prev => prev.map((p, i) => {
      if (i !== pageIdx) return p;
      if (p.redo.length === 0) return p;
      const last = p.redo[p.redo.length - 1];
      return { ...p, strokes: [...p.strokes, last], redo: p.redo.slice(0, -1) };
    }));
  };
  const clearPage = () => {
    if (!confirm("Clear this page?")) return;
    setPages(prev => prev.map((p, i) =>
      i === pageIdx ? { ...p, strokes: [], redo: [] } : p
    ));
  };

  // ── PDF export ─────────────────────────────────────────────────────────
  const exportPdf = async () => {
    setExporting(true);
    try {
      // Render every page to an offscreen canvas at PAGE_W×PAGE_H, then
      // pack as PNG into a jsPDF document sized to A4.
      const off = document.createElement("canvas");
      off.width = PAGE_W;
      off.height = PAGE_H;
      const octx = off.getContext("2d")!;
      const pdf = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
      const pdfW = pdf.internal.pageSize.getWidth();
      const pdfH = pdf.internal.pageSize.getHeight();

      for (let i = 0; i < pages.length; i++) {
        if (i > 0) pdf.addPage();
        drawAll(octx, pages[i], PAGE_W, PAGE_H);
        const dataUrl = off.toDataURL("image/jpeg", 0.92);
        pdf.addImage(dataUrl, "JPEG", 0, 0, pdfW, pdfH);
      }
      const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 16);
      pdf.save(`notebook_${ts}.pdf`);
      toast({ title: "PDF exported", description: `${pages.length} page${pages.length === 1 ? "" : "s"} saved.` });
    } catch (err) {
      console.error("PDF export failed", err);
      toast({ title: "PDF export failed", description: String(err), variant: "destructive" });
    } finally {
      setExporting(false);
    }
  };

  // ── render ─────────────────────────────────────────────────────────────
  const ToolIcon = TOOLS.find(t => t.id === tool)?.icon ?? Pen;

  return (
    <div className="flex flex-col bg-background" style={{ height: "100dvh" }} data-testid="page-notebook">

      {/* Header */}
      <header className="flex items-center gap-3 px-3 sm:px-4 py-2.5 border-b border-border/60 bg-background/95 backdrop-blur-md shrink-0">
        <Link href="/">
          <Button size="icon" variant="ghost" className="h-8 w-8" data-testid="link-back-home">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <FileText className="h-5 w-5 text-violet-400 shrink-0" />
        <div className="flex-1 min-w-0">
          <h1 className="font-semibold text-sm leading-none">Notebook</h1>
          <p className="text-[10px] text-muted-foreground mt-0.5 font-mono truncate">
            Page {pageIdx + 1} / {pages.length} · {page.strokes.length} stroke{page.strokes.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {mode === "write" && (
            <>
              <Button size="sm" variant="ghost" onClick={undo} disabled={page.strokes.length === 0}
                className="h-8 gap-1 text-xs" data-testid="button-undo">
                <Undo2 className="h-3.5 w-3.5" /><span className="hidden sm:inline">Undo</span>
              </Button>
              <Button size="sm" variant="ghost" onClick={redo} disabled={page.redo.length === 0}
                className="h-8 gap-1 text-xs" data-testid="button-redo">
                <Redo2 className="h-3.5 w-3.5" /><span className="hidden sm:inline">Redo</span>
              </Button>
              <Button size="sm" variant="default" onClick={exportPdf} disabled={exporting}
                className="h-8 gap-1.5 text-xs" data-testid="button-export-pdf">
                <Download className="h-3.5 w-3.5" />
                {exporting ? "Exporting…" : "Export PDF"}
              </Button>
            </>
          )}
          {mode !== "write" && (
            <Link href="/conlang-studio">
              <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" data-testid="link-open-studio">
                <Sparkles className="h-3.5 w-3.5" /><span className="hidden sm:inline">Open Studio</span>
              </Button>
            </Link>
          )}
        </div>
      </header>

      {/* Mode tab bar — switch between handwriting (Write) and conlang
          study panels (Alphabet / Dictionary / Phrases / Particles / Quiz). */}
      <div className="flex flex-wrap sm:flex-nowrap border-b border-border/50 bg-background shrink-0 sm:overflow-x-auto"
        style={{ WebkitOverflowScrolling: "touch" }} data-testid="mode-bar">
        {MODES.map(m => {
          const Icon = m.icon;
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              onClick={() => setMode(m.id)}
              className={`flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs border-b-2 whitespace-nowrap transition-all shrink-0 ${
                active
                  ? "border-violet-500 text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
              data-testid={`mode-${m.id}`}
            >
              <Icon className="h-3.5 w-3.5" />{m.label}
            </button>
          );
        })}
      </div>

      {mode === "write" && (
      <>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 px-3 sm:px-4 py-2 border-b border-border/40 bg-card/40 shrink-0">
        {/* Tools */}
        <div className="flex items-center gap-1 rounded-lg border border-border/60 bg-background/80 p-0.5">
          {TOOLS.map(t => {
            const Icon = t.icon;
            const active = tool === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTool(t.id)}
                className={`flex items-center gap-1 px-2 py-1.5 rounded text-xs transition-colors ${
                  active ? "bg-violet-500/20 text-violet-200" : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                }`}
                title={t.label}
                data-testid={`tool-${t.id}`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden md:inline">{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Size */}
        <div className="flex items-center gap-2 min-w-[140px]" data-testid="control-size">
          <ToolIcon className="h-3.5 w-3.5 text-muted-foreground" />
          <Slider value={[size]} min={1} max={(TOOLS.find(t => t.id === tool)?.maxSize) ?? 30}
            step={1} onValueChange={v => setSize(v[0])} className="w-24" />
          <span className="text-[10px] font-mono text-muted-foreground w-6 text-right">{size}</span>
        </div>

        {/* Opacity (hidden for eraser) */}
        {tool !== "eraser" && (
          <div className="flex items-center gap-2 min-w-[140px]" data-testid="control-opacity">
            <span className="text-[10px] text-muted-foreground">Opacity</span>
            <Slider value={[Math.round(opacity * 100)]} min={5} max={100} step={5}
              onValueChange={v => setOpacity(v[0] / 100)} className="w-24" />
            <span className="text-[10px] font-mono text-muted-foreground w-8 text-right">{Math.round(opacity * 100)}%</span>
          </div>
        )}

        {/* Color swatches (hidden for eraser) */}
        {tool !== "eraser" && (
          <div className="flex items-center gap-1 flex-wrap" data-testid="control-color">
            {SWATCHES.map(c => (
              <button
                key={c}
                onClick={() => setColor(c)}
                className={`w-6 h-6 rounded-full border-2 transition-transform ${
                  color === c ? "border-violet-400 scale-110" : "border-border/60 hover:border-foreground/40"
                }`}
                style={{ backgroundColor: c }}
                title={c}
                data-testid={`swatch-${c}`}
              />
            ))}
            <input
              type="color"
              value={color}
              onChange={e => setColor(e.target.value)}
              className="w-6 h-6 rounded cursor-pointer border-2 border-border/60 bg-transparent"
              title="Custom color"
              data-testid="input-color-custom"
            />
          </div>
        )}

        <div className="ml-auto flex items-center gap-3">
          {/* Stylus-only toggle */}
          <div className="flex items-center gap-1.5" data-testid="control-stylus-only">
            <Hand className="h-3.5 w-3.5 text-muted-foreground" />
            <Switch checked={stylusOnly} onCheckedChange={setStylusOnly} id="stylus-only"
              data-testid="switch-stylus-only" />
            <Label htmlFor="stylus-only" className="text-[10px] text-muted-foreground cursor-pointer whitespace-nowrap">
              Pencil only
            </Label>
          </div>
          <Button size="sm" variant="ghost" onClick={clearPage}
            className="h-8 gap-1 text-xs text-muted-foreground" data-testid="button-clear-page">
            <Trash2 className="h-3.5 w-3.5" /><span className="hidden sm:inline">Clear</span>
          </Button>
        </div>
      </div>

      {/* Canvas area */}
      <div className="flex-1 flex items-center justify-center bg-muted/20 overflow-hidden p-2 sm:p-4 relative" ref={wrapperRef}>
        <canvas
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          onPointerLeave={(e) => { if (drawingRef.current) finishStroke(e); }}
          className="rounded-md shadow-[0_4px_24px_rgba(0,0,0,0.3)] bg-[#fbfbf7]"
          style={{ touchAction: "none", cursor: tool === "eraser" ? "crosshair" : "crosshair" }}
          data-testid="canvas-notebook"
        />
        {stylusOnly && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-violet-500/15 border border-violet-400/40 text-[10px] text-violet-200 font-medium pointer-events-none"
            data-testid="badge-stylus-only">
            Pencil only — touch input ignored
          </div>
        )}
      </div>

      {/* Page navigator */}
      <div className="flex items-center gap-2 px-3 sm:px-4 py-2 border-t border-border/40 bg-card/40 shrink-0">
        <Button size="sm" variant="ghost" onClick={() => setPageIdx(i => Math.max(0, i - 1))}
          disabled={pageIdx === 0} className="h-8 gap-1 text-xs" data-testid="button-prev-page">
          <ChevronLeft className="h-3.5 w-3.5" /><span className="hidden sm:inline">Prev</span>
        </Button>
        <div className="flex-1 overflow-x-auto" data-testid="thumbnail-strip">
          <div className="flex items-center gap-1.5 justify-center min-w-min py-0.5">
            {pages.map((p, i) => (
              <button
                key={p.id}
                onClick={() => setPageIdx(i)}
                className={`shrink-0 px-2.5 py-1 rounded text-[11px] font-mono transition-all ${
                  i === pageIdx
                    ? "bg-violet-500/25 text-violet-100 ring-1 ring-violet-400/60"
                    : "bg-background/60 text-muted-foreground hover:text-foreground hover:bg-background/90 border border-border/40"
                }`}
                data-testid={`thumbnail-page-${i}`}
              >
                {i + 1}
                <span className="ml-1 text-[9px] opacity-70">({p.strokes.length})</span>
              </button>
            ))}
            <button
              onClick={addPage}
              className="shrink-0 px-2 py-1 rounded text-[11px] text-violet-300 hover:bg-violet-500/15 border border-dashed border-violet-400/40 flex items-center gap-1"
              data-testid="button-add-page"
            >
              <Plus className="h-3 w-3" /> Add page
            </button>
          </div>
        </div>
        <Button size="sm" variant="ghost" onClick={() => setPageIdx(i => Math.min(pages.length - 1, i + 1))}
          disabled={pageIdx >= pages.length - 1} className="h-8 gap-1 text-xs" data-testid="button-next-page">
          <span className="hidden sm:inline">Next</span><ChevronRight className="h-3.5 w-3.5" />
        </Button>
        <Button size="sm" variant="ghost" onClick={deletePage}
          className="h-8 gap-1 text-xs text-rose-400 hover:text-rose-300" data-testid="button-delete-page">
          <Trash2 className="h-3.5 w-3.5" /><span className="hidden sm:inline">Delete page</span>
        </Button>
      </div>
      </>
      )}

      {/* Conlang study panels */}
      {mode === "chat"        && <ChatPanel />}
      {mode === "alphabet"    && <AlphabetPanel    studio={studio} loading={studioLoading} />}
      {mode === "handwriting" && <HandwritingPanel studio={studio} loading={studioLoading} />}
      {mode === "dictionary"  && <DictionaryPanel  studio={studio} loading={studioLoading} />}
      {mode === "phrases"     && <PhrasesPanel     studio={studio} loading={studioLoading} />}
      {mode === "stories"     && <StoriesPanel     studio={studio} loading={studioLoading} />}
      {mode === "poems"       && <PoemsPanel       studio={studio} loading={studioLoading} />}
      {mode === "particles"   && <ParticlesPanel   studio={studio} loading={studioLoading} />}
      {mode === "quiz"        && <QuizPanel        studio={studio} loading={studioLoading} />}
    </div>
  );
}

// ── Mode tab definitions ──────────────────────────────────────────────────
const MODES: { id: Mode; label: string; icon: typeof Pen }[] = [
  { id: "write",       label: "Write",       icon: PenTool },
  { id: "chat",        label: "Chat",        icon: MessageCircle },
  { id: "alphabet",    label: "Alphabet",    icon: Type },
  { id: "handwriting", label: "Handwriting", icon: Feather },
  { id: "dictionary",  label: "Dictionary",  icon: BookOpen },
  { id: "phrases",     label: "Phrases",     icon: MessageCircle },
  { id: "stories",     label: "Stories",     icon: Library },
  { id: "poems",       label: "Poems",       icon: Quote },
  { id: "particles",   label: "Particles",   icon: Sparkles },
  { id: "quiz",        label: "Quiz",        icon: Brain },
];

// ── Chat panel (Eva chat experience embedded in the notebook) ─────────────
type ChatMsg = { id: string; role: "user" | "assistant"; content: string; timestamp: number };

function ChatPanel() {
  const { toast } = useToast();
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Restore prior session messages once on mount so the chat tab feels
  // continuous with the main app's chat (same /api/chat session id).
  useEffect(() => {
    try {
      const raw = localStorage.getItem("eva-notebook-chat-v1");
      if (raw) {
        const parsed = JSON.parse(raw) as ChatMsg[];
        if (Array.isArray(parsed)) setMessages(parsed.slice(-200));
      }
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    try { localStorage.setItem("eva-notebook-chat-v1", JSON.stringify(messages.slice(-200))); }
    catch { /* ignore quota errors */ }
  }, [messages]);

  // Auto-scroll to the bottom whenever messages change.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const chatMutation = useMutation({
    mutationFn: async (text: string) => {
      const res = await apiRequest("POST", "/api/chat", {
        message: text,
        history: messages.slice(-10).map(m => ({ role: m.role, content: m.content })),
      });
      // Real /api/chat shape (see ChatResponseWithMemory in shared/schema.ts):
      //   { message: { id, role, content, timestamp, ... }, state, historyPoint, memoryStats }
      // We tolerate string-shaped fallbacks just in case.
      return (await res.json()) as {
        message?: { id?: string; role?: "user" | "assistant"; content?: string; timestamp?: number } | string;
        response?: string;
        reply?: string;
      };
    },
    onSuccess: (data) => {
      let content = "";
      let assistantId = `a-${Date.now()}`;
      if (data && typeof data.message === "object" && data.message !== null) {
        content = data.message.content ?? "";
        if (data.message.id) assistantId = data.message.id;
      } else if (data && typeof data.message === "string") {
        content = data.message;
      } else if (data && typeof data.response === "string") {
        content = data.response;
      } else if (data && typeof data.reply === "string") {
        content = data.reply;
      }
      if (!content) content = "(no reply)";
      setMessages(prev => [
        ...prev,
        { id: assistantId, role: "assistant", content, timestamp: Date.now() },
      ]);
    },
    onError: (err: Error) => {
      toast({
        title: "Chat failed",
        description: err.message || "Could not reach Eva.",
        variant: "destructive",
      });
    },
  });

  function send() {
    const text = input.trim();
    if (!text || chatMutation.isPending) return;
    setMessages(prev => [
      ...prev,
      { id: `u-${Date.now()}`, role: "user", content: text, timestamp: Date.now() },
    ]);
    setInput("");
    chatMutation.mutate(text);
  }

  function clearChat() {
    setMessages([]);
    try { localStorage.removeItem("eva-notebook-chat-v1"); } catch { /* ignore */ }
  }

  return (
    <div className="flex-1 flex flex-col min-h-0" data-testid="panel-chat">
      <div className="flex items-center justify-between px-4 py-2 border-b">
        <div className="text-sm font-medium">Chat with Eva</div>
        <Button
          variant="ghost"
          size="sm"
          onClick={clearChat}
          disabled={messages.length === 0}
          data-testid="button-chat-clear"
        >
          <Trash2 className="h-3.5 w-3.5 mr-1" /> Clear
        </Button>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3" data-testid="list-chat-messages">
        {messages.length === 0 && (
          <div className="text-center text-sm text-muted-foreground py-12" data-testid="text-chat-empty">
            Start a conversation with Eva. Your messages stay in this notebook.
          </div>
        )}
        {messages.map(m => (
          <div
            key={m.id}
            className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
            data-testid={`message-${m.role}-${m.id}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words ${
                m.role === "user"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-foreground"
              }`}
            >
              {m.content}
            </div>
          </div>
        ))}
        {chatMutation.isPending && (
          <div className="flex justify-start" data-testid="status-chat-pending">
            <div className="bg-muted text-muted-foreground rounded-2xl px-3 py-2 text-sm">
              Eva is thinking…
            </div>
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => { e.preventDefault(); send(); }}
        className="flex items-end gap-2 px-4 py-3 border-t"
      >
        <textarea
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          rows={2}
          placeholder="Message Eva…  (Enter to send, Shift+Enter for newline)"
          className="flex-1 resize-none rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring min-h-[44px] max-h-[120px]"
          data-testid="input-chat"
        />
        <Button
          type="submit"
          disabled={!input.trim() || chatMutation.isPending}
          data-testid="button-chat-send"
        >
          <Send className="h-4 w-4 mr-1" /> Send
        </Button>
      </form>
    </div>
  );
}

// ── Shared empty state ────────────────────────────────────────────────────
function EmptyConlangState({ message, what }: { message: string; what: string }) {
  return (
    <div className="flex-1 flex items-center justify-center p-6" data-testid={`empty-${what}`}>
      <div className="max-w-md text-center space-y-3">
        <Sparkles className="h-10 w-10 mx-auto text-violet-400/60" />
        <h2 className="text-base font-semibold">No {what} yet</h2>
        <p className="text-sm text-muted-foreground">{message}</p>
        <Link href="/conlang-studio">
          <Button size="sm" className="gap-1.5 mt-2" data-testid={`button-go-studio-${what}`}>
            <Sparkles className="h-3.5 w-3.5" /> Open Conlang Studio
          </Button>
        </Link>
      </div>
    </div>
  );
}

// ── Glyph SVG renderer (shared by Alphabet / Dictionary / Quiz panels) ────
function Glyph({ svgPath, size = 64, className = "" }: { svgPath: string; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden>
      <path d={svgPath} stroke="currentColor" strokeWidth={4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ── Alphabet panel ────────────────────────────────────────────────────────
function AlphabetPanel({ studio, loading }: { studio?: ConlangStudioData; loading: boolean }) {
  if (loading) return <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">Loading…</div>;
  const symbols = studio?.symbols ?? [];
  if (symbols.length === 0) {
    return <EmptyConlangState what="alphabet" message="Generate your conlang's symbols in the studio first, then they'll show up here." />;
  }
  return (
    <ScrollArea className="flex-1">
      <div className="p-4 max-w-6xl mx-auto">
        <div className="mb-4">
          <h2 className="font-semibold text-base">Alphabet of {studio?.languageName || "your conlang"}</h2>
          <p className="text-xs text-muted-foreground">{symbols.length} letter{symbols.length === 1 ? "" : "s"} — tap any glyph to hear it spoken.</p>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
          {symbols.map(s => (
            <button
              key={s.id}
              onClick={() => speakConlang(s.ttsText || s.romanization, studio?.ttsLang || "en-US")}
              className="group flex flex-col items-center gap-1 p-3 rounded-xl border border-border/40 bg-card/60 hover:border-violet-400/40 hover:bg-violet-500/10 transition-all"
              data-testid={`alphabet-symbol-${s.id}`}
            >
              <Glyph svgPath={s.svgPath} size={56} className="text-foreground" />
              <div className="text-[10px] font-mono text-violet-200 truncate w-full text-center">{s.romanization}</div>
              <div className="text-[10px] text-muted-foreground truncate w-full text-center">{s.meaning}</div>
            </button>
          ))}
        </div>
      </div>
    </ScrollArea>
  );
}

// ── Handwriting panel ─────────────────────────────────────────────────────
// Shows worked examples of how the conlang would look HAND-WRITTEN: each
// glyph picks up a tiny seeded rotation, scale, offset and stroke-weight
// jitter so a passage reads as a person inking the script onto paper, not
// a vector font. "Reroll" picks a new seed; the style toggle swaps between
// fine-pen and broad-brush stroke widths.
function seededHwRand(seed: number): () => number {
  let s = (seed | 0) >>> 0 || 1;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type HwStyle = "pen" | "brush" | "quill";

interface HwGlyphProps {
  svgPath: string;
  size?: number;
  seed: number;
  style: HwStyle;
  className?: string;
}

function HandwrittenGlyph({ svgPath, size = 64, seed, style, className = "" }: HwGlyphProps) {
  const r = seededHwRand(seed);
  // Per-glyph natural variation — kept small so the glyph stays readable.
  const rot   = (r() - 0.5) * 7;       // ±3.5° rotation
  const scale = 0.9  + r() * 0.18;     // 0.9..1.08
  const dx    = (r() - 0.5) * 4;       // ±2 px
  const dy    = (r() - 0.5) * 4;       // ±2 px
  // Style controls base stroke weight + per-glyph jitter range.
  const baseW = style === "pen" ? 2.6 : style === "quill" ? 3.4 : 4.6;
  const wJit  = (r() - 0.5) * (style === "brush" ? 1.8 : 1.0);
  const sw    = Math.max(1.6, baseW + wJit);
  // Random "ink density" — slight opacity variation reads as wet/dry brush.
  const op    = style === "brush" ? 0.78 + r() * 0.22 : 0.92 + r() * 0.08;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden>
      <g
        transform={`translate(${50 + dx} ${50 + dy}) rotate(${rot.toFixed(2)}) scale(${scale.toFixed(3)}) translate(-50 -50)`}
        opacity={op.toFixed(2)}
      >
        <path
          d={svgPath}
          stroke="currentColor"
          strokeWidth={sw.toFixed(2)}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

interface HwPassage {
  id: string;
  title: string;
  english: string;        // English version (shown as gloss under each line)
  buildWords: (studio: ConlangStudioData) => Array<{ symbolIds: string[]; romanization: string; english: string }>;
}

// Build pseudo-words from raw symbols when no dictionary has been generated
// yet. Cycles through the symbol list grouping them into word-sized chunks
// so the Handwriting panel still has something meaningful to show even
// before the dictionary step has been run in the studio.
function buildSymbolPseudoWords(
  studio: ConlangStudioData,
  count: number,
  minLen: number,
  maxLen: number,
): Array<{ symbolIds: string[]; romanization: string; english: string }> {
  const syms = studio.symbols ?? [];
  if (syms.length === 0) return [];
  const out: Array<{ symbolIds: string[]; romanization: string; english: string }> = [];
  let cursor = 0;
  for (let w = 0; w < count; w++) {
    // Deterministic length based on word index so re-renders stay stable.
    const len = minLen + ((w * 7 + 3) % (maxLen - minLen + 1));
    const ids: string[] = [];
    const romParts: string[] = [];
    const meaningParts: string[] = [];
    for (let k = 0; k < len; k++) {
      const s = syms[cursor % syms.length];
      cursor++;
      ids.push(s.id);
      romParts.push(s.romanization);
      meaningParts.push(s.meaning);
    }
    out.push({
      symbolIds: ids,
      romanization: romParts.join(""),
      english: meaningParts.join("·"),
    });
  }
  return out;
}

const HW_PASSAGES: HwPassage[] = [
  {
    id: "alphabet",
    title: "Every letter, by hand",
    english: "The complete alphabet, written out one glyph at a time.",
    buildWords: (studio) => (studio.symbols ?? []).map(s => ({
      symbolIds: [s.id],
      romanization: s.romanization,
      english: s.meaning,
    })),
  },
  {
    id: "common",
    title: "Common words",
    english: "Twelve everyday words — the kind a learner copies first.",
    buildWords: (studio) => {
      const dict = studio.dictionary ?? [];
      const fromDict = dict
        .filter(e => e.symbolIds && e.symbolIds.length >= 1 && e.symbolIds.length <= 4)
        .filter(e => (e.level ?? 1) <= 2)
        .slice(0, 12)
        .map(e => ({ symbolIds: e.symbolIds, romanization: e.word, english: e.english }));
      // If the dictionary hasn't been generated yet, build short pseudo-words
      // straight from the alphabet so the panel still shows something useful.
      return fromDict.length > 0 ? fromDict : buildSymbolPseudoWords(studio, 12, 2, 3);
    },
  },
  {
    id: "fable",
    title: "A short passage",
    english: "Twenty words drawn from across the dictionary, like a manuscript snippet.",
    buildWords: (studio) => {
      const dict = studio.dictionary ?? [];
      const out: Array<{ symbolIds: string[]; romanization: string; english: string }> = [];
      if (dict.length > 0) {
        // Pick from a spread of levels so the passage feels like real prose,
        // not just the simplest words. Cap at 20 for one paper-page.
        const stride = Math.max(1, Math.floor(dict.length / 20));
        for (let i = 0; i < dict.length && out.length < 20; i += stride) {
          const e = dict[i];
          if (!e || !e.symbolIds || e.symbolIds.length === 0) continue;
          if (e.symbolIds.length > 5) continue;
          out.push({ symbolIds: e.symbolIds, romanization: e.word, english: e.english });
        }
      }
      return out.length > 0 ? out : buildSymbolPseudoWords(studio, 20, 2, 5);
    },
  },
];

function HandwritingPanel({ studio, loading }: { studio?: ConlangStudioData; loading: boolean }) {
  const [passageId, setPassageId] = useState<string>("alphabet");
  const [style, setStyle]         = useState<HwStyle>("pen");
  const [seedSalt, setSeedSalt]   = useState<number>(1);

  const symMap = useMemo(
    () => new Map((studio?.symbols ?? []).map(s => [s.id, s])),
    [studio?.symbols],
  );

  const passage = HW_PASSAGES.find(p => p.id === passageId) ?? HW_PASSAGES[0];
  const words = useMemo(
    () => (studio ? passage.buildWords(studio) : []),
    [studio, passage],
  );

  if (loading) {
    return <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">Loading…</div>;
  }
  if (!studio || (studio.symbols ?? []).length === 0) {
    return <EmptyConlangState what="handwriting" message="Generate your conlang's symbols and dictionary in the studio first — then we can show you what the language looks like written out by hand." />;
  }

  // Glyph size + spacing tuned so a 20-word passage fits on one page.
  const glyphSize = 52;
  const wordGap   = 14;
  const lineGap   = 22;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 py-3 border-b border-border/40 bg-card/30 shrink-0 flex flex-wrap items-center gap-3">
        <h2 className="font-semibold text-sm">Handwriting · {studio.languageName || "your conlang"}</h2>
        <div className="flex items-center gap-1" data-testid="hw-passage-picker">
          {HW_PASSAGES.map(p => (
            <button
              key={p.id}
              onClick={() => setPassageId(p.id)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                passageId === p.id
                  ? "bg-violet-500/25 text-violet-100 border border-violet-400/40"
                  : "text-muted-foreground hover:text-foreground border border-transparent"
              }`}
              data-testid={`hw-passage-${p.id}`}
            >
              {p.title}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 ml-auto" data-testid="hw-style-picker">
          {(["pen", "quill", "brush"] as HwStyle[]).map(s => (
            <button
              key={s}
              onClick={() => setStyle(s)}
              className={`px-2 py-1 rounded text-[10px] font-mono uppercase tracking-wider transition-colors ${
                style === s ? "bg-amber-500/20 text-amber-100" : "text-muted-foreground hover:text-foreground"
              }`}
              data-testid={`hw-style-${s}`}
            >
              {s}
            </button>
          ))}
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setSeedSalt(x => x + 1)}
          className="h-7 gap-1.5"
          data-testid="button-hw-reroll"
        >
          <RefreshCcw className="h-3.5 w-3.5" /> Reroll
        </Button>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-4 max-w-4xl mx-auto">
          <p className="text-xs text-muted-foreground mb-3 italic" data-testid="text-hw-caption">
            {passage.english}
          </p>

          {/* "Paper" — warm off-white with faint horizontal rule lines. */}
          <div
            className="rounded-xl shadow-md border border-amber-200/40 dark:border-amber-100/10 p-5 sm:p-7"
            style={{
              background:
                "repeating-linear-gradient(to bottom, rgba(120,90,50,0.0) 0px, rgba(120,90,50,0.0) 87px, rgba(120,90,50,0.18) 88px, rgba(120,90,50,0.0) 89px), linear-gradient(180deg, #f7efdc 0%, #f1e6c8 100%)",
              color: "#2b1d10",
            }}
            data-testid="hw-paper"
          >
            <div
              className="flex flex-wrap"
              style={{ columnGap: wordGap, rowGap: lineGap }}
            >
              {words.length === 0 && (
                <div className="text-sm italic" style={{ color: "#5b4528" }}>
                  No words available for this passage yet.
                </div>
              )}
              {words.map((w, wi) => (
                <div
                  key={`${passage.id}-${wi}`}
                  className="flex flex-col items-center"
                  data-testid={`hw-word-${wi}`}
                >
                  <div className="flex items-end" style={{ gap: 1 }}>
                    {w.symbolIds.map((sid, si) => {
                      const sym = symMap.get(sid);
                      if (!sym) return null;
                      // Per-glyph seed mixes passage + word + glyph + reroll
                      // salt so Reroll changes ALL glyphs but keeps each
                      // render deterministic between paints.
                      const seed = ((wi * 131 + si * 17 + seedSalt * 9973) ^
                                    (sid.split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 0))) >>> 0;
                      return (
                        <HandwrittenGlyph
                          key={`${sid}-${si}`}
                          svgPath={sym.svgPath}
                          size={glyphSize}
                          seed={seed}
                          style={style}
                        />
                      );
                    })}
                  </div>
                  <div
                    className="text-[10px] font-mono mt-0.5"
                    style={{ color: "rgba(70,45,15,0.55)" }}
                  >
                    {w.romanization}
                  </div>
                </div>
              ))}
            </div>

            {/* Signature row + English gloss in caption-style at the bottom. */}
            <div
              className="mt-6 pt-4 border-t flex items-baseline justify-between gap-4"
              style={{ borderColor: "rgba(120,90,50,0.25)" }}
            >
              <div className="text-[11px] italic" style={{ color: "#6a4f25" }}>
                {words.map(w => w.english).join(" · ")}
              </div>
              <div
                className="text-[10px] font-mono uppercase tracking-widest"
                style={{ color: "rgba(70,45,15,0.45)" }}
              >
                {style} · v{seedSalt}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-muted-foreground mt-3 text-center">
            Each glyph is given a small random rotation, scale, offset and stroke weight to
            mimic a hand inking the script on paper. Tap <span className="font-medium">Reroll</span> for a new draft.
          </p>
        </div>
      </ScrollArea>
    </div>
  );
}

// ── Dictionary panel ──────────────────────────────────────────────────────
function DictionaryPanel({ studio, loading }: { studio?: ConlangStudioData; loading: boolean }) {
  const [q, setQ] = useState("");
  const [level, setLevel] = useState<number | "all">("all");
  const dict = studio?.dictionary ?? [];
  // Memoize so keystrokes only re-run the filter, not the symbol-map build,
  // and the row list is stable when scrolling.
  const symMap = useMemo(
    () => new Map((studio?.symbols ?? []).map(s => [s.id, s])),
    [studio?.symbols],
  );
  const filtered = useMemo(() => {
    const Q = q.trim().toLowerCase();
    return dict.filter(e => {
      if (level !== "all" && e.level !== level) return false;
      if (!Q) return true;
      return e.english.toLowerCase().includes(Q) || e.word.toLowerCase().includes(Q);
    }).slice(0, 600);
  }, [dict, level, q]);
  if (loading) return <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">Loading…</div>;
  if (dict.length === 0) {
    return <EmptyConlangState what="dictionary" message="Generate your conlang's dictionary in the studio first, then every word will show up here for browsing and search." />;
  }
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 py-3 border-b border-border/40 bg-card/30 shrink-0 flex flex-wrap items-center gap-2">
        <h2 className="font-semibold text-sm">Dictionary</h2>
        <span className="text-[10px] text-muted-foreground">{dict.length.toLocaleString()} words</span>
        <div className="flex-1 min-w-[180px] flex items-center gap-2">
          <Search className="h-3.5 w-3.5 text-muted-foreground" />
          <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search English or conlang…"
            className="h-8 text-sm" data-testid="input-dict-search" />
        </div>
        <div className="flex items-center gap-1" data-testid="dict-level-filter">
          {(["all", 1, 2, 3, 4, 5, 6] as const).map(l => (
            <button
              key={l}
              onClick={() => setLevel(l)}
              className={`px-2 py-1 rounded text-[10px] font-mono transition-colors ${
                level === l ? "bg-violet-500/25 text-violet-100" : "text-muted-foreground hover:text-foreground"
              }`}
              data-testid={`dict-level-${l}`}
            >
              {l === "all" ? "ALL" : `L${l}`}
            </button>
          ))}
        </div>
      </div>
      <ScrollArea className="flex-1">
        <div className="p-3 space-y-1.5 max-w-4xl mx-auto">
          {filtered.length === 0 && (
            <p className="text-xs text-center text-muted-foreground py-8">No matches.</p>
          )}
          {filtered.map(e => {
            const ttsParts = (e.symbolIds || []).map(id => symMap.get(id)?.ttsText || symMap.get(id)?.romanization).filter(Boolean).join(" ") || e.pronunciation;
            return (
              <button
                key={e.id}
                onClick={() => speakConlang(ttsParts, studio?.ttsLang || "en-US")}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg border border-border/40 bg-card/40 hover:border-violet-400/40 hover:bg-violet-500/5 transition-all text-left"
                data-testid={`dict-entry-${e.id}`}
              >
                <div className="flex items-center gap-1 shrink-0">
                  {(e.symbolIds || []).slice(0, 4).map(id => {
                    const s = symMap.get(id);
                    return s ? <Glyph key={id} svgPath={s.svgPath} size={28} className="text-foreground" /> : null;
                  })}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-mono text-sm text-violet-200 truncate">{e.word}</div>
                  <div className="text-xs text-muted-foreground truncate">{e.english}</div>
                </div>
                <span className="text-[10px] font-mono text-muted-foreground/70 shrink-0">L{e.level}</span>
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground/60 shrink-0 hidden sm:inline">{e.partOfSpeech}</span>
                <Volume2 className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
              </button>
            );
          })}
          {dict.length > 600 && filtered.length === 600 && (
            <p className="text-[10px] text-center text-muted-foreground py-3">Showing first 600 of {dict.length.toLocaleString()} matches — narrow your search to see more.</p>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

// ── Phrases panel ─────────────────────────────────────────────────────────
function PhrasesPanel({ studio, loading }: { studio?: ConlangStudioData; loading: boolean }) {
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [pendingCat, setPendingCat] = useState<string | null>(null);
  const dict = studio?.dictionary ?? [];

  if (loading) return <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">Loading…</div>;
  if (!studio || dict.length === 0) {
    return <EmptyConlangState what="phrases" message="The Phrases panel translates everyday English sentences into your conlang. Generate the dictionary first so the translator has words to work with." />;
  }

  const translateCategory = async (catId: string, phrases: string[]) => {
    setPendingCat(catId);
    try {
      const updates: Record<string, string> = {};
      // sequential to keep server load light
      for (const phrase of phrases) {
        if (translations[phrase]) continue;
        const r = await fetch("/api/studio/conlang/translate-text", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ text: phrase }),
        });
        if (!r.ok) continue;
        const j = await r.json();
        const out = (j.tokens || []).map((t: any) => t.conlang || t.original || "").join(" ").replace(/\s+([.,!?;:])/g, "$1").trim();
        updates[phrase] = out;
      }
      setTranslations(prev => ({ ...prev, ...updates }));
    } finally {
      setPendingCat(null);
    }
  };

  return (
    <ScrollArea className="flex-1">
      <div className="p-4 max-w-4xl mx-auto space-y-4">
        <div>
          <h2 className="font-semibold text-base">Phrases &amp; Sayings in {studio.languageName || "your conlang"}</h2>
          <p className="text-xs text-muted-foreground">Tap "Translate" on a category to convert every English sentence with your dictionary, then tap a phrase to hear it spoken.</p>
        </div>
        {CONVERSATIONAL_PHRASE_CATEGORIES.map(cat => (
          <div key={cat.id} className="rounded-xl border border-border/40 bg-card/30 overflow-hidden" data-testid={`phrase-category-${cat.id}`}>
            <div className="flex items-center gap-2 px-3 py-2 border-b border-border/40">
              <h3 className="font-medium text-sm flex-1">{cat.label}</h3>
              <span className="text-[10px] text-muted-foreground">{cat.phrases.length}</span>
              <Button size="sm" variant="ghost" className="h-7 gap-1.5 text-xs"
                onClick={() => translateCategory(cat.id, cat.phrases)}
                disabled={pendingCat !== null}
                data-testid={`button-translate-cat-${cat.id}`}>
                <Languages className="h-3.5 w-3.5" />
                {pendingCat === cat.id ? "Translating…" : pendingCat ? "Waiting…" : "Translate"}
              </Button>
            </div>
            <ul className="divide-y divide-border/30">
              {cat.phrases.map((p, i) => {
                const conlang = translations[p];
                return (
                  <li key={i} className="px-3 py-2">
                    <div className="text-xs text-muted-foreground italic">{p}</div>
                    {conlang ? (
                      <button
                        onClick={() => speakConlang(conlang, studio.ttsLang || "en-US")}
                        className="font-mono text-sm text-violet-200 mt-0.5 hover:text-violet-100 inline-flex items-center gap-2"
                        data-testid={`phrase-translation-${cat.id}-${i}`}
                      >
                        {conlang} <Volume2 className="h-3 w-3 opacity-60" />
                      </button>
                    ) : (
                      <div className="text-[10px] text-muted-foreground/60 mt-0.5">— not translated yet —</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </ScrollArea>
  );
}

// ── Stories & Poems shared bits ───────────────────────────────────────────
type TToken = { original: string; conlang: string; pronunciation: string; english: string; symbolIds: string[]; known: boolean };

function isPunctOrSpace(s: string): boolean {
  return !s || /^[\s.,!?;:'"()\[\]{}\-—]+$/.test(s);
}

// Render one translated token. Whitespace & punctuation pass through as
// plain text (preserving newlines so poems keep their line breaks). Real
// words become a tap-to-speak chip with stacked glyph(s), romanization,
// and the syllable-broken pronunciation guide.
function WordChip({ tok, symMap, ttsLang, idPrefix }: {
  tok: TToken;
  symMap: Map<string, StudioSymbol>;
  ttsLang: string;
  idPrefix: string;
}) {
  if (isPunctOrSpace(tok.conlang || tok.original)) {
    if (/\n/.test(tok.original)) {
      // One <br/> per newline so multi-line poem stanzas render correctly.
      const parts = tok.original.split("\n");
      return (
        <>
          {parts.map((p, i) => (
            <span key={i}>
              {i > 0 && <br />}
              {p}
            </span>
          ))}
        </>
      );
    }
    if (/^\s+$/.test(tok.original)) return <span> </span>;
    return <span className="text-muted-foreground">{tok.original}</span>;
  }
  const ttsText = tok.conlang || tok.original;
  return (
    <button
      type="button"
      onClick={() => speakConlang(ttsText, ttsLang)}
      className="inline-flex flex-col items-center align-middle px-1.5 py-1 mx-0.5 my-0.5 rounded-md border border-transparent hover:border-violet-500/30 hover:bg-violet-500/10 transition-colors group"
      title={`${tok.english || tok.conlang} — tap to hear`}
      data-testid={`${idPrefix}-word-${tok.english || tok.conlang}`}
    >
      {tok.symbolIds && tok.symbolIds.length > 0 && (
        <span className="flex items-center gap-0 text-foreground">
          {tok.symbolIds.map((sid, i) => {
            const sym = symMap.get(sid);
            return sym ? <Glyph key={i} svgPath={sym.svgPath} size={20} className="text-foreground" /> : null;
          })}
        </span>
      )}
      <span className="font-mono text-[11px] leading-tight text-violet-200 group-hover:text-violet-100">{tok.conlang}</span>
      {tok.pronunciation && (
        <span className="text-[9px] leading-tight text-muted-foreground/80 italic">{tok.pronunciation}</span>
      )}
    </button>
  );
}

// Hook: per-item translation cache + per-item pending state. Both Stories
// and Poems use the same translator endpoint. Per-item pending means each
// row's Translate button only shows its own spinner — translating one
// story doesn't disable every other Translate button on the page.
function useItemTranslator() {
  const [byId, setById] = useState<Record<string, TToken[]>>({});
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const translate = useCallback(async (id: string, text: string) => {
    setById(prev => (prev[id] ? prev : prev));
    setPending(prev => {
      if (prev.has(id)) return prev;
      const next = new Set(prev); next.add(id); return next;
    });
    setError(null);
    try {
      const r = await fetch("/api/studio/conlang/translate-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ text }),
      });
      if (!r.ok) {
        setError(`Translation failed (${r.status}). Open Conlang Studio to make sure your dictionary is generated.`);
        return;
      }
      const j = await r.json();
      setById(prev => ({ ...prev, [id]: (j.tokens || []) as TToken[] }));
    } catch (e: any) {
      setError(e?.message || "Translation request failed.");
    } finally {
      setPending(prev => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev); next.delete(id); return next;
      });
    }
  }, []);

  return { byId, pending, error, translate };
}

// Reusable "play full piece" button: queues every word onto the engine
// using speakSequence (the same helper the Translator's Play button uses)
// so the whole story or poem reads aloud with natural word/sentence pauses
// and a single cancellation handle.
function PlayFullButton({ tokens, ttsLang, label, idSuffix }: {
  tokens: TToken[]; ttsLang: string; label: string; idSuffix: string;
}) {
  const [playing, setPlaying] = useState(false);
  const handleRef = useRef<SpeakSequenceHandle | null>(null);

  const stop = useCallback(() => {
    handleRef.current?.cancel();
    handleRef.current = null;
    setPlaying(false);
  }, []);

  const play = useCallback(() => {
    if (playing) { stop(); return; }
    // Build a flat list of speakable words while preserving sentence-end
    // markers so speakSequence can insert longer pauses between sentences.
    const items: string[] = [];
    for (const tok of tokens) {
      const word = tok.conlang || tok.original;
      if (!word || /^\s+$/.test(tok.original)) continue;
      if (/^[.,!?;:'"()\[\]{}\-—]+$/.test(word)) {
        // Tack the punctuation onto the previous word so speakSequence's
        // sentence-pause heuristic (regex /[.!?]$/ on raw token) fires.
        if (items.length > 0 && /[.!?,;:]/.test(word)) {
          items[items.length - 1] = items[items.length - 1] + word;
        }
        continue;
      }
      items.push(word);
    }
    if (items.length === 0) return;
    setPlaying(true);
    // Natural mode reads the whole piece as flowing speech (no syllable
    // spelling, no per-word pauses) and routes non-Latin-script languages
    // through an English voice so romanized text actually gets pronounced.
    const handle = speakSequence(items, ttsLang, {
      wordPauseMs: 90,
      sentencePauseMs: 360,
      mode: "natural",
    });
    handleRef.current = handle;
    handle.done.finally(() => {
      // Only flip state if this run is still the active one.
      if (handleRef.current === handle) {
        handleRef.current = null;
        setPlaying(false);
      }
    });
  }, [playing, tokens, ttsLang, stop]);

  useEffect(() => () => stop(), [stop]);

  return (
    <Button
      size="sm"
      variant="ghost"
      className="h-7 gap-1.5 text-xs"
      onClick={play}
      data-testid={`button-play-${idSuffix}`}
    >
      {playing ? <><Square className="h-3 w-3" /> Stop</> : <><Play className="h-3 w-3" /> {label}</>}
    </Button>
  );
}

// ── Stories panel ─────────────────────────────────────────────────────────
function StoriesPanel({ studio, loading }: { studio?: ConlangStudioData; loading: boolean }) {
  const { byId, pending, error, translate } = useItemTranslator();
  const symMap = useMemo(
    () => new Map((studio?.symbols ?? []).map(s => [s.id, s])),
    [studio?.symbols]
  );
  const dict = studio?.dictionary ?? [];

  if (loading) return <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">Loading…</div>;
  if (!studio || dict.length === 0) {
    return <EmptyConlangState what="stories" message="Stories translates 100+ short science-themed tales into your conlang. Generate the dictionary first so the translator has words to work with." />;
  }

  const lang = studio.languageName || "your conlang";
  return (
    <ScrollArea className="flex-1">
      <div className="p-4 max-w-4xl mx-auto space-y-4">
        <div>
          <h2 className="font-semibold text-base">Short stories in {lang}</h2>
          <p className="text-xs text-muted-foreground">Quantum, physics, math, and lab life — fun for adults who love science. Tap a story to translate it; tap any word to hear it spoken.</p>
        </div>
        {error && <div className="text-xs text-rose-400">{error}</div>}
        {SHORT_STORY_CATEGORIES.map(cat => (
          <div key={cat.id} className="rounded-xl border border-border/40 bg-card/30 overflow-hidden" data-testid={`story-category-${cat.id}`}>
            <div className="flex items-center gap-2 px-3 py-2 border-b border-border/40">
              <h3 className="font-medium text-sm flex-1">{cat.label}</h3>
              <span className="text-[10px] text-muted-foreground">{cat.stories.length} stories</span>
            </div>
            <ul className="divide-y divide-border/30">
              {cat.stories.map((s: ShortStory) => {
                const id = `story-${s.id}`;
                const tokens = byId[id];
                return (
                  <li key={s.id} className="px-3 py-3" data-testid={id}>
                    <div className="flex items-start gap-2 mb-1">
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium">{s.title}</div>
                        <div className="text-xs text-muted-foreground italic mt-0.5 whitespace-pre-line">{s.text}</div>
                      </div>
                      {!tokens && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 gap-1.5 text-xs shrink-0"
                          onClick={() => translate(id, s.text)}
                          disabled={pending.has(id)}
                          data-testid={`button-translate-${id}`}
                        >
                          {pending.has(id) ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Languages className="h-3.5 w-3.5" />}
                          {pending.has(id) ? "Translating…" : "Translate"}
                        </Button>
                      )}
                      {tokens && (
                        <PlayFullButton tokens={tokens} ttsLang={studio.ttsLang || "en-US"} label="Play" idSuffix={id} />
                      )}
                    </div>
                    {tokens && (
                      <div className="mt-2 leading-relaxed text-sm">
                        {tokens.map((t, i) => (
                          <WordChip key={i} tok={t} symMap={symMap} ttsLang={studio.ttsLang || "en-US"} idPrefix={id} />
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </ScrollArea>
  );
}

// ── Poems panel ───────────────────────────────────────────────────────────
function PoemsPanel({ studio, loading }: { studio?: ConlangStudioData; loading: boolean }) {
  const { byId, pending, error, translate } = useItemTranslator();
  const symMap = useMemo(
    () => new Map((studio?.symbols ?? []).map(s => [s.id, s])),
    [studio?.symbols]
  );
  const dict = studio?.dictionary ?? [];

  if (loading) return <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">Loading…</div>;
  if (!studio || dict.length === 0) {
    return <EmptyConlangState what="poems" message="Poems translates 200+ niche cynical-horror poems into your conlang. Generate the dictionary first so the translator has words to work with." />;
  }

  const lang = studio.languageName || "your conlang";
  return (
    <ScrollArea className="flex-1">
      <div className="p-4 max-w-4xl mx-auto space-y-4">
        <div>
          <h2 className="font-semibold text-base">Poems in {lang}</h2>
          <p className="text-xs text-muted-foreground">Cosmic dread, body horror, domestic uncanny, urban folklore, ironic vignettes, and reverent poems about god — for adults. Tap a poem to translate it; tap any word to hear it spoken.</p>
        </div>
        {error && <div className="text-xs text-rose-400">{error}</div>}
        {SHORT_POEM_CATEGORIES.map(cat => (
          <div key={cat.id} className="rounded-xl border border-border/40 bg-card/30 overflow-hidden" data-testid={`poem-category-${cat.id}`}>
            <div className="flex items-center gap-2 px-3 py-2 border-b border-border/40">
              <h3 className="font-medium text-sm flex-1">{cat.label}</h3>
              <span className="text-[10px] text-muted-foreground">{cat.poems.length} poems</span>
            </div>
            <ul className="divide-y divide-border/30">
              {cat.poems.map((p: ShortPoem) => {
                const id = `poem-${p.id}`;
                const tokens = byId[id];
                return (
                  <li key={p.id} className="px-3 py-3" data-testid={id}>
                    <div className="flex items-start gap-2 mb-1">
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium">{p.title}</div>
                        <div className="text-xs text-muted-foreground italic mt-0.5 whitespace-pre-line">{p.text}</div>
                      </div>
                      {!tokens && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 gap-1.5 text-xs shrink-0"
                          onClick={() => translate(id, p.text)}
                          disabled={pending.has(id)}
                          data-testid={`button-translate-${id}`}
                        >
                          {pending.has(id) ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Languages className="h-3.5 w-3.5" />}
                          {pending.has(id) ? "Translating…" : "Translate"}
                        </Button>
                      )}
                      {tokens && (
                        <PlayFullButton tokens={tokens} ttsLang={studio.ttsLang || "en-US"} label="Play" idSuffix={id} />
                      )}
                    </div>
                    {tokens && (
                      <div className="mt-2 leading-relaxed text-sm">
                        {tokens.map((t, i) => (
                          <WordChip key={i} tok={t} symMap={symMap} ttsLang={studio.ttsLang || "en-US"} idPrefix={id} />
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </ScrollArea>
  );
}

// ── Particles panel ───────────────────────────────────────────────────────
function ParticlesPanel({ studio, loading }: { studio?: ConlangStudioData; loading: boolean }) {
  if (loading) return <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">Loading…</div>;
  const particles = studio?.particles ?? [];
  if (particles.length === 0) {
    return <EmptyConlangState what="particles" message="Particles (sentence-final tags, suffixes, mood markers) are generated from the studio's grammar wizard. Build your grammar there first and they'll appear here." />;
  }
  const symMap = new Map((studio?.symbols ?? []).map(s => [s.id, s]));
  return (
    <ScrollArea className="flex-1">
      <div className="p-4 max-w-4xl mx-auto space-y-2">
        <h2 className="font-semibold text-base mb-2">Particles &amp; Function Words</h2>
        {particles.map(p => {
          const sym = symMap.get(p.symbolId);
          return (
            <div key={p.id} className="rounded-xl border border-border/40 bg-card/40 p-3" data-testid={`particle-${p.id}`}>
              <div className="flex items-start gap-3">
                {sym && <Glyph svgPath={sym.svgPath} size={48} className="text-foreground shrink-0" />}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-base text-violet-200">{p.romanization}</span>
                    <span className="text-[10px] uppercase text-muted-foreground tracking-wider">{p.position.replace(/-/g, " ")}</span>
                    <button onClick={() => speakConlang(p.ttsText || p.romanization, studio?.ttsLang || "en-US")}
                      className="ml-auto text-muted-foreground hover:text-foreground"
                      data-testid={`particle-speak-${p.id}`}>
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="text-sm font-medium mt-0.5">{p.function}</div>
                  <div className="text-xs text-muted-foreground mt-0.5">{p.whenToUse}</div>
                  {p.examples && p.examples.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {p.examples.slice(0, 2).map((ex, i) => (
                        <div key={i} className="text-xs">
                          <span className="font-mono text-violet-300">{ex.conlang}</span>
                          <span className="text-muted-foreground italic ml-2">— {ex.english}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </ScrollArea>
  );
}

// ── Quiz panel ────────────────────────────────────────────────────────────
type QuizMode = "glyph-to-meaning" | "meaning-to-glyph" | "word-to-english" | "english-to-word";

interface QuizQuestion {
  id: string;
  mode: QuizMode;
  promptGlyph?: string;
  promptText?: string;
  options: { id: string; label?: string; svgPath?: string; correct: boolean }[];
}

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function buildQuiz(studio: ConlangStudioData, kind: "alphabet" | "dictionary" | "mixed"): QuizQuestion[] {
  const symbols = studio.symbols ?? [];
  const dict = studio.dictionary ?? [];
  const out: QuizQuestion[] = [];

  const wantSymbols = kind !== "dictionary" && symbols.length >= 4;
  const wantDict    = kind !== "alphabet"   && dict.length    >= 4;

  // Glyph → meaning, and meaning → glyph
  if (wantSymbols) {
    const pool = shuffle(symbols).slice(0, 6);
    for (const s of pool) {
      const distractors = shuffle(symbols.filter(x => x.id !== s.id && x.meaning !== s.meaning)).slice(0, 3);
      // glyph → meaning (text options)
      out.push({
        id: `g2m-${s.id}`,
        mode: "glyph-to-meaning",
        promptGlyph: s.svgPath,
        options: shuffle([
          { id: s.id, label: s.meaning, correct: true },
          ...distractors.map(d => ({ id: d.id, label: d.meaning, correct: false })),
        ]),
      });
      // meaning → glyph (svg options)
      out.push({
        id: `m2g-${s.id}`,
        mode: "meaning-to-glyph",
        promptText: s.meaning,
        options: shuffle([
          { id: s.id, svgPath: s.svgPath, correct: true },
          ...distractors.map(d => ({ id: d.id, svgPath: d.svgPath, correct: false })),
        ]),
      });
    }
  }

  if (wantDict) {
    const pool = shuffle(dict).slice(0, 6);
    for (const e of pool) {
      const distractors = shuffle(dict.filter(x => x.id !== e.id && x.english !== e.english)).slice(0, 3);
      out.push({
        id: `w2e-${e.id}`,
        mode: "word-to-english",
        promptText: e.word,
        options: shuffle([
          { id: e.id, label: e.english, correct: true },
          ...distractors.map(d => ({ id: d.id, label: d.english, correct: false })),
        ]),
      });
      out.push({
        id: `e2w-${e.id}`,
        mode: "english-to-word",
        promptText: e.english,
        options: shuffle([
          { id: e.id, label: e.word, correct: true },
          ...distractors.map(d => ({ id: d.id, label: d.word, correct: false })),
        ]),
      });
    }
  }

  return shuffle(out).slice(0, 12);
}

function QuizPanel({ studio, loading }: { studio?: ConlangStudioData; loading: boolean }) {
  const [kind, setKind] = useState<"alphabet" | "dictionary" | "mixed">("mixed");
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState({ right: 0, wrong: 0 });
  const [finished, setFinished] = useState(false);

  const symbols = studio?.symbols ?? [];
  const dict = studio?.dictionary ?? [];
  const canAlphabet  = symbols.length >= 4;
  const canDict      = dict.length    >= 4;
  const canQuiz      = canAlphabet || canDict;

  const start = useCallback((newKind: "alphabet" | "dictionary" | "mixed") => {
    if (!studio) return;
    setKind(newKind);
    setQuestions(buildQuiz(studio, newKind));
    setIdx(0); setPicked(null); setScore({ right: 0, wrong: 0 }); setFinished(false);
  }, [studio]);

  const choose = (optId: string, correct: boolean) => {
    if (picked) return;
    setPicked(optId);
    setScore(s => correct ? { ...s, right: s.right + 1 } : { ...s, wrong: s.wrong + 1 });
  };
  const next = () => {
    if (idx + 1 >= questions.length) { setFinished(true); return; }
    setIdx(i => i + 1);
    setPicked(null);
  };

  if (loading) return <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">Loading…</div>;
  if (!canQuiz) {
    return <EmptyConlangState what="quiz" message="Quizzes need at least 4 alphabet symbols or 4 dictionary words. Generate them in the studio first." />;
  }

  // Setup screen
  if (questions.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-md w-full space-y-4 text-center">
          <Brain className="h-12 w-12 mx-auto text-violet-400" />
          <div>
            <h2 className="text-lg font-semibold">Quiz yourself on {studio?.languageName || "your conlang"}</h2>
            <p className="text-sm text-muted-foreground mt-1">Pick a category to start. Each round is a short multiple-choice round.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Button variant="outline" onClick={() => start("alphabet")} disabled={!canAlphabet} className="h-auto py-3 flex flex-col gap-1" data-testid="button-quiz-alphabet">
              <Type className="h-5 w-5" />
              <span className="text-xs font-semibold">Alphabet</span>
              <span className="text-[10px] text-muted-foreground">{symbols.length} glyphs</span>
            </Button>
            <Button variant="outline" onClick={() => start("dictionary")} disabled={!canDict} className="h-auto py-3 flex flex-col gap-1" data-testid="button-quiz-dictionary">
              <BookOpen className="h-5 w-5" />
              <span className="text-xs font-semibold">Dictionary</span>
              <span className="text-[10px] text-muted-foreground">{dict.length} words</span>
            </Button>
            <Button variant="default" onClick={() => start("mixed")} disabled={!canAlphabet && !canDict} className="h-auto py-3 flex flex-col gap-1" data-testid="button-quiz-mixed">
              <Sparkles className="h-5 w-5" />
              <span className="text-xs font-semibold">Mixed</span>
              <span className="text-[10px] opacity-80">Both</span>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Finished screen
  if (finished) {
    const total = score.right + score.wrong;
    const pct = total === 0 ? 0 : Math.round((score.right / total) * 100);
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-md w-full space-y-4 text-center" data-testid="quiz-result">
          <Brain className="h-12 w-12 mx-auto text-violet-400" />
          <h2 className="text-xl font-semibold">Round complete</h2>
          <p className="text-3xl font-mono">{score.right} / {total} <span className="text-base text-muted-foreground">({pct}%)</span></p>
          <div className="flex gap-2 justify-center">
            <Button variant="outline" onClick={() => setQuestions([])} data-testid="button-quiz-new-category">Pick category</Button>
            <Button onClick={() => start(kind)} className="gap-1.5" data-testid="button-quiz-again">
              <RefreshCcw className="h-3.5 w-3.5" /> Play again
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const q = questions[idx];
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 py-2 border-b border-border/40 bg-card/30 shrink-0 flex items-center gap-3">
        <span className="text-xs text-muted-foreground" data-testid="quiz-progress">Question {idx + 1} / {questions.length}</span>
        <span className="ml-auto text-xs">
          <span className="text-emerald-400 font-mono" data-testid="quiz-score-right">✓ {score.right}</span>
          <span className="mx-2 text-muted-foreground/40">·</span>
          <span className="text-rose-400 font-mono" data-testid="quiz-score-wrong">✗ {score.wrong}</span>
        </span>
        <Button size="sm" variant="ghost" onClick={() => setQuestions([])} className="h-7 text-xs" data-testid="button-quiz-end">End</Button>
      </div>
      <ScrollArea className="flex-1">
        <div className="p-6 max-w-2xl mx-auto space-y-6">
          {/* Prompt */}
          <div className="text-center space-y-2">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">
              {q.mode === "glyph-to-meaning" && "What does this glyph mean?"}
              {q.mode === "meaning-to-glyph" && "Pick the glyph that means:"}
              {q.mode === "word-to-english"  && "What does this word mean in English?"}
              {q.mode === "english-to-word"  && "Pick the conlang word for:"}
            </p>
            <div className="flex items-center justify-center min-h-[120px]">
              {q.promptGlyph ? (
                <Glyph svgPath={q.promptGlyph} size={140} className="text-foreground" />
              ) : (
                <span className="text-3xl font-mono text-violet-200" data-testid="quiz-prompt-text">{q.promptText}</span>
              )}
            </div>
          </div>
          {/* Options */}
          <div className="grid grid-cols-2 gap-3">
            {q.options.map(opt => {
              const showResult = picked !== null;
              const isPicked = picked === opt.id;
              const cls = !showResult
                ? "border-border/60 bg-card/60 hover:border-violet-400/60 hover:bg-violet-500/10"
                : opt.correct
                  ? "border-emerald-400/70 bg-emerald-500/10"
                  : isPicked
                    ? "border-rose-400/70 bg-rose-500/10"
                    : "border-border/40 bg-card/30 opacity-60";
              return (
                <button
                  key={opt.id}
                  onClick={() => choose(opt.id, opt.correct)}
                  disabled={showResult}
                  className={`relative flex items-center justify-center gap-2 px-4 py-4 rounded-xl border-2 transition-all min-h-[80px] ${cls}`}
                  data-testid={`quiz-option-${opt.id}`}
                >
                  {opt.svgPath ? (
                    <Glyph svgPath={opt.svgPath} size={56} className="text-foreground" />
                  ) : (
                    <span className="text-base font-medium text-center">{opt.label}</span>
                  )}
                  {showResult && opt.correct && <Check className="absolute top-2 right-2 h-4 w-4 text-emerald-400" />}
                  {showResult && isPicked && !opt.correct && <XIcon className="absolute top-2 right-2 h-4 w-4 text-rose-400" />}
                </button>
              );
            })}
          </div>
          {picked !== null && (
            <div className="flex justify-center">
              <Button onClick={next} className="gap-1.5" data-testid="button-quiz-next">
                {idx + 1 >= questions.length ? "See result" : "Next"} <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
