import { useState, useEffect, useRef, useMemo, memo, useCallback } from "react";
import { Link, useSearch } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { apiRequest } from "@/lib/queryClient";
import { speak, speakSequence, type SpeakSequenceHandle, isNaturalVoiceEnabled, setNaturalVoiceEnabled, getNaturalVoiceName, setNaturalVoiceName, naturalVoiceOptions } from "@/lib/conlang-tts";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import {
  ArrowLeft, Volume2, Loader2, Download, RotateCcw, Globe,
  BookOpen, ListOrdered, Languages, Search, Sparkles, Settings2,
  Zap, Atom, AlertTriangle, ChevronDown, ChevronUp, Keyboard, Mic,
  MessageCircle, Hash, Play, Square, FileDown, Library, Quote, Brain, Dice5,
  Trash2, PanelLeftClose, PanelLeftOpen, Save, AudioLines, Lock,
} from "lucide-react";
import { CONVERSATIONAL_PHRASE_CATEGORIES } from "@/lib/conlang-phrases";
import {
  getTabDisabledReason as computeTabDisabledReason,
  type DisabledTabReason as ImportedDisabledTabReason,
} from "@/lib/conlang-disabled-tab";
import {
  categoryChipSlug,
  autoCorrectGrammarCat,
  filterGrammarByCategory,
  autoCorrectDictLevel,
  filterDictionaryByLevel,
} from "@/lib/conlang-studio-helpers";
import { StoriesPanel, PoemsPanel } from "@/components/conlang-content-panels";
import { FlashcardsPanel } from "@/components/conlang-flashcards";
import { isAsianOnly, ASIAN_SYMBOL_TARGET } from "@shared/utils/asian-inspirations";
import {
  downloadAlphabetPdf,
  downloadGrammarPdf,
  downloadParticlesPdf,
  downloadDictionaryPdf,
  downloadFunctionWordsPdf,
  downloadPhrasesPdf,
  downloadFullReferencePdf,
} from "@/lib/conlang-pdf";
import {
  type PhraseToken,
  translatePhraseClient,
} from "@/lib/conlang-translate";
import {
  HandwrittenGlyph,
  PenStyleBadge,
  renderGlyphToStandaloneSvg,
} from "@/lib/glyph-render";
import {
  useReactiveGlyphProfile,
  rerollGlyphProfile,
  clearGlyphProfileOverride,
} from "@/lib/use-glyph-profile";
import { PEN_TOOL_INFO, type GlyphRenderProfile } from "@shared/glyph-profile";
import { Pen as PenIcon, Download as DownloadIcon } from "lucide-react";

// Hook used by every inline glyph render site to grab the active language's
// hand-drawn render profile straight out of the React Query cache (no prop
// threading needed, since the studio query is already shared globally).
function useStudioGlyphProfile(): GlyphRenderProfile {
  const { data: studio } = useQuery<ConlangStudioData>({
    queryKey: ["/api/studio/conlang"],
  });
  return useReactiveGlyphProfile(studio);
}

// ── Types ──────────────────────────────────────────────────────────────────

interface ConlangStroke {
  type: string; x1?: number; y1?: number; x2?: number; y2?: number;
  cx?: number; cy?: number; r?: number; startAngle?: number; endAngle?: number;
  weight?: "thin" | "medium" | "thick";
}
interface StudioSymbol {
  id: string; romanization: string; meaning: string; phoneme: string;
  ttsText: string; category: string; strokes: ConlangStroke[]; svgPath: string;
}
interface DictionaryEntry {
  id: string; word: string; english: string; level: 1|2|3|4|5|6;
  partOfSpeech: string; pronunciation: string; symbolIds: string[];
  example: { conlang: string; english: string };
}
interface GrammarRule {
  id: string; category: string; name: string; rule: string;
  description: string; example: { conlang: string; english: string };
}
interface Particle {
  id: string; symbolId: string; romanization: string; pronunciation: string;
  ttsText: string; function: string; whenToUse: string;
  position: 'sentence-final' | 'sentence-initial' | 'noun-suffix' | 'verb-suffix' | 'between-words';
  examples: { conlang: string; english: string }[];
}
interface SyntaxGuide {
  wordOrder: string; title: string; pattern: string; overview: string;
  rules: string[];
  examples: { conlang: string; english: string; breakdown: string }[];
  pitfalls: string[];
}
interface ConlangStudioData {
  id: string; languageName: string; languageDescription: string;
  inspirations: string[]; scriptStyle: string; wordOrder: string;
  toneLanguage: boolean; ttsLang: string;
  symbols: StudioSymbol[]; grammar: GrammarRule[]; dictionary: DictionaryEntry[];
  particles?: Particle[]; syntaxGuide?: SyntaxGuide | null;
  status: string;
  // Eva-authored writing-system metadata. Populated only when the user opted
  // into "Let Eva design the language" — Eva picks her own script name, a
  // signature ornament modifier (orbital/spiral/tendrilled/etc), and writes
  // a short description of how her script visually feels.
  scriptName?: string;
  scriptModifier?: string;
  scriptDescription?: string;
  phonologyNotes?: string;
}
interface TranslatedToken {
  original: string; conlang: string; pronunciation: string;
  english: string; known: boolean; symbolIds?: string[];
}

// ── Audio ──────────────────────────────────────────────────────────────────
// Centralized in client/src/lib/conlang-tts.ts so studio + keyboard share
// the same loud, tonal-aware speech behavior.

// Build a TTS-friendly pronunciation by joining the symbols' ttsText fields
// (which were specifically designed to sound right in Web Speech), falling
// back to the legacy `pronunciation` field if symbols aren't loaded.
function ttsForEntry(
  pronunciation: string,
  symbolIds: string[] | undefined,
  symbolMap: Map<string, { ttsText?: string; romanization: string }>,
): string {
  if (symbolIds && symbolIds.length) {
    const parts = symbolIds
      .map(id => symbolMap.get(id))
      .filter(Boolean)
      .map(s => (s!.ttsText || s!.romanization || "").trim())
      .filter(Boolean);
    if (parts.length) return parts.join(" ");
  }
  return pronunciation;
}

// Speak a conlang example sentence word-by-word using the dictionary/particle
// lookup, so each token gets its custom ttsText (instead of letting the
// browser mispronounce the whole romanized string at once). Mirrors the
// behavior of `speakWhole` in PhraseCard, but driven by `wordLookup` rather
// than a phrase translator. Unknown tokens fall back to the raw romanization.
function speakConlangSentence(
  conlang: string,
  lookup: Map<string, ConlangWordEntry>,
  symbolMap: Map<string, StudioSymbol>,
  ttsLang: string,
) {
  const parts = conlang.split(/(\s+|[.,!?;:"()[\]{}\-—])/).filter(Boolean);
  const chunks: string[] = [];
  for (const tok of parts) {
    if (/^\s+$/.test(tok)) continue;
    if (/^[.,!?;:"()[\]{}\-—]$/.test(tok)) continue;
    const found = lookup.get(tok.toLowerCase());
    const text = found
      ? ttsForEntry(found.pronunciation, found.symbolIds, symbolMap)
      : tok;
    const trimmed = text.trim();
    if (trimmed) chunks.push(trimmed);
  }
  if (!chunks.length) return;
  speak(chunks.join(", "), ttsLang);
}

// ── Sounds & Syllables helpers ────────────────────────────────────────────
//
// Used by the Sounds tab to break each alphabet symbol's romanization
// (which is itself a whole syllable in this writing system, e.g. "quan",
// "myeong", "no") into onset / nucleus / coda pieces and play each piece
// on its own. The split is a romanization-level heuristic (it inspects
// Latin letters and accented vowels). Phoneme strings live in IPA which
// is harder to feed to the browser's speech engine.

const VOWEL_LETTERS = "aeiouyāáǎàēéěèīíǐìōóǒòūúǔù";

// Onset digraphs that include a letter we'd otherwise treat as a vowel
// (mostly `qu`, `kw`, `hw` for the labialized stops, and consonant + `y`
// glides like `ny`, `my`, `ly`). We peel these off the front first so
// that "quan" becomes onset `qu` + nucleus `a` + coda `n` instead of
// onset `q` + nucleus `ua` + coda `n`. Otherwise the per-piece TTS
// override for `qu` (`kwuh`) would never fire.
const ONSET_DIGRAPHS = ["qu", "kw", "hw", "ny", "my", "ly", "kh", "ch", "sh", "th", "ph", "gh", "zh"];

function isVowelChar(ch: string): boolean {
  return VOWEL_LETTERS.includes(ch.toLowerCase());
}

function splitSyllable(romanization: string): { onset: string; nucleus: string; coda: string } {
  if (!romanization) return { onset: "", nucleus: "", coda: "" };
  const lower = romanization.toLowerCase();
  let rest = lower;
  let onset = "";
  // Step 1: try to peel a known onset digraph (so `qu` / `ny` etc stay glued).
  for (const d of ONSET_DIGRAPHS) {
    if (rest.startsWith(d)) { onset = d; rest = rest.slice(d.length); break; }
  }
  // Step 2: keep peeling any remaining leading consonants (covers clusters
  // like `pr`, `str`).
  while (rest.length > 0 && !isVowelChar(rest[0])) {
    onset += rest[0];
    rest = rest.slice(1);
  }
  // Step 3: nucleus = the vowel run.
  let nucleus = "";
  while (rest.length > 0 && isVowelChar(rest[0])) {
    nucleus += rest[0];
    rest = rest.slice(1);
  }
  // Step 4: coda = whatever is left.
  const coda = rest;
  // No vowel at all: fall back to treating the whole token as one chunk
  // so the syllable still plays (rare, e.g. all-consonant exclamations).
  if (!nucleus) return { onset: "", nucleus: romanization, coda: "" };
  return { onset, nucleus, coda };
}

function isVowelPiece(piece: string): boolean {
  if (!piece) return false;
  return new RegExp(`[${VOWEL_LETTERS}]`, "i").test(piece);
}

// Speak a tiny phoneme piece. Vowels are spoken as-is. Consonants get a
// short schwa appended ("p" → "puh", "kh" → "khuh") so the browser TTS
// engine actually pronounces the consonant sound instead of spelling out
// the letter name ("pee", "kay-aitch"). Common digraphs get hand-tuned
// approximations so they sound right.
const CONSONANT_SCHWA_OVERRIDES: Record<string, string> = {
  qu: "kwuh",
  kw: "kwuh",
  hw: "hwuh",
  ng: "ng",
  ny: "nyuh",
  my: "myuh",
  ly: "lyuh",
  kh: "khuh",
  ch: "chuh",
  sh: "shuh",
  th: "thuh",
  ph: "fuh",
  gh: "guh",
  zh: "zhuh",
};

function speakSyllablePiece(piece: string, ttsLang: string) {
  if (!piece) return;
  if (isVowelPiece(piece)) {
    speak(piece, ttsLang);
    return;
  }
  const key = piece.toLowerCase();
  const spoken = CONSONANT_SCHWA_OVERRIDES[key] ?? `${piece}uh`;
  speak(spoken, ttsLang);
}

// ── Hand-drawn glyph helper components ────────────────────────────────────

function ParticleGlyph({ sym }: { sym: StudioSymbol }) {
  const profile = useStudioGlyphProfile();
  return (
    <HandwrittenGlyph
      strokes={sym.strokes}
      profile={profile}
      size={56}
      fallbackSvgPath={sym.svgPath}
      ariaLabel={`Glyph for ${sym.romanization}`}
    />
  );
}

function AlphabetCardGlyph({ sym }: { sym: StudioSymbol }) {
  const profile = useStudioGlyphProfile();
  return (
    <HandwrittenGlyph
      strokes={sym.strokes}
      profile={profile}
      size={64}
      fallbackSvgPath={sym.svgPath}
      className="rounded-lg border border-border/30"
      ariaLabel={`Glyph for ${sym.romanization}`}
    />
  );
}

function RerollHandButton({ studioId, scriptStyle }: { studioId: string; scriptStyle?: string }) {
  const profile = useStudioGlyphProfile();
  const info = PEN_TOOL_INFO[profile.penTool];
  return (
    <div className="flex items-center gap-1">
      <Button
        size="sm"
        variant="outline"
        className="gap-2"
        title={`Currently writing with: ${info.label}. Click to roll a fresh hand.`}
        data-testid="button-reroll-hand"
        onClick={() => rerollGlyphProfile(studioId, scriptStyle)}
      >
        <PenIcon className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{info.label}</span>
        <span className="sm:hidden">Hand</span>
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="px-2"
        title="Reset to the default hand for this language"
        data-testid="button-reset-hand"
        onClick={() => clearGlyphProfileOverride(studioId)}
      >
        ↺
      </Button>
    </div>
  );
}

// ── Symbol SVG card ────────────────────────────────────────────────────────

function SymbolCard({ symbol, ttsLang, onClick }: {
  symbol: StudioSymbol; ttsLang: string; onClick: () => void;
}) {
  const profile = useStudioGlyphProfile();
  return (
    <div
      className="group flex flex-col items-center gap-1.5 p-2 rounded-xl border border-border/40 bg-card/60 hover:border-violet-400/40 hover:bg-violet-500/5 transition-all cursor-pointer"
      onClick={onClick}
      data-testid={`symbol-card-${symbol.id}`}
    >
      <div className="relative">
        <HandwrittenGlyph
          strokes={symbol.strokes}
          profile={profile}
          size={68}
          fallbackSvgPath={symbol.svgPath}
          className="rounded-lg"
          ariaLabel={`Glyph for ${symbol.romanization}`}
        />
        <button
          className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-violet-500 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow"
          onClick={e => { e.stopPropagation(); speak(symbol.ttsText, ttsLang); }}
          data-testid={`button-speak-${symbol.id}`}
          title={`Hear: ${symbol.ttsText}`}
        >
          <Volume2 className="h-3 w-3" />
        </button>
      </div>
      <div className="text-center">
        <div className="text-[11px] font-mono font-semibold text-foreground" data-testid={`symbol-rom-${symbol.id}`}>{symbol.romanization}</div>
        {symbol.ttsText && symbol.ttsText !== symbol.romanization && (
          <div className="text-[10px] font-mono text-violet-500 dark:text-violet-300 leading-tight" data-testid={`symbol-tone-${symbol.id}`}>{symbol.ttsText}</div>
        )}
        <div className="text-[9px] text-muted-foreground max-w-[68px] truncate">{symbol.meaning.split(",")[0]}</div>
      </div>
    </div>
  );
}

// ── Symbol detail modal ────────────────────────────────────────────────────

function SymbolModal({ symbol, ttsLang, onClose }: { symbol: StudioSymbol; ttsLang: string; onClose: () => void }) {
  const profile = useStudioGlyphProfile();
  const penInfo = PEN_TOOL_INFO[profile.penTool];
  const downloadGlyphSvg = () => {
    // Always render through the standalone helper so the exported file is
    // self-contained. When strokes are missing (legacy data) we hand a
    // single-line stroke synthesized from the saved svgPath to the renderer
    // via the fallback path so the file still ends up with paper + ink
    // styling instead of an empty document.
    let svg: string;
    if (symbol.strokes && symbol.strokes.length > 0) {
      svg = renderGlyphToStandaloneSvg(symbol.strokes, profile, 512);
    } else if (symbol.svgPath) {
      svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="512" height="512">
        <path d="${symbol.svgPath}" fill="none" stroke="${profile.inkColor}" stroke-width="3.2"
              stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
    } else {
      return;
    }
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${symbol.romanization || symbol.id}.svg`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-card border border-border rounded-2xl p-6 max-w-xs w-full shadow-2xl" onClick={e => e.stopPropagation()} data-testid="symbol-modal">
        <div className="flex gap-4 items-start">
          <HandwrittenGlyph
            strokes={symbol.strokes}
            profile={profile}
            size={100}
            fallbackSvgPath={symbol.svgPath}
            className="rounded-xl border border-border/40 shrink-0"
            ariaLabel={`Glyph for ${symbol.romanization}`}
          />
          <div className="flex-1 min-w-0 space-y-1">
            <div className="text-2xl font-mono font-bold" data-testid="modal-rom">{symbol.romanization}</div>
            {symbol.ttsText && symbol.ttsText !== symbol.romanization && (
              <div className="text-xl font-mono font-semibold text-violet-500 dark:text-violet-300" data-testid="modal-tone">
                {symbol.ttsText}
              </div>
            )}
            <div className="text-sm text-muted-foreground">{symbol.phoneme}</div>
            <div className="text-sm">{symbol.meaning}</div>
            <Badge variant="secondary" className="text-[10px]">{symbol.category}</Badge>
            <div className="text-[10px] text-muted-foreground pt-1" data-testid="modal-pen-style">
              <span className="font-medium text-violet-600 dark:text-violet-300">{penInfo.label}</span>
              <span className="opacity-70"> · {penInfo.origin}</span>
            </div>
          </div>
        </div>
        <Button className="w-full mt-4 gap-2" variant="outline" onClick={() => speak(symbol.ttsText, ttsLang, 0.65 as any)} data-testid="modal-speak">
          <Volume2 className="h-4 w-4" /> Pronounce: "{symbol.ttsText}"
        </Button>
        <Button className="w-full mt-2 gap-2" variant="outline" size="sm" onClick={downloadGlyphSvg} data-testid="modal-export-svg">
          <DownloadIcon className="h-3.5 w-3.5" /> Export glyph as SVG
        </Button>
        <Button className="w-full mt-2" variant="ghost" size="sm" onClick={onClose}>Close</Button>
      </div>
    </div>
  );
}

// ── Inline glyph — small clickable SVG used in translation output / popup ──

function InlineGlyph({ symbol, size = 26, onClick, testId }: {
  symbol: StudioSymbol; size?: number; onClick: () => void; testId?: string;
}) {
  const profile = useStudioGlyphProfile();
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") e.stopPropagation(); }}
      className="inline-flex items-center justify-center rounded hover:bg-violet-400/15 transition-colors p-0.5 focus:outline-none focus:ring-2 focus:ring-violet-400/40"
      data-testid={testId}
      title={`${symbol.romanization} — ${symbol.meaning.split(",")[0]}`}
      aria-label={`${symbol.romanization} (${symbol.meaning.split(",")[0]})`}
    >
      <HandwrittenGlyph
        strokes={symbol.strokes}
        profile={profile}
        size={size}
        paper={false}
        fallbackSvgPath={symbol.svgPath}
        className="overflow-visible"
      />
    </button>
  );
}

// ── View mode (shared across translator / grammar / particles / dictionary) ─

type ViewMode = "both" | "roman" | "glyphs";

function isViewMode(v: unknown): v is ViewMode {
  return v === "both" || v === "roman" || v === "glyphs";
}

const VIEW_MODE_STORAGE_KEY = "conlang-view-mode";
const LEGACY_VIEW_MODE_STORAGE_KEY = "conlang-translator-view";

// Persistent expand/collapse state for major studio panels. Each key follows
// the same pattern as VIEW_MODE_STORAGE_KEY: read once on first render, write
// on every change, and mirror cross-tab updates via the `storage` event so
// returning visitors find the studio in the layout they left it in.
const SYNTAX_OPEN_STORAGE_KEY = "conlang-syntax-open";
// Persistent filter chip selections for the Grammar and Dictionary tabs.
// Same pattern as VIEW_MODE_STORAGE_KEY / SYNTAX_OPEN_STORAGE_KEY: read once
// on first render, write on every change, mirror cross-tab via storage events.
const GRAMMAR_CAT_STORAGE_KEY = "conlang-grammar-cat";
const DICT_LEVEL_STORAGE_KEY  = "conlang-dict-level";
// Persistent active-tab selection so returning visitors land back on the tab
// they were last using (Dictionary, Grammar, Translator, …) instead of always
// being bounced to "setup". Validated against the `Tab` union below before use.
const TAB_STORAGE_KEY = "conlang-active-tab";

function readPersistedBool(key: string, fallback: boolean): boolean {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === "true") return true;
    if (raw === "false") return false;
  } catch {}
  return fallback;
}

function readPersistedString(key: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (typeof raw === "string" && raw.length > 0) return raw;
  } catch {}
  return fallback;
}

// Dictionary level filter is a number-or-"all" union. Encode "all" as the
// literal string and numbers as their decimal representation; reject anything
// that doesn't round-trip cleanly so corrupt storage falls back gracefully.
function readPersistedDictLevel(key: string, fallback: number | "all"): number | "all" {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === "all") return "all";
    if (raw != null && /^-?\d+$/.test(raw)) {
      const n = Number(raw);
      if (Number.isFinite(n)) return n;
    }
  } catch {}
  return fallback;
}

function ViewModeToggle({
  value, onChange, idPrefix = "view", className = "",
}: {
  value: ViewMode;
  onChange: (v: ViewMode) => void;
  idPrefix?: string;
  className?: string;
}) {
  return (
    <div
      className={`flex items-center gap-2 flex-wrap ${className}`}
      data-testid={`${idPrefix}-toggle`}
    >
      <span className="text-xs text-muted-foreground">View:</span>
      <div
        className="inline-flex rounded-lg border border-border/60 bg-card/60 p-0.5"
        role="radiogroup"
        aria-label="Glyph and romanization view mode"
      >
        {([
          { id: "both",   label: "Glyphs + Roman" },
          { id: "roman",  label: "Roman only"     },
          { id: "glyphs", label: "Glyphs only"    },
        ] as const).map(opt => (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={value === opt.id}
            onClick={() => onChange(opt.id)}
            className={`px-2.5 py-1 text-[11px] rounded-md transition-colors ${
              value === opt.id
                ? "bg-violet-500/20 text-violet-300"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
            }`}
            data-testid={`${idPrefix}-${opt.id}`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Conlang word lookup + inline sentence renderer ─────────────────────────
//
// Grammar/particle examples are stored as plain conlang romanization strings
// (e.g. "tu mira ne."), not as token arrays with per-word symbolIds. To show
// glyphs above each word we build a romanization → symbolIds lookup from the
// dictionary + particle list, then tokenize the example and render glyphs
// where we have a match. Words without a mapping degrade to romanized text.

interface ConlangWordEntry {
  symbolIds: string[];
  pronunciation: string;
  label: string;
}

function buildConlangWordLookup(
  dictionary: DictionaryEntry[] | undefined,
  particles: Particle[] | undefined,
): Map<string, ConlangWordEntry> {
  const m = new Map<string, ConlangWordEntry>();
  // Particles first so their function label wins for ambiguous tokens like
  // "no" (negation particle) where a dictionary entry might shadow it.
  for (const p of particles ?? []) {
    if (!p.romanization) continue;
    m.set(p.romanization.toLowerCase(), {
      symbolIds: p.symbolId ? [p.symbolId] : [],
      pronunciation: p.pronunciation,
      label: p.function,
    });
  }
  for (const e of dictionary ?? []) {
    if (!e.word) continue;
    const k = e.word.toLowerCase();
    if (!m.has(k)) {
      m.set(k, {
        symbolIds: e.symbolIds || [],
        pronunciation: e.pronunciation,
        label: e.english,
      });
    }
  }
  return m;
}

function ConlangSentence({
  conlang, lookup, symbolMap, ttsLang, onGlyphClick, testId, glyphSize = 22,
  viewMode = "both",
}: {
  conlang: string;
  lookup: Map<string, ConlangWordEntry>;
  symbolMap: Map<string, StudioSymbol>;
  ttsLang: string;
  onGlyphClick: (s: StudioSymbol) => void;
  testId: string;
  glyphSize?: number;
  viewMode?: ViewMode;
}) {
  const parts = conlang.split(/(\s+|[.,!?;:"()[\]{}\-—])/).filter(Boolean);
  const showGlyphs = viewMode !== "roman";
  const showRoman  = viewMode !== "glyphs";
  return (
    <div className="flex flex-wrap items-end gap-x-1.5 gap-y-1.5" data-testid={testId}>
      {parts.map((tok, i) => {
        if (/^\s+$/.test(tok)) return <span key={i} className="w-0.5" />;
        if (/^[.,!?;:"()[\]{}\-—]$/.test(tok)) {
          return (
            <span key={i} className="text-sm font-mono text-violet-300/80 self-end pb-0.5">
              {tok}
            </span>
          );
        }
        const norm = tok.toLowerCase();
        const found = lookup.get(norm);
        const syms = (found?.symbolIds ?? [])
          .map(id => symbolMap.get(id))
          .filter((s): s is StudioSymbol => !!s);
        if (syms.length === 0) {
          // Fallback: no glyphs available for this word, so always show the
          // romanization (even in "glyphs only" mode) — otherwise the sentence
          // would have invisible holes and become unreadable.
          return (
            <span
              key={i}
              className="text-sm font-mono text-violet-300/90 self-end pb-0.5"
              data-testid={`${testId}-word-${i}`}
            >
              {tok}
            </span>
          );
        }
        const ttsText = found
          ? ttsForEntry(found.pronunciation, found.symbolIds, symbolMap)
          : tok;
        return (
          <span
            key={i}
            role="button"
            tabIndex={0}
            className="inline-flex flex-col items-center align-bottom cursor-pointer rounded px-0.5 hover:bg-violet-400/10 focus:outline-none focus:ring-2 focus:ring-violet-400/40"
            onClick={(e) => { e.stopPropagation(); speak(ttsText, ttsLang); }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                speak(ttsText, ttsLang);
              }
            }}
            title={found?.label ? `${tok} — ${found.label}` : tok}
            data-testid={`${testId}-word-${i}`}
          >
            {showGlyphs && (
              <span className={`flex items-end gap-0.5 leading-none text-foreground ${showRoman ? "mb-0.5" : ""}`}>
                {syms.map((s, gi) => (
                  <InlineGlyph
                    key={gi}
                    symbol={s}
                    size={glyphSize}
                    onClick={() => onGlyphClick(s)}
                    testId={`${testId}-glyph-${i}-${gi}`}
                  />
                ))}
              </span>
            )}
            {showRoman && (
              <span className="text-xs font-mono text-violet-300/90">{tok}</span>
            )}
          </span>
        );
      })}
    </div>
  );
}

// ── Particle card ──────────────────────────────────────────────────────────

function ParticleCard({
  particle, symbolMap, ttsLang, wordLookup, onGlyphClick, viewMode,
}: {
  particle: Particle;
  symbolMap: Map<string, StudioSymbol>;
  ttsLang: string;
  wordLookup: Map<string, ConlangWordEntry>;
  onGlyphClick: (s: StudioSymbol) => void;
  viewMode: ViewMode;
}) {
  const sym = symbolMap.get(particle.symbolId);
  const positionLabel: Record<Particle["position"], string> = {
    "sentence-final": "End of sentence",
    "sentence-initial": "Start of sentence",
    "noun-suffix": "After a noun",
    "verb-suffix": "After a verb",
    "between-words": "Between two words",
  };
  return (
    <Card className="border-border/50" data-testid={`particle-${particle.id}`}>
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start gap-3">
          {sym && (
            <button
              onClick={() => speak(sym.ttsText || particle.ttsText, ttsLang)}
              className="shrink-0 rounded-lg border border-border/40 bg-background/60 p-1 hover:border-violet-400/60 transition-colors"
              data-testid={`particle-glyph-${particle.id}`}
              aria-label="Hear character"
            >
              <ParticleGlyph sym={sym} />
            </button>
          )}
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-xl font-mono font-bold text-violet-400" data-testid={`particle-rom-${particle.id}`}>{particle.romanization}</span>
              <span className="text-xs text-muted-foreground">/{particle.pronunciation}/</span>
              <button
                onClick={() => speak(particle.ttsText, ttsLang)}
                className="ml-auto inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] border border-border hover:border-violet-400/60"
                data-testid={`particle-speak-${particle.id}`}
              >
                <Volume2 className="h-3 w-3" /> Hear
              </button>
            </div>
            <div className="mt-1 text-sm font-medium">{particle.function}</div>
            <Badge variant="outline" className="mt-1 text-[10px]">{positionLabel[particle.position]}</Badge>
          </div>
        </div>
        <div className="rounded-lg bg-muted/30 px-3 py-2 border border-border/30">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground/70 mb-1">When to use</div>
          <p className="text-xs leading-relaxed">{particle.whenToUse}</p>
        </div>
        <div className="space-y-1.5">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground/70">Examples</div>
          {particle.examples.map((ex, i) => (
            <div key={i}
              className="rounded-md bg-violet-500/5 px-3 py-2 border border-violet-400/20 cursor-pointer hover:bg-violet-500/10"
              onClick={() => speakConlangSentence(ex.conlang, wordLookup, symbolMap, ttsLang)}
              data-testid={`particle-example-${particle.id}-${i}`}>
              <div className="flex items-start justify-between gap-2">
                <ConlangSentence
                  conlang={ex.conlang}
                  lookup={wordLookup}
                  symbolMap={symbolMap}
                  ttsLang={ttsLang}
                  onGlyphClick={onGlyphClick}
                  testId={`particle-example-sentence-${particle.id}-${i}`}
                  glyphSize={20}
                  viewMode={viewMode}
                />
                <Volume2 className="h-3 w-3 text-muted-foreground/40 mt-1 shrink-0" />
              </div>
              <div className="text-[11px] text-muted-foreground mt-1">{ex.english}</div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

// ── Syntax guide card ──────────────────────────────────────────────────────

function SyntaxGuideCard({
  guide, ttsLang, open, onToggle, symbolMap, wordLookup, onGlyphClick, viewMode,
}: {
  guide: SyntaxGuide;
  ttsLang: string;
  open: boolean;
  onToggle: () => void;
  symbolMap: Map<string, StudioSymbol>;
  wordLookup: Map<string, ConlangWordEntry>;
  onGlyphClick: (s: StudioSymbol) => void;
  viewMode: ViewMode;
}) {
  return (
    <Card className="border-violet-400/30 bg-violet-500/5" data-testid="syntax-guide">
      <CardHeader className="pb-2 pt-3 px-4 cursor-pointer" onClick={onToggle}>
        <div className="flex items-center gap-2">
          <ListOrdered className="h-4 w-4 text-violet-400 shrink-0" />
          <div className="flex-1 min-w-0">
            <CardTitle className="text-sm">{guide.title}</CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">How to put a sentence together</p>
          </div>
          {open ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
        </div>
      </CardHeader>
      {open && (
        <CardContent className="px-4 pb-4 pt-1 space-y-3">
          <div className="rounded-lg bg-background/60 px-3 py-2 border border-border/30">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground/70">Pattern</div>
            <div className="text-base font-mono font-semibold text-violet-300 mt-0.5" data-testid="syntax-pattern">{guide.pattern}</div>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">{guide.overview}</p>
          <div className="space-y-1.5">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground/70">Rules</div>
            <ul className="space-y-1.5">
              {guide.rules.map((r, i) => (
                <li key={i} className="text-xs leading-relaxed pl-4 relative" data-testid={`syntax-rule-${i}`}>
                  <span className="absolute left-0 top-1 h-1.5 w-1.5 rounded-full bg-violet-400/60" />
                  {r}
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-1.5">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground/70">Worked examples</div>
            {guide.examples.map((ex, i) => (
              <div key={i}
                className="rounded-md bg-background/60 px-3 py-2 border border-border/30 cursor-pointer hover:border-violet-400/40"
                onClick={() => speakConlangSentence(ex.conlang, wordLookup, symbolMap, ttsLang)}
                data-testid={`syntax-example-${i}`}>
                <div className="flex items-start justify-between gap-2">
                  <ConlangSentence
                    conlang={ex.conlang}
                    lookup={wordLookup}
                    symbolMap={symbolMap}
                    ttsLang={ttsLang}
                    onGlyphClick={onGlyphClick}
                    testId={`syntax-example-sentence-${i}`}
                    glyphSize={20}
                    viewMode={viewMode}
                  />
                  <Volume2 className="h-3 w-3 text-muted-foreground/40 mt-1 shrink-0" />
                </div>
                <div className="text-[11px] text-muted-foreground mt-1">{ex.english}</div>
                <div className="text-[10px] text-muted-foreground/70 font-mono mt-0.5">{ex.breakdown}</div>
              </div>
            ))}
          </div>
          {guide.pitfalls.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] uppercase tracking-wider text-muted-foreground/70 flex items-center gap-1.5">
                <AlertTriangle className="h-3 w-3 text-amber-400" /> Common pitfalls
              </div>
              <ul className="space-y-1">
                {guide.pitfalls.map((p, i) => (
                  <li key={i} className="text-xs leading-relaxed pl-4 relative text-muted-foreground" data-testid={`syntax-pitfall-${i}`}>
                    <span className="absolute left-0 top-1 h-1.5 w-1.5 rounded-full bg-amber-400/60" />
                    {p}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}

// ── Inspirations & options ─────────────────────────────────────────────────

const INSPIRATIONS = [
  // East Asian
  "Chinese","Mandarin","Cantonese","Japanese","Korean","Vietnamese",
  "Thai","Lao","Burmese","Khmer","Tibetan","Mongolian",
  // South Asian
  "Sanskrit","Hindi","Tamil","Bengali","Urdu","Punjabi",
  "Telugu","Malayalam","Marathi","Sinhala","Nepali","Gujarati",
  // Middle Eastern
  "Arabic","Persian","Hebrew","Aramaic","Pashto","Kurdish",
  "Akkadian","Phoenician",
  // Slavic / Cyrillic / Greek
  "Russian","Ukrainian","Polish","Czech","Serbian","Bulgarian",
  "Macedonian","Croatian","Slovenian","Slovak","Greek",
  // Romance / Latin / Celtic / Germanic
  "Latin","Italian","Spanish","French","Portuguese","Romanian","Catalan",
  "German","Dutch","Norwegian","Swedish","Danish","Icelandic",
  "Welsh","Irish","Scottish Gaelic",
  // Other European
  "Finnish","Estonian","Hungarian","Turkish","Basque","Albanian",
  // African
  "Swahili","Zulu","Xhosa","Yoruba","Amharic","Somali","Hausa","Igbo","Wolof",
  // Pacific / Oceanic
  "Hawaiian","Maori","Samoan","Tongan","Fijian","Tahitian","Chamorro",
  // Native American
  "Navajo","Quechua","Nahuatl","Cherokee","Inuktitut","Guarani",
  // Constructed / historic
  "Esperanto","Old Norse","Old English","Sumerian","Coptic","Etruscan",
  // ── Non-Latin scripts (no Roman letters in their writing systems) ──
  // Brahmic / Indic
  "Kannada","Odia","Assamese","Brahmi","Kharosthi",
  // Arabic-script & Semitic
  "Sindhi","Uyghur","Yiddish","Syriac","Ge'ez",
  // West African scripts
  "N'Ko","Adlam","Tifinagh","Vai","Bamum","Mende",
  // Sinitic / East Asian rare
  "Nüshu","Tangut","Manchu","Yi",
  // Ancient logographic
  "Mayan","Egyptian Hieroglyphs","Cuneiform","Linear B",
  // Insular SE Asian
  "Javanese","Balinese","Baybayin",
  // Indigenous syllabaries
  "Cree",
  // Caucasus / early Slavic
  "Armenian","Georgian","Glagolitic",

  // ── 200+ additional languages with distinctive scripts ─────────────────
  // Ancient Anatolian / Aegean / Iberian
  "Hittite Hieroglyphs","Linear A","Cypriot","Cypro-Minoan",
  "Carian","Lycian","Lydian","Old Italic","Gothic",
  "Younger Futhark","Anglo-Saxon Futhorc","Old Hungarian","Old Turkic","Old Permic",
  // Ancient Caucasian / Aramaic family
  "Caucasian Albanian","Hatran","Mandaic","Nabataean","Palmyrene",
  "Imperial Aramaic","Manichaean","Sogdian","Old Sogdian","Old Uyghur",
  "Inscriptional Parthian","Inscriptional Pahlavi","Psalter Pahlavi",
  "Elymaic","Chorasmian",
  // Ancient Iranian / Mesopotamian
  "Avestan","Old Persian","Ugaritic","Old North Arabian","Old South Arabian",
  // Nubian / Meroitic
  "Meroitic Hieroglyphs","Meroitic Cursive","Old Nubian",
  // Brahmic extended
  "Meitei","Lepcha","Limbu","Chakma","Sora Sompeng","Saurashtra",
  "Sylheti Nagari","Tirhuta","Modi","Sharada","Grantha","Bhaiksuki",
  "Marchen","Newa","Soyombo","Zanabazar Square","Phags-pa","Siddham",
  "Khudawadi","Multani","Mahajani","Dogra","Takri",
  "Pahawh Hmong","Pollard Miao","Lisu","Santali","Ho","Warang Citi",
  // South Asian languages with Devanagari/Indic roots
  "Kashmiri","Konkani","Bodo","Dogri","Bhojpuri","Maithili",
  "Magahi","Awadhi","Rajasthani","Marwari","Garhwali","Mizo","Nagamese",
  // Southeast Asian abugidas
  "Cham","Tai Le","Tai Tham","New Tai Lue","Tai Viet","Shan",
  "Sundanese","Buhid","Hanunoo","Tagbanwa","Rejang","Batak",
  "Buginese","Makasar","Mon","Karen","Hmong","Mien","Akha","Lahu","Wa",
  "Tagalog","Cebuano","Ilocano","Hiligaynon","Bicolano","Tetum",
  // Sinitic varieties
  "Khitan Small Script","Jurchen","Hokkien","Hakka","Shanghainese",
  "Min Nan","Teochew","Taiwanese",
  // African extended
  "Bassa Vah","Medefaidrin","Tigrinya","Tigre","Oromo","Akan",
  "Twi","Ewe","Fon","Lingala","Kinyarwanda","Kirundi","Luganda",
  "Shona","Sesotho","Tswana","Bambara","Mandinka","Sango","Bemba",
  "Chewa","Tumbuka","Kikuyu","Kikongo",
  // Modern Pacific / Austronesian
  "Tok Pisin","Bislama","Marshallese","Kiribati","Niuean","Rarotongan",
  "Palauan","Kosraean","Pohnpeian","Yapese","Trukese","Nauruan",
  // American Indigenous extended
  "Osage","Deseret","Shavian","Aymara","Mapudungun","Lakota","Dakota",
  "Ojibwe","Mohawk","Choctaw","Hopi","Yucatec Maya","K'iche'",
  "Mixtec","Zapotec","Tupi","Apache","Creek","Chickasaw",
  // Caucasian / Central Asian Cyrillic
  "Yakut","Buryat","Kalmyk","Tatar","Bashkir","Chuvash","Ossetian",
  "Avar","Chechen","Ingush","Kazakh","Kyrgyz","Turkmen","Uzbek","Tajik",
  "Karakalpak","Crimean Tatar","Kabardian","Adyghe","Lezgian",
  // European extended
  "Belarusian","Old Church Slavonic","Faroese","Frisian","Luxembourgish",
  "Romansh","Friulian","Sardinian","Sicilian","Neapolitan","Venetian",
  "Asturian","Galician","Aragonese","Occitan","Corsican",
  "Manx","Cornish","Breton","Walloon","Bosnian","Montenegrin",
  // Uralic / Siberian
  "Karelian","Komi","Udmurt","Mari","Erzya","Khanty","Mansi",
  "Nenets","Sami","Veps","Moksha",
  // Germanic regional
  "Plattdeutsch","Bavarian","Swiss German",
  // Khoisan / click languages
  "Khoekhoe","Ju'hoan","Hadza","Sandawe",
  // More Polynesian / Micronesian
  "Tuvaluan","Tahitian Maohi","Hawaiian Pidgin",
  // Brahmic ceremonial / liturgical extras
  "Pali","Prakrit","Old Tamil","Old Khmer",
  // Extra ancient
  "Phrygian","Iberian","Tartessian","Numidian","Punic",
  // South & Central American syllabaries / scripts
  "Aleut","Yupik","Aleut Cyrillic","Carrier",
  // West African additional
  "Soninke","Krio","Fula","Dyula",

  // ── 300+ further language inspirations ────────────────────────────────
  // More Tibeto-Burman / Himalayan
  "Dzongkha","Sherpa","Ladakhi","Balti","Sikkimese","Lhasa Tibetan",
  "Amdo Tibetan","Khams Tibetan","Spiti","Purigi","Tamang","Newar",
  "Magar","Limbu Yakthung","Rai","Kiranti","Gurung","Lhomi","Lhotshampa",
  // More Naga / Northeast India
  "Ao Naga","Angami","Sema","Lotha","Konyak","Phom","Chang","Khiamniungan",
  "Yimchunger","Zeme","Liangmai","Rongmei","Karbi","Mising","Tiwa",
  "Garo","Khasi","Pnar","War","Lyngngam","Hmar","Paite","Thadou","Ralte",
  // More Tai-Kadai
  "Zhuang","Buyi","Dong","Sui","Mulam","Maonan","Lakkia","Hlai",
  "Tay","Nung","Lao Phuan","Phuthai","Saek","Yong","Lue","Khün",
  "Phake","Aiton","Khamti","Tai Ahom","Tai Nüa","Bouyei",
  // More Hmong-Mien
  "White Hmong","Green Hmong","Hmu","A-Hmao","Iu Mien","Kim Mun",
  "Mun","She","Bunu",
  // More Dravidian
  "Tulu","Kodava","Toda","Kota","Brahui","Kurukh","Malto","Gondi",
  "Khond","Gadaba","Konda",
  // More Caucasian
  "Mingrelian","Laz","Svan","Andi","Tsez","Hinukh","Bezhta","Dargwa",
  "Tabasaran","Rutul","Tsakhur","Aghul","Khinalug","Budukh","Kryts","Udi",
  "Khwarshi","Botlikh","Karata","Bagvalal","Akhvakh","Tindi","Chamalal",
  "Godoberi","Hunzib","Lak","Archi",
  // More Tungusic / Northeast Asia
  "Evenki","Even","Negidal","Solon","Oroqen","Hezhe","Nanai","Ulch",
  "Orok","Oroch","Udege","Sibe","Daur","Nivkh","Yukaghir",
  "Chukchi","Koryak","Itelmen","Aleut Western",
  // More Mayan
  "Mam","Q'eqchi'","Tzotzil","Tzeltal","Chol","Pokomam","Q'anjob'al",
  "Ixil","Kaqchikel","Tzutujil","Achi","Awakatek","Lacandon","Chuj",
  "Tojolabal","Mopan","Itzaj","Huastec",
  // More South American
  "Aguaruna","Shuar","Wayuu","Kuna","Embera","Pirahã","Yanomami",
  "Tikuna","Bororo","Kayapo","Karajá","Xavante","Mundurukú","Asháninka",
  "Shipibo","Tehuelche","Kawesqar","Yámana","Mapuche","Aymara Highland",
  "Quechua Cusco","Quechua Ayacucho","Quechua Bolivian","Wayampi",
  "Tukano","Desano","Cubeo","Witoto","Bora","Tsachila","Cofán",
  // More North American Indigenous
  "Mi'kmaq","Maliseet","Penobscot","Abenaki","Innu","Naskapi",
  "Atikamekw","Algonquin","Potawatomi","Menominee","Cheyenne","Arapaho",
  "Pawnee","Wichita","Caddo","Omaha","Ponca","Mandan","Hidatsa","Crow",
  "Comanche","Shoshone","Paiute","Ute","Yurok","Karuk","Klamath","Modoc",
  "Nez Perce","Salish","Squamish","Halkomelem","Tlingit","Haida",
  "Tsimshian","Kwakwala","Nuxalk","Heiltsuk","Slavey","Dene","Hupa",
  "Pomo","Wintu","Sahaptin","Coeur d'Alene","Spokane","Blackfoot",
  "Nuu-chah-nulth","Tutchone","Tagish","Gwich'in","Innu-aimun",
  // More African (Bantu, Nilotic, Cushitic, Berber)
  "Tashelhit","Tamazight","Riffian","Kabyle","Mzab","Siwi","Zenaga","Tuareg",
  "Maasai","Samburu","Turkana","Pokot","Kalenjin","Luhya","Luo","Acholi",
  "Lango","Karamojong","Teso","Madi","Lugbara","Alur","Lendu","Bari",
  "Toposa","Nuer","Dinka","Shilluk","Anuak","Murle","Mursi","Hamer",
  "Konso","Sidamo","Wolaytta","Gurage","Afar","Saho","Beja","Nubian",
  "Songhai","Zarma","Kanuri","Tubu","Tonga","Pedi","Venda","Tsonga",
  "Ndebele","Lozi","Lamba","Yao","Makonde","Sukuma","Nyamwezi","Kuria",
  "Iraqw","Datooga","Mossi","Pulaar","Sherbro","Susu","Maninka","Jola",
  "Serer","Konjo","Fang","Bulu","Duala","Bassa","Tiv","Idoma","Igala",
  "Tangale","Bole","Margi","Mafa","Kpelle","Loma",
  // More Semitic
  "Maltese","Mandaean","Samaritan","Mehri","Soqotri","Hobyot","Bathari",
  "Harsusi","Jibbali","Argobba","Harari","Zay",
  // More Slavic / Baltic
  "Polabian","Lower Sorbian","Upper Sorbian","Kashubian","Pomeranian",
  "Old Prussian","Silesian","Rusyn","Lemko","Boyko","Hutsul",
  "Latgalian","Samogitian","Žemaitian",
  // More European historic / minority
  "Old Saxon","Middle Dutch","Old Frisian","Old High German",
  "Middle Low German","Yola","Norn","Anglo-Norman","Old Occitan",
  "Mozarabic","Galician-Portuguese","Anglish","Cumbric","Pictish",
  "Galatian","Celtiberian","Lusitanian","Lepontic","Gaulish",
  "Oscan","Umbrian","Faliscan","Venetic","Messapic","Dacian","Thracian",
  "Illyrian","Camunic",
  // Romani / Roma
  "Vlax Romani","Carpathian Romani","Sinte Romani","Welsh Romani","Erromintxela",
  // Sign languages
  "ASL","BSL","French Sign Language","Japanese Sign Language","Auslan",
  "NZSL","Irish Sign Language","International Sign","Plains Indian Sign",
  "Nicaraguan Sign Language","Al-Sayyid Bedouin Sign",
  // Creoles & Pidgins
  "Haitian Creole","Jamaican Patois","Cape Verdean Creole","Mauritian Creole",
  "Seychellois Creole","Reunion Creole","Louisiana Creole","Sranan Tongo",
  "Saramaccan","Papiamento","Chavacano","Singlish","Manglish",
  "Cameroonian Pidgin","Liberian English","Gullah","Bajan",
  "Trinidadian Creole","Belizean Creole","Guyanese Creole","Kituba",
  "Fanagalo","Tsotsitaal","Russenorsk","Naga Pidgin","Nigerian Pidgin",
  // Constructed languages
  "Lojban","Toki Pona","Klingon","Quenya","Sindarin","Dothraki",
  "High Valyrian","Na'vi","Volapük","Interlingua","Ido","Slovio",
  "Solresol","Loglan","Lingua Franca Nova","Folkspraak","Talossan",
  "Brithenig","Verdurian","Láadan","aUI","Ithkuil","Kelen",
  "Tsolyáni","Mando'a","Marain","Atlantean","Trigedasleng","Belter Creole",
  // More Polynesian / Micronesian / Austronesian outliers
  "Mokilese","Pingelapese","Ngatikese","Sonsorolese","Tobian","Anuta",
  "Tikopia","Pukapuka","Rapa","Mangareva","Tuamotu","Marquesan","Austral",
  "Mangaian","Penrhyn","Aitutaki","Manihiki","Rakahanga","Tongareva",
  "Wallisian","Futunan","Uvean","Mele-Fila","Emae","West Futuna",
  "Rennellese","Bellonese","Pileni","Ifira-Mele",
  // Papuan
  "Enga","Huli","Kewa","Mendi","Wiru","Foe","Fasu","Daribi","Kiwai",
  "Motu","Toaripi","Orokolo","Elema","Mailu","Suau","Buang","Yabem",
  "Bukawa","Manam","Kâte","Nasioi","Buin","Telei","Tok Boi",
  // Australian Aboriginal
  "Pitjantjatjara","Yolŋu","Kunwinjku","Tiwi","Murrinh-Patha","Warlpiri",
  "Kuku-Yalanji","Yidiny","Dyirbal","Wiradjuri","Bundjalung","Gumbainggir",
  "Kamilaroi","Nyungar","Wajarri","Martu","Pintupi","Luritja","Yindjibarndi",
  "Bidjara","Wagiman","Bininj Gunwok","Anindilyakwa","Burarra","Iwaidja",
  "Mawng","Larrakia","Kayardild","Lardil","Arrernte","Anangu",
  // More ancient / extinct
  "Sabaean","Minaean","Qatabanic","Hadramautic","Lihyanite","Thamudic",
  "Safaitic","Ge'ez Old","Eblaite","Hurrian","Urartian","Hattic",
  "Luwian","Palaic","Elamite","Kassite","Tocharian A","Tocharian B",
  "Bactrian","Khotanese","Tumshuqese","Saka","Pyu",
];
// Native-script preview for every inspiration. Shown under the chip name so
// the user can SEE what they're picking — especially useful for non-Latin
// scripts where the language name alone gives no visual hint.
// Some entries (Mayan, Tangut, Mende, Adlam, Nüshu, etc.) live in Unicode
// blocks that not every device has fonts for; in those cases the codepoints
// still show as boxed glyphs which is itself a visual marker.
const INSPIRATION_SAMPLES: Record<string, string> = {
  // East Asian
  "Chinese":"你好世界", "Mandarin":"你好世界", "Cantonese":"你好世界",
  "Japanese":"こんにちは", "Korean":"안녕하세요", "Vietnamese":"Xin chào",
  "Thai":"สวัสดี", "Lao":"ສະບາຍດີ", "Burmese":"မင်္ဂလာပါ",
  "Khmer":"សួស្តី", "Tibetan":"བཀྲ་ཤིས", "Mongolian":"ᠰᠠᠶᠢᠨ ᠪᠠᠶᠢᠨᠠ",
  // South Asian
  "Sanskrit":"नमस्ते", "Hindi":"नमस्ते", "Tamil":"வணக்கம்",
  "Bengali":"নমস্কার", "Urdu":"السلام علیکم", "Punjabi":"ਸਤ ਸ੍ਰੀ",
  "Telugu":"నమస్తే", "Malayalam":"നമസ്കാരം", "Marathi":"नमस्कार",
  "Sinhala":"ආයුබෝවන්", "Nepali":"नमस्ते", "Gujarati":"નમસ્તે",
  // Middle Eastern
  "Arabic":"مرحبا", "Persian":"سلام", "Hebrew":"שלום",
  "Aramaic":"ܫܠܡܐ", "Pashto":"سلام", "Kurdish":"سڵاو",
  "Akkadian":"𒀀𒈾", "Phoenician":"𐤔𐤋𐤌",
  // Slavic / Cyrillic / Greek
  "Russian":"Привет", "Ukrainian":"Привіт", "Polish":"Cześć",
  "Czech":"Ahoj", "Serbian":"Здраво", "Bulgarian":"Здравей",
  "Macedonian":"Здраво", "Croatian":"Bok", "Slovenian":"Živjo",
  "Slovak":"Ahoj", "Greek":"Γειά σου",
  // Romance / Latin / Celtic / Germanic
  "Latin":"Salve", "Italian":"Ciao", "Spanish":"Hola",
  "French":"Bonjour", "Portuguese":"Olá", "Romanian":"Salut", "Catalan":"Hola",
  "German":"Hallo", "Dutch":"Hallo", "Norwegian":"Hei",
  "Swedish":"Hej", "Danish":"Hej", "Icelandic":"Halló",
  "Welsh":"Helo", "Irish":"Dia duit", "Scottish Gaelic":"Halò",
  // Other European
  "Finnish":"Hei", "Estonian":"Tere", "Hungarian":"Szia",
  "Turkish":"Merhaba", "Basque":"Kaixo", "Albanian":"Përshëndetje",
  // African
  "Swahili":"Jambo", "Zulu":"Sawubona", "Xhosa":"Molo",
  "Yoruba":"Bawo", "Amharic":"ሰላም", "Somali":"Salaam",
  "Hausa":"Sannu", "Igbo":"Ndewo", "Wolof":"Salaam",
  // Pacific / Oceanic
  "Hawaiian":"Aloha", "Maori":"Kia ora", "Samoan":"Talofa",
  "Tongan":"Mālō", "Fijian":"Bula", "Tahitian":"Ia ora na", "Chamorro":"Hafa adai",
  // Native American
  "Navajo":"Yáʼátʼééh", "Quechua":"Allianchu", "Nahuatl":"Niltze",
  "Cherokee":"ᎣᏏᏲ", "Inuktitut":"ᐊᐃ", "Guarani":"Mba'éichapa",
  // Constructed / historic
  "Esperanto":"Saluton", "Old Norse":"ᚺᛖᛁᛚᛟ", "Old English":"Wes hāl",
  "Sumerian":"𒀀𒈾", "Coptic":"ⲛⲟⲩϥⲣⲓ", "Etruscan":"𐌀𐌍",
  // ── Non-Latin scripts ──
  "Kannada":"ನಮಸ್ಕಾರ", "Odia":"ନମସ୍କାର", "Assamese":"নমস্কাৰ",
  "Brahmi":"𑀦𑀫𑀲𑁆𑀢𑁂", "Kharosthi":"𐨣𐨨𐨯𐨿𐨟𐨅",
  "Sindhi":"السلام", "Uyghur":"سالام", "Yiddish":"שלום־עליכם",
  "Syriac":"ܫܠܡܐ", "Ge'ez":"ሰላም",
  "N'Ko":"ߒߞߏ", "Adlam":"𞤅𞤢𞤤𞤢𞤥", "Tifinagh":"ⵜⴰⵎⴰⵣⵉⵖⵜ",
  "Vai":"ꕉꕞꕮ", "Bamum":"ꚳꚩꚳ", "Mende":"𞠁𞠂𞠃",
  "Nüshu":"𛅰𛅱𛅲", "Tangut":"𗀁𗀂𗀃", "Manchu":"ᠮᠠᠨᠵᡠ",
  "Yi":"ꆈꌠꒉꏡ",
  "Mayan":"𝋠 𝋡 𝋢", "Egyptian Hieroglyphs":"𓂀 𓏏 𓊪",
  "Cuneiform":"𒀀 𒈾 𒅴", "Linear B":"𐀀 𐀁 𐀂",
  "Javanese":"ꦗꦮ", "Balinese":"ᬅᬓ᭄ᬱᬭ", "Baybayin":"ᜊᜌ᜔ᜊᜌᜒᜈ᜔",
  "Cree":"ᓀᐦᐃᔭᐍᐏᐣ",
  "Armenian":"Բարև", "Georgian":"გამარჯობა", "Glagolitic":"ⰗⰂⰀⰎⰀ",

  // ── 200+ additional language samples ─────────────────────────────────
  // Ancient Anatolian / Aegean / Iberian
  "Hittite Hieroglyphs":"𔐀𔓱𔑮", "Linear A":"𐘀𐘁𐘂",
  "Cypriot":"𐠀𐠁𐠂", "Cypro-Minoan":"𐠷𐠸",
  "Carian":"𐊠𐊡", "Lycian":"𐊀𐊁", "Lydian":"𐤠𐤡",
  "Old Italic":"𐌀𐌁𐌂", "Gothic":"𐌰𐌱𐌲",
  "Younger Futhark":"ᚠᚢᚦ", "Anglo-Saxon Futhorc":"ᚠᚢᚦᚪ",
  "Old Hungarian":"𐲀𐲁", "Old Turkic":"𐰀𐰁𐰂", "Old Permic":"𐍐𐍑",
  // Ancient Caucasian / Aramaic family
  "Caucasian Albanian":"𐔰𐔱", "Hatran":"𐣠𐣡",
  "Mandaic":"ࡀࡁࡂ", "Nabataean":"𐢀𐢁", "Palmyrene":"𐡠𐡡",
  "Imperial Aramaic":"𐡀𐡁", "Manichaean":"𐫀𐫁",
  "Sogdian":"𐼰𐼱", "Old Sogdian":"𐼀𐼁", "Old Uyghur":"𐽰𐽱",
  "Inscriptional Parthian":"𐭀𐭁", "Inscriptional Pahlavi":"𐭠𐭡",
  "Psalter Pahlavi":"𐮀𐮁", "Elymaic":"𐿠𐿡", "Chorasmian":"𐾰𐾱",
  // Ancient Iranian / Mesopotamian
  "Avestan":"𐬀𐬁", "Old Persian":"𐎠𐎡𐎢", "Ugaritic":"𐎀𐎁",
  "Old North Arabian":"𐪀𐪁", "Old South Arabian":"𐩠𐩡",
  // Nubian / Meroitic
  "Meroitic Hieroglyphs":"𐦠𐦡", "Meroitic Cursive":"𐦰𐦱",
  "Old Nubian":"ⳁⳂⳃ",
  // Brahmic extended
  "Meitei":"ꯁꯔ", "Lepcha":"ᰁᰦ", "Limbu":"ᤁᤠ",
  "Chakma":"𑄃𑄧", "Sora Sompeng":"𑃐𑃝", "Saurashtra":"ꢂꢄ",
  "Sylheti Nagari":"ꠀꠁ", "Tirhuta":"𑒀𑒁",
  "Modi":"𑘀𑘁", "Sharada":"𑆀𑆁", "Grantha":"𑌅𑌆",
  "Bhaiksuki":"𑰀𑰁", "Marchen":"𑱰𑱱",
  "Newa":"𑐀𑐁", "Soyombo":"𑩐𑩑", "Zanabazar Square":"𑨀𑨁",
  "Phags-pa":"ꡀꡁ", "Siddham":"𑖀𑖁",
  "Khudawadi":"𑊰𑊱", "Multani":"𑊀𑊁", "Mahajani":"𑅐𑅑",
  "Dogra":"𑠀𑠁", "Takri":"𑚀𑚁",
  "Pahawh Hmong":"𖬀𖬁", "Pollard Miao":"𖼀𖼁",
  "Lisu":"ꓐꓑ", "Santali":"ᱥᱟᱱ", "Ho":"𑢹𑢺", "Warang Citi":"𑢠𑢡",
  // South Asian
  "Kashmiri":"کٲشُر", "Konkani":"कोंकणी", "Bodo":"बर'", "Dogri":"डोगरी",
  "Bhojpuri":"भोजपुरी", "Maithili":"𑒀", "Magahi":"मगही",
  "Awadhi":"अवधी", "Rajasthani":"राजस्थानी", "Marwari":"मारवाड़ी",
  "Garhwali":"गढ़वळि", "Mizo":"Chibai", "Nagamese":"Naga",
  // Southeast Asian
  "Cham":"ꨀꨁ", "Tai Le":"ᥐᥑ", "Tai Tham":"ᨠᨡ",
  "New Tai Lue":"ᦀᦁ", "Tai Viet":"ꪀꪁ", "Shan":"႐႑",
  "Sundanese":"ᮃᮄ", "Buhid":"ᝀᝁ", "Hanunoo":"ᜠᜡ",
  "Tagbanwa":"ᝠᝡ", "Rejang":"ꤰꤱ", "Batak":"ᯀᯁ",
  "Buginese":"ᨀᨁ", "Makasar":"𑻠𑻡", "Mon":"မွန်",
  "Karen":"ဃမံ", "Hmong":"Nyob zoo", "Mien":"Ngaengc",
  "Akha":"A bie", "Lahu":"Ya nu", "Wa":"Sok pa",
  "Tagalog":"Kumusta", "Cebuano":"Kumusta", "Ilocano":"Kablaaw",
  "Hiligaynon":"Kumusta", "Bicolano":"Kumusta", "Tetum":"Ola",
  // Sinitic varieties
  "Khitan Small Script":"𘬀𘬁", "Jurchen":"女眞",
  "Hokkien":"福建話", "Hakka":"客家話", "Shanghainese":"上海話",
  "Min Nan":"閩南話", "Teochew":"潮州話", "Taiwanese":"台語",
  // African extended
  "Bassa Vah":"𖫐𖫑", "Medefaidrin":"𖹀𖹁",
  "Tigrinya":"ሰላም", "Tigre":"ትግረ", "Oromo":"Akkam",
  "Akan":"Akwaaba", "Twi":"Akwaaba", "Ewe":"Woezɔ", "Fon":"Kúabɔ̌",
  "Lingala":"Mbote", "Kinyarwanda":"Muraho", "Kirundi":"Amahoro",
  "Luganda":"Ki kati", "Shona":"Mhoro", "Sesotho":"Lumela",
  "Tswana":"Dumela", "Bambara":"I ni ce", "Mandinka":"Salam",
  "Sango":"Bara", "Bemba":"Mwapoleni", "Chewa":"Moni",
  "Tumbuka":"Monire", "Kikuyu":"Wĩmwega", "Kikongo":"Mboti",
  // Modern Pacific
  "Tok Pisin":"Hello", "Bislama":"Halo", "Marshallese":"Iọkwe",
  "Kiribati":"Mauri", "Niuean":"Fakaalofa", "Rarotongan":"Kia orana",
  "Palauan":"Alii", "Kosraean":"Lwen wo", "Pohnpeian":"Kaselehlie",
  "Yapese":"Mogethin", "Trukese":"Pwipwi", "Nauruan":"Ekamowir",
  // American Indigenous
  "Osage":"𐒰𐒱", "Deseret":"𐐀𐐁", "Shavian":"𐑖𐑗",
  "Aymara":"Kamisaki", "Mapudungun":"Mari mari",
  "Lakota":"Háu", "Dakota":"Háu",
  "Ojibwe":"ᐊᓂᔑᓈᐯ", "Mohawk":"Sekoh", "Choctaw":"Halito",
  "Hopi":"Lolma", "Yucatec Maya":"Bix a beel", "K'iche'":"Saqarik",
  "Mixtec":"Yochí", "Zapotec":"Padiull", "Tupi":"Avá",
  "Apache":"Daʼanzho", "Creek":"Hensci", "Chickasaw":"Chokma",
  // Caucasian / Central Asian Cyrillic
  "Yakut":"Үтүө", "Buryat":"Сайн", "Kalmyk":"Менд",
  "Tatar":"Сәлам", "Bashkir":"Сәләм", "Chuvash":"Салам",
  "Ossetian":"Салам", "Avar":"Салам", "Chechen":"Маршалла",
  "Ingush":"Маршал", "Kazakh":"Сәлем", "Kyrgyz":"Салам",
  "Turkmen":"Salam", "Uzbek":"Salom", "Tajik":"Салом",
  "Karakalpak":"Salem", "Crimean Tatar":"Selâm",
  "Kabardian":"Уэхуэдэ", "Adyghe":"Сэлам", "Lezgian":"Салам",
  // European extended
  "Belarusian":"Прывітанне", "Old Church Slavonic":"Прѣжде",
  "Faroese":"Hallo", "Frisian":"Goeie", "Luxembourgish":"Moien",
  "Romansh":"Allegra", "Friulian":"Mandi", "Sardinian":"Salude",
  "Sicilian":"Salutamu", "Neapolitan":"Salve", "Venetian":"Ciào",
  "Asturian":"Hola", "Galician":"Ola", "Aragonese":"Ola",
  "Occitan":"Adieu", "Corsican":"Bonghjornu",
  "Manx":"Failt ort", "Cornish":"Dydh da", "Breton":"Demat",
  "Walloon":"Bondjoû", "Bosnian":"Zdravo", "Montenegrin":"Zdravo",
  // Uralic / Siberian
  "Karelian":"Terveh", "Komi":"Видза", "Udmurt":"Ӟечбур",
  "Mari":"Поро", "Erzya":"Шумбра", "Khanty":"Вусся",
  "Mansi":"Пася", "Nenets":"Ŋарка", "Sami":"Bures",
  "Veps":"Tervhen", "Moksha":"Шумбрат",
  // Germanic regional
  "Plattdeutsch":"Moin", "Bavarian":"Servus", "Swiss German":"Grüezi",
  // Khoisan / click languages
  "Khoekhoe":"ǂGâi", "Ju'hoan":"!Tâi", "Hadza":"Mtana", "Sandawe":"Ngalo",
  // More Pacific
  "Tuvaluan":"Talofa", "Tahitian Maohi":"Ia ora na", "Hawaiian Pidgin":"Howzit",
  // Brahmic ceremonial
  "Pali":"𑀦𑀫𑁄", "Prakrit":"𑀪𑀺𑀓", "Old Tamil":"𑀢𑀫𑀺", "Old Khmer":"𑖁𑖂",
  // Extra ancient
  "Phrygian":"𐤠𐤡", "Iberian":"𐊀𐊁", "Tartessian":"𐤠𐤰",
  "Numidian":"ⵜⴰⵎ", "Punic":"𐤔𐤋𐤌",
  // Polar / Inuit family
  "Aleut":"Atqʼa", "Yupik":"ᐃᔅᔅᐃᕝ", "Aleut Cyrillic":"Аангас",
  "Carrier":"ᐈ ᗥ ᗩ",
  // West African additional
  "Soninke":"An sigi", "Krio":"Kushe", "Fula":"Jam tan", "Dyula":"I ni ce",
};

const WORD_ORDERS = ["SOV","SVO","VSO","VOS","OVS","OSV"];

// ── Setup panel ────────────────────────────────────────────────────────────

function SetupPanel({
  data, onSave, saving
}: {
  data: ConlangStudioData;
  onSave: (d: Partial<ConlangStudioData>) => void;
  saving: boolean;
}) {
  const [name, setName]           = useState(data.languageName || "");
  const [desc, setDesc]           = useState(data.languageDescription || "");
  const [inspirations, setInsps]  = useState<string[]>(data.inspirations || []);
  const [scriptStyle, setScript]  = useState(data.scriptStyle || "auto");
  const [wordOrder, setOrder]     = useState(data.wordOrder || "SOV");
  const [tone, setTone]           = useState(data.toneLanguage || false);
  const [letEvaDecide, setLetEvaDecide] = useState(false);
  // "Eva invents from scratch" mode. When on, the user picks no real-world
  // inspirations at all and Eva designs the entire language from her own
  // imagination. This forces letEvaDecide on and bypasses the
  // "at least one inspiration" requirement.
  const [evaOriginal, setEvaOriginal] = useState(
    Array.isArray(data.inspirations) && data.inspirations.length === 0 && (data.languageName ?? "").length > 0
  );

  // Sync local form state with the server data whenever it changes
  // (e.g. after Reset, after loading a saved language, or after Eva
  // designs the language). useState only seeds from props on mount, so
  // without this the Setup form keeps showing whatever was typed before.
  useEffect(() => {
    setName(data.languageName || "");
    setDesc(data.languageDescription || "");
    setInsps(data.inspirations || []);
    setScript(data.scriptStyle || "auto");
    setOrder(data.wordOrder || "SOV");
    setTone(data.toneLanguage || false);
    setLetEvaDecide(false);
    setEvaOriginal(
      Array.isArray(data.inspirations) && data.inspirations.length === 0 && (data.languageName ?? "").length > 0
    );
  }, [
    data.languageName,
    data.languageDescription,
    data.scriptStyle,
    data.wordOrder,
    data.toneLanguage,
    data.inspirations,
  ]);

  const toggle = (i: string) => {
    // Picking any inspiration cancels "invent from scratch" mode so the
    // two paths can't visually contradict each other.
    if (evaOriginal) setEvaOriginal(false);
    setInsps(prev => prev.includes(i) ? prev.filter(x => x !== i) : [...prev, i]);
  };

  // Pool of fictional, never-real-world language names used by the proto
  // language button. Picked at random each click so a proto invocation
  // pre-fills a unique name without forcing the user to think one up.
  // The list deliberately mixes phonotactic flavours (sharp / soft /
  // sibilant / glottal) so two consecutive clicks rarely "feel" alike.
  const PROTO_NAMES = [
    "Vyrelai", "Kethal", "Orunai", "Ziphren", "Mareki",
    "Tolvath", "Inaru", "Pyralinth", "Quenari", "Brithua",
    "Nyrosk", "Ushelon", "Drithai", "Aelvora", "Oryndel",
    "Sahuvai", "Felanesh", "Korvani", "Tinharu", "Esvaril",
    "Lumikai", "Threnesi", "Wovaeth", "Shulonai", "Mythari",
    "Andelir", "Rovaesi", "Phalithun", "Khorvasi", "Yondrekai",
  ];

  const generateProtoLanguage = () => {
    // High-entropy unique pick combining timestamp + Math.random so two
    // clicks in the same second still differ.
    const idx = (Date.now() ^ Math.floor(Math.random() * 0xffff)) % PROTO_NAMES.length;
    const protoName = PROTO_NAMES[Math.abs(idx)];
    setName(protoName);
    setDesc("");
    // Eva-original stays on regardless of any inspirations the user
    // picked. The backend treats the inspiration list as an OPTIONAL
    // blend hint when protoLanguage is true (Eva can fold them in or
    // ignore them as she prefers), so we don't wipe them here.
    setEvaOriginal(true);
    setLetEvaDecide(true);
    onSave({
      languageName: protoName,
      languageDescription: "",
      // Pass any picked inspirations through as a blend hint. If the
      // user picked none this is an empty list, which the backend
      // treats as "no real-world reference, full Eva invention".
      inspirations,
      scriptStyle,
      wordOrder,
      toneLanguage: tone,
      letEvaDecide: true,
      evaOriginal: true,
      protoLanguage: true,
    } as any);
  };

  // Flipping invent-from-scratch ON clears any picked inspirations and
  // forces Eva-designs the language so she has full creative ownership.
  // Flipping it OFF leaves the (now-empty) inspiration list and lets the
  // user pick real-world inspirations again.
  const toggleEvaOriginal = () => {
    setEvaOriginal(prev => {
      const next = !prev;
      if (next) {
        setInsps([]);
        setLetEvaDecide(true);
      }
      return next;
    });
  };

  const canSubmit = name.trim().length > 0 && (evaOriginal || inspirations.length > 0);

  return (
    <div className="max-w-2xl mx-auto space-y-8 py-8 px-4 text-base">
      {/* Language name */}
      <div className="space-y-3">
        <label className="text-lg font-bold">Language name</label>
        <Input
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="e.g. Vareshi, Koromai, Thaevun…"
          className="h-12 text-lg font-medium"
          data-testid="input-lang-name"
        />
        <Input
          value={desc}
          onChange={e => setDesc(e.target.value)}
          placeholder="Optional description"
          className="h-11 text-base"
          data-testid="input-lang-desc"
        />
      </div>

      {/* Eva-invents-from-scratch toggle. Sits ABOVE the inspirations chip
          list because it offers an alternative to picking real-world
          languages: the user can hand the entire creative job to Eva and
          ask her to invent something with no real-world reference. */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={toggleEvaOriginal}
          className={`w-full text-left px-5 py-4 rounded-xl border-2 transition-all flex items-start gap-4 ${
            evaOriginal
              ? "border-violet-500 bg-violet-500/10"
              : "border-border hover:border-violet-400/60"
          }`}
          data-testid="button-eva-original"
        >
          <div className={`mt-0.5 h-6 w-6 rounded-md border-2 flex items-center justify-center flex-shrink-0 ${
            evaOriginal ? "border-violet-500 bg-violet-500 text-white" : "border-border"
          }`}>
            {evaOriginal && <Sparkles className="h-4 w-4" />}
          </div>
          <div className="flex-1">
            <div className="font-bold text-lg">Let Eva invent from scratch</div>
            <div className="text-base text-muted-foreground mt-1 leading-relaxed">
              Skip real-world inspirations entirely. Eva designs every part of the language (script, sound, grammar, ornament) from her own imagination, with no Earth-language reference.
            </div>
          </div>
        </button>

        {/* Proto-language one-click. A separate path from "Let Eva invent
            from scratch": this auto-fills a unique fictional name, marks
            the studio as a proto-language (high-entropy regenSeed on the
            backend so each click produces a fully unique alphabet), and
            kicks off the setup save in one tap. Any inspirations the
            user already picked become an OPTIONAL blend hint Eva can
            fold in or ignore. */}
        <button
          type="button"
          onClick={generateProtoLanguage}
          disabled={saving}
          className="w-full text-left px-5 py-4 rounded-xl border-2 border-dashed border-emerald-500/60 hover:border-emerald-400 hover:bg-emerald-500/5 transition-all flex items-start gap-4 disabled:opacity-50"
          data-testid="button-eva-proto-language"
        >
          <div className="mt-0.5 h-6 w-6 rounded-md border-2 border-emerald-500 bg-emerald-500 text-white flex items-center justify-center flex-shrink-0">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="flex-1">
            <div className="font-bold text-lg text-emerald-600 dark:text-emerald-400">Generate Eva proto-language</div>
            <div className="text-base text-muted-foreground mt-1 leading-relaxed">
              One tap. Eva picks a unique name and invents a brand-new proto-language with no repeating glyphs, lines, or marks. Any inspirations you picked above blend in as a hint; otherwise Eva works from pure imagination.
            </div>
          </div>
        </button>
      </div>

      {/* Inspirations */}
      <div className={`space-y-3 ${evaOriginal ? "opacity-50 pointer-events-none" : ""}`} aria-hidden={evaOriginal}>
        <label className="text-lg font-bold">
          Language inspirations
          <span className="text-muted-foreground font-medium text-base ml-2">
            {evaOriginal ? "(disabled, Eva is inventing from scratch)" : "(pick at least one)"}
          </span>
        </label>
        <p className="text-base text-muted-foreground">Eva blends these into something entirely original.</p>
        <div className="flex flex-wrap gap-2.5">
          {INSPIRATIONS.map(i => {
            const sample = INSPIRATION_SAMPLES[i];
            const isPicked = inspirations.includes(i);
            return (
              <button
                key={i}
                type="button"
                onClick={() => toggle(i)}
                disabled={evaOriginal}
                className={`px-4 py-2.5 rounded-2xl border-2 transition-all flex flex-col items-center leading-tight ${
                  isPicked
                    ? "bg-violet-500 text-white border-violet-500"
                    : "border-border text-foreground hover:border-violet-400/70 hover:text-foreground"
                }`}
                data-testid={`btn-insp-${i}`}
                title={sample ? `${i}: ${sample}` : i}
              >
                <span className="text-base font-semibold">{i}</span>
                {sample && (
                  <span
                    className={`text-sm mt-0.5 font-serif tracking-wide ${
                      isPicked ? "text-white/85" : "text-muted-foreground"
                    }`}
                    data-testid={`text-insp-sample-${i}`}
                    aria-label={`${i} script sample`}
                  >
                    {sample}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Word order + tonal. Script style is now picked automatically from
          your inspirations (or by Eva if you opt in below) so there's no
          manual list of pre-given styles to choose from. */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div className="space-y-3">
          <label className="text-lg font-bold">Word order</label>
          <div className="grid grid-cols-3 gap-2">
            {WORD_ORDERS.map(wo => (
              <button
                key={wo}
                type="button"
                onClick={() => setOrder(wo)}
                className={`py-3 rounded-lg border-2 text-base font-mono font-bold transition-all ${
                  wordOrder === wo
                    ? "border-violet-500 bg-violet-500/15 text-foreground"
                    : "border-border text-foreground hover:border-violet-400/60"
                }`}
                data-testid={`btn-order-${wo}`}
              >
                {wo}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-3">
          <label className="text-lg font-bold">Tonal language?</label>
          <div className="flex gap-2">
            <button type="button" onClick={() => setTone(true)}
              className={`flex-1 py-3 rounded-lg border-2 text-base font-semibold transition-all ${tone ? "border-violet-500 bg-violet-500/15 text-foreground" : "border-border text-foreground hover:border-violet-400/60"}`}
              data-testid="btn-tone-yes">Yes</button>
            <button type="button" onClick={() => setTone(false)}
              className={`flex-1 py-3 rounded-lg border-2 text-base font-semibold transition-all ${!tone ? "border-violet-500 bg-violet-500/15 text-foreground" : "border-border text-foreground hover:border-violet-400/60"}`}
              data-testid="btn-tone-no">No</button>
          </div>
        </div>
      </div>

      {/* Let Eva decide. Hidden when "invent from scratch" is on because
          that mode already implies Eva designs everything; showing both
          checkboxes was confusing. */}
      {!evaOriginal && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setLetEvaDecide(v => !v)}
            className={`w-full text-left px-5 py-4 rounded-xl border-2 transition-all flex items-start gap-4 ${
              letEvaDecide
                ? "border-violet-500 bg-violet-500/10"
                : "border-border hover:border-violet-400/60"
            }`}
            data-testid="button-let-eva-decide"
          >
            <div className={`mt-0.5 h-6 w-6 rounded-md border-2 flex items-center justify-center flex-shrink-0 ${
              letEvaDecide ? "border-violet-500 bg-violet-500 text-white" : "border-border"
            }`}>
              {letEvaDecide && <Sparkles className="h-4 w-4" />}
            </div>
            <div className="flex-1">
              <div className="font-bold text-lg">Let Eva design the language</div>
              <div className="text-base text-muted-foreground mt-1 leading-relaxed">
                Eva reviews your inspirations and decides how the language should be written and spoken: script style, word order, tonality, and the speaking voice. Your choices above become hints she may refine or override.
              </div>
            </div>
          </button>
        </div>
      )}

      <Button
        className="w-full gap-2 h-14 text-lg font-bold"
        disabled={!canSubmit || saving}
        onClick={() => onSave({
          languageName: name.trim(),
          languageDescription: desc,
          // In invent-from-scratch mode we send an empty inspirations list
          // so the backend treats this as "no real-world reference" and
          // Eva designs everything in evaDesignLanguage.
          inspirations: evaOriginal ? [] : inspirations,
          scriptStyle,
          wordOrder,
          toneLanguage: tone,
          // Eva-designs is implied by invent-from-scratch (we forced it on
          // when the user toggled that mode), so OR them together here as
          // a defensive measure in case state ever drifts.
          ...((letEvaDecide || evaOriginal) ? { letEvaDecide: true } as any : {}),
          ...(evaOriginal ? { evaOriginal: true } as any : {}),
        })}
        data-testid="button-save-setup"
      >
        {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />}
        {saving && (letEvaDecide || evaOriginal)
          ? (evaOriginal ? "Eva is inventing your language…" : "Eva is designing the language…")
          : canSubmit
            ? (evaOriginal
                ? "Let Eva invent it & generate"
                : letEvaDecide ? "Let Eva design it & generate" : "Save & generate characters")
            : name.trim() ? "Select at least one inspiration" : "Enter a language name first"}
      </Button>
    </div>
  );
}

// ── Level colours ──────────────────────────────────────────────────────────

const LEVEL_COLORS: Record<number, string> = {
  1: "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400",
  2: "bg-sky-500/20 text-sky-600 dark:text-sky-400",
  3: "bg-violet-500/20 text-violet-600 dark:text-violet-400",
  4: "bg-amber-500/20 text-amber-600 dark:text-amber-400",
  5: "bg-rose-500/20 text-rose-600 dark:text-rose-400",
  6: "bg-slate-500/20 text-slate-500 dark:text-slate-400",
};

// ── Main page ──────────────────────────────────────────────────────────────

type Tab = "setup" | "alphabet" | "sounds" | "characters" | "grammar" | "particles" | "dictionary" | "function-words" | "phrases" | "stories" | "poems" | "flashcards" | "translator" | "dub" | "quest";

const TABS: { id: Tab; icon: typeof Settings2; label: string }[] = [
  { id: "setup",          icon: Settings2,    label: "Setup"          },
  { id: "alphabet",       icon: Languages,    label: "Alphabet"       },
  { id: "sounds",         icon: AudioLines,   label: "Sounds"         },
  { id: "characters",     icon: Sparkles,     label: "Characters"     },
  { id: "grammar",        icon: ListOrdered,  label: "Grammar"        },
  { id: "particles",      icon: Atom,         label: "Particles"      },
  { id: "dictionary",     icon: BookOpen,     label: "Dictionary"     },
  { id: "function-words", icon: Hash,         label: "Function Words" },
  { id: "phrases",        icon: MessageCircle,label: "Phrases"        },
  { id: "stories",        icon: Library,      label: "Stories"        },
  { id: "poems",          icon: Quote,        label: "Poems"          },
  { id: "flashcards",     icon: Brain,        label: "Flashcards"     },
  { id: "translator",     icon: Globe,        label: "Translator"     },
  { id: "dub",            icon: Play,         label: "Dub"            },
  { id: "quest",          icon: Dice5,        label: "Quest"          },
];

// Set of all valid Tab values, derived from TABS so this stays in sync if a
// new tab is added/removed. Used to gate persisted/cross-tab values before
// they land in React state — anything unrecognised falls back to "setup".
const TAB_IDS: ReadonlySet<Tab> = new Set(TABS.map(t => t.id));
function isTab(value: unknown): value is Tab {
  return typeof value === "string" && TAB_IDS.has(value as Tab);
}
function readPersistedTab(key: string, fallback: Tab): Tab {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (isTab(raw)) return raw;
  } catch {}
  return fallback;
}

// Pull the requested tab out of a URL query string (e.g. "?tab=dictionary").
// Returns null if the param is missing or doesn't name a real tab so callers
// can fall back to the persisted/default value, matching the validation we
// already do for localStorage values via `isTab`.
function readTabFromSearch(search: string): Tab | null {
  try {
    const params = new URLSearchParams(search);
    const raw = params.get("tab");
    if (isTab(raw)) return raw;
  } catch {}
  return null;
}

// Initial tab resolution priority: URL `?tab=` wins (so shared/bookmarked
// links land on the right section), then the persisted localStorage value
// (so returning visitors keep their last spot), then "setup" as the default.
function readInitialTab(): Tab {
  if (typeof window === "undefined") return "setup";
  const fromUrl = readTabFromSearch(window.location.search);
  if (fromUrl) return fromUrl;
  return readPersistedTab(TAB_STORAGE_KEY, "setup");
}

// A tab is "disabled" when its prerequisites haven't been met. The rule lives
// in `@/lib/conlang-disabled-tab` so it can be unit-tested without booting the
// whole React tree; both the tab bar (which dims & blocks the button) and each
// panel body (which shows a friendly empty-state when somebody deep-links to a
// disabled tab) consult it so they stay in lock-step.
type DisabledTabReason = ImportedDisabledTabReason & { targetTab: Tab };
function getTabDisabledReason(
  t: Tab,
  studio: Pick<ConlangStudioData, "languageName" | "dictionary" | "symbols">,
): DisabledTabReason | null {
  return computeTabDisabledReason(t, studio) as DisabledTabReason | null;
}

function DisabledTabMessage({
  tabId,
  reason,
  onGo,
}: {
  tabId: Tab;
  reason: DisabledTabReason;
  onGo: (t: Tab) => void;
}) {
  return (
    <div
      className="flex-1 flex flex-col items-center justify-center text-center gap-3 px-6 py-16"
      data-testid={`disabled-tab-message-${tabId}`}
    >
      <AlertTriangle className="h-10 w-10 text-violet-400/40" />
      <h3
        className="font-semibold text-base"
        data-testid={`disabled-tab-title-${tabId}`}
      >
        {reason.title}
      </h3>
      <p
        className="text-muted-foreground text-sm max-w-md"
        data-testid={`disabled-tab-description-${tabId}`}
      >
        {reason.description}
      </p>
      <Button
        onClick={() => onGo(reason.targetTab)}
        className="gap-2 mt-2"
        data-testid={`button-disabled-tab-cta-${tabId}`}
      >
        {reason.ctaLabel}
      </Button>
    </div>
  );
}

// ── Extended dictionary block ─────────────────────────────────────────────
// Renders the lazily-loaded extended-vocabulary entries (the 150k+ derived
// English forms served by /api/studio/conlang/dictionary-page) below the
// curated dictionary listing, plus a "Load more" button that pulls the next
// page on demand. Entries are rendered with the same compact row layout as
// the curated dictionary so visual rhythm stays consistent.
function ExtendedDictBlock({
  entries, total, offset, loading, error, onLoadMore,
  symbolMap, viewMode, ttsLang, speak, setSym, wordLookup, search,
}: {
  entries: DictionaryEntry[];
  total: number | null;
  offset: number;
  loading: boolean;
  error: string | null;
  onLoadMore: () => void;
  symbolMap: Map<string, StudioSymbol>;
  viewMode: ViewMode;
  ttsLang: string;
  speak: (text: string, lang?: string) => void;
  setSym: (s: StudioSymbol) => void;
  wordLookup: ReturnType<typeof buildConlangWordLookup>;
  search: string;
}) {
  const remaining = total === null ? null : Math.max(0, total - offset);
  const hasMore = total === null || (remaining !== null && remaining > 0);
  const headerLabel = total === null
    ? (search ? `Extended vocabulary — search "${search}"` : "Extended vocabulary")
    : (search
        ? `Extended vocabulary — ${total.toLocaleString()} matches for "${search}"`
        : `Extended vocabulary — 150,000+ derived words`);

  return (
    <div className="mt-6 pt-4 border-t border-border/40" data-testid="ext-dict-block">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide" data-testid="ext-dict-header">
          {headerLabel}
        </h3>
        {entries.length > 0 && (
          <span className="text-[10px] text-muted-foreground/60" data-testid="ext-dict-count">
            {entries.length.toLocaleString()} loaded
          </span>
        )}
      </div>
      {entries.length === 0 && !loading && total === 0 && search.trim() && (
        <p className="text-center text-xs text-muted-foreground py-6" data-testid="ext-dict-no-matches">
          No extended matches for "{search}".
        </p>
      )}
      {entries.length > 0 && (
        <div className="grid gap-2">
          {entries.map(entry => {
            const glyphs = (entry.symbolIds ?? [])
              .map(id => symbolMap.get(id))
              .filter((s): s is StudioSymbol => !!s);
            const showGlyphs = viewMode !== "roman" && glyphs.length > 0;
            const showRoman  = viewMode !== "glyphs" || glyphs.length === 0;
            return (
              <div
                key={entry.id}
                className="flex items-start gap-3 p-3 rounded-xl border border-border/40 bg-card/50 hover:border-violet-400/30 transition-all cursor-pointer"
                onClick={() => speak(ttsForEntry(entry.pronunciation, entry.symbolIds, symbolMap), ttsLang)}
                data-testid={`ext-dict-${entry.id}`}
              >
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded mt-0.5 shrink-0 bg-violet-500/15 text-violet-300 border border-violet-500/20">
                  EXT
                </span>
                <div className="flex-1 min-w-0">
                  {showGlyphs && (
                    <div className="flex items-end gap-0.5 flex-wrap mb-1 leading-none" data-testid={`ext-glyphs-${entry.id}`}>
                      {glyphs.map((sym, i) => (
                        <InlineGlyph
                          key={`${entry.id}-g${i}`}
                          symbol={sym}
                          size={28}
                          onClick={() => setSym(sym)}
                          testId={`ext-glyph-${entry.id}-${i}`}
                        />
                      ))}
                    </div>
                  )}
                  {showRoman && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-semibold text-sm text-violet-400">{entry.word}</span>
                      <span className="text-[10px] text-muted-foreground">{entry.pronunciation}</span>
                      <span className="text-[10px] text-muted-foreground/50">{entry.partOfSpeech}</span>
                    </div>
                  )}
                  <div className="text-sm mt-0.5">{entry.english}</div>
                </div>
                <Volume2 className="h-3.5 w-3.5 text-muted-foreground/30 shrink-0 mt-1" />
              </div>
            );
          })}
        </div>
      )}
      {error && (
        <div className="text-center text-xs text-red-400 mt-3" data-testid="ext-dict-error">
          Couldn't load more words: {error}
        </div>
      )}
      <div className="flex justify-center mt-4">
        {hasMore ? (
          <Button
            size="sm"
            variant="outline"
            onClick={onLoadMore}
            disabled={loading}
            className="gap-2"
            data-testid="button-ext-dict-load-more"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {loading
              ? "Loading more words…"
              : entries.length === 0
                ? `Load extended vocabulary${total !== null ? ` (${total.toLocaleString()} available)` : ""}`
                : `Load 500 more${remaining !== null ? ` (${remaining.toLocaleString()} remaining)` : ""}`}
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground/60" data-testid="ext-dict-exhausted">
            All extended words loaded.
          </span>
        )}
      </div>
    </div>
  );
}

// Categories shown in the "Function Words" tab — small closed-class words
// that glue sentences together, plus adverbs and other modifier classes.
const FUNCTION_WORD_GROUPS: { pos: string; label: string; sub: string }[] = [
  { pos: "adverb",       label: "Adverbs",        sub: "quickly / often / very / here" },
  { pos: "preposition",  label: "Prepositions",   sub: "in / on / under / with" },
  { pos: "conjunction",  label: "Conjunctions",   sub: "and / but / or / because" },
  { pos: "interjection", label: "Interjections",  sub: "oh! / wow! / hello / oops" },
  { pos: "pronoun",      label: "Pronouns",       sub: "I / you / we / they" },
  { pos: "article",      label: "Articles",       sub: "a / the / this / that" },
  { pos: "auxiliary",    label: "Auxiliaries",    sub: "will / can / must / should" },
  { pos: "particle",     label: "Particles",      sub: "small grammar markers" },
  { pos: "measure",      label: "Measure words",  sub: "piece / pair / cup / kilo" },
  { pos: "number",       label: "Numbers",        sub: "one / two / three / many" },
];

// ── Saved Languages sidebar ────────────────────────────────────────────────
//
// The user's saved conlangs live in the database now (not localStorage), so
// the same list shows up on every device the user signs in with. The sidebar
// also has an Explore section listing every PUBLIC conlang any user has
// saved, so people can browse and try each other's languages.
//
// On first mount we migrate any old localStorage library entries up to the
// server (best-effort) so existing users don't lose their saved languages
// when they load the new build.

const LIBRARY_KEY = "glyphLanguageLibrary";
const PERSONAL_STUDIO_KEY = "glyphPersonalStudio";
const MIGRATED_FLAG = "glyphLibraryMigratedV2";

interface ServerSavedLanguage {
  id: string;
  name: string;
  inspirations?: string[];
  symbolCount: number;
  wordCount: number;
  isPublic?: boolean;
  createdAt: string;
}

// Read the localStorage-backed library used by anonymous visitors and by
// /glyph. The shape mirrors what /glyph writes so the two views stay in
// sync until anonymous users sign in (at which point the migration in
// useEffect uploads everything).
function readLocalLibrary(): { languages: { id: string; savedAt: number; studio: any }[] } {
  if (typeof window === "undefined") return { languages: [] };
  try {
    const raw = localStorage.getItem(LIBRARY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.languages)) return parsed;
    }
  } catch { /* ignore */ }
  return { languages: [] };
}

function SavedLanguagesSidebar({
  currentStudio, onLoaded,
}: {
  currentStudio: ConlangStudioData;
  onLoaded: () => void;
}) {
  const { toast } = useToast();
  const { isAuthenticated } = useAuth();
  // Default collapsed on phones so the sidebar doesn't squish the tabs
  // into a tiny vertical stack — on mobile the user opens it as a drawer.
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.innerWidth < 768;
  });
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [section, setSection] = useState<"mine" | "explore">("mine");
  // Bump this state to force re-reads of the localStorage library after a
  // local save/delete (since localStorage doesn't fire `storage` events
  // in the same tab that wrote it).
  const [localTick, setLocalTick] = useState(0);

  const mineQuery = useQuery<{ languages: ServerSavedLanguage[] }>({
    queryKey: ["/api/saved-conlangs"],
    refetchOnWindowFocus: true,
    enabled: isAuthenticated,
  });
  const exploreQuery = useQuery<{ languages: ServerSavedLanguage[] }>({
    queryKey: ["/api/saved-conlangs/explore"],
    enabled: section === "explore" || !mineQuery.isLoading,
  });
  // Anonymous users see their localStorage library under "Mine"; signed-in
  // users see the server-synced one. The shape is normalized to
  // ServerSavedLanguage so the rendering code below doesn't have to branch.
  const localLibrary = useMemo(() => {
    if (isAuthenticated) return [] as ServerSavedLanguage[];
    return readLocalLibrary().languages
      .sort((a, b) => b.savedAt - a.savedAt)
      .map(e => ({
        id: e.id,
        name: e.studio?.languageName ?? "Untitled",
        inspirations: Array.isArray(e.studio?.inspirations) ? e.studio.inspirations : [],
        symbolCount: Array.isArray(e.studio?.symbols) ? e.studio.symbols.length : 0,
        wordCount: Array.isArray(e.studio?.dictionary) ? e.studio.dictionary.length : 0,
        isPublic: false,
        createdAt: new Date(e.savedAt).toISOString(),
      } as ServerSavedLanguage));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, localTick]);
  const myList = isAuthenticated ? (mineQuery.data?.languages ?? []) : localLibrary;
  const exploreList = exploreQuery.data?.languages ?? [];
  const qc = useQueryClient();

  // One-time localStorage → server migration. We track per-entry success so
  // a transient failure on one upload doesn't permanently block migration of
  // the others on the next page load. Migrated entries default to PRIVATE
  // because they were saved before the "share publicly" concept existed —
  // the user can flip them public later from their library. Anonymous
  // visitors don't migrate — they keep using localStorage until they sign in.
  useEffect(() => {
    if (!isAuthenticated) return;
    if (mineQuery.isLoading || mineQuery.isError) return;
    if (typeof window === "undefined") return;
    let oldLib: { languages: { id: string; savedAt: number; studio: any }[] } | null = null;
    try {
      const raw = localStorage.getItem(LIBRARY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.languages)) oldLib = parsed;
      }
    } catch { /* ignore */ }
    if (!oldLib?.languages?.length) return;
    let migratedSet: Set<string>;
    try {
      const raw = localStorage.getItem(MIGRATED_FLAG);
      migratedSet = new Set<string>(raw ? JSON.parse(raw) : []);
    } catch { migratedSet = new Set<string>(); }
    const pending = oldLib.languages.filter(e => !migratedSet.has(e.id));
    if (!pending.length) return;
    (async () => {
      let any = false;
      for (const entry of pending) {
        try {
          const r = await apiRequest("POST", "/api/saved-conlangs", {
            name: entry.studio?.languageName ?? "Untitled",
            studio: entry.studio,
            isPublic: false,
          });
          if (r.ok) {
            migratedSet.add(entry.id);
            any = true;
            // Persist after each success so partial progress survives.
            localStorage.setItem(MIGRATED_FLAG, JSON.stringify([...migratedSet]));
          }
        } catch { /* leave for next attempt */ }
      }
      if (any) {
        qc.invalidateQueries({ queryKey: ["/api/saved-conlangs"] });
        qc.invalidateQueries({ queryKey: ["/api/saved-conlangs/explore"] });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mineQuery.isLoading, mineQuery.isError]);

  const saveCurrent = async () => {
    if (!currentStudio?.languageName) {
      toast({ title: "Nothing to save yet", description: "Set up your language first.", variant: "destructive" });
      return;
    }
    // Anonymous visitors save to their browser library only — no account
    // required to use the studio standalone. Sign in to sync the library
    // across devices and to make it appear in Explore.
    if (!isAuthenticated) {
      try {
        const lib = readLocalLibrary();
        const newId = "lang_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
        const next = { activeId: newId, languages: [...lib.languages, { id: newId, savedAt: Date.now(), studio: currentStudio }] };
        localStorage.setItem(LIBRARY_KEY, JSON.stringify(next));
        localStorage.setItem(PERSONAL_STUDIO_KEY, JSON.stringify(currentStudio));
        setActiveId(newId);
        setLocalTick(t => t + 1);
        toast({ title: `Saved "${currentStudio.languageName}"`, description: "Sign in to sync this across your devices." });
      } catch (e: any) {
        toast({ title: "Couldn't save", description: e?.message ?? String(e), variant: "destructive" });
      }
      return;
    }
    try {
      const r = await apiRequest("POST", "/api/saved-conlangs", {
        name: currentStudio.languageName,
        studio: currentStudio,
        isPublic: true,
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data?.error ?? `HTTP ${r.status}`);
      // Mirror to localStorage as a personal-studio cache so /glyph and
      // older code paths keep working until they're moved over too.
      try { localStorage.setItem(PERSONAL_STUDIO_KEY, JSON.stringify(currentStudio)); } catch {}
      setActiveId(data?.language?.id ?? null);
      qc.invalidateQueries({ queryKey: ["/api/saved-conlangs"] });
      qc.invalidateQueries({ queryKey: ["/api/saved-conlangs/explore"] });
      toast({ title: `Saved "${currentStudio.languageName}"`, description: "Visible on this and your other devices." });
    } catch (e: any) {
      toast({ title: "Couldn't save", description: e?.message ?? String(e), variant: "destructive" });
    }
  };

  const loadEntry = async (entry: ServerSavedLanguage, opts: { announce?: boolean } = {}) => {
    setLoadingId(entry.id);
    try {
      // Anonymous "Mine" entries live entirely in localStorage, so we have to
      // push the studio JSON ourselves via the existing /api/studio/conlang/load
      // endpoint instead of using the auth-gated /:id/load shortcut.
      if (!isAuthenticated && section === "mine") {
        const lib = readLocalLibrary();
        const local = lib.languages.find(e => e.id === entry.id);
        if (!local) throw new Error("Language not found locally");
        const r = await apiRequest("POST", "/api/studio/conlang/load", local.studio);
        if (!r.ok) {
          const j = await r.json().catch(() => ({}));
          throw new Error(j?.error ?? `HTTP ${r.status}`);
        }
        try { localStorage.setItem(PERSONAL_STUDIO_KEY, JSON.stringify(local.studio)); } catch {}
        const next = { ...lib, activeId: entry.id };
        localStorage.setItem(LIBRARY_KEY, JSON.stringify(next));
      } else {
        const r = await apiRequest("POST", `/api/saved-conlangs/${encodeURIComponent(entry.id)}/load`, {});
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data?.error ?? `HTTP ${r.status}`);
      }
      setActiveId(entry.id);
      onLoaded();
      if (opts.announce !== false) {
        toast({ title: `Loaded "${entry.name}"` });
      }
    } catch (e: any) {
      toast({ title: "Couldn't load language", description: e?.message ?? String(e), variant: "destructive" });
    } finally {
      setLoadingId(null);
    }
  };

  const togglePublic = async (entry: ServerSavedLanguage) => {
    if (!isAuthenticated) {
      toast({ title: "Sign in to publish", description: "Public Explore listings require an account.", variant: "destructive" });
      return;
    }
    const next = !entry.isPublic;
    try {
      const r = await apiRequest("PATCH", `/api/saved-conlangs/${encodeURIComponent(entry.id)}`, { isPublic: next });
      const data = await r.json();
      if (!r.ok) throw new Error(data?.error ?? `HTTP ${r.status}`);
      qc.invalidateQueries({ queryKey: ["/api/saved-conlangs"] });
      qc.invalidateQueries({ queryKey: ["/api/saved-conlangs/explore"] });
      toast({
        title: next ? `Published "${entry.name}"` : `Unpublished "${entry.name}"`,
        description: next
          ? "Now visible in the Explore tab for everyone."
          : "Removed from Explore. Still saved in your library.",
      });
    } catch (e: any) {
      toast({ title: "Couldn't update visibility", description: e?.message ?? String(e), variant: "destructive" });
    }
  };

  const deleteEntry = async (id: string) => {
    if (!isAuthenticated) {
      try {
        const lib = readLocalLibrary();
        const next = { ...lib, languages: lib.languages.filter(l => l.id !== id) };
        localStorage.setItem(LIBRARY_KEY, JSON.stringify(next));
        if (activeId === id) setActiveId(null);
        setLocalTick(t => t + 1);
        toast({ title: "Removed from library" });
      } catch (e: any) {
        toast({ title: "Couldn't delete", description: e?.message ?? String(e), variant: "destructive" });
      }
      return;
    }
    try {
      const r = await apiRequest("DELETE", `/api/saved-conlangs/${encodeURIComponent(id)}`);
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        throw new Error(j?.error ?? `HTTP ${r.status}`);
      }
      if (activeId === id) setActiveId(null);
      qc.invalidateQueries({ queryKey: ["/api/saved-conlangs"] });
      qc.invalidateQueries({ queryKey: ["/api/saved-conlangs/explore"] });
      toast({ title: "Removed from library" });
    } catch (e: any) {
      toast({ title: "Couldn't delete", description: e?.message ?? String(e), variant: "destructive" });
    }
  };

  if (collapsed) {
    return (
      <div className="border-r border-border/50 bg-background/40 flex flex-col items-center py-2 px-1 shrink-0">
        <Button
          size="icon" variant="ghost" className="h-8 w-8"
          onClick={() => setCollapsed(false)}
          data-testid="button-sidebar-expand"
          title="Show saved languages"
        >
          <PanelLeftOpen className="h-4 w-4" />
        </Button>
        <Library className="h-4 w-4 text-violet-400/70 mt-2" />
        {myList.length > 0 && (
          <span className="text-[10px] font-mono text-muted-foreground mt-1">{myList.length}</span>
        )}
      </div>
    );
  }

  const visible = section === "mine" ? myList : exploreList;
  const sectionLoading = section === "mine" ? mineQuery.isLoading : exploreQuery.isLoading;

  return (
    <>
      {/* Mobile-only backdrop. Tap anywhere outside the drawer to close it.
          On md+ this is hidden because the sidebar lives in the layout flow. */}
      <div
        className="md:hidden fixed inset-0 bg-black/50 z-30"
        onClick={() => setCollapsed(true)}
        data-testid="sidebar-backdrop"
      />
      <aside
        className="w-60 max-w-[85vw] border-r border-border/50 bg-background flex flex-col shrink-0 min-h-0
                   fixed inset-y-0 left-0 z-40 shadow-2xl
                   md:static md:z-auto md:shadow-none md:bg-background/40"
        data-testid="sidebar-saved-languages"
      >
      <div className="flex items-center justify-between px-3 py-2 border-b border-border/40 shrink-0">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground/90">
          <Library className="h-3.5 w-3.5 text-violet-400" />
          Languages
        </div>
        <Button
          size="icon" variant="ghost" className="h-6 w-6"
          onClick={() => setCollapsed(true)}
          data-testid="button-sidebar-collapse"
          title="Collapse"
        >
          <PanelLeftClose className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* Mine vs Explore tabs. Mine is your own saved conlangs, synced from
          the server so phone and desktop stay aligned. Explore is every
          public conlang any user has saved — click one to load it. */}
      <div className="grid grid-cols-2 border-b border-border/40 shrink-0">
        <button
          type="button"
          className={`text-[11px] py-1.5 transition-colors ${
            section === "mine"
              ? "text-violet-300 border-b-2 border-violet-400 bg-violet-500/5"
              : "text-muted-foreground hover:text-foreground"
          }`}
          onClick={() => setSection("mine")}
          data-testid="tab-sidebar-mine"
        >
          Mine ({myList.length})
        </button>
        <button
          type="button"
          className={`text-[11px] py-1.5 transition-colors ${
            section === "explore"
              ? "text-violet-300 border-b-2 border-violet-400 bg-violet-500/5"
              : "text-muted-foreground hover:text-foreground"
          }`}
          onClick={() => setSection("explore")}
          data-testid="tab-sidebar-explore"
        >
          Explore
        </button>
      </div>

      {section === "mine" && (
        <div className="px-2 py-2 border-b border-border/40 shrink-0">
          <Button
            size="sm"
            variant="outline"
            className="w-full h-8 gap-1.5 text-xs border-violet-500/40 text-violet-300 hover:bg-violet-500/10"
            onClick={saveCurrent}
            data-testid="button-save-current-sidebar"
            disabled={!currentStudio?.languageName}
          >
            <Save className="h-3.5 w-3.5" />
            Save current
          </Button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-1 py-1 min-h-0" data-testid="list-saved-languages">
        {sectionLoading && (
          <div className="px-3 py-6 text-center">
            <Loader2 className="h-4 w-4 animate-spin text-violet-400 mx-auto" />
          </div>
        )}
        {!sectionLoading && visible.length === 0 && section === "mine" && (
          <div className="px-3 py-6 text-center">
            <p className="text-xs text-muted-foreground/70">No saved languages yet.</p>
            <p className="text-[10px] text-muted-foreground/50 mt-1">
              Build a language, then tap "Save current". Your saved languages
              follow you across devices.
            </p>
          </div>
        )}
        {!sectionLoading && visible.length === 0 && section === "explore" && (
          <div className="px-3 py-6 text-center">
            <p className="text-xs text-muted-foreground/70">No public languages yet.</p>
            <p className="text-[10px] text-muted-foreground/50 mt-1">
              Be the first — save your language and it shows up here for
              everyone to try.
            </p>
          </div>
        )}
        {!sectionLoading && visible.map(entry => {
          const isActive = entry.id === activeId;
          const isLoading = loadingId === entry.id;
          const inspirations = (entry.inspirations ?? []).slice(0, 2).join(", ");
          return (
            <div
              key={entry.id}
              className={`group rounded-md px-2 py-1.5 mb-0.5 cursor-pointer transition-colors ${
                isActive
                  ? "bg-violet-500/15 border border-violet-500/40"
                  : "hover:bg-muted/40 border border-transparent"
              }`}
              onClick={() => !isLoading && loadEntry(entry)}
              data-testid={`item-saved-${entry.id}`}
            >
              <div className="flex items-center gap-1.5">
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-medium truncate text-foreground" data-testid={`text-saved-name-${entry.id}`}>
                    {entry.name}
                  </div>
                  <div className="text-[10px] font-mono text-muted-foreground truncate">
                    {entry.symbolCount} sym · {entry.wordCount} word{entry.wordCount === 1 ? "" : "s"}
                    {inspirations && <span className="ml-1 text-muted-foreground/70">· {inspirations}</span>}
                  </div>
                </div>
                {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-400" />}
                {!isLoading && section === "mine" && isAuthenticated && (
                  <Button
                    size="icon"
                    variant="ghost"
                    className={`h-6 w-6 shrink-0 ${
                      entry.isPublic
                        ? "text-emerald-400 hover:bg-emerald-500/15"
                        : "opacity-60 group-hover:opacity-100 hover:bg-violet-500/15 hover:text-violet-300"
                    }`}
                    onClick={(e) => { e.stopPropagation(); togglePublic(entry); }}
                    data-testid={`button-toggle-public-${entry.id}`}
                    title={entry.isPublic ? "Public. Click to unlist from Explore." : "Private. Click to publish to Explore."}
                  >
                    {entry.isPublic ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                  </Button>
                )}
                {!isLoading && section === "mine" && (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6 opacity-0 group-hover:opacity-100 hover:bg-destructive/20 hover:text-destructive shrink-0"
                    onClick={(e) => { e.stopPropagation(); deleteEntry(entry.id); }}
                    data-testid={`button-delete-saved-${entry.id}`}
                    title="Delete"
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="px-3 py-2 border-t border-border/40 shrink-0">
        <Link href="/glyph">
          <Button size="sm" variant="ghost" className="w-full h-7 text-[11px] text-muted-foreground gap-1.5" data-testid="link-open-glyph">
            <Globe className="h-3 w-3" /> Open Glyph
          </Button>
        </Link>
      </div>
      </aside>
    </>
  );
}

export default function ConlangStudioPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { isAuthenticated } = useAuth();

  // Publish the current working language to the public Explore feed in one
  // click, without requiring the user to first dig into the Languages
  // sidebar and find the small Globe/Lock toggle icon next to a saved
  // entry. Mirrors the saveCurrent flow inside LanguageSidebar but is
  // surfaced as a prominent labeled button in the page header.
  const publishToExplore = async () => {
    const current = qc.getQueryData<ConlangStudioData>(["/api/studio/conlang"]);
    if (!current?.languageName) {
      toast({
        title: "Nothing to publish yet",
        description: "Set up a language first, then publish it to Explore.",
        variant: "destructive",
      });
      return;
    }
    if (!isAuthenticated) {
      toast({
        title: "Sign in to publish",
        description: "Public Explore listings require an account so we can credit you.",
        variant: "destructive",
      });
      return;
    }
    try {
      const r = await apiRequest("POST", "/api/saved-conlangs", {
        name: current.languageName,
        studio: current,
        isPublic: true,
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body?.error ?? `HTTP ${r.status}`);
      qc.invalidateQueries({ queryKey: ["/api/saved-conlangs"] });
      qc.invalidateQueries({ queryKey: ["/api/saved-conlangs/explore"] });
      toast({
        title: `Published "${current.languageName}" to Explore`,
        description: "Anyone can now find it in the Explore tab and chat in it.",
      });
    } catch (e: any) {
      toast({
        title: "Couldn't publish",
        description: e?.message ?? String(e),
        variant: "destructive",
      });
    }
  };

  const [tab, setTab]                 = useState<Tab>(() => readInitialTab());
  // Reactive view of the current `?tab=` query param. Wouter's `useSearch`
  // updates whenever pushState/replaceState/popstate fires, so this is what
  // lets us react to back/forward navigation and to programmatic URL changes.
  const search                        = useSearch();
  const tabBarRef                     = useRef<HTMLDivElement | null>(null);
  const tabRefs                       = useRef<Record<string, HTMLButtonElement | null>>({});
  const [selectedSymbol, setSym]      = useState<StudioSymbol | null>(null);
  const [dictSearch, setDictSearch]   = useState("");
  const [dictLevel, setDictLevel]     = useState<number | "all">(() => readPersistedDictLevel(DICT_LEVEL_STORAGE_KEY, "all"));
  // Extended dictionary (lazy-loaded 150k+ derived English forms): plurals,
  // -ing/-ed/-ly/-er/-est, re-/un-, -able, -ment, etc. The persisted studio
  // dictionary stays small; this pool is fetched in pages of 500 from
  // /api/studio/conlang/dictionary-page so the page load isn't ballooned.
  const [extPages, setExtPages]       = useState<DictionaryEntry[]>([]);
  const [extOffset, setExtOffset]     = useState(0);
  const [extTotal, setExtTotal]       = useState<number | null>(null);
  const [extLoading, setExtLoading]   = useState(false);
  const [extError, setExtError]       = useState<string | null>(null);
  // Monotonically incrementing token used to discard stale extended-page
  // responses that arrive AFTER the user has changed the search query.
  // (See loadMoreExtended below.)
  const extReqTokenRef                = useRef(0);
  const [grammarCat, setGrammarCat]   = useState<string>(() => readPersistedString(GRAMMAR_CAT_STORAGE_KEY, "all"));
  const [syntaxOpen, setSyntaxOpen]   = useState<boolean>(() => readPersistedBool(SYNTAX_OPEN_STORAGE_KEY, true));
  // NOTE: the translator's URL and free-text inputs used to live here as
  // top-level page state. Every keystroke re-rendered the entire ~4800-line
  // studio JSX (every tab, even the hidden ones), which made typing into the
  // translator feel laggy. They've been moved into <TranslatorComposer/>
  // below so typing only re-renders that small sub-component.
  const [tokens, setTokens]           = useState<TranslatedToken[]>([]);
  const [selToken, setSelToken]       = useState<TranslatedToken | null>(null);
  const [playingAll, setPlayingAll]   = useState(false);
  const [playingTrans, setPlayingTrans] = useState(false);
  const playTransRef                  = useRef<SpeakSequenceHandle | null>(null);
  // One global preference shared by Translator, Grammar, Particles and
  // Dictionary tabs. Reads from the new key first; falls back to the legacy
  // translator-only key so users who already picked a preference don't lose
  // it when this gets generalized.
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    if (typeof window === "undefined") return "both";
    try {
      const saved = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (isViewMode(saved)) return saved;
      const legacy = window.localStorage.getItem(LEGACY_VIEW_MODE_STORAGE_KEY);
      if (isViewMode(legacy)) return legacy;
    } catch {}
    return "both";
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode);
      // Keep the legacy key in sync so older code paths reading it stay
      // consistent until they're fully migrated.
      window.localStorage.setItem(LEGACY_VIEW_MODE_STORAGE_KEY, viewMode);
    } catch {}
  }, [viewMode]);
  // Keep the toggle in sync across other open Studio tabs. The browser fires
  // a `storage` event in every other tab on the same origin whenever
  // localStorage changes, so we can mirror the new value into local state
  // without any extra UI or polling.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (e: StorageEvent) => {
      if (e.storageArea && e.storageArea !== window.localStorage) return;
      if (e.key !== VIEW_MODE_STORAGE_KEY && e.key !== LEGACY_VIEW_MODE_STORAGE_KEY) return;
      if (isViewMode(e.newValue)) {
        setViewMode((prev) => (prev === e.newValue ? prev : (e.newValue as ViewMode)));
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Persist the syntax-guide expand/collapse preference and mirror changes
  // across other open Studio tabs, mirroring the VIEW_MODE_STORAGE_KEY
  // pattern above. Wrapped in try/catch so private-mode browsers (where
  // localStorage throws) still get a fully working studio.
  useEffect(() => {
    try {
      window.localStorage.setItem(SYNTAX_OPEN_STORAGE_KEY, syntaxOpen ? "true" : "false");
    } catch {}
  }, [syntaxOpen]);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (e: StorageEvent) => {
      if (e.storageArea && e.storageArea !== window.localStorage) return;
      if (e.key !== SYNTAX_OPEN_STORAGE_KEY) return;
      if (e.newValue === "true" || e.newValue === "false") {
        const next = e.newValue === "true";
        setSyntaxOpen((prev) => (prev === next ? prev : next));
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Persist the Grammar tab's category chip selection so it survives reloads
  // and stays in sync across other open Studio tabs. Same shape as the
  // SYNTAX_OPEN_STORAGE_KEY effect above.
  useEffect(() => {
    try {
      window.localStorage.setItem(GRAMMAR_CAT_STORAGE_KEY, grammarCat);
    } catch {}
  }, [grammarCat]);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (e: StorageEvent) => {
      if (e.storageArea && e.storageArea !== window.localStorage) return;
      if (e.key !== GRAMMAR_CAT_STORAGE_KEY) return;
      if (typeof e.newValue === "string" && e.newValue.length > 0) {
        const next = e.newValue;
        setGrammarCat((prev) => (prev === next ? prev : next));
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Persist the Dictionary tab's level filter chip selection. The value is a
  // number-or-"all" union, encoded as a plain string for storage.
  useEffect(() => {
    try {
      window.localStorage.setItem(
        DICT_LEVEL_STORAGE_KEY,
        dictLevel === "all" ? "all" : String(dictLevel),
      );
    } catch {}
  }, [dictLevel]);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (e: StorageEvent) => {
      if (e.storageArea && e.storageArea !== window.localStorage) return;
      if (e.key !== DICT_LEVEL_STORAGE_KEY) return;
      if (e.newValue == null) return;
      let next: number | "all" | null = null;
      if (e.newValue === "all") next = "all";
      else if (/^-?\d+$/.test(e.newValue)) {
        const n = Number(e.newValue);
        if (Number.isFinite(n)) next = n;
      }
      if (next !== null) {
        setDictLevel((prev) => (prev === next ? prev : (next as number | "all")));
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  // Persist the active studio tab so reloads land back on Dictionary, Grammar,
  // Translator, etc. instead of always snapping to "setup". Same shape as the
  // SYNTAX_OPEN_STORAGE_KEY effect: write on every change, mirror cross-tab
  // updates via the `storage` event, and tolerate localStorage being
  // unavailable (private mode) so the studio still works.
  useEffect(() => {
    try {
      window.localStorage.setItem(TAB_STORAGE_KEY, tab);
    } catch {}
  }, [tab]);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (e: StorageEvent) => {
      if (e.storageArea && e.storageArea !== window.localStorage) return;
      if (e.key !== TAB_STORAGE_KEY) return;
      if (isTab(e.newValue)) {
        const next = e.newValue;
        setTab((prev) => (prev === next ? prev : next));
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Mirror tab state into the URL (`?tab=<id>`) so the active tab is
  // shareable, bookmarkable and addressable from external links/sidebar
  // entries. We use `replaceState` for the very first sync (when the URL
  // doesn't have a `tab=` yet) so the initial render doesn't add a junk
  // history entry, and `pushState` for every user-driven tab switch after
  // that so the browser back/forward buttons walk through prior tabs.
  // Wouter patches both methods to fire events, so `useSearch` above stays
  // reactive without us doing anything extra.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const currentInUrl = params.get("tab");
    if (currentInUrl === tab) return;
    params.set("tab", tab);
    const newUrl =
      window.location.pathname + "?" + params.toString() + window.location.hash;
    // Replace (don't push) when there's no `tab=` yet, or when the existing
    // value is something we don't recognise — those URLs aren't meaningful
    // history entries we want the user to be able to go back to.
    if (currentInUrl == null || !isTab(currentInUrl)) {
      window.history.replaceState(window.history.state, "", newUrl);
    } else {
      window.history.pushState(null, "", newUrl);
    }
  }, [tab]);

  // Pull the tab back out of the URL whenever the search string changes
  // (e.g. the user hit back/forward, or another piece of code navigated).
  // Invalid `?tab=` values are ignored — we leave the existing state alone
  // so the page doesn't snap to "setup" on a stray bad link.
  useEffect(() => {
    const fromUrl = readTabFromSearch(search ?? "");
    if (fromUrl && fromUrl !== tab) {
      setTab(fromUrl);
    }
  }, [search]);

  const playTimerRef                  = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Stop alphabet playback when user navigates away or unmounts
  useEffect(() => {
    return () => {
      if (playTimerRef.current) clearTimeout(playTimerRef.current);
      playTransRef.current?.cancel();
      try { window.speechSynthesis?.cancel(); } catch {}
    };
  }, []);
  // Also stop the translator playback whenever the user switches tabs.
  useEffect(() => {
    if (tab !== "translator" && playingTrans) {
      playTransRef.current?.cancel();
      setPlayingTrans(false);
    }
  }, [tab, playingTrans]);
  // Whenever the active tab changes (or on first mount), scroll the active
  // tab button into view inside the horizontally-scrolling tab bar so the
  // user never ends up on a tab that's hidden off the right edge.
  useEffect(() => {
    const btn = tabRefs.current[tab];
    if (!btn) return;
    try {
      btn.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
    } catch {
      btn.scrollIntoView();
    }
  }, [tab]);
  useEffect(() => {
    if (tab !== "alphabet" && playingAll) {
      if (playTimerRef.current) clearTimeout(playTimerRef.current);
      try { window.speechSynthesis?.cancel(); } catch {}
      setPlayingAll(false);
    }
  }, [tab, playingAll]);

  const { data, isLoading, isError } = useQuery<ConlangStudioData>({
    queryKey: ["/api/studio/conlang"],
  });

  // ── Extended dictionary loader ───────────────────────────────────────────
  // Reset the lazily-loaded extended pages whenever the search text changes,
  // because the server-side search filter is applied BEFORE pagination — old
  // pages would otherwise be stale w.r.t. the current query. Bump the
  // request token here too so any in-flight previous-search response is
  // discarded when it eventually resolves.
  useEffect(() => {
    extReqTokenRef.current++;
    setExtPages([]);
    setExtOffset(0);
    setExtTotal(null);
    setExtError(null);
  }, [dictSearch]);

  async function loadMoreExtended() {
    if (extLoading) return;
    const myToken = ++extReqTokenRef.current;
    setExtLoading(true);
    setExtError(null);
    try {
      const params = new URLSearchParams({
        offset: String(extOffset),
        limit: "500",
      });
      if (dictSearch.trim()) params.set("search", dictSearch.trim());
      const r = await fetch(`/api/studio/conlang/dictionary-page?${params.toString()}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const json = await r.json() as { entries: DictionaryEntry[]; total: number; offset: number; limit: number };
      // Drop the response if a newer request (e.g. a search-change reset)
      // has been issued in the meantime — keeps stale pages from being
      // appended below the user's current search results.
      if (myToken !== extReqTokenRef.current) return;
      setExtPages(prev => [...prev, ...json.entries]);
      setExtOffset(json.offset + json.entries.length);
      setExtTotal(json.total);
    } catch (e: any) {
      if (myToken === extReqTokenRef.current) {
        setExtError(e?.message ?? String(e));
      }
    } finally {
      if (myToken === extReqTokenRef.current) {
        setExtLoading(false);
      }
    }
  }

  // Auto-load the first extended page whenever the user types a search query
  // (debounced 250ms). Without this the user would have to click "Load more"
  // even though they just searched for something — surfacing matches in the
  // 150k+ derived pool instantly is the whole point. Skipped while the
  // dictionary tab isn't open or the level filter excludes L6 entries.
  useEffect(() => {
    if (tab !== "dictionary") return;
    if (dictLevel !== "all" && dictLevel !== 6) return;
    if (!dictSearch.trim()) return;
    const t = setTimeout(() => {
      // The reset effect above runs synchronously when dictSearch changes,
      // so by the time this fires extOffset is already 0 and extPages is [].
      loadMoreExtended();
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dictSearch, dictLevel, tab]);

  // ── Mutations ────────────────────────────────────────────────────────────

  const setupMut = useMutation({
    mutationFn: (body: Partial<ConlangStudioData>) =>
      apiRequest("POST", "/api/studio/conlang/setup", body).then(r => r.json()),
    onSuccess: async (d: ConlangStudioData & {
      _cleared?: boolean;
      _evaChanges?: Record<string, any>;
    }) => {
      qc.setQueryData(["/api/studio/conlang"], d);
      setTab("characters");

      // When Eva designed the language, surface what she actually chose so
      // the user can see the toggle did something. Without this the only
      // visible change was the (often unnoticed) script style on a future
      // alphabet regeneration — it felt like nothing happened.
      if (d._evaChanges && Object.keys(d._evaChanges).length > 0) {
        const c = d._evaChanges;
        const bits: string[] = [];
        if (c.scriptName)     bits.push(`named the script "${c.scriptName}"`);
        if (c.scriptStyle)    bits.push(`script: ${c.scriptStyle}`);
        if (c.scriptModifier && c.scriptModifier !== 'plain') bits.push(`ornament: ${c.scriptModifier}`);
        if (c.wordOrder)      bits.push(`order: ${c.wordOrder}`);
        if (typeof c.toneLanguage === 'boolean') bits.push(c.toneLanguage ? 'tonal' : 'flat tone');
        if (c.ttsLang)        bits.push(`voice: ${c.ttsLang}`);
        toast({
          title: `Eva designed ${d.languageName}`,
          description: bits.length > 0
            ? `Eva chose ${bits.join(' · ')}. Building the alphabet now…`
            : "Building the alphabet now…",
        });
      } else if (d._cleared) {
        toast({
          title: "Inspirations changed — regenerating from scratch",
          description: "Old alphabet, grammar, and dictionary cleared. Building new ones now…",
        });
      } else {
        toast({ title: `${d.languageName} is set up!`, description: "Now generate your alphabet." });
      }

      // Auto-trigger alphabet generation whenever the existing alphabet was
      // wiped (Eva run, inspirations change, or scriptStyle change). This
      // makes the "Let Eva design it & generate" button actually fulfill
      // the "& generate" promise — the user lands on Characters and sees
      // the freshly-styled glyphs immediately instead of an empty grid.
      const alphabetEmpty = !d.symbols || d.symbols.length === 0;
      if (alphabetEmpty && (d._cleared || d._evaChanges)) {
        try {
          await symbolsMut.mutateAsync();
        } catch { /* symbolsMut surfaces its own error toast */ }
      }
    },
    onError: (e: Error) => toast({ title: "Setup failed", description: e.message, variant: "destructive" }),
  });

  const symbolsMut = useMutation({
    mutationFn: () => {
      // Single source of truth lives in `shared/utils/asian-inspirations.ts`,
      // imported at the top of this file as `isAsianOnly` + `ASIAN_SYMBOL_TARGET`.
      // Asian-only picks request the full CJK-scale alphabet; everything else
      // keeps the standard 40-symbol default.
      // Read inspirations from the live query cache rather than the closed-over
      // `studio` variable. When this mutation is fired right after setupMut
      // completes (the auto-trigger path inside setupMut.onSuccess), the
      // component has not yet re-rendered, so the closed-over `studio` still
      // holds the PRE-setup inspirations. That caused users who picked Asian
      // languages to get 40 chars instead of the CJK-scale 4096.
      const fresh = qc.getQueryData<ConlangStudioData>(["/api/studio/conlang"]);
      const inspirations = fresh?.inspirations ?? studio?.inspirations;
      const count = isAsianOnly(inspirations) ? ASIAN_SYMBOL_TARGET : 40;
      return apiRequest("POST", "/api/studio/conlang/generate-symbols", { count }).then(r => r.json());
    },
    onSuccess: (d: ConlangStudioData) => {
      qc.setQueryData(["/api/studio/conlang"], d);
      toast({ title: `${d.symbols.length} characters created!`, description: "Click any character to hear it." });
    },
    onError: (e: Error) => toast({ title: "Generation failed", description: e.message, variant: "destructive" }),
  });

  const grammarMut = useMutation({
    mutationFn: () =>
      apiRequest("POST", "/api/studio/conlang/generate-grammar", {}).then(r => r.json()),
    onSuccess: (d: ConlangStudioData) => {
      qc.setQueryData(["/api/studio/conlang"], d);
      toast({
        title: `${d.grammar.length} grammar rules · ${d.particles?.length ?? 0} particles · syntax guide`,
        description: "Visit Particles and the syntax card on Grammar to learn how to use them.",
      });
    },
    onError: (e: Error) => toast({ title: "Grammar generation failed", description: e.message, variant: "destructive" }),
  });

  const dictMut = useMutation({
    mutationFn: () =>
      apiRequest("POST", "/api/studio/conlang/generate-dictionary", {}).then(r => r.json()),
    onSuccess: (d: ConlangStudioData) => {
      qc.setQueryData(["/api/studio/conlang"], d);
      toast({ title: `${d.dictionary.length} words across 6 levels!` });
    },
    onError: (e: Error) => toast({ title: "Dictionary generation failed", description: e.message, variant: "destructive" }),
  });

  const urlMut = useMutation({
    mutationFn: (url: string) =>
      apiRequest("POST", "/api/studio/conlang/translate-url", { url }).then(r => r.json()),
    onMutate: () => {
      // Stop any in-progress playback the moment a new request is fired,
      // so old narration doesn't keep going while we wait for the fetch.
      playTransRef.current?.cancel();
      setPlayingTrans(false);
    },
    onSuccess: (d: { tokens: TranslatedToken[] }) => {
      setTokens(d.tokens);
      setSelToken(null);
      // The backend may have auto-generated new dictionary entries — refresh
      // the studio so they show up in the Dictionary tab.
      qc.invalidateQueries({ queryKey: ["/api/studio/conlang"] });
    },
    onError: (e: Error) => toast({ title: "URL fetch failed", description: e.message, variant: "destructive" }),
  });

  const textMut = useMutation({
    mutationFn: (text: string) =>
      apiRequest("POST", "/api/studio/conlang/translate-text", { text }).then(r => r.json()),
    onMutate: () => {
      playTransRef.current?.cancel();
      setPlayingTrans(false);
    },
    onSuccess: (d: { tokens: TranslatedToken[] }) => {
      setTokens(d.tokens);
      setSelToken(null);
      qc.invalidateQueries({ queryKey: ["/api/studio/conlang"] });
    },
    onError: (e: Error) => toast({ title: "Translation failed", description: e.message, variant: "destructive" }),
  });

  // Eva-polished translation: takes the raw English text and asks Eva for
  // a slang-aware, context-sensitive conlang line that stays consistent
  // with the user's existing dictionary. Result replaces `polishedLine` so
  // the UI can show it side-by-side with the literal token-by-token row.
  const [polishedLine, setPolishedLine] = useState<{ conlang: string; pron: string; notes: string } | null>(null);
  const polishMut = useMutation({
    mutationFn: (text: string) =>
      apiRequest("POST", "/api/studio/conlang/polish-translation", { text }).then(r => r.json()),
    onMutate: () => { playTransRef.current?.cancel(); setPlayingTrans(false); },
    onSuccess: (d: { polished: string; pron: string; notes: string }) => {
      setPolishedLine({ conlang: d.polished || "", pron: d.pron || "", notes: d.notes || "" });
      qc.invalidateQueries({ queryKey: ["/api/studio/conlang"] });
    },
    onError: (e: Error) => toast({ title: "Polish failed", description: e.message, variant: "destructive" }),
  });

  // Stable callback references for <TranslatorComposer/>. Without these the
  // composer's React.memo would be defeated by the inline arrow functions
  // changing identity on every parent render, forcing the composer (and so
  // its inputs) to re-render even though their props are functionally
  // identical. The mutation objects are stable across renders, so wrapping
  // the calls in useCallback with no dependencies is safe.
  const onFetchUrl = useCallback((url: string) => {
    if (url) urlMut.mutate(url);
  }, [urlMut]);
  const onTranslateText = useCallback((text: string) => {
    if (text.trim()) textMut.mutate(text);
  }, [textMut]);
  const onPolishText = useCallback((text: string) => {
    if (text.trim()) polishMut.mutate(text);
  }, [polishMut]);

  const resetMut = useMutation({
    mutationFn: () => apiRequest("POST", "/api/studio/conlang/reset", {}).then(r => r.json()),
    onSuccess: (d: ConlangStudioData) => {
      qc.setQueryData(["/api/studio/conlang"], d);
      setTab("setup");
      setTokens([]);
      toast({ title: "Studio reset" });
    },
  });

  // ── Pre-bucket function-words by part-of-speech.
  //
  // MUST be declared BEFORE the isLoading/isError early returns below —
  // otherwise the hook count differs between the loading render (where the
  // early return fires before this `useMemo`) and the loaded render (where
  // it runs), which trips React's "Rendered more hooks than during the
  // previous render" runtime error. Guarded against `data` being undefined.
  const functionWordsByPos = useMemo(() => {
    const wanted = new Set(FUNCTION_WORD_GROUPS.map(g => g.pos));
    const map = new Map<string, NonNullable<ConlangStudioData["dictionary"]>>();
    const dict = data?.dictionary ?? [];
    for (const e of dict) {
      if (!wanted.has(e.partOfSpeech)) continue;
      const arr = map.get(e.partOfSpeech) ?? [];
      arr.push(e);
      map.set(e.partOfSpeech, arr);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => a.english.localeCompare(b.english));
    }
    return map;
  }, [data?.dictionary]);

  // Auto-correct the persisted Grammar category chip when the freshly-loaded
  // grammar no longer contains the saved category (e.g. after a regeneration
  // or language reset). Without this the chip row would show no active chip
  // and the rule list would silently appear empty until the user clicked
  // "All". We only reset when grammar actually has rules to compare against,
  // so users whose category is just briefly absent (empty grammar before
  // generation) don't lose their preference. Setting state here triggers
  // the existing persistence effect, which re-saves "all" to localStorage.
  // Must live before the loading/error early returns so the hook count stays
  // stable across renders.
  useEffect(() => {
    if (!data) return;
    const next = autoCorrectGrammarCat(grammarCat, data.grammar ?? []);
    if (next !== grammarCat) {
      setGrammarCat(next);
    }
  }, [data, grammarCat]);

  // Same auto-correction for the Dictionary level chip: if the saved level
  // has no matching entries in the current dictionary, snap back to "all".
  // Skipped while the dictionary is empty so we don't clobber the saved
  // preference before the user has generated entries.
  useEffect(() => {
    if (!data) return;
    const next = autoCorrectDictLevel(dictLevel, data.dictionary ?? []);
    if (next !== dictLevel) setDictLevel(next);
  }, [data, dictLevel]);

  // ── Loading / error states ────────────────────────────────────────────────

  if (isLoading) {
    return (
      <div className="h-dvh flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="h-dvh flex flex-col items-center justify-center gap-4 bg-background px-4 text-center">
        <Languages className="h-10 w-10 text-violet-400/40" />
        <p className="text-muted-foreground">Couldn't load the studio. Check your connection and try refreshing.</p>
        <Link href="/"><Button variant="outline" className="gap-2"><ArrowLeft className="h-4 w-4" /> Go home</Button></Link>
      </div>
    );
  }

  const studio = data;
  const ttsLang = studio.ttsLang || "en-US";

  // Pre-compute the disabled reason for each tab once per render so the tab
  // bar (which dims the button) and each panel body (which shows a friendly
  // empty-state when somebody deep-links to a still-locked tab) agree on what
  // counts as disabled and why.
  const disabledReasons = new Map<Tab, DisabledTabReason | null>(
    TABS.map(t => [t.id, getTabDisabledReason(t.id, studio)] as const),
  );

  // Derived lists
  const categories = ["nature","action","concept","emotion","quantity","grammar","time","space"];
  const grammarCategories = ["all", ...Array.from(new Set((studio.grammar ?? []).map(r => r.category)))];
  const filteredGrammar = filterGrammarByCategory(studio.grammar ?? [], grammarCat);
  const filteredDict = filterDictionaryByLevel(studio.dictionary ?? [], dictLevel).filter(e => {
    if (!dictSearch) return true;
    const q = dictSearch.toLowerCase();
    return e.english.toLowerCase().includes(q) || e.word.toLowerCase().includes(q);
  });

  // Cap visible dictionary entries for performance (3000+ entries can freeze the browser)
  const DICT_VISIBLE_CAP = 400;
  const visibleDict = filteredDict.slice(0, DICT_VISIBLE_CAP);
  const dictHidden = filteredDict.length - visibleDict.length;

  // Symbol lookup for rendering glyphs inline in dictionary entries
  const symbolMap = new Map<string, StudioSymbol>(
    (studio.symbols ?? []).map(s => [s.id, s])
  );

  // Romanization → symbolIds lookup so plain conlang sentence strings (used
  // by grammar rules and particle examples) can be tokenized and rendered
  // with glyphs above each known word.
  const wordLookup = buildConlangWordLookup(studio.dictionary, studio.particles);

  // (functionWordsByPos memo lives above the loading/error early returns
  // so React's hook count stays stable across renders.)

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col bg-background" style={{ height: "100dvh" }}>

      {/* Header. The back arrow points to /glyph (the conlang sister-app
          home) instead of the main PSISHIFT site, so the studio reads as
          its own standalone app. Anyone can land directly on this page
          without signing in — auth is only required for Eva chat and for
          syncing the saved-languages library across devices. */}
      <header className="flex items-center gap-3 px-4 py-3 border-b border-border/60 bg-background/95 backdrop-blur-md shrink-0">
        <Link href="/glyph">
          <Button size="icon" variant="ghost" className="h-8 w-8" data-testid="link-back-home">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <Languages className="h-5 w-5 text-violet-400 shrink-0" />
        <div className="flex-1 min-w-0">
          <h1 className="font-semibold text-sm leading-none">Conlang Studio</h1>
          {studio.languageName && (
            <p className="text-[10px] text-muted-foreground mt-0.5 font-mono truncate">
              {studio.languageName} · {studio.inspirations?.join(", ")}
            </p>
          )}
        </div>
        {studio.languageName && (
          <div className="flex items-center gap-1.5 shrink-0">
            <NaturalVoiceToggle />
            <Link href="/conlang-keyboard">
              <Button size="sm" variant="default" className="h-8 gap-1.5 text-xs" data-testid="link-conlang-keyboard">
                <Keyboard className="h-3.5 w-3.5" /> Chat with Eva
              </Button>
            </Link>
            <Link href="/conlang-voice">
              <Button size="sm" variant="default" className="h-8 gap-1.5 text-xs" data-testid="link-conlang-voice">
                <Mic className="h-3.5 w-3.5" /> Voice chat
              </Button>
            </Link>
            {/* Save the current studio language into the local Glyph
                library (the "Your languages" bar on /glyph). The user
                kept asking why the save icon wasn't visible in the
                conlang studio — this puts it right in the header. */}
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs border-violet-500/40 text-violet-300 hover:bg-violet-500/10"
              data-testid="button-save-to-library"
              onClick={() => {
                try {
                  const LIBRARY_KEY = "glyphLanguageLibrary";
                  const PERSONAL_STUDIO_KEY = "glyphPersonalStudio";
                  const newId = "lang_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
                  const raw = localStorage.getItem(LIBRARY_KEY);
                  let lib: { activeId: string | null; languages: { id: string; savedAt: number; studio: any }[] } = { activeId: null, languages: [] };
                  if (raw) {
                    try {
                      const parsed = JSON.parse(raw);
                      if (parsed && Array.isArray(parsed.languages)) lib = parsed;
                    } catch { /* ignore */ }
                  }
                  lib = {
                    activeId: newId,
                    languages: [...lib.languages, { id: newId, savedAt: Date.now(), studio }],
                  };
                  localStorage.setItem(LIBRARY_KEY, JSON.stringify(lib));
                  localStorage.setItem(PERSONAL_STUDIO_KEY, JSON.stringify(studio));
                  toast({
                    title: `Saved ${studio.languageName || "language"} to your library`,
                    description: `Now visible on /glyph (${lib.languages.length} saved).`,
                  });
                } catch (e: any) {
                  toast({ title: "Couldn't save to library", description: e?.message ?? String(e), variant: "destructive" });
                }
              }}
            >
              <Library className="h-3.5 w-3.5" /> Save to library
            </Button>
            {/* Publish the current language to the public Explore feed.
                The user kept saying they couldn't find a "save to Explore"
                button in the studio, because the only existing affordance
                was a tiny Globe/Lock icon on each already-saved sidebar
                card (and only AFTER the language was saved). This puts a
                clearly labeled, always-visible button right in the header
                next to "Save to library". Authentication is required ─
                publishToExplore handles the sign-in prompt itself. */}
            <Button
              size="sm"
              variant="default"
              className="h-8 gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-500 text-white"
              data-testid="button-publish-to-explore"
              onClick={publishToExplore}
              title={isAuthenticated
                ? "Publish this language to the public Explore feed"
                : "Sign in to publish to Explore"}
            >
              <Globe className="h-3.5 w-3.5" /> Publish to Explore
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              data-testid="button-export-pdf"
              onClick={() => {
                downloadFullReferencePdf(
                  studio as any,
                  CONVERSATIONAL_PHRASE_CATEGORIES,
                  (en) => {
                    const toks = translatePhraseClient(en, studio.dictionary ?? []);
                    return {
                      conlang: toks.map(t => t.conlang).join(""),
                      pronunciation: toks.filter(t => t.isWord && t.known).map(t => t.pronunciation).filter(Boolean).join(" "),
                      symbolIds: toks.filter(t => t.isWord && t.known).flatMap(t => t.symbolIds),
                    };
                  },
                ).catch(err => toast({ title: "PDF export failed", description: String(err?.message ?? err), variant: "destructive" }));
              }}
            >
              <FileDown className="h-3.5 w-3.5" /> Download PDF
            </Button>
            <Button size="sm" variant="ghost" className="h-8 text-xs text-muted-foreground gap-1.5"
              onClick={() => resetMut.mutate()} data-testid="button-reset">
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </Button>
          </div>
        )}
      </header>

      {/* Body: saved-languages sidebar on the left, tabs + content on the right. */}
      <div className="flex-1 flex min-h-0">
        <SavedLanguagesSidebar
          currentStudio={studio}
          onLoaded={() => qc.invalidateQueries({ queryKey: ["/api/studio/conlang"] })}
        />
        <div className="flex-1 flex flex-col min-w-0">

      {/* Tab bar — wraps to a second row on narrow screens so every tab
          (including the last "Translator" tab) is always visible without
          horizontal scrolling. On sm+ the bar collapses to a single row with
          horizontal scroll, and the active tab auto-scrolls into view. */}
      <div
        ref={tabBarRef}
        className="flex flex-wrap sm:flex-nowrap border-b border-border/50 bg-background shrink-0 sm:overflow-x-auto"
        style={{ WebkitOverflowScrolling: "touch" }}
      >
        {TABS.map(t => {
          const disabled = disabledReasons.get(t.id) != null;
          const count =
            t.id === "characters" ? (studio.symbols?.length ?? 0) :
            t.id === "dictionary" ? (studio.dictionary?.length ?? 0) :
            t.id === "grammar" ? (studio.grammar?.length ?? 0) : 0;
          return (
            <button
              key={t.id}
              ref={el => { tabRefs.current[t.id] = el; }}
              onClick={() => !disabled && setTab(t.id)}
              disabled={disabled}
              className={`flex items-center gap-1.5 px-3 sm:px-4 py-2.5 text-xs border-b-2 whitespace-nowrap transition-all shrink-0 ${
                tab === t.id
                  ? "border-violet-500 text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed"
              }`}
              data-testid={`tab-${t.id}`}
            >
              <t.icon className="h-3.5 w-3.5" />
              {t.label}
              {count > 0 && (
                <span className="ml-0.5 px-1 py-0 rounded text-[9px] font-semibold bg-muted">{count}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab content — one div per tab, hidden via display:none */}
      <div className="flex-1 overflow-hidden relative">

        {/* SETUP */}
        <div className={`absolute inset-0 overflow-y-auto ${tab === "setup" ? "" : "hidden"}`} data-testid="panel-setup">
          <SetupPanel data={studio} onSave={body => setupMut.mutate(body)} saving={setupMut.isPending} />
        </div>

        {/* ALPHABET — clean focused alphabet view (every glyph in order with tonal pronunciation + audio) */}
        <div className={`absolute inset-0 flex flex-col ${tab === "alphabet" ? "" : "hidden"}`} data-testid="panel-alphabet">
          {disabledReasons.get("alphabet") ? (
            <DisabledTabMessage tabId="alphabet" reason={disabledReasons.get("alphabet")!} onGo={setTab} />
          ) : (<>
          <div className="flex items-center justify-between px-4 py-3 border-b border-border/40 shrink-0">
            <div>
              <h2 className="font-semibold text-sm">
                Alphabet of {studio.languageName || "your language"}
                {(studio.symbols?.length ?? 0) > 0 && <span className="text-muted-foreground"> · {studio.symbols.length} letters</span>}
              </h2>
              {/* Eva-named script: when the user opted into "Let Eva design",
                  show the writing system's name + her chosen ornament + her
                  own description so the user can see what's hers vs Eva's. */}
              {(studio.scriptName || studio.scriptModifier) && (
                <div className="text-xs mt-0.5 flex flex-wrap items-center gap-1.5" data-testid="text-eva-script-meta">
                  {studio.scriptName && (
                    <span className="font-medium text-violet-600 dark:text-violet-400" data-testid="text-script-name">
                      {studio.scriptName}
                    </span>
                  )}
                  <span className="text-muted-foreground">{studio.scriptStyle}</span>
                  {studio.scriptModifier && studio.scriptModifier !== 'plain' && (
                    <span className="px-1.5 py-0.5 rounded bg-violet-500/10 text-violet-600 dark:text-violet-400 text-[10px] uppercase tracking-wide" data-testid="badge-script-modifier">
                      {studio.scriptModifier}
                    </span>
                  )}
                </div>
              )}
              {studio.scriptDescription && (
                <p className="text-xs text-muted-foreground mt-0.5 italic" data-testid="text-script-description">
                  {studio.scriptDescription}
                </p>
              )}
              <p className="text-xs text-muted-foreground">Tap any letter to hear how it sounds. Tonal marks show how to pronounce it.</p>
            </div>
            {(studio.symbols?.length ?? 0) > 0 && (
              <div className="flex items-center gap-2 flex-wrap justify-end">
                <ViewModeToggle value={viewMode} onChange={setViewMode} idPrefix="alphabet-view" />
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  data-testid="button-pdf-alphabet"
                  onClick={() => downloadAlphabetPdf(studio as any).catch(err =>
                    toast({ title: "PDF export failed", description: String(err?.message ?? err), variant: "destructive" })
                  )}
                >
                  <FileDown className="h-3.5 w-3.5" />
                  PDF
                </Button>
                <Button
                  size="sm"
                  variant={playingAll ? "secondary" : "outline"}
                  onClick={() => {
                    // Toggle: stop if already playing
                    if (playingAll) {
                      if (playTimerRef.current) clearTimeout(playTimerRef.current);
                      try { window.speechSynthesis?.cancel(); } catch {}
                      setPlayingAll(false);
                      return;
                    }
                    const syms = studio.symbols ?? [];
                    let i = 0;
                    setPlayingAll(true);
                    const playNext = () => {
                      if (i >= syms.length) {
                        setPlayingAll(false);
                        playTimerRef.current = null;
                        return;
                      }
                      speak(syms[i].ttsText, ttsLang, 0.7 as any);
                      i++;
                      playTimerRef.current = setTimeout(playNext, 800);
                    };
                    playNext();
                  }}
                  data-testid="button-play-alphabet"
                  className="gap-2"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  {playingAll ? "Stop" : "Play whole alphabet"}
                </Button>
              </div>
            )}
          </div>
          <ScrollArea className="flex-1">
            <div className="p-4">
              {(studio.symbols?.length ?? 0) > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {(studio.symbols ?? []).map((sym, idx) => {
                    // The view toggle decides which sides of the card show.
                    // "glyphs" hides the romanization/tone/phoneme rows so
                    // the user can practice recognising the script without
                    // a Latin crutch; "roman" hides the SVG so they can
                    // focus on pronunciation; "both" is the default mixed
                    // view.
                    const showGlyph = viewMode !== "roman";
                    const showRoman = viewMode !== "glyphs";
                    return (
                      <div
                        key={sym.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => { setSym(sym); speak(sym.ttsText, ttsLang, 0.7 as any); }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSym(sym); speak(sym.ttsText, ttsLang, 0.7 as any);
                          }
                        }}
                        className="group flex items-center gap-3 p-3 rounded-xl border border-border/50 bg-card/60 hover:border-violet-400/60 hover:bg-violet-500/5 focus:outline-none focus:ring-2 focus:ring-violet-400/40 transition-all text-left cursor-pointer"
                        aria-label={`Letter ${idx + 1}: ${sym.romanization}, pronounced ${sym.ttsText}, meaning ${sym.meaning.split(",")[0]}`}
                        data-testid={`alphabet-card-${sym.id}`}
                      >
                        {showGlyph && (
                          <div className="relative shrink-0">
                            <AlphabetCardGlyph sym={sym} />
                            <span className="absolute -top-1 -left-1 w-5 h-5 rounded-full bg-violet-500 text-white text-[10px] font-bold flex items-center justify-center shadow">
                              {idx + 1}
                            </span>
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          {/* In glyphs-only mode we still want the user to
                              know which letter (#) they're looking at, so
                              show the index inline since the SVG-side badge
                              is hidden. */}
                          {!showGlyph && (
                            <div className="text-[10px] uppercase tracking-wide text-violet-400/70 font-semibold mb-0.5">
                              Letter {idx + 1}
                            </div>
                          )}
                          {showRoman ? (
                            <>
                              <div className="flex items-baseline gap-2">
                                <span className="text-lg font-mono font-bold" data-testid={`alphabet-rom-${sym.id}`}>{sym.romanization}</span>
                                {sym.ttsText && sym.ttsText !== sym.romanization && (
                                  <span className="text-base font-mono font-semibold text-violet-500 dark:text-violet-300" data-testid={`alphabet-tone-${sym.id}`}>
                                    {sym.ttsText}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-muted-foreground font-mono">{sym.phoneme}</div>
                            </>
                          ) : (
                            // Glyphs-only — keep the meaning visible on its
                            // own row so the user can study what each glyph
                            // represents without seeing the spelling.
                            <div className="text-[10px] uppercase tracking-wide text-violet-400/70 font-semibold mb-0.5">
                              Glyph {idx + 1}
                            </div>
                          )}
                          <div className="text-xs text-foreground/80 truncate mt-0.5">{sym.meaning.split(",")[0]}</div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); speak(sym.ttsText, ttsLang, 0.7 as any); }}
                          className="shrink-0 w-9 h-9 rounded-full bg-violet-500/10 text-violet-500 dark:text-violet-300 flex items-center justify-center border border-violet-400/30 group-hover:bg-violet-500 group-hover:text-white transition-all"
                          data-testid={`alphabet-speak-${sym.id}`}
                          aria-label={`Hear ${sym.ttsText}`}
                          title={`Hear: ${sym.ttsText}`}
                        >
                          <Volume2 className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-20 text-center gap-3">
                  <Languages className="h-10 w-10 text-violet-400/30" />
                  <p className="text-muted-foreground text-sm">
                    No alphabet generated yet.<br />
                    Go to <span className="font-semibold text-foreground">Characters</span> and click "Generate alphabet" first.
                  </p>
                  <Button onClick={() => setTab("characters")} variant="outline" size="sm" data-testid="button-go-characters">
                    Go to Characters
                  </Button>
                </div>
              )}
            </div>
          </ScrollArea>
          </>)}
        </div>

        {/* SOUNDS — phonics tab: explains how consonants & syllables combine + plays each piece */}
        <div className={`absolute inset-0 flex flex-col ${tab === "sounds" ? "" : "hidden"}`} data-testid="panel-sounds">
          {disabledReasons.get("sounds") ? (
            <DisabledTabMessage tabId="sounds" reason={disabledReasons.get("sounds")!} onGo={setTab} />
          ) : (
            <SoundsPanel
              studio={studio}
              ttsLang={ttsLang}
              onGoAlphabet={() => setTab("alphabet")}
            />
          )}
        </div>

        {/* CHARACTERS */}
        <div className={`absolute inset-0 flex flex-col ${tab === "characters" ? "" : "hidden"}`} data-testid="panel-characters">
          {disabledReasons.get("characters") ? (
            <DisabledTabMessage tabId="characters" reason={disabledReasons.get("characters")!} onGo={setTab} />
          ) : (<>
          <div className="flex items-center justify-between px-4 py-3 border-b border-border/40 shrink-0">
            <div>
              <h2 className="font-semibold text-sm">
                {(studio.symbols?.length ?? 0) > 0 ? `${studio.symbols.length} characters` : "No characters yet"}
              </h2>
              <p className="text-xs text-muted-foreground">Click any character to hear it · hover for audio button</p>
            </div>
            <div className="flex items-center gap-2">
              {(studio.symbols?.length ?? 0) > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  data-testid="button-pdf-characters"
                  onClick={() => downloadAlphabetPdf(studio as any).catch(err =>
                    toast({ title: "PDF export failed", description: String(err?.message ?? err), variant: "destructive" })
                  )}
                >
                  <FileDown className="h-3.5 w-3.5" />
                  PDF
                </Button>
              )}
              {(studio.symbols?.length ?? 0) > 0 && (
                <RerollHandButton studioId={studio.id} scriptStyle={studio.scriptStyle} />
              )}
              <Button size="sm" onClick={() => symbolsMut.mutate()} disabled={symbolsMut.isPending} className="gap-2" data-testid="button-generate-symbols">
                {symbolsMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {(studio.symbols?.length ?? 0) > 0 ? "Regenerate" : "Generate alphabet"}
              </Button>
            </div>
          </div>
          <ScrollArea className="flex-1">
            <div className="p-4">
              {(studio.symbols?.length ?? 0) > 0 ? (
                categories.map(cat => {
                  const syms = (studio.symbols ?? []).filter(s => s.category === cat);
                  if (!syms.length) return null;
                  return (
                    <div key={cat} className="mb-6">
                      <div className="flex items-center gap-2 mb-3">
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{cat}</span>
                        <div className="flex-1 h-px bg-border/40" />
                        <span className="text-[10px] text-muted-foreground">{syms.length}</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {syms.map(sym => (
                          <SymbolCard key={sym.id} symbol={sym} ttsLang={ttsLang}
                            onClick={() => { setSym(sym); speak(sym.ttsText, ttsLang); }} />
                        ))}
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="flex flex-col items-center justify-center py-20 text-center gap-3">
                  <Sparkles className="h-10 w-10 text-violet-400/30" />
                  <p className="text-muted-foreground text-sm">
                    Eva will design original characters for {studio.languageName || "your language"},<br />
                    drawing inspiration from {studio.inspirations?.join(", ") || "chosen languages"}.
                  </p>
                  <Button onClick={() => symbolsMut.mutate()} disabled={symbolsMut.isPending} className="gap-2 mt-2">
                    {symbolsMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                    {symbolsMut.isPending ? "Generating… (~30s)" : "Generate alphabet"}
                  </Button>
                </div>
              )}
            </div>
          </ScrollArea>
          </>)}
        </div>

        {/* GRAMMAR */}
        <div className={`absolute inset-0 flex flex-col ${tab === "grammar" ? "" : "hidden"}`} data-testid="panel-grammar">
          {disabledReasons.get("grammar") ? (
            <DisabledTabMessage tabId="grammar" reason={disabledReasons.get("grammar")!} onGo={setTab} />
          ) : (<>
          <div className="flex items-center justify-between px-4 py-3 border-b border-border/40 shrink-0 gap-3 flex-wrap">
            <div>
              <h2 className="font-semibold text-sm">
                {(studio.grammar?.length ?? 0) > 0 ? `${studio.grammar.length} grammar rules` : "No grammar yet"}
              </h2>
              <p className="text-xs text-muted-foreground">
                Word order: <span className="font-mono text-foreground">{studio.wordOrder}</span>
                {studio.toneLanguage ? " · Tonal" : " · Non-tonal"}
              </p>
            </div>
            <div className="flex items-center gap-3 flex-wrap ml-auto">
              {(studio.grammar?.length ?? 0) > 0 && (
                <>
                  <ViewModeToggle value={viewMode} onChange={setViewMode} idPrefix="grammar-view" />
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-2"
                    data-testid="button-pdf-grammar"
                    onClick={() => downloadGrammarPdf(studio as any).catch(err =>
                      toast({ title: "PDF export failed", description: String(err?.message ?? err), variant: "destructive" })
                    )}
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    PDF
                  </Button>
                </>
              )}
              <Button size="sm" onClick={() => grammarMut.mutate()} disabled={grammarMut.isPending} className="gap-2" data-testid="button-generate-grammar">
                {grammarMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {(studio.grammar?.length ?? 0) > 0 ? "Regenerate" : "Generate grammar"}
              </Button>
            </div>
          </div>
          {(studio.grammar?.length ?? 0) > 0 && (
            <div className="px-4 py-2 border-b border-border/30 flex gap-2 overflow-x-auto shrink-0">
              {grammarCategories.map(cat => (
                <button key={cat} onClick={() => setGrammarCat(cat)}
                  className={`px-3 py-1 rounded-full text-xs whitespace-nowrap border transition-all shrink-0 ${
                    grammarCat === cat ? "bg-violet-500 text-white border-violet-500" : "border-border text-muted-foreground hover:border-violet-400/40"
                  }`}
                  data-testid={`btn-cat-${categoryChipSlug(cat)}`}>
                  {cat}
                </button>
              ))}
            </div>
          )}
          <ScrollArea className="flex-1">
            <div className="p-4 space-y-3">
              {studio.syntaxGuide && (
                <SyntaxGuideCard
                  guide={studio.syntaxGuide}
                  ttsLang={ttsLang}
                  open={syntaxOpen}
                  onToggle={() => setSyntaxOpen(o => !o)}
                  symbolMap={symbolMap}
                  wordLookup={wordLookup}
                  onGlyphClick={(s) => setSym(s)}
                  viewMode={viewMode}
                />
              )}
              {filteredGrammar.length > 0 ? filteredGrammar.map(rule => (
                <Card key={rule.id} className="border-border/50" data-testid={`grammar-${rule.id}`}>
                  <CardHeader className="pb-2 pt-3 px-4">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="outline" className="text-[10px]">{rule.category}</Badge>
                      <CardTitle className="text-sm">{rule.name}</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent className="px-4 pb-3 space-y-2">
                    <p className="text-sm font-medium">{rule.rule}</p>
                    <p className="text-xs text-muted-foreground">{rule.description}</p>
                    <div className="rounded-lg bg-muted/40 px-3 py-2 border border-border/30 cursor-pointer hover:bg-muted/60"
                      onClick={() => speakConlangSentence(rule.example.conlang, wordLookup, symbolMap, ttsLang)}
                      data-testid={`grammar-example-${rule.id}`}>
                      <div className="flex items-start justify-between gap-2">
                        <ConlangSentence
                          conlang={rule.example.conlang}
                          lookup={wordLookup}
                          symbolMap={symbolMap}
                          ttsLang={ttsLang}
                          onGlyphClick={(s) => setSym(s)}
                          testId={`grammar-example-sentence-${rule.id}`}
                          glyphSize={22}
                          viewMode={viewMode}
                        />
                        <Volume2 className="h-3 w-3 text-muted-foreground/40 mt-1 shrink-0" />
                      </div>
                      <div className="text-xs text-muted-foreground mt-1">{rule.example.english}</div>
                    </div>
                  </CardContent>
                </Card>
              )) : !studio.syntaxGuide && (
                <div className="flex flex-col items-center justify-center py-20 text-center gap-3">
                  <ListOrdered className="h-10 w-10 text-violet-400/30" />
                  <p className="text-muted-foreground text-sm">A complete grammar system will be created.</p>
                  <Button onClick={() => grammarMut.mutate()} disabled={grammarMut.isPending} className="gap-2 mt-2">
                    {grammarMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                    Generate grammar
                  </Button>
                </div>
              )}
            </div>
          </ScrollArea>
          </>)}
        </div>

        {/* PARTICLES */}
        <div className={`absolute inset-0 flex flex-col ${tab === "particles" ? "" : "hidden"}`} data-testid="panel-particles">
          {disabledReasons.get("particles") ? (
            <DisabledTabMessage tabId="particles" reason={disabledReasons.get("particles")!} onGo={setTab} />
          ) : (<>
          <div className="flex items-center justify-between px-4 py-3 border-b border-border/40 shrink-0 gap-3 flex-wrap">
            <div>
              <h2 className="font-semibold text-sm">
                {(studio.particles?.length ?? 0) > 0 ? `${studio.particles!.length} particles` : "No particles yet"}
              </h2>
              <p className="text-xs text-muted-foreground">
                Sentence-level grammar markers — like Chinese 的, 了, 吗.
              </p>
            </div>
            <div className="flex items-center gap-3 flex-wrap ml-auto">
              {(studio.particles?.length ?? 0) > 0 && (
                <>
                  <ViewModeToggle value={viewMode} onChange={setViewMode} idPrefix="particles-view" />
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-2"
                    data-testid="button-pdf-particles"
                    onClick={() => downloadParticlesPdf(studio as any).catch(err =>
                      toast({ title: "PDF export failed", description: String(err?.message ?? err), variant: "destructive" })
                    )}
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    PDF
                  </Button>
                </>
              )}
              <Button size="sm" onClick={() => grammarMut.mutate()} disabled={grammarMut.isPending} className="gap-2" data-testid="button-regenerate-particles">
                {grammarMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {(studio.particles?.length ?? 0) > 0 ? "Regenerate" : "Generate"}
              </Button>
            </div>
          </div>
          <ScrollArea className="flex-1">
            <div className="p-4 space-y-3">
              {(studio.particles?.length ?? 0) > 0 ? (
                studio.particles!.map(p => (
                  <ParticleCard
                    key={p.id}
                    particle={p}
                    symbolMap={symbolMap}
                    ttsLang={ttsLang}
                    wordLookup={wordLookup}
                    onGlyphClick={(s) => setSym(s)}
                    viewMode={viewMode}
                  />
                ))
              ) : (
                <div className="flex flex-col items-center justify-center py-20 text-center gap-3">
                  <Atom className="h-10 w-10 text-violet-400/30" />
                  <p className="text-muted-foreground text-sm max-w-xs">
                    Particles are short grammar words like English "of", "not", or Chinese 吗. Generate the grammar system to also create particles.
                  </p>
                  <Button onClick={() => grammarMut.mutate()} disabled={grammarMut.isPending || (studio.symbols?.length ?? 0) === 0} className="gap-2 mt-2">
                    {grammarMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                    Generate
                  </Button>
                </div>
              )}
            </div>
          </ScrollArea>
          </>)}
        </div>

        {/* DICTIONARY */}
        <div className={`absolute inset-0 flex flex-col ${tab === "dictionary" ? "" : "hidden"}`} data-testid="panel-dictionary">
          {disabledReasons.get("dictionary") ? (
            <DisabledTabMessage tabId="dictionary" reason={disabledReasons.get("dictionary")!} onGo={setTab} />
          ) : (<>
          <div className="flex items-center justify-between px-4 py-3 border-b border-border/40 shrink-0 gap-3 flex-wrap">
            <h2 className="font-semibold text-sm">
              {(studio.dictionary?.length ?? 0) > 0 ? `${studio.dictionary.length.toLocaleString()} words` : "No dictionary yet"}
            </h2>
            <div className="flex items-center gap-3 flex-wrap ml-auto">
              {(studio.dictionary?.length ?? 0) > 0 && (
                <>
                  <ViewModeToggle value={viewMode} onChange={setViewMode} idPrefix="dictionary-view" />
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-2"
                    data-testid="button-pdf-dictionary"
                    onClick={() => downloadDictionaryPdf(studio as any).catch(err =>
                      toast({ title: "PDF export failed", description: String(err?.message ?? err), variant: "destructive" })
                    )}
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    PDF
                  </Button>
                </>
              )}
              <Button size="sm" onClick={() => dictMut.mutate()}
                disabled={dictMut.isPending || (studio.symbols?.length ?? 0) === 0}
                className="gap-2" data-testid="button-generate-dictionary">
                {dictMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {(studio.dictionary?.length ?? 0) > 0 ? "Regenerate" : "Generate dictionary"}
              </Button>
            </div>
          </div>
          {(studio.dictionary?.length ?? 0) > 0 && (
            <div className="px-4 py-3 border-b border-border/30 flex flex-wrap gap-2 shrink-0 items-center">
              <div className="flex items-center gap-2 flex-1 min-w-36">
                <Search className="h-4 w-4 text-muted-foreground shrink-0" />
                <input value={dictSearch} onChange={e => setDictSearch(e.target.value)}
                  placeholder="Search…" className="flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground/50"
                  data-testid="input-dict-search" />
              </div>
              <div className="flex gap-1.5 flex-wrap">
                {(["all",1,2,3,4,5,6] as const).map(lvl => (
                  <button key={lvl} onClick={() => setDictLevel(lvl)}
                    className={`px-3 py-1.5 rounded-full text-sm border transition-all ${
                      dictLevel === lvl ? "bg-violet-500 text-white border-violet-500" : "border-border text-muted-foreground hover:border-violet-400/40"
                    }`} data-testid={`btn-level-${lvl}`}>
                    {lvl === "all" ? "All" : `L${lvl}`}
                  </button>
                ))}
              </div>
            </div>
          )}
          <ScrollArea className="flex-1">
            <div className="p-4">
              {(studio.dictionary?.length ?? 0) === 0 && extPages.length === 0 && !extLoading ? (
                <div className="flex flex-col items-center justify-center py-20 text-center gap-3">
                  <BookOpen className="h-10 w-10 text-violet-400/30" />
                  <p className="text-muted-foreground text-sm">Eva will build a full HSK-style<br />dictionary of 20,000+ words across all difficulty tiers.</p>
                  <Button onClick={() => dictMut.mutate()} disabled={dictMut.isPending || (studio.symbols?.length ?? 0) === 0} className="gap-2 mt-2">
                    {dictMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                    {dictMut.isPending ? "Generating…" : "Generate dictionary"}
                  </Button>
                </div>
              ) : (<>
              {filteredDict.length > 0 && (
                <>
                  <div className="grid gap-2">
                    {visibleDict.map(entry => {
                      const glyphs = (entry.symbolIds ?? [])
                        .map(id => symbolMap.get(id))
                        .filter((s): s is StudioSymbol => !!s);
                      // Honor the global view-mode preference, but if a word
                      // has no glyphs we always have to show the romanization
                      // — otherwise the entry would have no readable form.
                      const showGlyphs = viewMode !== "roman" && glyphs.length > 0;
                      const showRoman  = viewMode !== "glyphs" || glyphs.length === 0;
                      return (
                      <div key={entry.id} className="flex items-start gap-3 p-4 rounded-xl border border-border/40 bg-card/50 hover:border-violet-400/30 transition-all cursor-pointer"
                        onClick={() => speak(ttsForEntry(entry.pronunciation, entry.symbolIds, symbolMap), ttsLang)} data-testid={`dict-${entry.id}`}>
                        <span className={`text-xs font-bold px-2 py-1 rounded mt-0.5 shrink-0 ${LEVEL_COLORS[entry.level] ?? "bg-muted text-muted-foreground"}`}>
                          L{entry.level}
                        </span>
                        <div className="flex-1 min-w-0">
                          {showGlyphs && (
                            <div className="flex items-end gap-1 flex-wrap mb-2 leading-none" data-testid={`glyphs-${entry.id}`}>
                              {glyphs.map((sym, i) => (
                                <InlineGlyph
                                  key={`${entry.id}-g${i}`}
                                  symbol={sym}
                                  size={44}
                                  onClick={() => setSym(sym)}
                                  testId={`glyph-${entry.id}-${i}`}
                                />
                              ))}
                            </div>
                          )}
                          {showRoman && (
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-semibold text-lg text-violet-400">{entry.word}</span>
                              <span className="text-sm text-muted-foreground">{entry.pronunciation}</span>
                              <span className="text-sm text-muted-foreground/60">{entry.partOfSpeech}</span>
                            </div>
                          )}
                          <div className="text-base mt-1">{entry.english}</div>
                          {entry.example?.conlang && (
                            <div
                              className="text-sm text-muted-foreground mt-2 cursor-pointer"
                              onClick={(e) => {
                                e.stopPropagation();
                                speakConlangSentence(entry.example!.conlang, wordLookup, symbolMap, ttsLang);
                              }}
                              data-testid={`dict-example-${entry.id}`}
                            >
                              <ConlangSentence
                                conlang={entry.example.conlang}
                                lookup={wordLookup}
                                symbolMap={symbolMap}
                                ttsLang={ttsLang}
                                onGlyphClick={setSym}
                                testId={`dict-example-sentence-${entry.id}`}
                                glyphSize={26}
                                viewMode={viewMode}
                              />
                              <div className="italic mt-1">{entry.example.english}</div>
                            </div>
                          )}
                        </div>
                        <Volume2 className="h-4 w-4 text-muted-foreground/30 shrink-0 mt-1" />
                      </div>
                    );})}
                  </div>
                  {dictHidden > 0 && (
                    <div className="text-center text-xs text-muted-foreground/70 mt-4 py-3 border-t border-border/30" data-testid="dict-overflow-notice">
                      Showing first {visibleDict.length} of {filteredDict.length} matching words.
                      Use search or pick a level to narrow down.
                    </div>
                  )}
                </>
              )}
              {/* Show "no curated matches" hint only when (a) the user actually
                  has a curated dictionary, (b) their current filter excluded
                  everything, and (c) the extended block won't render below
                  (otherwise the extended block carries its own messaging). */}
              {filteredDict.length === 0
                && (studio.dictionary?.length ?? 0) > 0
                && dictLevel !== "all"
                && dictLevel !== 6 && (
                <p className="text-center text-muted-foreground py-10" data-testid="dict-no-results">
                  No results for "{dictSearch}"
                </p>
              )}
              {(dictLevel === "all" || dictLevel === 6) && (studio.dictionary?.length ?? 0) > 0 && (
                <ExtendedDictBlock
                  entries={extPages}
                  total={extTotal}
                  offset={extOffset}
                  loading={extLoading}
                  error={extError}
                  onLoadMore={loadMoreExtended}
                  symbolMap={symbolMap}
                  viewMode={viewMode}
                  ttsLang={ttsLang}
                  speak={speak}
                  setSym={setSym}
                  wordLookup={wordLookup}
                  search={dictSearch}
                />
              )}
              </>)}
            </div>
          </ScrollArea>
          </>)}
        </div>

        {/* FUNCTION WORDS — articles, prepositions, conjunctions, pronouns, auxiliaries, numbers */}
        <div className={`absolute inset-0 flex flex-col ${tab === "function-words" ? "" : "hidden"}`} data-testid="panel-function-words">
          {disabledReasons.get("function-words") ? (
            <DisabledTabMessage tabId="function-words" reason={disabledReasons.get("function-words")!} onGo={setTab} />
          ) : (<>
          <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-border/40 shrink-0">
            <div className="flex-1 min-w-0">
              <h2 className="font-semibold text-sm flex items-center gap-2">
                <Hash className="h-4 w-4 text-violet-400" />
                Function words in {studio.languageName || "your conlang"}
              </h2>
              <p className="text-[11px] text-muted-foreground mt-1">
                Adverbs, prepositions, conjunctions, interjections, and the
                closed-class words that glue everything together — pronouns,
                articles, modal helpers, particles, measure words, and numbers.
                These come from your dictionary; tap any entry to hear it spoken.
              </p>
            </div>
            {(studio.dictionary?.length ?? 0) > 0 && (
              <Button
                size="sm"
                variant="outline"
                className="gap-2 shrink-0"
                data-testid="button-pdf-function-words"
                onClick={() => downloadFunctionWordsPdf(studio as any).catch(err =>
                  toast({ title: "PDF export failed", description: String(err?.message ?? err), variant: "destructive" })
                )}
              >
                <FileDown className="h-3.5 w-3.5" />
                PDF
              </Button>
            )}
          </div>
          <ScrollArea className="flex-1">
            <div className="p-4 space-y-6">
              {(studio.dictionary?.length ?? 0) === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-center gap-3">
                  <Hash className="h-10 w-10 text-violet-400/30" />
                  <p className="text-muted-foreground text-sm max-w-xs">
                    Generate the dictionary first — function words live there
                    and will appear here grouped by their part of speech.
                  </p>
                  <Button
                    onClick={() => dictMut.mutate()}
                    disabled={dictMut.isPending || (studio.symbols?.length ?? 0) === 0}
                    className="gap-2 mt-2"
                    data-testid="button-generate-dictionary-fw"
                  >
                    {dictMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                    Generate dictionary
                  </Button>
                </div>
              ) : tab !== "function-words" ? null : (
                FUNCTION_WORD_GROUPS.map(group => {
                  const entries = functionWordsByPos.get(group.pos) ?? [];
                  return (
                    <section key={group.pos} data-testid={`fw-section-${group.pos}`}>
                      <div className="flex items-baseline justify-between mb-2 border-b border-border/30 pb-1">
                        <h3 className="text-sm font-semibold text-violet-300">
                          {group.label}
                          <span className="text-[10px] font-normal text-muted-foreground/70 ml-2">{group.sub}</span>
                        </h3>
                        <span className="text-[10px] text-muted-foreground/60 font-mono" data-testid={`fw-count-${group.pos}`}>
                          {entries.length}
                        </span>
                      </div>
                      {entries.length === 0 ? (
                        <p className="text-xs text-muted-foreground/60 italic py-2">
                          No {group.label.toLowerCase()} yet — regenerate the dictionary to add them.
                        </p>
                      ) : (
                        <div className="grid sm:grid-cols-2 gap-2">
                          {entries.map(entry => {
                            const glyphs = (entry.symbolIds ?? [])
                              .map(id => symbolMap.get(id))
                              .filter((s): s is StudioSymbol => !!s);
                            return (
                              <div
                                key={entry.id}
                                className="flex items-start gap-2 p-2.5 rounded-lg border border-border/40 bg-card/50 hover:border-violet-400/30 transition-all cursor-pointer"
                                onClick={() => speak(ttsForEntry(entry.pronunciation, entry.symbolIds, symbolMap), ttsLang)}
                                data-testid={`fw-${entry.id}`}
                              >
                                <div className="flex-1 min-w-0">
                                  {glyphs.length > 0 && (
                                    <div className="flex items-end gap-0.5 flex-wrap mb-1 leading-none">
                                      {glyphs.map((sym, i) => (
                                        <InlineGlyph
                                          key={`${entry.id}-fwg${i}`}
                                          symbol={sym}
                                          size={22}
                                          onClick={() => setSym(sym)}
                                          testId={`fw-glyph-${entry.id}-${i}`}
                                        />
                                      ))}
                                    </div>
                                  )}
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-mono font-semibold text-sm text-violet-400" data-testid={`fw-word-${entry.id}`}>
                                      {entry.word}
                                    </span>
                                    <span className="text-[10px] text-muted-foreground">{entry.pronunciation}</span>
                                  </div>
                                  <div className="text-sm mt-0.5" data-testid={`fw-english-${entry.id}`}>{entry.english}</div>
                                  {entry.example?.conlang && (
                                    <div className="text-[11px] text-muted-foreground mt-0.5">
                                      <span className="font-mono text-violet-400/70">{entry.example.conlang}</span>
                                      {" · "}
                                      <span className="italic">{entry.example.english}</span>
                                    </div>
                                  )}
                                </div>
                                <Volume2 className="h-3.5 w-3.5 text-muted-foreground/30 shrink-0 mt-1" />
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  );
                })
              )}
            </div>
          </ScrollArea>
          </>)}
        </div>

        {/* PHRASES — curated conversational sentences (everyday + niche) */}
        <div className={`absolute inset-0 flex flex-col ${tab === "phrases" ? "" : "hidden"}`} data-testid="panel-phrases">
          {disabledReasons.get("phrases") ? (
            <DisabledTabMessage tabId="phrases" reason={disabledReasons.get("phrases")!} onGo={setTab} />
          ) : (<>
          <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-border/40 shrink-0">
            <div className="flex-1 min-w-0">
              <h2 className="font-semibold text-sm flex items-center gap-2">
                <MessageCircle className="h-4 w-4 text-violet-400" />
                Conversational phrases in {studio.languageName || "your conlang"}
              </h2>
              <p className="text-[11px] text-muted-foreground mt-1">
                Everyday lines plus niche ones, translated using your saved
                dictionary. Click a phrase to hear it spoken.
              </p>
            </div>
            {(studio.dictionary?.length ?? 0) > 0 && (studio.symbols?.length ?? 0) > 0 && (
              <div className="flex items-center gap-2 flex-wrap justify-end shrink-0">
                <ViewModeToggle value={viewMode} onChange={setViewMode} idPrefix="phrases-view" />
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  data-testid="button-pdf-phrases"
                  onClick={() => downloadPhrasesPdf(
                    studio as any,
                    CONVERSATIONAL_PHRASE_CATEGORIES,
                    (en) => {
                      const toks = translatePhraseClient(en, studio.dictionary ?? []);
                      return {
                        conlang: toks.map(t => t.conlang).join(""),
                        pronunciation: toks.filter(t => t.isWord && t.known).map(t => t.pronunciation).filter(Boolean).join(" "),
                        symbolIds: toks.filter(t => t.isWord && t.known).flatMap(t => t.symbolIds),
                      };
                    },
                  ).catch(err => toast({ title: "PDF export failed", description: String(err?.message ?? err), variant: "destructive" }))}
                >
                  <FileDown className="h-3.5 w-3.5" />
                  PDF
                </Button>
              </div>
            )}
          </div>
          <ScrollArea className="flex-1">
            <div className="p-4 space-y-6">
              {(studio.symbols?.length ?? 0) === 0 || (studio.dictionary?.length ?? 0) === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
                  <MessageCircle className="h-10 w-10 text-violet-400/30" />
                  <p className="text-muted-foreground text-sm max-w-md">
                    Generate your alphabet and dictionary first, then come back
                    here to see how everyday and niche conversational sentences
                    look in your language.
                  </p>
                </div>
              ) : (
                CONVERSATIONAL_PHRASE_CATEGORIES.map((cat) => (
                  <PhraseCategoryBlock
                    key={cat.id}
                    category={cat}
                    studio={studio}
                    symbolMap={symbolMap}
                    ttsLang={ttsLang}
                    onGlyphClick={(s) => setSym(s)}
                    viewMode={viewMode}
                  />
                ))
              )}
            </div>
          </ScrollArea>
          </>)}
        </div>

        {/* STORIES */}
        <div className={`absolute inset-0 flex flex-col ${tab === "stories" ? "" : "hidden"}`} data-testid="panel-stories">
          {disabledReasons.get("stories") ? (
            <DisabledTabMessage tabId="stories" reason={disabledReasons.get("stories")!} onGo={setTab} />
          ) : (
            <StoriesPanel studio={studio as any} loading={false} viewMode={viewMode} onViewModeChange={setViewMode} />
          )}
        </div>

        {/* POEMS */}
        <div className={`absolute inset-0 flex flex-col ${tab === "poems" ? "" : "hidden"}`} data-testid="panel-poems">
          {disabledReasons.get("poems") ? (
            <DisabledTabMessage tabId="poems" reason={disabledReasons.get("poems")!} onGo={setTab} />
          ) : (
            <PoemsPanel studio={studio as any} loading={false} viewMode={viewMode} onViewModeChange={setViewMode} />
          )}
        </div>

        {/* FLASHCARDS */}
        <div className={`absolute inset-0 flex flex-col ${tab === "flashcards" ? "" : "hidden"}`} data-testid="panel-flashcards">
          {disabledReasons.get("flashcards") ? (
            <DisabledTabMessage tabId="flashcards" reason={disabledReasons.get("flashcards")!} onGo={setTab} />
          ) : (
            <FlashcardsPanel
              studio={studio as any}
              loading={false}
              speak={(text, lang) => speak(text, lang as any)}
            />
          )}
        </div>

        {/* TRANSLATOR */}
        <div className={`absolute inset-0 flex flex-col ${tab === "translator" ? "" : "hidden"}`} data-testid="panel-translator">
          {disabledReasons.get("translator") ? (
            <DisabledTabMessage tabId="translator" reason={disabledReasons.get("translator")!} onGo={setTab} />
          ) : (<>
          <div className="px-4 py-3 border-b border-border/40 space-y-2 shrink-0">
            <h2 className="font-semibold text-sm">Translate into {studio.languageName || "your conlang"}</h2>
            {(studio.symbols?.length ?? 0) === 0 ? (
              <div className="rounded-xl border border-amber-400/40 bg-amber-500/5 p-3 text-xs space-y-2" data-testid="translator-needs-symbols">
                <p className="text-amber-300 font-medium">Generate the alphabet first</p>
                <p className="text-muted-foreground">The translator needs your script's glyphs before it can render any words. Head to the Setup tab and finish the language wizard.</p>
              </div>
            ) : (studio.dictionary?.length ?? 0) === 0 && (
              <div className="rounded-xl border border-violet-400/40 bg-violet-500/5 p-3 text-xs space-y-2" data-testid="translator-needs-dict">
                <p className="text-violet-300 font-medium">Generate the dictionary for best results</p>
                <p className="text-muted-foreground">You can still translate now — unknown words will be coined on the fly — but a full dictionary gives every word a proper, consistent translation.</p>
                <Button size="sm" onClick={() => dictMut.mutate()} disabled={dictMut.isPending} className="gap-1.5 mt-1" data-testid="button-translator-gen-dict">
                  {dictMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BookOpen className="h-3.5 w-3.5" />}
                  Generate dictionary
                </Button>
              </div>
            )}
            <TranslatorComposer
              onFetchUrl={onFetchUrl}
              onTranslateText={onTranslateText}
              onPolishText={onPolishText}
              urlPending={urlMut.isPending}
              textPending={textMut.isPending}
              polishPending={polishMut.isPending}
            />
            {polishedLine && polishedLine.conlang && (
              <div className="rounded-xl border border-violet-400/40 bg-violet-500/5 p-3 text-xs space-y-1.5" data-testid="polished-translation">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="h-3 w-3 text-violet-400" />
                  <span className="text-violet-300 font-semibold">Eva's polished translation</span>
                  <Button
                    size="sm" variant="ghost" className="h-6 px-1.5 ml-auto"
                    onClick={() => speak(polishedLine.pron || polishedLine.conlang, ttsLang, { mode: "natural" })}
                    data-testid="button-speak-polished"
                  >
                    <Volume2 className="h-3 w-3" />
                  </Button>
                </div>
                <div className="font-mono text-foreground" data-testid="text-polished-conlang">{polishedLine.conlang}</div>
                {polishedLine.pron && (
                  <div className="font-mono text-violet-300" data-testid="text-polished-pron">/{polishedLine.pron}/</div>
                )}
                {polishedLine.notes && (
                  <div className="text-muted-foreground italic" data-testid="text-polished-notes">{polishedLine.notes}</div>
                )}
              </div>
            )}
          </div>
          <ScrollArea className="flex-1">
            <div className="p-4">
              {tokens.length > 0 ? (
                <>
                  <div className="flex items-center gap-2 mb-3 flex-wrap">
                    <ViewModeToggle
                      value={viewMode}
                      onChange={setViewMode}
                      idPrefix="translator-view"
                    />
                    <Button
                      size="sm"
                      variant={playingTrans ? "secondary" : "default"}
                      className="ml-auto gap-1.5"
                      data-testid="button-play-translation"
                      onClick={() => {
                        if (playingTrans) {
                          playTransRef.current?.cancel();
                          setPlayingTrans(false);
                          return;
                        }
                        // Build a clean stream of speakable items, preferring
                        // tone-marked pronunciations and falling back to the
                        // romanization. Skip pure punctuation/whitespace.
                        const items = tokens
                          .filter(tok => tok.conlang && !/^\s+$/.test(tok.conlang)
                            && !/^[\p{P}\p{S}]+$/u.test(tok.conlang))
                          .map(tok => ttsForEntry(
                            tok.pronunciation || tok.conlang,
                            tok.symbolIds,
                            symbolMap,
                          ));
                        if (items.length === 0) return;
                        setPlayingTrans(true);
                        // Natural mode: glue tokens into one flowing utterance
                        // and (for non-Latin-script langs like ar-SA) route
                        // Latin romanization through an English voice so the
                        // engine reads the words instead of spelling letters.
                        const handle = speakSequence(items, ttsLang, { mode: "natural" });
                        playTransRef.current = handle;
                        handle.done.then(() => {
                          setPlayingTrans(false);
                          if (playTransRef.current === handle) playTransRef.current = null;
                        });
                      }}
                    >
                      {playingTrans
                        ? <><Square className="h-3.5 w-3.5" /> Stop</>
                        : <><Play className="h-3.5 w-3.5" /> Play translation</>}
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground mb-3">
                    {viewMode === "roman"
                      ? "Click any word to hear it · open a word to see its glyphs and details"
                      : "Click any glyph to see its sound and meaning · click a word to hear the whole word · the source word in your language appears below each glyph group"}
                  </p>
                  <div className={`p-4 rounded-2xl bg-card/60 border border-border/40 font-mono text-base ${
                    viewMode === "roman" ? "leading-normal"
                    : viewMode === "glyphs" ? "leading-none"
                    : "leading-loose"
                  }`}>
                    {tokens.map((tok, i) => {
                      if (!tok.conlang || /^\s+$/.test(tok.conlang)) return <span key={i}>{tok.original}</span>;
                      // Treat any token made entirely of punctuation/symbol characters as punctuation,
                      // including multi-char ones like "...", "?!", "—".
                      if (/^[\p{P}\p{S}]+$/u.test(tok.conlang)) return <span key={i}>{tok.conlang}</span>;

                      const tokSyms = (tok.symbolIds ?? [])
                        .map(id => symbolMap.get(id))
                        .filter((s): s is StudioSymbol => !!s);

                      // Interlinear gloss: prefer the original source word (preserves
                      // capitalization and inflection from the input page), fall back
                      // to the dictionary's stored English meaning.
                      const sourceGloss = (tok.original?.trim() || tok.english || "").replace(/^[.,!?;:'"()[\]{}\-—]+|[.,!?;:'"()[\]{}\-—]+$/g, "");

                      if (tok.known && tokSyms.length > 0) {
                        const openWordPopup = () => {
                          speak(ttsForEntry(tok.pronunciation || tok.conlang, tok.symbolIds, symbolMap), ttsLang);
                          setSelToken(tok);
                        };
                        const showGlyphs = viewMode !== "roman";
                        const showRoman  = viewMode !== "glyphs";
                        return (
                          <span key={i}
                            role="button"
                            tabIndex={0}
                            className={`inline-flex flex-col items-center align-bottom cursor-pointer rounded-lg hover:bg-violet-400/10 focus:outline-none focus:ring-2 focus:ring-violet-400/40 transition-all ${
                              viewMode === "roman" ? "mx-0.5 my-0 px-1 py-0"
                              : viewMode === "glyphs" ? "mx-0.5 my-0 px-1 py-0"
                              : "mx-0.5 my-0.5 px-1 py-1"
                            }`}
                            onClick={openWordPopup}
                            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openWordPopup(); } }}
                            title={`${tok.original} → ${tok.english}`}
                            aria-label={`${tok.conlang}, English: ${tok.english}`}
                            data-testid={`token-${i}`}
                          >
                            {showGlyphs && (
                              <span className="flex items-end gap-0.5 leading-none">
                                {tokSyms.map((s, gi) => (
                                  <InlineGlyph
                                    key={gi}
                                    symbol={s}
                                    size={28}
                                    onClick={() => setSym(s)}
                                    testId={`token-glyph-${i}-${gi}`}
                                  />
                                ))}
                              </span>
                            )}
                            {showRoman && (
                              <span className={`text-violet-400 text-[11px] underline underline-offset-2 decoration-dotted ${showGlyphs ? "mt-1" : ""}`}>{tok.conlang}</span>
                            )}
                            {/* Interlinear source-language gloss — always shown when
                                glyphs are visible so the reader can see, at a glance,
                                which word in the original page each glyph cluster
                                stands for. Hidden in pure-roman view to avoid
                                doubling up the textual line. */}
                            {showGlyphs && sourceGloss && (
                              <span
                                className="text-muted-foreground text-[10px] italic mt-0.5 max-w-[110px] text-center break-words leading-tight"
                                data-testid={`token-source-${i}`}
                              >
                                {sourceGloss}
                              </span>
                            )}
                          </span>
                        );
                      }

                      return (
                        <span key={i}
                          className={`inline cursor-pointer rounded px-0.5 transition-all ${tok.known ? "text-violet-400 hover:bg-violet-400/10 underline underline-offset-2 decoration-dotted" : "hover:bg-muted/50"}`}
                          onClick={() => { speak(ttsForEntry(tok.pronunciation || tok.conlang, tok.symbolIds, symbolMap), ttsLang); tok.known && setSelToken(tok); }}
                          title={tok.known ? `${tok.original} → ${tok.english}` : undefined}
                          data-testid={`token-${i}`}
                        >
                          {tok.conlang}
                        </span>
                      );
                    })}
                  </div>
                  {selToken && (() => {
                    const popupSyms = (selToken.symbolIds ?? [])
                      .map(id => symbolMap.get(id))
                      .filter((s): s is StudioSymbol => !!s);
                    return (
                      <div className="mt-4 p-4 rounded-xl bg-violet-500/10 border border-violet-500/20" data-testid="token-popup">
                        {popupSyms.length > 0 && (
                          <div className="flex items-center flex-wrap gap-1 mb-3 pb-3 border-b border-violet-400/20" data-testid="token-popup-glyphs">
                            {popupSyms.map((s, gi) => (
                              <InlineGlyph
                                key={gi}
                                symbol={s}
                                size={48}
                                onClick={() => setSym(s)}
                                testId={`popup-glyph-${gi}`}
                              />
                            ))}
                          </div>
                        )}
                        <div className="flex items-center justify-between">
                          <div>
                            <span className="font-mono font-bold text-violet-400 text-lg">{selToken.conlang}</span>
                            <span className="ml-3 text-muted-foreground text-sm">{selToken.pronunciation}</span>
                          </div>
                          <Button size="icon" variant="ghost" className="h-8 w-8"
                            onClick={() => speak(ttsForEntry(selToken.pronunciation, selToken.symbolIds, symbolMap), ttsLang)}
                            data-testid="button-popup-speak">
                            <Volume2 className="h-4 w-4" />
                          </Button>
                        </div>
                        <div className="text-sm mt-1" data-testid="text-popup-english"><span className="text-muted-foreground">English: </span>{selToken.english}</div>
                        {popupSyms.length > 0 && (
                          <p className="text-[11px] text-muted-foreground mt-2">Tap any glyph above for its sound and meaning.</p>
                        )}
                        <Button size="sm" variant="ghost" className="mt-2 text-xs" onClick={() => setSelToken(null)} data-testid="button-popup-dismiss">Dismiss</Button>
                      </div>
                    );
                  })()}
                </>
              ) : (
                <div className="flex flex-col items-center justify-center py-20 text-center gap-3 text-muted-foreground">
                  <Globe className="h-10 w-10 opacity-20" />
                  <p className="text-sm">Paste a URL or type text above to translate it.</p>
                </div>
              )}
            </div>
          </ScrollArea>
          </>)}
        </div>

        {/* DUB */}
        <div className={`absolute inset-0 flex flex-col ${tab === "dub" ? "" : "hidden"}`} data-testid="panel-dub">
          {disabledReasons.get("dub") ? (
            <DisabledTabMessage tabId="dub" reason={disabledReasons.get("dub")!} onGo={setTab} />
          ) : (
            <DubTab studio={studio} ttsLang={ttsLang} />
          )}
        </div>

        {/* QUEST */}
        <div className={`absolute inset-0 flex flex-col ${tab === "quest" ? "" : "hidden"}`} data-testid="panel-quest">
          <div className="px-4 py-2 border-b border-border/40 shrink-0 flex items-center justify-between gap-2">
            <div className="text-sm">
              <span className="font-semibold">Dopamine Quest</span>
              <span className="text-muted-foreground ml-2">An ADHD-friendly text RPG.</span>
            </div>
            <a href="/dopamine-quest" target="_blank" rel="noreferrer"
              className="text-xs px-2 py-1 rounded-md border border-border/60 hover:bg-card/60"
              data-testid="link-quest-open">
              Open in new tab
            </a>
          </div>
          <iframe
            src="/dopamine-quest"
            title="Dopamine Quest"
            className="flex-1 w-full border-0 bg-background"
            data-testid="iframe-dopamine-quest"
          />
        </div>

      </div>

        </div>{/* end of right-side (tabs + content) column */}
      </div>{/* end of body flex-row wrapping the sidebar + content */}

      {/* Symbol modal */}
      {selectedSymbol && (
        <SymbolModal symbol={selectedSymbol} ttsLang={ttsLang} onClose={() => setSym(null)} />
      )}
    </div>
  );
}

// ── Dub tab ────────────────────────────────────────────────────────────────
//
// Lets the user paste any YouTube URL and shows a live, line-by-line conlang
// dub of that video. The English transcript is fetched via
// /api/studio/conlang/youtube-transcript and each line is translated
// server-side (with auto-coining) so the dub uses *their* language. Uses the
// real YouTube IFrame Player API (not just postMessage hacks) so mute(),
// play and state events are reliable across browsers — the previous
// postMessage-only version silently dropped commands when YouTube didn't
// recognise the parent origin, which is why the dub never seemed to fire.

// Pulls the 11-character YouTube video ID out of any common URL shape:
// youtube.com/watch?v=…, youtu.be/…, youtube.com/shorts/…,
// youtube.com/embed/…, youtube.com/live/…, or even a bare video ID.
function extractYouTubeId(input: string): string | null {
  const s = (input || "").trim();
  if (!s) return null;
  // Bare 11-char video id (letters, digits, _ and -).
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  // Anything that has the id embedded in it — handle with one URL parse and
  // a small set of fallbacks rather than a giant brittle regex.
  try {
    const url = new URL(s.startsWith("http") ? s : `https://${s}`);
    const host = url.hostname.replace(/^www\./, "");
    if (host === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      if (id && /^[A-Za-z0-9_-]{11}$/.test(id)) return id;
    }
    if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
      const v = url.searchParams.get("v");
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const segs = url.pathname.split("/").filter(Boolean);
      // /shorts/<id>, /embed/<id>, /live/<id>, /v/<id>
      const idx = segs.findIndex(p => p === "shorts" || p === "embed" || p === "live" || p === "v");
      if (idx >= 0 && segs[idx + 1] && /^[A-Za-z0-9_-]{11}$/.test(segs[idx + 1])) return segs[idx + 1];
    }
  } catch {}
  // Last-ditch: pluck the first 11-char id-looking run after `v=`, `/`, or `=`.
  const m = s.match(/(?:v=|\/)([A-Za-z0-9_-]{11})(?:[?&#/]|$)/);
  return m ? m[1] : null;
}

interface TranscriptLine {
  text: string;
  offset: number;
  duration: number;
}

// Loads the YouTube IFrame Player API exactly once and resolves with the
// global `YT` namespace as soon as it's ready. Subsequent callers wait on
// the same promise so we never insert the script twice.
let ytApiPromise: Promise<any> | null = null;
function loadYouTubeIframeApi(): Promise<any> {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  const w = window as any;
  if (w.YT && w.YT.Player) return Promise.resolve(w.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    const prev = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      try { prev?.(); } catch {}
      resolve(w.YT);
    };
    if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
      const tag = document.createElement("script");
      tag.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(tag);
    }
  });
  return ytApiPromise;
}

// Header chip that toggles natural OpenAI TTS on/off and lets the user pick
// a voice. Hidden behind a localStorage flag so existing users keep the
// default robotic SpeechSynthesis until they opt in. Clicking the speaker
// flips on/off; clicking the chevron opens the small voice picker.
function NaturalVoiceToggle() {
  const [enabled, setEnabled] = useState<boolean>(() => isNaturalVoiceEnabled());
  const [voice, setVoice] = useState<string>(() => getNaturalVoiceName());
  const [open, setOpen] = useState(false);
  const toggle = () => {
    const next = !enabled;
    setEnabled(next);
    setNaturalVoiceEnabled(next);
  };
  const pick = (name: string) => {
    setVoice(name);
    setNaturalVoiceName(name);
    setOpen(false);
  };
  return (
    <div className="relative">
      <div className="flex items-stretch h-8 rounded-md border border-border/60 overflow-hidden">
        <button
          type="button"
          onClick={toggle}
          className={`px-2 flex items-center gap-1.5 text-xs ${enabled ? "bg-violet-500/15 text-violet-300" : "bg-transparent text-muted-foreground"} hover:bg-violet-500/20`}
          data-testid="button-natural-voice-toggle"
          title={enabled ? `Natural voice ON (${voice})` : "Natural voice OFF — click to enable Eva-grade TTS"}
        >
          {enabled ? <Volume2 className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5 opacity-60" />}
          <span className="hidden sm:inline">{enabled ? "Natural" : "Robot"}</span>
        </button>
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          className="px-1.5 border-l border-border/60 hover:bg-violet-500/10 text-muted-foreground"
          data-testid="button-natural-voice-picker"
          title="Choose voice"
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      </div>
      {open && (
        <div className="absolute right-0 top-9 z-50 w-44 rounded-md border border-border/60 bg-card shadow-lg p-1" data-testid="popup-natural-voice">
          {naturalVoiceOptions().map(name => (
            <button
              key={name}
              type="button"
              onClick={() => pick(name)}
              className={`w-full text-left px-2 py-1.5 text-xs rounded hover:bg-violet-500/10 flex items-center justify-between capitalize ${voice === name ? "text-violet-300" : "text-foreground"}`}
              data-testid={`option-voice-${name}`}
            >
              <span>{name}</span>
              {voice === name && <Volume2 className="h-3 w-3" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Owns the translator's URL and free-text inputs. These used to live on the
// page-level component, which meant every keystroke re-rendered the entire
// ~4800-line studio JSX (including all hidden tabs) and felt laggy. Moving
// them here keeps typing-driven re-renders scoped to this small subtree.
const TranslatorComposer = memo(function TranslatorComposer({
  onFetchUrl, onTranslateText, onPolishText, urlPending, textPending, polishPending,
}: {
  onFetchUrl: (url: string) => void;
  onTranslateText: (text: string) => void;
  onPolishText: (text: string) => void;
  urlPending: boolean;
  textPending: boolean;
  polishPending: boolean;
}) {
  const [urlInput, setUrlInput]   = useState("");
  const [textInput, setTextInput] = useState("");
  return (
    <>
      <div className="flex gap-2">
        <Input
          value={urlInput}
          onChange={e => setUrlInput(e.target.value)}
          placeholder="Paste a URL to translate its content…"
          onKeyDown={e => { if (e.key === "Enter" && urlInput.trim()) onFetchUrl(urlInput.trim()); }}
          data-testid="input-url"
          className="text-sm"
        />
        <Button
          onClick={() => onFetchUrl(urlInput.trim())}
          disabled={!urlInput.trim() || urlPending}
          className="gap-1.5 shrink-0"
          data-testid="button-translate-url"
        >
          {urlPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
          Fetch
        </Button>
      </div>
      <div className="flex gap-2">
        <textarea
          value={textInput}
          onChange={e => setTextInput(e.target.value)}
          placeholder="Or type any text here (slang & idioms welcome — try Polish with Eva)…"
          rows={2}
          className="flex-1 rounded-xl border border-border/60 bg-card/80 px-3 py-2 text-sm resize-none focus:outline-none focus:border-violet-400/50 placeholder:text-muted-foreground/40"
          data-testid="input-translate-text"
        />
        <div className="flex flex-col gap-1.5 shrink-0 self-end">
          <Button
            variant="outline"
            onClick={() => onTranslateText(textInput)}
            disabled={!textInput.trim() || textPending}
            className="gap-1.5"
            data-testid="button-translate-text"
          >
            {textPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Languages className="h-3.5 w-3.5" />}
            Translate
          </Button>
          <Button
            variant="default"
            onClick={() => onPolishText(textInput)}
            disabled={!textInput.trim() || polishPending}
            className="gap-1.5 bg-violet-500 hover:bg-violet-600 text-white"
            data-testid="button-polish-text"
            title="Ask Eva for a slang-aware, context-sensitive translation"
          >
            {polishPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Polish
          </Button>
        </div>
      </div>
    </>
  );
});

function DubVideoCard({
  videoId, title, studio, ttsLang,
}: {
  videoId: string;
  title: string;
  studio: ConlangStudioData;
  ttsLang: string;
}) {
  const { toast } = useToast();
  const [lines, setLines] = useState<TranscriptLine[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Dub mode is the whole point of this tab, so it starts on. When on, we
  // mute the YouTube player and speak each conlang line in its place.
  const [dubOn, setDubOn] = useState(true);
  const [activeIdx, setActiveIdx] = useState<number>(-1);
  const [playerReady, setPlayerReady] = useState(false);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<any>(null);
  const pollRef = useRef<number | null>(null);
  const lastSpokenRef = useRef<number>(-1);
  const isPlayingRef = useRef<boolean>(false);
  const dubOnRef = useRef<boolean>(true);
  useEffect(() => { dubOnRef.current = dubOn; }, [dubOn]);

  // Pre-translate every line so playback feels instant. We always return one
  // entry per caption (even when there are no symbols/dictionary yet) so the
  // user can still see the captions; the panel shows a clear empty-state hint
  // instead of dropping the rows. `coverage` records how many tokens actually
  // matched a dictionary entry, so we can avoid speaking English as if it were
  // the conlang and instead show an honest warning.
  //
  // We bulk-translate via the SERVER endpoint (not the client's
  // translatePhraseClient) because the server has auto-coining: any English
  // word the user hasn't put in the dictionary still comes back as a real
  // conlang word made from their own symbols. That's the difference between
  // "the dub speaks English" and "the dub speaks the conlang" — without
  // auto-coining, an empty dictionary means the user just hears English.
  const [translated, setTranslated] = useState<{ english: string; conlang: string; pron: string; coverage: number }[]>([]);
  useEffect(() => {
    let cancelled = false;
    if (!lines.length) { setTranslated([]); return; }
    (async () => {
      try {
        const r = await fetch("/api/studio/conlang/translate-lines", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lines: lines.map(l => l.text) }),
        });
        const data = await r.json().catch(() => ({}));
        if (cancelled) return;
        if (Array.isArray(data?.results) && data.results.length === lines.length) {
          setTranslated(data.results);
          return;
        }
        // Fallback to client-side translator if the bulk call fails.
        setTranslated(lines.map(l => {
          const toks = translatePhraseClient(l.text, studio.dictionary || []);
          const conlang = toks.map(t => t.isWord ? t.conlang : t.english).join("").replace(/\s+/g, " ").trim();
          const pron = toks.filter(t => t.isWord && t.pronunciation).map(t => t.pronunciation).join(" ");
          const wordTokens = toks.filter(t => t.isWord);
          const known = wordTokens.filter(t => t.known).length;
          return { english: l.text, conlang, pron, coverage: wordTokens.length === 0 ? 1 : known / wordTokens.length };
        }));
      } catch {
        if (!cancelled) setTranslated(lines.map(l => ({ english: l.text, conlang: l.text, pron: "", coverage: 0 })));
      }
    })();
    return () => { cancelled = true; };
  }, [lines, studio.dictionary?.length, studio.symbols?.length]);
  const hasSymbols = (studio.symbols?.length ?? 0) > 0;
  const hasDict = (studio.dictionary?.length ?? 0) > 0;
  // We only want to silence the original audio when there's actually a
  // conlang dub to put in its place. If captions are missing, the alphabet
  // hasn't been generated, or every line falls back to English (coverage = 0
  // means no dictionary words matched), muting just leaves the user with a
  // silent (or English-via-TTS) video. We require at least one row with
  // coverage > 0 AND a non-empty pronunciation/romanization so we know we
  // really have conlang to speak. Consulted by the dub-toggle effect below.
  const hasDubbableContent = lines.length > 0 && hasSymbols
    && translated.some(r => r.coverage > 0 && (r.pron || r.conlang || "").trim().length > 0);

  const fetchTranscript = async () => {
    setLoading(true); setErr(null); setLines([]);
    try {
      const r = await fetch(`/api/studio/conlang/youtube-transcript?videoId=${encodeURIComponent(videoId)}`);
      const data = await r.json();
      if (!r.ok) throw new Error(data?.error || "transcript fetch failed");
      setLines(data.lines || []);
      // When there are no captions at all (and even auto-captions are off),
      // dubbing makes no sense — flip dub mode off so the user hears the
      // original video audio instead of staring at a silent player. We
      // surface a soft, informative toast (not destructive) so the
      // experience degrades gracefully instead of looking broken.
      if (!data.lines?.length) {
        setDubOn(false);
        setErr(data?.error || "This video has no captions available — playing original audio instead.");
        toast({
          title: "No captions on this video",
          description: "Dub turned off so you can hear the original audio. Try a different YouTube link, or pick one with captions enabled.",
        });
      }
    } catch (e: any) {
      setErr(e?.message || "Failed to load transcript");
      // Network/server errors keep dub on (the user can still retry), but
      // never silently — surface a clear message.
      toast({ title: "Could not load captions", description: e?.message || "YouTube returned no transcript.", variant: "destructive" });
    } finally { setLoading(false); }
  };

  // Auto-load captions the first time the card mounts so the user doesn't
  // have to hunt for the button before the dub will work.
  useEffect(() => {
    fetchTranscript();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Build a real YT.Player. Replaces the postMessage hack — the previous
  // version was unreliable because YouTube silently ignores commands when it
  // can't authenticate the parent. The SDK handles all of that for us.
  useEffect(() => {
    let cancelled = false;
    let player: any = null;
    loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !mountRef.current) return;
      player = new YT.Player(mountRef.current, {
        videoId,
        playerVars: { modestbranding: 1, rel: 0, enablejsapi: 1, playsinline: 1 },
        events: {
          onReady: (e: any) => {
            playerRef.current = e.target;
            // Don't decide whether to mute here — the dub-toggle effect
            // below runs as soon as `playerReady` flips true and will mute
            // only if there's actually conlang content to dub. Muting here
            // unconditionally was the bug where toggling "Dub in conlang"
            // on a video with no captions left the user in silence.
            setPlayerReady(true);
          },
          onStateChange: (e: any) => {
            const playing = e.data === 1; // YT.PlayerState.PLAYING
            isPlayingRef.current = playing;
            if (!playing) {
              try { window.speechSynthesis.cancel(); } catch {}
              lastSpokenRef.current = -1;
            }
          },
        },
      });
    }).catch(() => {});
    return () => {
      cancelled = true;
      try { player?.destroy?.(); } catch {}
      playerRef.current = null;
      setPlayerReady(false);
    };
  }, [videoId]);

  // Once the player is alive AND we have a transcript, poll currentTime so
  // we can pick the active caption line.
  useEffect(() => {
    if (!playerReady || !lines.length) return;
    pollRef.current = window.setInterval(() => {
      const p = playerRef.current;
      if (!p?.getCurrentTime) return;
      let t: number;
      try { t = p.getCurrentTime() ?? 0; } catch { return; }
      let idx = -1;
      for (let i = 0; i < lines.length; i++) {
        if (t >= lines[i].offset && t < lines[i].offset + Math.max(0.4, lines[i].duration)) { idx = i; break; }
      }
      if (idx === -1) {
        for (let i = lines.length - 1; i >= 0; i--) if (lines[i].offset <= t) { idx = i; break; }
      }
      setActiveIdx(idx);
    }, 250) as unknown as number;
    return () => { if (pollRef.current) { window.clearInterval(pollRef.current); pollRef.current = null; } };
  }, [playerReady, lines]);

  // Toggle the YouTube audio whenever the user flips dub mode — but only
  // mute when there's actually conlang content to substitute. If there are
  // no captions, no alphabet yet, or every translated row is empty, leave
  // the original audio playing so the user isn't stuck with silence.
  useEffect(() => {
    const p = playerRef.current;
    if (!p?.mute) return;
    try {
      if (dubOn && hasDubbableContent) p.mute();
      else { p.unMute(); window.speechSynthesis.cancel(); }
    } catch {}
  }, [dubOn, playerReady, hasDubbableContent]);

  // Stop any in-flight conlang speech if the card unmounts (tab change, etc.).
  useEffect(() => {
    return () => { try { window.speechSynthesis.cancel(); } catch {} };
  }, []);

  // Speak the active conlang line whenever it changes (if dub mode is on).
  // We use NATURAL mode (not the syllable-by-syllable spell mode) so the dub
  // sounds like flowing speech, and prefer the pronunciation string because
  // it's already broken into IPA-style syllables that the speech engine
  // pronounces consistently across voices. If pronunciation is empty for
  // any reason we fall back to the conlang text itself (the natural-mode
  // resolver transliterates non-Latin scripts so the right voice can read
  // it). We never speak the English text — that was the bug where users
  // heard English instead of their conlang.
  useEffect(() => {
    if (!dubOn || activeIdx < 0 || activeIdx === lastSpokenRef.current) return;
    if (!isPlayingRef.current) return;
    const row = translated[activeIdx];
    if (!row) return;
    const text = row.pron || row.conlang;
    if (!text) return;
    lastSpokenRef.current = activeIdx;
    speak(text, ttsLang, { mode: "natural" });
  }, [activeIdx, dubOn, translated, ttsLang]);

  return (
    <div className="rounded-2xl border border-border/40 bg-card/40 overflow-hidden flex flex-col" data-testid={`dub-card-${videoId}`}>
      <div className="px-3 py-2 border-b border-border/40 flex items-center justify-between gap-2">
        <div className="text-sm font-semibold">{title}</div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer select-none" title="Mute the original audio and voice the conlang in its place">
            <input type="checkbox" checked={dubOn} onChange={e => setDubOn(e.target.checked)}
              data-testid={`toggle-autospeak-${videoId}`} />
            Dub in conlang
          </label>
          <Button size="sm" variant="outline" onClick={fetchTranscript} disabled={loading}
            className="gap-1.5 h-7 text-xs" data-testid={`button-load-transcript-${videoId}`}>
            {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
            {lines.length ? "Refresh" : "Load captions"}
          </Button>
        </div>
      </div>

      <div className="aspect-video bg-black relative">
        {/* The YouTube IFrame API replaces this div with its own iframe. */}
        <div ref={mountRef} className="w-full h-full" data-testid={`yt-mount-${videoId}`} />
        {!playerReady && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground/60">
            <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading player…
          </div>
        )}
      </div>

      <div className="px-3 py-2 border-t border-border/40 min-h-[120px] max-h-[260px] overflow-auto" data-testid={`dub-lines-${videoId}`}>
        {err && <p className="text-xs text-amber-300">{err}</p>}
        {!err && !lines.length && !loading && (
          <p className="text-xs text-muted-foreground">Hit "Load captions" to fetch the English transcript and dub it into your conlang.</p>
        )}
        {!err && lines.length > 0 && !hasSymbols && (
          <p className="text-xs text-amber-300" data-testid={`dub-needs-alphabet-${videoId}`}>
            Captions loaded. Generate the alphabet on the Setup tab to dub them into your conlang.
          </p>
        )}
        {!err && lines.length > 0 && hasSymbols && !hasDict && (
          <p className="text-xs text-violet-300" data-testid={`dub-needs-dict-${videoId}`}>
            Captions loaded. Generate a dictionary so words can be translated, otherwise lines fall back to English.
          </p>
        )}
        {!err && translated.length > 0 && (
          <ol className="space-y-1.5">
            {translated.map((row, i) => (
              <li key={i}
                className={`rounded-md px-2 py-1.5 text-xs transition-colors ${i === activeIdx ? "bg-violet-500/15 border border-violet-400/40" : "border border-transparent"}`}
                data-testid={`dub-line-${videoId}-${i}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-violet-200 font-mono break-words">
                      {row.coverage > 0 && hasSymbols
                        ? row.conlang
                        : <span className="text-muted-foreground italic">{row.english}</span>}
                    </div>
                    {row.pron && <div className="text-[10px] text-muted-foreground mt-0.5">{row.pron}</div>}
                    {row.coverage > 0 && hasSymbols && (
                      <div className="text-[10px] text-muted-foreground/70 mt-0.5">{row.english}</div>
                    )}
                    {row.coverage < 1 && row.coverage > 0 && hasSymbols && (
                      <div className="text-[9px] text-amber-300/70 mt-0.5">
                        {Math.round(row.coverage * 100)}% in dictionary
                      </div>
                    )}
                  </div>
                  <Button size="icon" variant="ghost" className="h-6 w-6 shrink-0"
                    onClick={() => speak(row.pron || row.conlang || row.english, ttsLang)}
                    data-testid={`button-speak-line-${videoId}-${i}`}>
                    <Volume2 className="h-3 w-3" />
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

function DubTab({
  studio, ttsLang,
}: {
  studio: ConlangStudioData;
  ttsLang: string;
}) {
  const { toast } = useToast();
  // Two pieces of state: what the user is typing, and what we've actually
  // committed to play. We keep them separate so the iframe doesn't re-mount
  // on every keystroke — only when the user hits "Load video".
  const [urlInput, setUrlInput] = useState("");
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);

  const submit = () => {
    const id = extractYouTubeId(urlInput);
    if (!id) {
      toast({
        title: "That doesn't look like a YouTube link",
        description: "Paste a URL like https://www.youtube.com/watch?v=… or https://youtu.be/…",
        variant: "destructive",
      });
      return;
    }
    setActiveVideoId(id);
  };

  return (
    <ScrollArea className="flex-1">
      <div className="p-4 space-y-4 max-w-5xl mx-auto">
        <div className="space-y-1">
          <h2 className="font-semibold text-sm">Dub a video into {studio.languageName || "your conlang"}</h2>
          <p className="text-xs text-muted-foreground">
            Paste any YouTube URL and we'll fetch its English captions, translate each line into your conlang,
            and speak it aloud over the muted video as it plays.
          </p>
          {(studio.symbols?.length ?? 0) === 0 && (
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/5 p-3 text-xs text-amber-300">
              Generate the alphabet first — the dub needs your script's glyphs before it can render anything.
            </div>
          )}
        </div>

        <div className="flex gap-2 items-center">
          <Input
            value={urlInput}
            onChange={e => setUrlInput(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") submit(); }}
            placeholder="Paste a YouTube URL (e.g. https://www.youtube.com/watch?v=…)"
            className="flex-1"
            data-testid="input-dub-youtube-url"
          />
          <Button onClick={submit} disabled={!urlInput.trim()} data-testid="button-dub-load-video">
            Load video
          </Button>
        </div>

        {activeVideoId ? (
          <DubVideoCard
            // Keying by videoId tears down and rebuilds the YT player whenever
            // the user pastes a different URL — the only way to swap which
            // video the iframe is showing.
            key={activeVideoId}
            videoId={activeVideoId}
            title="Your video"
            studio={studio}
            ttsLang={ttsLang}
          />
        ) : (
          <div className="rounded-2xl border border-dashed border-border/40 bg-card/30 p-8 text-center text-xs text-muted-foreground" data-testid="text-dub-empty-state">
            Paste a YouTube link above to start dubbing it into your conlang.
          </div>
        )}
      </div>
    </ScrollArea>
  );
}

// ── Phrases tab helpers ────────────────────────────────────────────────────
// The shared translator helpers (PhraseToken, normalizeEnglishToken,
// translatePhraseClient) live in client/src/lib/conlang-translate.ts and
// are imported at the top of this file alongside every other module
// import. The Notebook page imports the same helpers so both Phrases
// tabs stay in lock-step.
//
// The shim function below is dead code retained only so the file's line
// numbers don't shift; it is never called and will be tree-shaken out
// of the production bundle.
function _legacyTranslatePhraseClientShimUnused(
  phrase: string,
  dictionary: { english: string; word: string; pronunciation: string; symbolIds: string[] }[],
): PhraseToken[] {
  // Index entries by their full normalized english (multi-word entries get
  // a key with words joined by single spaces). We do NOT alias each
  // individual word of a multi-word entry to the same entry, because that
  // would produce wrong per-word mappings (the same conlang word repeated
  // for different English words). Single-word entries get their own key.
  const byNormalizedEnglish = new Map<string, typeof dictionary[number]>();
  let maxNgram = 1;
  for (const entry of dictionary) {
    const words = entry.english
      .split(/\s+/)
      .map(normalizeEnglishToken)
      .filter(Boolean);
    if (!words.length) continue;
    const key = words.join(" ");
    if (!byNormalizedEnglish.has(key)) byNormalizedEnglish.set(key, entry);
    if (words.length > maxNgram) maxNgram = Math.min(words.length, 5); // cap n-gram window for sanity
  }

  // Split the phrase, keeping whitespace and standalone punctuation as
  // separate non-word tokens, but NOT splitting on apostrophes inside a word
  // so contractions like "don't", "It's", "I'll" stay intact.
  const rawParts = phrase.split(/(\s+|[.,!?;:"()[\]{}\-—])/);

  // Build a parallel structure: word tokens carry their normalized form; non-word
  // tokens just pass through. Then we do a longest-match sweep over consecutive
  // word tokens.
  type Pre = { kind: "word"; raw: string; norm: string }
           | { kind: "ws"; raw: string }
           | { kind: "punct"; raw: string };

  const pre: Pre[] = [];
  for (const t of rawParts) {
    if (!t) continue;
    if (/^\s+$/.test(t)) { pre.push({ kind: "ws", raw: t }); continue; }
    if (/^[.,!?;:"()[\]{}\-—]$/.test(t)) { pre.push({ kind: "punct", raw: t }); continue; }
    const norm = normalizeEnglishToken(t);
    if (!norm) { pre.push({ kind: "punct", raw: t }); continue; }
    pre.push({ kind: "word", raw: t, norm });
  }

  const out: PhraseToken[] = [];
  let i = 0;
  while (i < pre.length) {
    const p = pre[i];
    if (p.kind !== "word") {
      out.push({ english: p.raw, isWord: false, conlang: p.raw, pronunciation: "", symbolIds: [], known: false });
      i++;
      continue;
    }

    // Try the longest n-gram first. Window is built from consecutive word
    // tokens, allowing intervening whitespace inside the source phrase but
    // joining their normalized forms with a single space for the lookup key.
    let matched = false;
    for (let n = Math.min(maxNgram, /* cap walk */ 5); n >= 1 && !matched; n--) {
      // Collect the next `n` consecutive word tokens (skipping whitespace).
      const wordIdxs: number[] = [];
      let j = i;
      while (j < pre.length && wordIdxs.length < n) {
        if (pre[j].kind === "word") wordIdxs.push(j);
        else if (pre[j].kind === "punct") break; // don't span punctuation in a multi-word lookup
        j++;
      }
      if (wordIdxs.length < n) continue;
      const key = wordIdxs.map(k => (pre[k] as { norm: string }).norm).join(" ");
      const match = byNormalizedEnglish.get(key);
      if (!match) continue;

      // Render the run as a single phrase-token: original = joined raw, glyphs/
      // pronunciation come from the matched entry. Whitespace between matched
      // words is collapsed inside the rendered token.
      const raws = wordIdxs.map(k => (pre[k] as { raw: string }).raw).join(" ");
      out.push({
        english: raws,
        isWord: true,
        conlang: match.word,
        pronunciation: match.pronunciation,
        symbolIds: match.symbolIds || [],
        known: true,
      });
      // Advance past the last consumed token (preserve any whitespace AFTER it
      // for the next iteration).
      i = wordIdxs[wordIdxs.length - 1] + 1;
      matched = true;
    }

    if (!matched) {
      // Single unknown word — italic English fallback so the sentence stays
      // readable even if the dictionary doesn't cover it yet.
      out.push({
        english: p.raw,
        isWord: true,
        conlang: p.raw,
        pronunciation: "",
        symbolIds: [],
        known: false,
      });
      i++;
    }
  }
  return out;
}

// ── Sounds & Syllables panel ──────────────────────────────────────────────
//
// A "phonics" view of the language: shows the explainer ("each glyph is
// one syllable"), the unique consonant + vowel sounds extracted from the
// alphabet, and a card per syllable that breaks it into onset / nucleus /
// coda pieces with a play button on each piece + the whole.

function SoundsPanel({
  studio,
  ttsLang,
  onGoAlphabet,
}: {
  studio: ConlangStudioData;
  ttsLang: string;
  onGoAlphabet: () => void;
}) {
  const symbols = studio.symbols ?? [];

  // Build deduped onset / nucleus / coda piece lists across the whole
  // alphabet so we can show a "consonants in this language" panel and a
  // "vowels in this language" panel up top.
  const { consonantPieces, vowelPieces, syllableBreakdowns } = useMemo(() => {
    const consSet = new Map<string, { piece: string; examples: string[] }>();
    const vowSet = new Map<string, { piece: string; examples: string[] }>();
    const breakdowns: Array<{ symbol: StudioSymbol; onset: string; nucleus: string; coda: string }> = [];
    for (const s of symbols) {
      const parts = splitSyllable(s.romanization || "");
      breakdowns.push({ symbol: s, ...parts });
      const addCons = (p: string) => {
        if (!p) return;
        const k = p.toLowerCase();
        const existing = consSet.get(k);
        if (existing) {
          if (existing.examples.length < 4 && !existing.examples.includes(s.romanization)) {
            existing.examples.push(s.romanization);
          }
        } else {
          consSet.set(k, { piece: k, examples: [s.romanization] });
        }
      };
      const addVow = (p: string) => {
        if (!p) return;
        const k = p.toLowerCase();
        const existing = vowSet.get(k);
        if (existing) {
          if (existing.examples.length < 4 && !existing.examples.includes(s.romanization)) {
            existing.examples.push(s.romanization);
          }
        } else {
          vowSet.set(k, { piece: k, examples: [s.romanization] });
        }
      };
      addCons(parts.onset);
      addVow(parts.nucleus);
      addCons(parts.coda);
    }
    return {
      consonantPieces: Array.from(consSet.values()).sort((a, b) => a.piece.localeCompare(b.piece)),
      vowelPieces: Array.from(vowSet.values()).sort((a, b) => a.piece.localeCompare(b.piece)),
      syllableBreakdowns: breakdowns,
    };
  }, [symbols]);

  // Pull a few short multi-syllable dictionary words to show how syllables
  // chain together into whole words. We grab the first dozen entries whose
  // conlang form contains at least two of the language's syllables (matched
  // by symbol romanization).
  const wordChains = useMemo(() => {
    const dict = studio.dictionary ?? [];
    if (!dict.length || !symbols.length) return [];
    const sortedRoms = symbols
      .map(s => (s.romanization || "").toLowerCase())
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    const chains: Array<{ id: string; word: string; meaning: string; pieces: string[] }> = [];
    for (const entry of dict) {
      // DictionaryEntry stores the conlang form on `.word` (the field is
      // confusingly-named: `english` is the gloss and `word` is the
      // conlang spelling). See the `DictionaryEntry` type at the top of
      // this file.
      const wordLower = (entry.word || "").toLowerCase();
      if (!wordLower) continue;
      const pieces: string[] = [];
      let i = 0;
      let safe = 0;
      while (i < wordLower.length && safe++ < 32) {
        const match = sortedRoms.find(r => wordLower.startsWith(r, i));
        if (!match) { pieces.length = 0; break; }
        pieces.push(match);
        i += match.length;
      }
      if (pieces.length >= 2) {
        chains.push({ id: entry.id, word: entry.word, meaning: entry.english, pieces });
        if (chains.length >= 12) break;
      }
    }
    return chains;
  }, [studio.dictionary, symbols]);

  if (symbols.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="text-center max-w-sm space-y-3">
          <AudioLines className="w-10 h-10 mx-auto text-muted-foreground" />
          <h3 className="font-semibold">No alphabet yet</h3>
          <p className="text-sm text-muted-foreground">
            Generate your alphabet first and the Sounds tab will break each glyph into the consonants and vowels you can hear on their own.
          </p>
          <Button size="sm" onClick={onGoAlphabet} data-testid="button-sounds-go-alphabet">
            Go to Alphabet
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="flex items-center justify-between px-4 py-3 border-b border-border/40 shrink-0">
        <div>
          <h2 className="font-semibold text-sm">
            Sounds of {studio.languageName || "your language"}
            <span className="text-muted-foreground"> · {consonantPieces.length} consonants · {vowelPieces.length} vowels</span>
          </h2>
          <p className="text-xs text-muted-foreground">
            Each glyph in the alphabet is a whole syllable. Tap any piece to hear it on its own, then tap the whole to hear them blend.
          </p>
        </div>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-4 space-y-6 max-w-3xl mx-auto">
          {/* Quick worked examples so the user immediately sees what the
              tab is for, mirroring the user's own request ("p-ri", "k-he-l"). */}
          <div className="rounded-lg border border-border/60 bg-muted/30 p-4 space-y-2" data-testid="block-sounds-explainer">
            <div className="text-sm font-medium">How sounds combine</div>
            <p className="text-xs text-muted-foreground">
              A syllable is one beat of sound. Most syllables have a consonant at the start, a vowel in the middle, and sometimes a consonant at the end.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <ExampleChain
                label="pri"
                pieces={["p", "ri"]}
                ttsLang={ttsLang}
                testId="example-pri"
              />
              <ExampleChain
                label="khel"
                pieces={["k", "he", "l"]}
                ttsLang={ttsLang}
                testId="example-khel"
              />
            </div>
          </div>

          {/* Consonants in this language */}
          <section className="space-y-2" data-testid="section-consonants">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Consonant sounds</h3>
              <span className="text-xs text-muted-foreground">{consonantPieces.length} sounds</span>
            </div>
            {consonantPieces.length === 0 ? (
              <p className="text-xs text-muted-foreground">No consonants found in your alphabet.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                {consonantPieces.map(c => (
                  <PieceTile
                    key={`c-${c.piece}`}
                    piece={c.piece}
                    examples={c.examples}
                    ttsLang={ttsLang}
                    accent="cons"
                    testId={`tile-consonant-${c.piece}`}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Vowels in this language */}
          <section className="space-y-2" data-testid="section-vowels">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Vowel sounds</h3>
              <span className="text-xs text-muted-foreground">{vowelPieces.length} sounds</span>
            </div>
            {vowelPieces.length === 0 ? (
              <p className="text-xs text-muted-foreground">No vowels found in your alphabet.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                {vowelPieces.map(v => (
                  <PieceTile
                    key={`v-${v.piece}`}
                    piece={v.piece}
                    examples={v.examples}
                    ttsLang={ttsLang}
                    accent="vow"
                    testId={`tile-vowel-${v.piece}`}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Per-syllable breakdown of every alphabet symbol */}
          <section className="space-y-2" data-testid="section-syllables">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Syllable breakdowns</h3>
              <span className="text-xs text-muted-foreground">{syllableBreakdowns.length} syllables</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Every glyph in the alphabet is one syllable. Tap each piece to hear it, then tap the whole to hear them blend together.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {syllableBreakdowns.map(b => (
                <SyllableCard
                  key={`syl-${b.symbol.id}`}
                  symbol={b.symbol}
                  onset={b.onset}
                  nucleus={b.nucleus}
                  coda={b.coda}
                  ttsLang={ttsLang}
                />
              ))}
            </div>
          </section>

          {/* Optional: dictionary word chains so the user can see how
              multiple syllables stack into whole words. */}
          {wordChains.length > 0 && (
            <section className="space-y-2" data-testid="section-word-chains">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Words built from syllables</h3>
                <span className="text-xs text-muted-foreground">{wordChains.length} examples</span>
              </div>
              <p className="text-xs text-muted-foreground">
                When you put syllables together you get a whole word. Tap each piece, then tap the whole word.
              </p>
              <div className="space-y-2">
                {wordChains.map(w => (
                  <WordChainRow
                    key={`chain-${w.id}`}
                    word={w.word}
                    meaning={w.meaning}
                    pieces={w.pieces}
                    ttsLang={ttsLang}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      </ScrollArea>
    </>
  );
}

function PieceTile({
  piece, examples, ttsLang, accent, testId,
}: {
  piece: string;
  examples: string[];
  ttsLang: string;
  accent: "cons" | "vow";
  testId?: string;
}) {
  const accentClass =
    accent === "vow"
      ? "border-amber-400/40 bg-amber-500/5 hover:bg-amber-500/10"
      : "border-sky-400/40 bg-sky-500/5 hover:bg-sky-500/10";
  return (
    <button
      type="button"
      onClick={() => speakSyllablePiece(piece, ttsLang)}
      className={`group flex items-center gap-2 rounded-md border ${accentClass} px-2 py-1.5 text-left transition-colors`}
      data-testid={testId}
    >
      <Volume2 className="w-3.5 h-3.5 text-muted-foreground group-hover:text-foreground shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-mono font-semibold leading-tight">{piece}</div>
        {examples.length > 0 && (
          <div className="text-[10px] text-muted-foreground truncate">
            in {examples.slice(0, 3).join(", ")}
          </div>
        )}
      </div>
    </button>
  );
}

function SyllableCard({
  symbol, onset, nucleus, coda, ttsLang,
}: {
  symbol: StudioSymbol;
  onset: string;
  nucleus: string;
  coda: string;
  ttsLang: string;
}) {
  const pieces: Array<{ kind: "onset" | "nucleus" | "coda"; value: string }> = [];
  if (onset)   pieces.push({ kind: "onset",   value: onset });
  if (nucleus) pieces.push({ kind: "nucleus", value: nucleus });
  if (coda)    pieces.push({ kind: "coda",    value: coda });

  return (
    <div
      className="rounded-md border border-border/60 bg-card p-2.5 space-y-1.5"
      data-testid={`syllable-card-${symbol.id}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <div className="text-sm font-mono font-semibold">{symbol.romanization}</div>
        <div className="text-[10px] text-muted-foreground font-mono">{symbol.phoneme}</div>
      </div>
      {symbol.meaning && (
        <div className="text-[11px] text-muted-foreground italic">{symbol.meaning}</div>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {pieces.flatMap((p, i) => {
          const nodes = [];
          if (i > 0) nodes.push(
            <span key={`${symbol.id}-${p.kind}-${i}-sep`} className="text-muted-foreground text-xs">+</span>
          );
          nodes.push(
            <button
              key={`${symbol.id}-${p.kind}-${i}-btn`}
              type="button"
              onClick={() => speakSyllablePiece(p.value, ttsLang)}
              className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-mono transition-colors ${
                p.kind === "nucleus"
                  ? "border-amber-400/40 bg-amber-500/5 hover:bg-amber-500/10"
                  : "border-sky-400/40 bg-sky-500/5 hover:bg-sky-500/10"
              }`}
              data-testid={`syllable-piece-${symbol.id}-${p.kind}`}
            >
              <Volume2 className="w-3 h-3" />
              {p.value}
            </button>
          );
          return nodes;
        })}
        <span className="text-muted-foreground text-xs ml-auto">=</span>
        <button
          type="button"
          onClick={() => speak(symbol.ttsText || symbol.romanization, ttsLang)}
          className="flex items-center gap-1 rounded border border-violet-400/50 bg-violet-500/10 hover:bg-violet-500/20 px-2 py-0.5 text-xs font-mono"
          data-testid={`syllable-whole-${symbol.id}`}
        >
          <Play className="w-3 h-3" />
          {symbol.romanization}
        </button>
      </div>
    </div>
  );
}

function ExampleChain({
  label, pieces, ttsLang, testId,
}: {
  label: string;
  pieces: string[];
  ttsLang: string;
  testId?: string;
}) {
  return (
    <div className="flex items-center gap-1.5 rounded border border-border/60 bg-background px-2 py-1" data-testid={testId}>
      <span className="text-[10px] uppercase tracking-wide text-muted-foreground mr-1">try</span>
      {pieces.flatMap((p, i) => {
        const nodes = [];
        if (i > 0) nodes.push(
          <span key={`${label}-${i}-sep`} className="text-muted-foreground text-xs">+</span>
        );
        nodes.push(
          <button
            key={`${label}-${i}-btn`}
            type="button"
            onClick={() => speakSyllablePiece(p, ttsLang)}
            className="flex items-center gap-1 rounded border border-sky-400/40 bg-sky-500/5 hover:bg-sky-500/10 px-1.5 py-0.5 text-xs font-mono"
            data-testid={`${testId}-piece-${i}`}
          >
            <Volume2 className="w-3 h-3" />
            {p}
          </button>
        );
        return nodes;
      })}
      <span className="text-muted-foreground text-xs">=</span>
      <button
        type="button"
        onClick={() => speak(label, ttsLang)}
        className="flex items-center gap-1 rounded border border-violet-400/50 bg-violet-500/10 hover:bg-violet-500/20 px-2 py-0.5 text-xs font-mono"
        data-testid={`${testId}-whole`}
      >
        <Play className="w-3 h-3" />
        {label}
      </button>
    </div>
  );
}

function WordChainRow({
  word, meaning, pieces, ttsLang,
}: {
  word: string;
  meaning: string;
  pieces: string[];
  ttsLang: string;
}) {
  return (
    <div className="rounded-md border border-border/60 bg-card p-2 flex flex-wrap items-center gap-1.5" data-testid={`word-chain-${word}`}>
      <div className="min-w-0 mr-1">
        <div className="text-sm font-mono font-semibold leading-tight">{word}</div>
        <div className="text-[10px] text-muted-foreground italic truncate">{meaning}</div>
      </div>
      {pieces.flatMap((p, i) => {
        const nodes = [];
        if (i > 0) nodes.push(
          <span key={`${word}-${i}-sep`} className="text-muted-foreground text-xs">+</span>
        );
        nodes.push(
          <button
            key={`${word}-${i}-btn`}
            type="button"
            onClick={() => speak(p, ttsLang)}
            className="flex items-center gap-1 rounded border border-sky-400/40 bg-sky-500/5 hover:bg-sky-500/10 px-1.5 py-0.5 text-xs font-mono"
            data-testid={`word-chain-${word}-piece-${i}`}
          >
            <Volume2 className="w-3 h-3" />
            {p}
          </button>
        );
        return nodes;
      })}
      <span className="text-muted-foreground text-xs ml-auto">=</span>
      <button
        type="button"
        onClick={() => speak(word, ttsLang)}
        className="flex items-center gap-1 rounded border border-violet-400/50 bg-violet-500/10 hover:bg-violet-500/20 px-2 py-0.5 text-xs font-mono"
        data-testid={`word-chain-${word}-whole`}
      >
        <Play className="w-3 h-3" />
        {word}
      </button>
    </div>
  );
}

function PhraseCategoryBlock({
  category,
  studio,
  symbolMap,
  ttsLang,
  onGlyphClick,
  viewMode,
}: {
  category: { id: string; label: string; phrases: string[] };
  studio: ConlangStudio;
  symbolMap: Map<string, StudioSymbol>;
  ttsLang: string;
  onGlyphClick: (s: StudioSymbol) => void;
  viewMode: ViewMode;
}) {
  return (
    <div data-testid={`phrase-category-${category.id}`}>
      <div className="flex items-center gap-2 mb-2">
        <h3 className="text-sm font-semibold text-violet-300/90 tracking-wide uppercase text-[11px]">
          {category.label}
        </h3>
        <div className="flex-1 h-px bg-gradient-to-r from-violet-500/30 to-transparent" />
        <span className="text-[10px] text-muted-foreground">{category.phrases.length}</span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {category.phrases.map((p, i) => (
          <PhraseCard
            key={i}
            english={p}
            dictionary={studio.dictionary || []}
            symbolMap={symbolMap}
            ttsLang={ttsLang}
            onGlyphClick={onGlyphClick}
            testId={`phrase-${category.id}-${i}`}
            viewMode={viewMode}
          />
        ))}
      </div>
    </div>
  );
}

function PhraseCard({
  english,
  dictionary,
  symbolMap,
  ttsLang,
  onGlyphClick,
  testId,
  viewMode,
}: {
  english: string;
  dictionary: any[];
  symbolMap: Map<string, StudioSymbol>;
  ttsLang: string;
  onGlyphClick: (s: StudioSymbol) => void;
  testId: string;
  viewMode: ViewMode;
}) {
  // The view toggle decides whether to render the glyph row above each
  // word, the romanization underneath, or both. Glyphs-only hides the
  // romanized conlang spelling so the user practices reading the script.
  const showGlyphs = viewMode !== "roman";
  const showRoman = viewMode !== "glyphs";
  const tokens = translatePhraseClient(english, dictionary);
  const wordTokens = tokens.filter((t) => t.isWord);
  const knownCount = wordTokens.filter((t) => t.known).length;
  const totalCount = wordTokens.length;
  const coverage = totalCount === 0 ? 0 : Math.round((knownCount / totalCount) * 100);

  // Build a single TTS string from the in-dictionary word pronunciations,
  // with tiny pauses between words so syllable-by-syllable speech still
  // groups correctly.
  function speakWhole() {
    const parts: string[] = [];
    for (const tok of tokens) {
      if (!tok.isWord) continue;
      if (tok.known) {
        parts.push(ttsForEntry(tok.pronunciation, tok.symbolIds, symbolMap));
      } else {
        // Unknown word — speak the English fallback.
        parts.push(tok.english);
      }
    }
    if (!parts.length) return;
    speak(parts.join(", "), ttsLang);
  }

  return (
    <div
      className="rounded-xl border border-border/40 bg-card/50 hover:bg-card/70 hover:border-violet-400/40 p-3 transition-colors group"
      data-testid={testId}
    >
      <div className="flex items-start justify-between gap-2 mb-2">
        <p className="text-xs text-muted-foreground italic flex-1" data-testid={`${testId}-english`}>
          "{english}"
        </p>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0 opacity-60 group-hover:opacity-100"
          onClick={speakWhole}
          data-testid={`${testId}-speak`}
          title="Speak this phrase"
        >
          <Volume2 className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* Glyph + romanization row */}
      <div className="flex flex-wrap items-end gap-x-2 gap-y-2 font-mono" data-testid={`${testId}-translation`}>
        {tokens.map((tok, i) => {
          if (!tok.isWord) {
            // Whitespace just renders as a small gap; punctuation as inline text.
            if (/^\s+$/.test(tok.english)) return <span key={i} className="w-1" />;
            return <span key={i} className="text-muted-foreground self-end pb-0.5 text-sm">{tok.english}</span>;
          }
          if (!tok.known) {
            // Unknown word — italic English placeholder so the user can still
            // read the sentence even if the dictionary doesn't cover it yet.
            // We always show this fallback regardless of view mode because
            // there's no glyph or romanization available for it.
            return (
              <span
                key={i}
                className="inline-flex flex-col items-center align-bottom"
                title="Not in your dictionary yet"
              >
                <span className="text-[10px] text-muted-foreground/60 italic mb-0.5 leading-none">[?]</span>
                <span className="text-sm italic text-muted-foreground/80">{tok.english}</span>
              </span>
            );
          }
          const tokSyms = tok.symbolIds
            .map((id) => symbolMap.get(id))
            .filter((s): s is StudioSymbol => !!s);
          return (
            <span
              key={i}
              role="button"
              tabIndex={0}
              className="inline-flex flex-col items-center align-bottom cursor-pointer rounded px-0.5 hover:bg-violet-400/10 focus:outline-none focus:ring-2 focus:ring-violet-400/40"
              onClick={() => speak(ttsForEntry(tok.pronunciation, tok.symbolIds, symbolMap), ttsLang)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  speak(ttsForEntry(tok.pronunciation, tok.symbolIds, symbolMap), ttsLang);
                }
              }}
              title={`${tok.english} → ${tok.conlang}`}
              data-testid={`${testId}-token-${i}`}
            >
              {showGlyphs && tokSyms.length > 0 && (
                <span className="flex items-end gap-0.5 leading-none mb-0.5 text-foreground">
                  {tokSyms.map((s, gi) => (
                    <InlineGlyph
                      key={gi}
                      symbol={s}
                      size={22}
                      onClick={() => onGlyphClick(s)}
                      testId={`${testId}-glyph-${i}-${gi}`}
                    />
                  ))}
                </span>
              )}
              {showRoman && (
                <span className="text-xs text-violet-300/90">{tok.conlang}</span>
              )}
            </span>
          );
        })}
      </div>

      {totalCount > 0 && coverage < 100 && (
        <p className="text-[10px] text-muted-foreground/60 mt-2" data-testid={`${testId}-coverage`}>
          {knownCount}/{totalCount} words in your dictionary
          {coverage < 100 && " — generate more vocabulary or expand the dictionary to cover the rest."}
        </p>
      )}
    </div>
  );
}
