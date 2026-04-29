import { useState } from "react";
import { Link } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus, Trash2, BookOpen, PenTool, AlignLeft, Languages, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiRequest } from "@/lib/queryClient";
import type { ConlangData, ConlangSymbol, ConlangWord, ConlangGrammarRule } from "../../../server/conlang-engine";

function SymbolSVG({ symbol, size = 80 }: { symbol: ConlangSymbol; size?: number }) {
  if (!symbol.svgPath) {
    return (
      <svg width={size} height={size} viewBox="0 0 100 100" className="bg-muted/30 rounded">
        <text x="50" y="55" textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.4">
          {symbol.romanization}
        </text>
      </svg>
    );
  }

  // Split the compiled path back into per-stroke segments so we can fill dots/loops
  const strokeSegments = symbol.svgPath.split(/(?= M )/).map(s => s.trim()).filter(Boolean);
  const hasSplits = strokeSegments.length === symbol.strokes.length;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      className="bg-muted/20 rounded"
      data-testid={`symbol-svg-${symbol.id}`}
    >
      {hasSplits ? (
        symbol.strokes.map((stroke, i) => {
          const isFilled = stroke.type === "dot" || stroke.type === "loop" || stroke.type === "mark";
          const w = stroke.weight === "thin" ? "0.9" : stroke.weight === "thick" ? "2.8" : "1.6";
          return (
            <path
              key={i}
              d={strokeSegments[i]}
              stroke="currentColor"
              strokeWidth={w}
              fill={isFilled ? "currentColor" : "none"}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })
      ) : (
        // Fallback: render everything as one path
        <path
          d={symbol.svgPath}
          stroke="currentColor"
          strokeWidth="1.6"
          fill={symbol.strokes?.some(s => s.type === "dot" || s.type === "loop" || s.type === "mark") ? "currentColor" : "none"}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

function AlphabetPanel({ data }: { data: ConlangData }) {
  const qc = useQueryClient();
  const deleteMut = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/conlang/symbol/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/conlang"] }),
  });

  if (data.alphabet.length === 0) {
    return (
      <div className="text-center py-16 text-muted-foreground" data-testid="text-no-symbols">
        <PenTool className="h-10 w-10 mx-auto mb-3 opacity-30" />
        <p className="text-sm">No symbols yet.</p>
        <p className="text-xs mt-1 opacity-70">Ask Eva to create symbols via chat, or they'll appear here as she builds the language.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3" data-testid="alphabet-grid">
      {data.alphabet.map((sym) => (
        <div
          key={sym.id}
          className="group relative flex flex-col items-center gap-1 p-2 rounded-lg border border-border/40 bg-card hover:border-violet-500/40 transition-colors"
          data-testid={`symbol-card-${sym.id}`}
        >
          <SymbolSVG symbol={sym} size={64} />
          <span className="text-xs font-mono text-foreground/80 mt-1">{sym.romanization}</span>
          <span className="text-[10px] text-muted-foreground truncate w-full text-center">{sym.name}</span>
          {sym.phoneme && (
            <span className="text-[10px] text-violet-400/70 font-mono">/{sym.phoneme}/</span>
          )}
          <button
            onClick={() => deleteMut.mutate(sym.id)}
            className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity text-destructive/60 hover:text-destructive"
            data-testid={`button-delete-symbol-${sym.id}`}
            title="Delete symbol"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      ))}
    </div>
  );
}

function VocabularyPanel({ data }: { data: ConlangData }) {
  const symbolMap = Object.fromEntries(data.alphabet.map((s) => [s.id, s]));
  const posBadgeColor: Record<string, string> = {
    noun: "bg-blue-500/15 text-blue-400",
    verb: "bg-green-500/15 text-green-400",
    adjective: "bg-amber-500/15 text-amber-400",
    adverb: "bg-orange-500/15 text-orange-400",
    particle: "bg-violet-500/15 text-violet-400",
    pronoun: "bg-cyan-500/15 text-cyan-400",
    other: "bg-muted/40 text-muted-foreground",
  };

  if (data.vocabulary.length === 0) {
    return (
      <div className="text-center py-16 text-muted-foreground" data-testid="text-no-words">
        <BookOpen className="h-10 w-10 mx-auto mb-3 opacity-30" />
        <p className="text-sm">No words yet.</p>
        <p className="text-xs mt-1 opacity-70">Eva will add words as she develops the vocabulary.</p>
      </div>
    );
  }

  return (
    <div className="space-y-2" data-testid="vocabulary-list">
      {data.vocabulary.map((word) => (
        <div
          key={word.id}
          className="flex items-start gap-3 p-3 rounded-lg border border-border/40 bg-card hover:border-violet-500/30 transition-colors"
          data-testid={`word-card-${word.id}`}
        >
          <div className="flex gap-1 flex-wrap min-w-[60px]">
            {word.symbols.slice(0, 4).map((symId) => {
              const sym = symbolMap[symId];
              return sym ? (
                <SymbolSVG key={symId} symbol={sym} size={28} />
              ) : (
                <span key={symId} className="text-xs text-muted-foreground font-mono">[{symId}]</span>
              );
            })}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-sm text-foreground">{word.romanization}</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-sm font-medium ${posBadgeColor[word.partOfSpeech] || posBadgeColor.other}`}
              >
                {word.partOfSpeech}
              </span>
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">{word.gloss}</p>
            {word.example && (
              <p className="text-xs text-violet-300/60 italic mt-1">"{word.example}"</p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function GrammarPanel({ data }: { data: ConlangData }) {
  if (data.grammar.length === 0) {
    return (
      <div className="text-center py-16 text-muted-foreground" data-testid="text-no-grammar">
        <AlignLeft className="h-10 w-10 mx-auto mb-3 opacity-30" />
        <p className="text-sm">No grammar rules yet.</p>
        <p className="text-xs mt-1 opacity-70">Eva will define rules as the language takes shape.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="grammar-list">
      {data.grammar.map((rule) => (
        <div
          key={rule.id}
          className="p-4 rounded-lg border border-border/40 bg-card"
          data-testid={`grammar-card-${rule.id}`}
        >
          <h4 className="text-sm font-semibold text-foreground mb-1">{rule.rule}</h4>
          <p className="text-sm text-muted-foreground">{rule.description}</p>
          {rule.example && (
            <p className="text-xs text-violet-300/60 italic mt-2 font-mono">Ex: {rule.example}</p>
          )}
        </div>
      ))}
    </div>
  );
}

function TranslatePanel({ data }: { data: ConlangData }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<{
    original: string;
    transliteration: string;
    symbolIds: string[];
    unknown: string[];
  } | null>(null);
  const [loading, setLoading] = useState(false);

  const symbolMap = Object.fromEntries(data.alphabet.map((s) => [s.id, s]));

  const handleTranslate = async () => {
    if (!text.trim()) return;
    setLoading(true);
    try {
      const res = await apiRequest("POST", "/api/conlang/translate", { text });
      const json = await res.json();
      setResult(json);
    } catch {
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="translate-panel">
      <div className="flex gap-2">
        <Input
          placeholder="Enter English text to transliterate..."
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleTranslate()}
          data-testid="input-translate-text"
        />
        <Button onClick={handleTranslate} disabled={loading || !text.trim()} data-testid="button-translate">
          {loading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Languages className="h-4 w-4" />}
        </Button>
      </div>

      {result && (
        <div className="space-y-3" data-testid="translate-result">
          <div className="p-3 rounded-lg bg-muted/20 border border-border/40">
            <p className="text-xs text-muted-foreground mb-1">Romanization</p>
            <p className="font-mono text-sm text-foreground">{result.transliteration}</p>
          </div>

          {result.symbolIds.length > 0 && (
            <div className="p-3 rounded-lg bg-muted/20 border border-border/40">
              <p className="text-xs text-muted-foreground mb-2">Script</p>
              <div className="flex flex-wrap gap-2">
                {result.symbolIds.map((id, i) => {
                  const sym = symbolMap[id];
                  return sym ? (
                    <div key={i} className="flex flex-col items-center gap-0.5">
                      <SymbolSVG symbol={sym} size={40} />
                      <span className="text-[9px] font-mono text-muted-foreground">{sym.romanization}</span>
                    </div>
                  ) : (
                    <span key={i} className="text-xs text-muted-foreground font-mono">[{id}]</span>
                  );
                })}
              </div>
            </div>
          )}

          {result.unknown.length > 0 && (
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20">
              <p className="text-xs text-amber-400/80 mb-1">Unknown characters</p>
              <p className="font-mono text-sm text-amber-300/80">{result.unknown.join(", ")}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ConlangPage() {
  const { data, isLoading, isError } = useQuery<ConlangData>({
    queryKey: ["/api/conlang"],
  });

  const hasName = data?.languageName && data.languageName.trim();

  return (
    <div className="min-h-screen bg-background text-foreground" data-testid="page-conlang">
      <div className="max-w-4xl mx-auto px-4 py-6">
        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <Link href="/">
            <Button variant="ghost" size="sm" className="gap-1.5" data-testid="button-back-home">
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
          </Link>
          <div className="flex-1">
            <h1 className="text-xl font-semibold text-foreground" data-testid="text-conlang-title">
              {hasName ? data!.languageName : "Eva's Language"}
            </h1>
            {data?.scriptName && (
              <p className="text-xs text-muted-foreground mt-0.5" data-testid="text-script-name">
                Script: {data.scriptName}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {data && (
              <>
                <Badge variant="outline" className="text-xs" data-testid="badge-symbols-count">
                  {data.alphabet.length} symbols
                </Badge>
                <Badge variant="outline" className="text-xs" data-testid="badge-words-count">
                  {data.vocabulary.length} words
                </Badge>
              </>
            )}
          </div>
        </div>

        {/* Language info card */}
        {data?.languageDescription && (
          <Card className="mb-6 border-violet-500/20 bg-violet-500/5">
            <CardContent className="pt-4 pb-3">
              <p className="text-sm text-muted-foreground" data-testid="text-language-description">
                {data.languageDescription}
              </p>
              {data.phonologyNotes && (
                <p className="text-xs text-violet-300/60 mt-2 font-mono" data-testid="text-phonology-notes">
                  Phonology: {data.phonologyNotes}
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {/* Loading / error */}
        {isLoading && (
          <div className="text-center py-20 text-muted-foreground" data-testid="text-loading">
            <RefreshCw className="h-8 w-8 mx-auto animate-spin opacity-40 mb-3" />
            <p className="text-sm">Loading language data...</p>
          </div>
        )}

        {isError && (
          <div className="text-center py-20 text-destructive/70" data-testid="text-error">
            <p className="text-sm">Could not load conlang data.</p>
          </div>
        )}

        {data && !isLoading && (
          <Tabs defaultValue="alphabet" data-testid="conlang-tabs">
            <TabsList className="mb-4 w-full grid grid-cols-4" data-testid="tabs-list">
              <TabsTrigger value="alphabet" data-testid="tab-alphabet">
                Alphabet
              </TabsTrigger>
              <TabsTrigger value="vocabulary" data-testid="tab-vocabulary">
                Vocabulary
              </TabsTrigger>
              <TabsTrigger value="grammar" data-testid="tab-grammar">
                Grammar
              </TabsTrigger>
              <TabsTrigger value="translate" data-testid="tab-translate">
                Translate
              </TabsTrigger>
            </TabsList>

            <TabsContent value="alphabet">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <PenTool className="h-4 w-4 text-violet-400" />
                    {data.scriptName || "Writing System"}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <AlphabetPanel data={data} />
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="vocabulary">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-violet-400" />
                    Vocabulary
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <VocabularyPanel data={data} />
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="grammar">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <AlignLeft className="h-4 w-4 text-violet-400" />
                    Grammar Rules
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <GrammarPanel data={data} />
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="translate">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Languages className="h-4 w-4 text-violet-400" />
                    Translate
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <TranslatePanel data={data} />
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        )}

        {/* Prompt if empty */}
        {data && !isLoading && !hasName && data.alphabet.length === 0 && (
          <div className="mt-6 p-4 rounded-lg border border-dashed border-violet-500/30 text-center text-muted-foreground" data-testid="text-empty-prompt">
            <p className="text-sm mb-1">Eva's language is just getting started.</p>
            <p className="text-xs opacity-70">Chat with Eva and ask her to create symbols, name her language, or invent words. Everything she creates will appear here in real time.</p>
          </div>
        )}
      </div>
    </div>
  );
}
