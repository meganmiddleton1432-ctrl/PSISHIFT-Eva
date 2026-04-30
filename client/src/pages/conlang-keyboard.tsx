import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Loader2, Send, Delete, ArrowLeft, Volume2, Mic } from "lucide-react";
import { speak } from "@/lib/conlang-tts";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";

// ── Types matching server/conlang-studio.ts ────────────────────────────────

interface StudioSymbol {
  id: string;
  romanization: string;
  meaning: string;
  phoneme: string;
  ttsText: string;
  category: string;
  strokes: any[];
  svgPath: string;
}

interface DictionaryEntry {
  id: string;
  word: string;
  english: string;
  level: 1 | 2 | 3 | 4 | 5 | 6;
  partOfSpeech: string;
  pronunciation: string;
  symbolIds: string[];
  example: { conlang: string; english: string };
}

interface ConlangStudioData {
  id: string;
  languageName: string;
  inspirations: string[];
  ttsLang: string;
  symbols: StudioSymbol[];
  dictionary: DictionaryEntry[];
  status: string;
}

// ── Token model: each input cell is one of these ───────────────────────────
// 'word'   = a dictionary entry (multiple glyphs + english gloss)
// 'symbol' = a single alphabet symbol typed alone (no dict match yet)
// 'space'  = whitespace separator
type InputToken =
  | { kind: "word"; entry: DictionaryEntry }
  | { kind: "symbol"; symbol: StudioSymbol }
  | { kind: "space" };

interface ChatMessage {
  id: string;
  role: "user" | "eva";
  text: string;
  conlang?: string;
  english?: string;
  glyphTokens?: InputToken[];
  pending?: boolean;
}

// ── Glyph rendering helpers ────────────────────────────────────────────────

function GlyphSvg({ symbol, size = 28 }: { symbol: StudioSymbol; size?: number }) {
  const filled = (symbol as any).strokes?.some((s: any) => s.type === "dot" || s.type === "loop" || s.type === "mark");
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className="overflow-visible">
      <path
        d={symbol.svgPath}
        stroke="currentColor"
        strokeWidth="3"
        fill={filled ? "currentColor" : "none"}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// ── Levenshtein for autocorrect ────────────────────────────────────────────

function lev(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp: number[] = Array(b.length + 1)
    .fill(0)
    .map((_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] =
        a[i - 1] === b[j - 1]
          ? prev
          : 1 + Math.min(prev, dp[j - 1], dp[j]);
      prev = tmp;
    }
  }
  return dp[b.length];
}

// ── Main page ──────────────────────────────────────────────────────────────

export default function ConlangKeyboard() {
  const { isAuthenticated } = useAuth();
  const { toast } = useToast();
  // Always refetch when the user lands on this page or refocuses the tab so
  // the keyboard reflects the latest alphabet, dictionary, language name and
  // inspirations from the studio (regenerated symbols, changed inspirations,
  // new dictionary words, etc. should all show up immediately).
  const { data, isLoading, isError } = useQuery<ConlangStudioData>({
    queryKey: ["/api/studio/conlang"],
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  const [tokens, setTokens] = useState<InputToken[]>([]);
  // The "in-progress" partial word being typed letter-by-letter (used for autocorrect).
  const [partial, setPartial] = useState("");
  const [partialSyms, setPartialSyms] = useState<StudioSymbol[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [keyboardTab, setKeyboardTab] = useState<"letters" | "words">("letters");
  const [wordSearch, setWordSearch] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll chat to bottom
  useEffect(() => {
    if (scrollRef.current) {
      const sa = scrollRef.current.querySelector("[data-radix-scroll-area-viewport]") as HTMLElement | null;
      if (sa) sa.scrollTop = sa.scrollHeight;
    }
  }, [messages]);

  const symbols = data?.symbols ?? [];
  const dictionary = data?.dictionary ?? [];
  const ttsLang = data?.ttsLang ?? "en-US";
  const langName = data?.languageName?.trim() || "our language";

  // Pre-build word index for fast English lookup when sending.
  const wordByRoman = useMemo(() => {
    const m = new Map<string, DictionaryEntry>();
    for (const w of dictionary) m.set(w.word.toLowerCase(), w);
    return m;
  }, [dictionary]);

  const symBySymbolId = useMemo(() => {
    const m = new Map<string, StudioSymbol>();
    for (const s of symbols) m.set(s.id, s);
    return m;
  }, [symbols]);

  // ── Autocorrect: top suggestions matching the in-progress partial ────────
  const suggestions = useMemo<DictionaryEntry[]>(() => {
    if (!partial.trim() || dictionary.length === 0) return [];
    const p = partial.toLowerCase();
    // Score: prefix match first (cheap), then short Lev distance.
    const scored: { entry: DictionaryEntry; score: number }[] = [];
    for (const w of dictionary) {
      const word = w.word.toLowerCase();
      if (word === p) continue; // exact match isn't a "suggestion" — user has it
      let score: number | null = null;
      if (word.startsWith(p)) {
        score = word.length - p.length; // shorter remainder = better
      } else if (Math.abs(word.length - p.length) <= 2) {
        const d = lev(word, p);
        if (d <= 2) score = 100 + d; // typo correction, ranked below prefix
      }
      if (score !== null) scored.push({ entry: w, score });
    }
    scored.sort((a, b) => a.score - b.score);
    return scored.slice(0, 5).map((s) => s.entry);
  }, [partial, dictionary]);

  // ── Keyboard actions ─────────────────────────────────────────────────────

  function pressSymbol(sym: StudioSymbol) {
    setPartial((p) => p + sym.romanization);
    setPartialSyms((s) => [...s, sym]);
  }

  function pressWord(entry: DictionaryEntry) {
    flushPartial();
    setTokens((t) => [...t, { kind: "word", entry }, { kind: "space" }]);
  }

  function pressSpace() {
    flushPartial();
    // Avoid double spaces
    setTokens((t) => {
      if (t.length === 0 || t[t.length - 1].kind === "space") return t;
      return [...t, { kind: "space" }];
    });
  }

  // Commit the in-progress partial: prefer dictionary match by exact romanization,
  // otherwise commit each typed symbol as a 'symbol' token so glyphs survive.
  function flushPartial() {
    if (!partial && partialSyms.length === 0) return;
    const exact = wordByRoman.get(partial.toLowerCase());
    if (exact) {
      setTokens((t) => [...t, { kind: "word", entry: exact }]);
    } else if (partialSyms.length > 0) {
      setTokens((t) => [...t, ...partialSyms.map((s) => ({ kind: "symbol" as const, symbol: s }))]);
    }
    setPartial("");
    setPartialSyms([]);
  }

  function pressBackspace() {
    if (partialSyms.length > 0) {
      setPartialSyms((s) => s.slice(0, -1));
      // Recompute partial string from remaining symbols (each symbol's romanization)
      setPartial((p) => {
        const ns = partialSyms.slice(0, -1);
        return ns.map((s) => s.romanization).join("");
      });
      return;
    }
    if (partial) {
      setPartial((p) => p.slice(0, -1));
      return;
    }
    setTokens((t) => t.slice(0, -1));
  }

  function pressClear() {
    setTokens([]);
    setPartial("");
    setPartialSyms([]);
  }

  function applySuggestion(entry: DictionaryEntry) {
    setPartial("");
    setPartialSyms([]);
    setTokens((t) => [...t, { kind: "word", entry }, { kind: "space" }]);
  }

  // ── Send to Eva ──────────────────────────────────────────────────────────

  function buildOutgoing(): { conlang: string; english: string; finalTokens: InputToken[] } {
    // Snapshot tokens with partial flushed in for sending.
    const snapshot: InputToken[] = [...tokens];
    if (partial || partialSyms.length > 0) {
      const exact = wordByRoman.get(partial.toLowerCase());
      if (exact) snapshot.push({ kind: "word", entry: exact });
      else for (const s of partialSyms) snapshot.push({ kind: "symbol", symbol: s });
    }
    const conlangParts: string[] = [];
    const englishParts: string[] = [];
    for (const tok of snapshot) {
      if (tok.kind === "word") {
        conlangParts.push(tok.entry.word);
        englishParts.push(tok.entry.english);
      } else if (tok.kind === "symbol") {
        conlangParts.push(tok.symbol.romanization);
        englishParts.push(`[${tok.symbol.meaning.split(",")[0].trim()}]`);
      } else if (tok.kind === "space") {
        if (conlangParts.length && conlangParts[conlangParts.length - 1] !== " ") {
          conlangParts.push(" ");
          englishParts.push(" ");
        }
      }
    }
    return {
      conlang: conlangParts.join("").trim().replace(/\s+/g, " "),
      english: englishParts.join("").trim().replace(/\s+/g, " "),
      finalTokens: snapshot,
    };
  }

  const sendMut = useMutation({
    mutationFn: async (vars: { conlang: string; english: string }) => {
      const augmented =
        `[The user is typing to you in their constructed language "${langName}".\n` +
        `Their message in ${langName}: ${vars.conlang}\n` +
        `Approximate English gloss (auto-translated from their dictionary): ${vars.english}\n` +
        `Please respond in English, but feel free to acknowledge or use a few of their conlang words back. Keep it warm and conversational.]`;
      const r = await apiRequest("POST", "/api/chat", { message: augmented, history: [] });
      return r.json() as Promise<any>;
    },
    onSuccess: (resp) => {
      const text = resp?.message?.content ?? resp?.content ?? "(no response)";
      setMessages((m) => {
        const next = [...m];
        const idx = next.findLastIndex((x) => x.pending);
        if (idx >= 0) next.splice(idx, 1);
        next.push({ id: `eva-${Date.now()}`, role: "eva", text, pending: false });
        return next;
      });
    },
    onError: (err: Error) => {
      setMessages((m) => {
        const next = [...m];
        const idx = next.findLastIndex((x) => x.pending);
        if (idx >= 0) next.splice(idx, 1);
        next.push({
          id: `err-${Date.now()}`,
          role: "eva",
          text: `(Eva couldn't respond: ${err.message})`,
          pending: false,
        });
        return next;
      });
    },
  });

  function pressSend() {
    const { conlang, english, finalTokens } = buildOutgoing();
    if (!conlang.trim()) return;
    // Eva chat needs an account because it spends LLM credits. The studio
    // and keyboard themselves work fully without signing in — only sending
    // a message to Eva requires it.
    if (!isAuthenticated) {
      toast({
        title: "Sign in to chat with Eva",
        description: "Eva replies use credits, so chatting needs an account. Your typing and language work without signing in.",
        variant: "destructive",
      });
      return;
    }
    setMessages((m) => [
      ...m,
      {
        id: `u-${Date.now()}`,
        role: "user",
        text: conlang,
        conlang,
        english,
        glyphTokens: finalTokens,
      },
      { id: `pending-${Date.now()}`, role: "eva", text: "", pending: true },
    ]);
    sendMut.mutate({ conlang, english });
    pressClear();
  }

  // ── Render ───────────────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-violet-500" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-8 text-center">
        <h1 className="text-2xl font-semibold">Couldn't load your conlang</h1>
        <p className="text-muted-foreground max-w-md">
          Something went wrong fetching your saved language. Try opening the studio first.
        </p>
        <Link href="/conlang-studio">
          <Button data-testid="link-studio-from-error">Open Conlang Studio</Button>
        </Link>
      </div>
    );
  }

  // No saved language at all? Send them straight to the Alphabet tab.
  if (symbols.length === 0) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-8 text-center">
        <h1 className="text-2xl font-semibold">No saved conlang yet</h1>
        <p className="text-muted-foreground max-w-md">
          Build and save your alphabet (and ideally a dictionary) in the studio first — then come back here to chat
          with Eva using it.
        </p>
        <Link href="/conlang-studio?tab=alphabet">
          <Button data-testid="link-studio-from-empty">Open Conlang Studio</Button>
        </Link>
      </div>
    );
  }

  const partialDisplay = partialSyms.length > 0 ? partialSyms : null;

  return (
    <div className="h-screen bg-background flex flex-col overflow-hidden">
      {/* Header */}
      <header className="border-b border-border/60 px-4 py-3 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <Link href="/conlang-studio">
            <Button variant="ghost" size="sm" data-testid="link-back-studio">
              <ArrowLeft className="h-4 w-4 mr-1" /> Studio
            </Button>
          </Link>
          <div>
            <h1 className="text-lg font-semibold leading-none" data-testid="text-page-title">
              Chat with Eva in {langName}
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              {symbols.length} symbols · {dictionary.length} words ·{" "}
              {data.inspirations.length > 0 ? data.inspirations.join(", ") : "no inspirations set"}
            </p>
          </div>
        </div>
        <Link href="/conlang-voice">
          <Button variant="outline" size="sm" data-testid="link-voice-chat">
            <Mic className="h-4 w-4 mr-1" /> Voice chat
          </Button>
        </Link>
      </header>

      {/* Chat history — flex-1 + min-h-0 so it shrinks when composer grows but never gets covered. */}
      <ScrollArea ref={scrollRef} className="flex-1 min-h-0 px-4 py-4">
        <div className="max-w-3xl mx-auto flex flex-col gap-3">
          {messages.length === 0 && (
            <div className="text-center text-muted-foreground text-sm py-12" data-testid="text-empty-chat">
              Tap the keyboard below to start composing in {langName}. Eva will see both your conlang text and an
              auto-translated English gloss, then reply in English.
            </div>
          )}
          {messages.map((m) => (
            <MessageBubble
              key={m.id}
              message={m}
              symBySymbolId={symBySymbolId}
              ttsLang={ttsLang}
            />
          ))}
        </div>
      </ScrollArea>

      {/* Composer area: input preview + suggestions + keyboard.
          shrink-0 so it never compresses, but its grids scroll internally
          (see the Letters tab below) so the chat above stays visible. */}
      <div className="border-t border-border/60 bg-card/40 backdrop-blur-sm shrink-0">
        <div className="max-w-3xl mx-auto p-3 flex flex-col gap-2">
          {/* Input preview */}
          <Card className="bg-background/60">
            <CardContent className="p-3 min-h-[64px] flex flex-wrap items-center gap-1" data-testid="container-input-preview">
              {tokens.length === 0 && !partial && (
                <span className="text-sm text-muted-foreground italic" data-testid="text-input-placeholder">
                  Tap symbols or words below to compose…
                </span>
              )}
              {tokens.map((tok, i) => (
                <InputTokenChip key={i} token={tok} symBySymbolId={symBySymbolId} />
              ))}
              {partialDisplay && (
                <span
                  className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded border border-violet-400/60 bg-violet-400/10"
                  data-testid="container-partial"
                  title={`In-progress: ${partial}`}
                >
                  {partialDisplay.map((s, i) => (
                    <span key={i} className="text-violet-700 dark:text-violet-300">
                      <GlyphSvg symbol={s} size={22} />
                    </span>
                  ))}
                </span>
              )}
            </CardContent>
          </Card>

          {/* Autocorrect / suggestions bar */}
          <div className="flex items-center gap-2 min-h-[36px]" data-testid="container-suggestions">
            <span className="text-xs text-muted-foreground shrink-0">Autocorrect:</span>
            {suggestions.length === 0 ? (
              <span className="text-xs text-muted-foreground/70 italic">
                {partial ? `No matches for "${partial}"` : "Start typing to see word suggestions…"}
              </span>
            ) : (
              <div className="flex items-center gap-1.5 flex-wrap">
                {suggestions.map((sg, i) => (
                  <button
                    key={sg.id}
                    type="button"
                    onClick={() => applySuggestion(sg)}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-violet-500/10 hover:bg-violet-500/20 border border-violet-400/40 transition-colors"
                    data-testid={`suggestion-${i}`}
                    title={sg.english}
                  >
                    <span className="flex items-center text-violet-700 dark:text-violet-300">
                      {sg.symbolIds.slice(0, 4).map((sid) => {
                        const s = symBySymbolId.get(sid);
                        return s ? <GlyphSvg key={sid} symbol={s} size={18} /> : null;
                      })}
                    </span>
                    <span className="text-sm font-medium">{sg.word}</span>
                    <span className="text-xs text-muted-foreground">— {sg.english}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Keyboard */}
          <Tabs value={keyboardTab} onValueChange={(v) => setKeyboardTab(v as "letters" | "words")}>
            <div className="flex items-center justify-between gap-2 mb-2">
              <TabsList>
                <TabsTrigger value="letters" data-testid="tab-letters">
                  Letters ({symbols.length})
                </TabsTrigger>
                <TabsTrigger value="words" data-testid="tab-words">
                  Words ({dictionary.length})
                </TabsTrigger>
              </TabsList>
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={pressBackspace}
                  data-testid="button-backspace"
                  title="Delete last"
                >
                  <Delete className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={pressSpace}
                  data-testid="button-space"
                  className="px-6"
                  title="Space"
                >
                  Space
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={pressClear}
                  data-testid="button-clear"
                  className="text-muted-foreground"
                  title="Clear all"
                >
                  Clear
                </Button>
                <Button
                  onClick={pressSend}
                  disabled={sendMut.isPending || (tokens.length === 0 && !partial)}
                  data-testid="button-send"
                >
                  {sendMut.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      <Send className="h-4 w-4 mr-1" /> Send
                    </>
                  )}
                </Button>
              </div>
            </div>

            <TabsContent value="letters" className="mt-0">
              {/* Bounded scrollable area so the keyboard never covers the chat,
                  even when the saved alphabet has many symbols. */}
              <ScrollArea className="h-[200px] pr-2">
              <div className="grid grid-cols-8 sm:grid-cols-10 md:grid-cols-12 gap-1.5" data-testid="grid-letters">
                {symbols.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => pressSymbol(s)}
                    className="aspect-square flex flex-col items-center justify-center rounded-md border border-border bg-background hover:bg-violet-500/10 hover:border-violet-400/60 transition-colors p-1 text-foreground"
                    title={`${s.romanization} — ${s.meaning.split(",")[0]}`}
                    data-testid={`key-symbol-${s.id}`}
                  >
                    <GlyphSvg symbol={s} size={32} />
                    <span className="text-[10px] text-muted-foreground mt-0.5 truncate max-w-full">
                      {s.romanization}
                    </span>
                  </button>
                ))}
              </div>
              </ScrollArea>
            </TabsContent>

            <TabsContent value="words" className="mt-0">
              <div className="mb-2">
                <Input
                  value={wordSearch}
                  onChange={(e) => setWordSearch(e.target.value)}
                  placeholder="Search by English or romanization…"
                  className="h-8"
                  data-testid="input-word-search"
                />
              </div>
              {dictionary.length === 0 ? (
                <div className="text-sm text-muted-foreground py-6 text-center" data-testid="text-no-dictionary">
                  Your saved language has no dictionary yet. Generate one in the studio to enable word-keys.
                </div>
              ) : (
                <ScrollArea className="h-[200px] pr-2">
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
                    {dictionary
                      .filter((w) => {
                        if (!wordSearch.trim()) return true;
                        const q = wordSearch.toLowerCase();
                        return w.word.toLowerCase().includes(q) || w.english.toLowerCase().includes(q);
                      })
                      .slice(0, 200)
                      .map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => pressWord(w)}
                          className="flex items-center gap-1.5 px-2 py-1.5 rounded border border-border bg-background hover:bg-violet-500/10 hover:border-violet-400/60 transition-colors text-left"
                          title={w.english}
                          data-testid={`key-word-${w.id}`}
                        >
                          <span className="flex items-center text-violet-700 dark:text-violet-300 shrink-0">
                            {w.symbolIds.slice(0, 4).map((sid) => {
                              const s = symBySymbolId.get(sid);
                              return s ? <GlyphSvg key={sid} symbol={s} size={18} /> : null;
                            })}
                          </span>
                          <span className="flex flex-col min-w-0">
                            <span className="text-xs font-medium truncate">{w.word}</span>
                            <Badge variant="outline" className="h-4 px-1 text-[9px] truncate">
                              {w.english.split(",")[0]}
                            </Badge>
                          </span>
                        </button>
                      ))}
                  </div>
                </ScrollArea>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}

// ── Subcomponents ──────────────────────────────────────────────────────────

function InputTokenChip({
  token,
  symBySymbolId,
}: {
  token: InputToken;
  symBySymbolId: Map<string, StudioSymbol>;
}) {
  if (token.kind === "space") {
    return <span className="w-2 inline-block" data-testid="token-space" />;
  }
  if (token.kind === "symbol") {
    return (
      <span
        className="inline-flex flex-col items-center px-1 py-0.5 text-foreground"
        data-testid="token-symbol"
        title={token.symbol.romanization}
      >
        <GlyphSvg symbol={token.symbol} size={22} />
      </span>
    );
  }
  // word — render the actual glyph row in front of the romanization
  return (
    <span
      className="inline-flex items-center gap-1 px-1.5 py-1 rounded bg-violet-500/10 border border-violet-400/30"
      data-testid="token-word"
      title={`${token.entry.word} — ${token.entry.english}`}
    >
      <span className="flex items-center text-violet-700 dark:text-violet-300">
        {token.entry.symbolIds.slice(0, 6).map((sid, i) => {
          const s = symBySymbolId.get(sid);
          return s ? <GlyphSvg key={i} symbol={s} size={20} /> : null;
        })}
      </span>
      <span className="text-sm font-medium">{token.entry.word}</span>
    </span>
  );
}

function MessageBubble({
  message,
  symBySymbolId,
  ttsLang,
}: {
  message: ChatMessage;
  symBySymbolId: Map<string, StudioSymbol>;
  ttsLang: string;
}) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end" data-testid={`msg-user-${message.id}`}>
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-violet-600 text-white px-3 py-2">
          {/* Glyph row above romanization */}
          {message.glyphTokens && message.glyphTokens.length > 0 && (
            <div className="flex flex-wrap items-center gap-0.5 mb-1.5 text-white/95">
              {message.glyphTokens.map((tok, i) => {
                if (tok.kind === "space") return <span key={i} className="w-2" />;
                if (tok.kind === "symbol")
                  return (
                    <span key={i} className="inline-flex">
                      <GlyphSvg symbol={tok.symbol} size={20} />
                    </span>
                  );
                return (
                  <span key={i} className="inline-flex items-center mr-1">
                    {tok.entry.symbolIds.slice(0, 6).map((sid, j) => {
                      const s = symBySymbolId.get(sid);
                      return s ? (
                        <span key={j} className="inline-flex">
                          <GlyphSvg symbol={s} size={20} />
                        </span>
                      ) : null;
                    })}
                  </span>
                );
              })}
            </div>
          )}
          <div className="text-sm font-medium" data-testid={`text-user-conlang-${message.id}`}>
            {message.conlang}
          </div>
          {message.english && (
            <div className="text-[11px] mt-1 text-white/75 italic" data-testid={`text-user-english-${message.id}`}>
              ≈ {message.english}
            </div>
          )}
          <button
            type="button"
            onClick={() => speak(message.conlang || message.text, ttsLang)}
            className="mt-1 inline-flex items-center gap-1 text-[10px] text-white/70 hover:text-white"
            data-testid={`button-speak-user-${message.id}`}
            title="Hear pronunciation"
          >
            <Volume2 className="h-3 w-3" /> Speak
          </button>
        </div>
      </div>
    );
  }

  // Eva
  return (
    <div className="flex justify-start" data-testid={`msg-eva-${message.id}`}>
      <div className="max-w-[85%] rounded-2xl rounded-bl-md bg-muted px-3 py-2">
        {message.pending ? (
          <div className="flex items-center gap-2 text-muted-foreground text-sm" data-testid={`text-eva-pending-${message.id}`}>
            <Loader2 className="h-3 w-3 animate-spin" /> Eva is thinking…
          </div>
        ) : (
          <div className="text-sm whitespace-pre-wrap" data-testid={`text-eva-${message.id}`}>
            {message.text}
          </div>
        )}
      </div>
    </div>
  );
}
