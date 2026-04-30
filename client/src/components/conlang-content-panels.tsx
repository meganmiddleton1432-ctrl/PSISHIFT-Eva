import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sparkles, Languages, Loader2, Play, Square,
} from "lucide-react";
import { SHORT_STORY_CATEGORIES, type ShortStory } from "@/lib/conlang-stories";
import { SHORT_POEM_CATEGORIES, type ShortPoem } from "@/lib/conlang-poems";
import { speak as speakConlang, speakSequence, type SpeakSequenceHandle } from "@/lib/conlang-tts";

export interface PanelStudioSymbol {
  id: string;
  svgPath: string;
}

export interface PanelStudioData {
  languageName?: string;
  ttsLang?: string;
  symbols?: PanelStudioSymbol[];
  dictionary?: { id: string }[];
}

export type TToken = {
  original: string;
  conlang: string;
  pronunciation: string;
  english: string;
  symbolIds: string[];
  known: boolean;
};

function EmptyConlangState({ message, what }: { message: string; what: string }) {
  const [location] = useLocation();
  // When the user is already inside the studio, sending them to the studio
  // is confusing — point them at the Dictionary tab they actually need.
  const inStudio = location.startsWith("/conlang-studio");
  return (
    <div className="flex-1 flex items-center justify-center p-6" data-testid={`empty-${what}`}>
      <div className="max-w-md text-center space-y-3">
        <Sparkles className="h-10 w-10 mx-auto text-violet-400/60" />
        <h2 className="text-base font-semibold">No {what} yet</h2>
        <p className="text-sm text-muted-foreground">{message}</p>
        {inStudio ? (
          <p className="text-xs text-violet-400/80 mt-2" data-testid={`hint-go-dict-${what}`}>
            Open the Dictionary tab and click "Generate dictionary" to unlock {what}.
          </p>
        ) : (
          <Link href="/conlang-studio?tab=dictionary">
            <Button size="sm" className="gap-1.5 mt-2" data-testid={`button-go-studio-${what}`}>
              <Sparkles className="h-3.5 w-3.5" /> Open Conlang Studio
            </Button>
          </Link>
        )}
      </div>
    </div>
  );
}

function Glyph({ svgPath, size = 64, className = "" }: { svgPath: string; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden>
      <path d={svgPath} stroke="currentColor" strokeWidth={4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function isPunctOrSpace(s: string): boolean {
  return !s || /^[\s.,!?;:'"()\[\]{}\-—]+$/.test(s);
}

export type ViewMode = "both" | "roman" | "glyphs";

function ViewModeToggle({
  value, onChange, idPrefix,
}: { value: ViewMode; onChange: (v: ViewMode) => void; idPrefix: string }) {
  return (
    <div className="flex items-center gap-2 flex-wrap" data-testid={`${idPrefix}-toggle`}>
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

function WordChip({ tok, symMap, ttsLang, idPrefix, viewMode = "both" }: {
  tok: TToken;
  symMap: Map<string, PanelStudioSymbol>;
  ttsLang: string;
  idPrefix: string;
  viewMode?: ViewMode;
}) {
  if (isPunctOrSpace(tok.conlang || tok.original)) {
    if (/\n/.test(tok.original)) {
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
  // Prefer the displayed pronunciation (with tonal diacritics like kā, shá,
  // sā) over the raw conlang spelling so the audio matches what's printed
  // beneath the word. Without this the TTS engine reads the bare letters
  // ("kha sha sa" in flat tone) while the page shows "kā-shá-sā" with
  // tones, which confuses the user trying to learn the language.
  const ttsText = tok.pronunciation || tok.conlang || tok.original;
  // The view toggle hides the glyph row in roman-only mode and hides the
  // romanization + pronunciation lines in glyphs-only mode. Both is the
  // default mixed view.
  const showGlyphs = viewMode !== "roman";
  const showRoman = viewMode !== "glyphs";
  return (
    <button
      type="button"
      onClick={() => speakConlang(ttsText, ttsLang)}
      className="inline-flex flex-col items-center align-middle px-1.5 py-1 mx-0.5 my-0.5 rounded-md border border-transparent hover:border-violet-500/30 hover:bg-violet-500/10 transition-colors group"
      title={`${tok.english || tok.conlang} — tap to hear`}
      data-testid={`${idPrefix}-word-${tok.english || tok.conlang}`}
    >
      {showGlyphs && tok.symbolIds && tok.symbolIds.length > 0 && (
        <span className="flex items-center gap-0 text-foreground">
          {tok.symbolIds.map((sid, i) => {
            const sym = symMap.get(sid);
            return sym ? <Glyph key={i} svgPath={sym.svgPath} size={20} className="text-foreground" /> : null;
          })}
        </span>
      )}
      {showRoman && (
        <span className="font-mono text-[11px] leading-tight text-violet-200 group-hover:text-violet-100">{tok.conlang}</span>
      )}
      {showRoman && tok.pronunciation && (
        <span className="text-[9px] leading-tight text-muted-foreground/80 italic">{tok.pronunciation}</span>
      )}
    </button>
  );
}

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
    const items: string[] = [];
    for (const tok of tokens) {
      // Speak the displayed pronunciation when available so the audio
      // matches the tonal-mark line printed under each word (e.g. "kā-shá-sā"
      // rather than the bare "khasasa"). Falls back to raw conlang text for
      // tokens that have no pronunciation guide (punctuation, unknowns).
      const word = tok.pronunciation || tok.conlang || tok.original;
      if (!word || /^\s+$/.test(tok.original)) continue;
      if (/^[.,!?;:'"()\[\]{}\-—]+$/.test(word)) {
        if (items.length > 0 && /[.!?,;:]/.test(word)) {
          items[items.length - 1] = items[items.length - 1] + word;
        }
        continue;
      }
      items.push(word);
    }
    if (items.length === 0) return;
    setPlaying(true);
    const handle = speakSequence(items, ttsLang, {
      wordPauseMs: 90,
      sentencePauseMs: 360,
      mode: "natural",
    });
    handleRef.current = handle;
    handle.done.finally(() => {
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

export function StoriesPanel({ studio, loading, viewMode = "both", onViewModeChange }: { studio?: PanelStudioData; loading: boolean; viewMode?: ViewMode; onViewModeChange?: (v: ViewMode) => void }) {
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
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex-1 min-w-0">
            <h2 className="font-semibold text-base">Short stories in {lang}</h2>
            <p className="text-xs text-muted-foreground">Quantum, physics, math, and lab life, fun for adults who love science. Tap a story to translate it; tap any word to hear it spoken.</p>
          </div>
          {onViewModeChange && (
            <ViewModeToggle value={viewMode} onChange={onViewModeChange} idPrefix="stories-view" />
          )}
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
                          <WordChip key={i} tok={t} symMap={symMap} ttsLang={studio.ttsLang || "en-US"} idPrefix={id} viewMode={viewMode} />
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

export function PoemsPanel({ studio, loading, viewMode = "both", onViewModeChange }: { studio?: PanelStudioData; loading: boolean; viewMode?: ViewMode; onViewModeChange?: (v: ViewMode) => void }) {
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
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex-1 min-w-0">
            <h2 className="font-semibold text-base">Poems in {lang}</h2>
            <p className="text-xs text-muted-foreground">Cosmic dread, body horror, domestic uncanny, urban folklore, ironic vignettes, and reverent poems about god, for adults. Tap a poem to translate it; tap any word to hear it spoken.</p>
          </div>
          {onViewModeChange && (
            <ViewModeToggle value={viewMode} onChange={onViewModeChange} idPrefix="poems-view" />
          )}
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
                          <WordChip key={i} tok={t} symMap={symMap} ttsLang={studio.ttsLang || "en-US"} idPrefix={id} viewMode={viewMode} />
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
