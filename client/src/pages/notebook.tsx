import { useState, useRef, useEffect, useCallback } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  ArrowLeft, Plus, Trash2, ChevronLeft, ChevronRight, Download,
  Pen, Eraser, Brush, Highlighter, Pencil, Undo2, Redo2, FileText,
  Hand, PenTool,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import jsPDF from "jspdf";

type ToolKind = "calligraphy" | "brush" | "marker" | "pencil" | "eraser";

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

  if (s.tool === "calligraphy") {
    // Broad-nib calligraphy: draw a series of oriented quads between
    // consecutive points. The nib has a fixed orientation (≈ 35°) and a
    // width that scales with pressure. Movement parallel to the nib gives
    // a thin stroke; movement perpendicular gives a thick stroke. This is
    // what produces the classic broad/thin contrast of a chisel-tip pen.
    const nibAngle = (-35 * Math.PI) / 180;
    const cos = Math.cos(nibAngle);
    const sin = Math.sin(nibAngle);
    const baseHalf = s.size / 2;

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

  // brush, pencil, eraser — variable-width round strokes built from many
  // small segments so pressure modulates width along the stroke.
  const pts = s.points;
  const pressureRange = s.tool === "pencil" ? 0.4 : 1.0;
  const pressureBase  = s.tool === "pencil" ? 0.6 : 0.25;
  const widthMul      = s.tool === "pencil" ? 0.7 : 1.0;

  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const pAvg = Math.max(0.1, (a.p + b.p) / 2);
    const w = Math.max(0.5, s.size * widthMul * (pressureBase + pressureRange * pAvg));
    ctx.lineWidth = w;
    ctx.beginPath();
    if (i >= 2) {
      const prev = pts[i - 2];
      const mid1x = (prev.x + a.x) / 2;
      const mid1y = (prev.y + a.y) / 2;
      const mid2x = (a.x + b.x) / 2;
      const mid2y = (a.y + b.y) / 2;
      ctx.moveTo(mid1x, mid1y);
      ctx.quadraticCurveTo(a.x, a.y, mid2x, mid2y);
    } else {
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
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
const TOOLS: { id: ToolKind; label: string; icon: typeof Pen; defaultSize: number; defaultOpacity: number }[] = [
  { id: "calligraphy", label: "Calligraphy", icon: PenTool,     defaultSize: 14, defaultOpacity: 1.0 },
  { id: "brush",       label: "Brush",       icon: Brush,       defaultSize: 6,  defaultOpacity: 1.0 },
  { id: "pencil",      label: "Pencil",      icon: Pencil,      defaultSize: 3,  defaultOpacity: 0.85 },
  { id: "marker",      label: "Highlighter", icon: Highlighter, defaultSize: 10, defaultOpacity: 0.35 },
  { id: "eraser",      label: "Eraser",      icon: Eraser,      defaultSize: 24, defaultOpacity: 1.0 },
];

const SWATCHES = [
  "#1a1a1a", "#1d4ed8", "#0e7490", "#15803d", "#a16207",
  "#b45309", "#b91c1c", "#9333ea", "#db2777", "#475569",
  "#fde047", "#86efac",
];

export default function NotebookPage() {
  const { toast } = useToast();
  const [pages, setPages] = useState<Page[]>(loadPages);
  const [pageIdx, setPageIdx] = useState(0);
  const [tool, setTool] = useState<ToolKind>("calligraphy");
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
        </div>
      </header>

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
          <Slider value={[size]} min={1} max={tool === "marker" ? 28 : tool === "eraser" ? 60 : 30}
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
    </div>
  );
}
