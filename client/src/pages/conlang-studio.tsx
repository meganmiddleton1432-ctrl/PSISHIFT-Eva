import { useState, useCallback, useRef } from "react";
import { Link } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowLeft, Volume2, Loader2, Download, RefreshCw, Globe,
  BookOpen, ListOrdered, Languages, Search, ChevronRight,
  Sparkles, Settings2, Play, Zap, RotateCcw, Check,
} from "lucide-react";

// ── Types (mirrored from backend) ──────────────────────────────────────────

interface ConlangStroke {
  type: string; x1?: number; y1?: number; x2?: number; y2?: number;
  cx?: number; cy?: number; cx2?: number; cy2?: number;
  r?: number; startAngle?: number; endAngle?: number;
  weight?: 'thin' | 'medium' | 'thick';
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

interface ConlangStudioData {
  id: string; languageName: string; languageDescription: string;
  inspirations: string[]; scriptStyle: string; wordOrder: string;
  toneLanguage: boolean; phonologyNotes: string; ttsLang: string;
  symbols: StudioSymbol[]; grammar: GrammarRule[]; dictionary: DictionaryEntry[];
  status: string; createdAt: number; lastModified: number;
}

interface TranslatedToken {
  original: string; conlang: string; pronunciation: string;
  english: string; symbolIds: string[]; known: boolean;
}

// ── Audio helper ───────────────────────────────────────────────────────────

function speak(text: string, lang = 'en-US', rate = 0.75) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(text);
  utt.lang = lang;
  utt.rate = rate;
  utt.pitch = 1.05;
  // Try to pick a matching voice
  const voices = window.speechSynthesis.getVoices();
  const match = voices.find(v => v.lang.startsWith(lang.split('-')[0]));
  if (match) utt.voice = match;
  window.speechSynthesis.speak(utt);
}

// ── Symbol SVG renderer ────────────────────────────────────────────────────

function SymbolCard({
  symbol, size = 72, ttsLang, onClick
}: {
  symbol: StudioSymbol; size?: number; ttsLang: string; onClick?: () => void;
}) {
  const segments = symbol.svgPath.split(/(?= M )/).map(s => s.trim()).filter(Boolean);
  const hasSplits = segments.length === symbol.strokes.length;

  return (
    <div
      className="group flex flex-col items-center gap-1.5 p-2 rounded-xl border border-border/40 bg-card/60 hover:border-violet-400/30 hover:bg-card transition-all cursor-pointer"
      onClick={onClick}
      data-testid={`symbol-card-${symbol.id}`}
    >
      <div className="relative">
        <svg width={size} height={size} viewBox="0 0 100 100" className="rounded-lg bg-background/60" data-testid={`symbol-svg-${symbol.id}`}>
          {hasSplits ? symbol.strokes.map((stroke, i) => {
            const filled = stroke.type === 'dot' || stroke.type === 'loop';
            const w = stroke.weight === 'thin' ? '0.9' : stroke.weight === 'thick' ? '2.8' : '1.6';
            return (
              <path key={i} d={segments[i]} stroke="currentColor" strokeWidth={w}
                fill={filled ? 'currentColor' : 'none'} strokeLinecap="round" strokeLinejoin="round" />
            );
          }) : (
            <path d={symbol.svgPath} stroke="currentColor" strokeWidth="1.6"
              fill="none" strokeLinecap="round" strokeLinejoin="round" />
          )}
        </svg>
        <button
          className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-violet-500 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-sm"
          onClick={e => { e.stopPropagation(); speak(symbol.ttsText, ttsLang); }}
          data-testid={`button-speak-${symbol.id}`}
          title={`Pronounce: ${symbol.ttsText}`}
        >
          <Volume2 className="h-3 w-3" />
        </button>
      </div>
      <div className="text-center">
        <div className="text-[11px] font-mono font-semibold text-foreground">{symbol.romanization}</div>
        <div className="text-[9px] text-muted-foreground leading-tight max-w-[72px] truncate">{symbol.meaning.split(',')[0]}</div>
      </div>
    </div>
  );
}

// ── Symbol detail modal ────────────────────────────────────────────────────

function SymbolDetail({ symbol, ttsLang, onClose }: { symbol: StudioSymbol; ttsLang: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-card border border-border rounded-2xl p-6 max-w-sm w-full shadow-2xl" onClick={e => e.stopPropagation()} data-testid="symbol-detail-modal">
        <div className="flex items-start gap-4">
          <svg width={110} height={110} viewBox="0 0 100 100" className="rounded-xl bg-background/60 border border-border/40 shrink-0">
            <path d={symbol.svgPath} stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div className="flex-1 min-w-0">
            <div className="text-2xl font-mono font-bold text-foreground mb-0.5">{symbol.romanization}</div>
            <div className="text-sm text-muted-foreground mb-2">{symbol.phoneme}</div>
            <div className="text-sm text-foreground mb-1">{symbol.meaning}</div>
            <Badge variant="secondary" className="text-[10px]">{symbol.category}</Badge>
          </div>
        </div>
        <Button className="w-full mt-4 gap-2" variant="outline" onClick={() => speak(symbol.ttsText, ttsLang, 0.65)}>
          <Volume2 className="h-4 w-4" />
          Pronounce: "{symbol.ttsText}"
        </Button>
        <Button className="w-full mt-2" variant="ghost" size="sm" onClick={onClose}>Close</Button>
      </div>
    </div>
  );
}

// ── Setup step ─────────────────────────────────────────────────────────────

const INSPIRATIONS = [
  'Chinese', 'Japanese', 'Korean', 'Sanskrit', 'Hindi',
  'Russian', 'Arabic', 'Persian', 'Greek', 'Latin',
  'Hawaiian', 'Swahili', 'Finnish', 'Turkish', 'Hebrew',
];

const WORD_ORDERS = ['SOV', 'SVO', 'VSO', 'VOS', 'OVS', 'OSV'];

function SetupStep({ data, onSave }: { data: ConlangStudioData; onSave: (d: Partial<ConlangStudioData>) => void }) {
  const [name, setName] = useState(data.languageName || '');
  const [desc, setDesc] = useState(data.languageDescription || '');
  const [inspirations, setInspirations] = useState<string[]>(data.inspirations || []);
  const [scriptStyle, setScriptStyle] = useState(data.scriptStyle || 'syllabic');
  const [wordOrder, setWordOrder] = useState(data.wordOrder || 'SOV');
  const [toneLanguage, setToneLanguage] = useState(data.toneLanguage || false);

  const toggleInspiration = (insp: string) => {
    setInspirations(prev => prev.includes(insp) ? prev.filter(i => i !== insp) : [...prev, insp]);
  };

  return (
    <div className="space-y-6 max-w-2xl mx-auto py-6">
      <div>
        <h2 className="text-lg font-semibold mb-1">Name your language</h2>
        <Input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Vareshi, Koromai, Thaevun..." data-testid="input-lang-name" className="text-base" />
        <Input value={desc} onChange={e => setDesc(e.target.value)} placeholder="Optional description..." className="mt-2 text-sm" data-testid="input-lang-desc" />
      </div>

      <div>
        <h2 className="text-lg font-semibold mb-2">Language inspirations</h2>
        <p className="text-sm text-muted-foreground mb-3">Pick the languages that should influence phonology, aesthetics, and feel. Eva will blend them into something original.</p>
        <div className="flex flex-wrap gap-2">
          {INSPIRATIONS.map(insp => (
            <button
              key={insp}
              onClick={() => toggleInspiration(insp)}
              className={`px-3 py-1.5 rounded-full text-sm border transition-all ${inspirations.includes(insp) ? 'bg-violet-500 text-white border-violet-500' : 'border-border text-muted-foreground hover:border-violet-400/50'}`}
              data-testid={`btn-insp-${insp}`}
            >
              {insp}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <h2 className="text-base font-semibold mb-2">Script style</h2>
          <div className="space-y-1.5">
            {[
              { val: 'logographic', label: 'Logographic', sub: 'Symbol = concept (like Chinese)' },
              { val: 'syllabic', label: 'Syllabic', sub: 'Symbol = syllable (like Japanese kana)' },
              { val: 'alphabetic', label: 'Alphabetic', sub: 'Symbol = phoneme (like Latin alphabet)' },
            ].map(opt => (
              <button
                key={opt.val}
                onClick={() => setScriptStyle(opt.val)}
                className={`w-full text-left px-3 py-2 rounded-lg border text-sm transition-all ${scriptStyle === opt.val ? 'border-violet-500 bg-violet-500/10' : 'border-border hover:border-violet-400/40'}`}
                data-testid={`btn-style-${opt.val}`}
              >
                <div className="font-medium">{opt.label}</div>
                <div className="text-xs text-muted-foreground">{opt.sub}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <h2 className="text-base font-semibold mb-2">Word order</h2>
            <div className="grid grid-cols-3 gap-1.5">
              {WORD_ORDERS.map(wo => (
                <button
                  key={wo}
                  onClick={() => setWordOrder(wo)}
                  className={`py-1.5 rounded-lg border text-xs font-mono transition-all ${wordOrder === wo ? 'border-violet-500 bg-violet-500/10 text-foreground' : 'border-border text-muted-foreground hover:border-violet-400/40'}`}
                  data-testid={`btn-order-${wo}`}
                >
                  {wo}
                </button>
              ))}
            </div>
          </div>
          <div>
            <h2 className="text-base font-semibold mb-2">Tone language?</h2>
            <div className="flex gap-2">
              <button onClick={() => setToneLanguage(true)} className={`flex-1 py-2 rounded-lg border text-sm transition-all ${toneLanguage ? 'border-violet-500 bg-violet-500/10' : 'border-border text-muted-foreground'}`} data-testid="btn-tone-yes">Yes</button>
              <button onClick={() => setToneLanguage(false)} className={`flex-1 py-2 rounded-lg border text-sm transition-all ${!toneLanguage ? 'border-violet-500 bg-violet-500/10' : 'border-border text-muted-foreground'}`} data-testid="btn-tone-no">No</button>
            </div>
          </div>
        </div>
      </div>

      <Button
        className="w-full gap-2 h-11"
        disabled={!name.trim() || inspirations.length === 0}
        onClick={() => onSave({ languageName: name, languageDescription: desc, inspirations, scriptStyle, wordOrder, toneLanguage })}
        data-testid="button-save-setup"
      >
        <Sparkles className="h-4 w-4" />
        Save & continue to character generation
      </Button>
    </div>
  );
}

// ── Translated token display ────────────────────────────────────────────────

function TokenSpan({ token, ttsLang, onClickKnown }: {
  token: TranslatedToken; ttsLang: string;
  onClickKnown: (token: TranslatedToken) => void;
}) {
  if (!token.conlang || /^\s+$/.test(token.conlang)) return <span>{token.original}</span>;
  if (!token.known && /^[.,!?;:'"()[\]{}\-—]$/.test(token.conlang)) return <span>{token.conlang}</span>;

  return (
    <span
      className={`inline-block cursor-pointer rounded px-0.5 transition-all ${token.known ? 'text-violet-400 hover:bg-violet-400/10 underline underline-offset-2 decoration-dotted' : 'text-foreground/70 hover:bg-muted/60'}`}
      onClick={() => { token.known && onClickKnown(token); speak(token.pronunciation || token.conlang, ttsLang, 0.7); }}
      title={token.known ? `${token.original} → ${token.conlang} (${token.english})` : undefined}
      data-testid={`token-${token.conlang}`}
    >
      {token.conlang}
    </span>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────

export default function ConlangStudioPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState('setup');
  const [selectedSymbol, setSelectedSymbol] = useState<StudioSymbol | null>(null);
  const [selectedToken, setSelectedToken] = useState<TranslatedToken | null>(null);
  const [dictSearch, setDictSearch] = useState('');
  const [dictLevel, setDictLevel] = useState<number | 'all'>('all');
  const [dictPos, setDictPos] = useState('all');
  const [urlInput, setUrlInput] = useState('');
  const [textInput, setTextInput] = useState('');
  const [translatedTokens, setTranslatedTokens] = useState<TranslatedToken[]>([]);
  const [grammarCategory, setGrammarCategory] = useState('all');

  const { data, isLoading } = useQuery<ConlangStudioData>({
    queryKey: ['/api/studio/conlang'],
  });

  const setupMut = useMutation({
    mutationFn: (body: Partial<ConlangStudioData>) =>
      apiRequest('POST', '/api/studio/conlang/setup', body).then(r => r.json()),
    onSuccess: (d: ConlangStudioData) => {
      qc.setQueryData(['/api/studio/conlang'], d);
      setActiveTab('characters');
      toast({ title: 'Language set up!', description: `${d.languageName} is ready for character generation.` });
    },
    onError: (e: Error) => toast({ title: 'Error', description: e.message, variant: 'destructive' }),
  });

  const symbolsMut = useMutation({
    mutationFn: () => apiRequest('POST', '/api/studio/conlang/generate-symbols', { count: 40 }).then(r => r.json()),
    onSuccess: (d: ConlangStudioData) => {
      qc.setQueryData(['/api/studio/conlang'], d);
      toast({ title: `${d.symbols.length} characters created!`, description: 'Eva built your alphabet. Click any symbol to hear it.' });
    },
    onError: (e: Error) => toast({ title: 'Generation failed', description: e.message, variant: 'destructive' }),
  });

  const grammarMut = useMutation({
    mutationFn: () => apiRequest('POST', '/api/studio/conlang/generate-grammar', {}).then(r => r.json()),
    onSuccess: (d: ConlangStudioData) => {
      qc.setQueryData(['/api/studio/conlang'], d);
      toast({ title: `${d.grammar.length} grammar rules created!` });
    },
    onError: (e: Error) => toast({ title: 'Grammar generation failed', description: e.message, variant: 'destructive' }),
  });

  const dictMut = useMutation({
    mutationFn: () => apiRequest('POST', '/api/studio/conlang/generate-dictionary', {}).then(r => r.json()),
    onSuccess: (d: ConlangStudioData) => {
      qc.setQueryData(['/api/studio/conlang'], d);
      toast({ title: `${d.dictionary.length} words created!`, description: 'Your dictionary is ready across 6 levels.' });
    },
    onError: (e: Error) => toast({ title: 'Dictionary generation failed', description: e.message, variant: 'destructive' }),
  });

  const translateTextMut = useMutation({
    mutationFn: (text: string) =>
      apiRequest('POST', '/api/studio/conlang/translate-text', { text }).then(r => r.json()),
    onSuccess: (d: { tokens: TranslatedToken[] }) => setTranslatedTokens(d.tokens),
    onError: (e: Error) => toast({ title: 'Translation failed', description: e.message, variant: 'destructive' }),
  });

  const translateUrlMut = useMutation({
    mutationFn: (url: string) =>
      apiRequest('POST', '/api/studio/conlang/translate-url', { url }).then(r => r.json()),
    onSuccess: (d: { tokens: TranslatedToken[] }) => setTranslatedTokens(d.tokens),
    onError: (e: Error) => toast({ title: 'URL fetch failed', description: e.message, variant: 'destructive' }),
  });

  const resetMut = useMutation({
    mutationFn: () => apiRequest('POST', '/api/studio/conlang/reset', {}).then(r => r.json()),
    onSuccess: (d: ConlangStudioData) => {
      qc.setQueryData(['/api/studio/conlang'], d);
      setActiveTab('setup');
      setTranslatedTokens([]);
      toast({ title: 'Studio reset' });
    },
  });

  if (isLoading) {
    return (
      <div className="h-dvh flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const studio = data!;
  const ttsLang = studio.ttsLang || 'en-US';

  // Filtered dictionary
  const filteredDict = (studio.dictionary ?? []).filter(e => {
    if (dictLevel !== 'all' && e.level !== dictLevel) return false;
    if (dictPos !== 'all' && e.partOfSpeech !== dictPos) return false;
    if (dictSearch) {
      const q = dictSearch.toLowerCase();
      return e.english.toLowerCase().includes(q) || e.word.toLowerCase().includes(q);
    }
    return true;
  });

  const grammarCategories = ['all', ...Array.from(new Set((studio.grammar ?? []).map(r => r.category)))];
  const filteredGrammar = studio.grammar?.filter(r => grammarCategory === 'all' || r.category === grammarCategory) ?? [];

  const levelColors: Record<number, string> = {
    1: 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400',
    2: 'bg-sky-500/20 text-sky-600 dark:text-sky-400',
    3: 'bg-violet-500/20 text-violet-600 dark:text-violet-400',
    4: 'bg-amber-500/20 text-amber-600 dark:text-amber-400',
    5: 'bg-rose-500/20 text-rose-600 dark:text-rose-400',
    6: 'bg-slate-500/20 text-slate-600 dark:text-slate-400',
  };

  return (
    <div className="flex flex-col h-dvh bg-background">
      {/* Header */}
      <header className="flex items-center gap-3 px-4 py-3 border-b border-border/60 bg-background/90 backdrop-blur-md shrink-0">
        <Link href="/">
          <Button size="icon" variant="ghost" className="h-8 w-8" data-testid="link-back-home">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <Languages className="h-5 w-5 text-violet-400" />
          <div>
            <h1 className="font-semibold text-sm leading-none">Conlang Studio</h1>
            {studio.languageName && (
              <p className="text-[10px] text-muted-foreground mt-0.5 font-mono">{studio.languageName} · {studio.inspirations?.join(', ')}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {studio.languageName && (
            <>
              <a href="/api/studio/conlang/export" download>
                <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" data-testid="button-export">
                  <Download className="h-3.5 w-3.5" />
                  Export
                </Button>
              </a>
              <Button size="sm" variant="ghost" className="h-8 gap-1.5 text-xs text-muted-foreground" onClick={() => resetMut.mutate()} data-testid="button-reset">
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </Button>
            </>
          )}
        </div>
      </header>

      {/* Main */}
      <div className="flex-1 overflow-hidden">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="h-full flex flex-col">
          <div className="border-b border-border/50 px-4 shrink-0">
            <TabsList className="h-10 bg-transparent p-0 gap-0">
              {[
                { val: 'setup', icon: Settings2, label: 'Setup' },
                { val: 'characters', icon: Sparkles, label: 'Characters', disabled: !studio.languageName },
                { val: 'grammar', icon: ListOrdered, label: 'Grammar', disabled: !studio.languageName },
                { val: 'dictionary', icon: BookOpen, label: 'Dictionary', disabled: !studio.languageName },
                { val: 'translator', icon: Globe, label: 'Translator', disabled: studio.dictionary?.length === 0 },
              ].map(tab => (
                <TabsTrigger
                  key={tab.val}
                  value={tab.val}
                  disabled={tab.disabled}
                  className="rounded-none border-b-2 border-transparent data-[state=active]:border-violet-500 data-[state=active]:bg-transparent data-[state=active]:text-foreground text-muted-foreground text-xs h-10 px-3 gap-1.5"
                  data-testid={`tab-${tab.val}`}
                >
                  <tab.icon className="h-3.5 w-3.5" />
                  {tab.label}
                  {tab.val === 'characters' && studio.symbols?.length > 0 && (
                    <Badge variant="secondary" className="text-[9px] px-1 py-0 h-4">{studio.symbols.length}</Badge>
                  )}
                  {tab.val === 'dictionary' && studio.dictionary?.length > 0 && (
                    <Badge variant="secondary" className="text-[9px] px-1 py-0 h-4">{studio.dictionary.length}</Badge>
                  )}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          {/* Setup tab */}
          <TabsContent value="setup" className="flex-1 overflow-y-auto px-4 mt-0">
            <SetupStep data={studio} onSave={body => setupMut.mutate(body)} />
          </TabsContent>

          {/* Characters tab */}
          <TabsContent value="characters" className="flex-1 overflow-hidden flex flex-col mt-0">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border/40 shrink-0">
              <div>
                <h2 className="font-semibold text-sm">{studio.symbols?.length > 0 ? `${studio.symbols.length} characters` : 'No characters yet'}</h2>
                <p className="text-xs text-muted-foreground">Click any character to hear it. Long press for details.</p>
              </div>
              <Button
                size="sm"
                onClick={() => symbolsMut.mutate()}
                disabled={symbolsMut.isPending}
                className="gap-2"
                data-testid="button-generate-symbols"
              >
                {symbolsMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {studio.symbols?.length > 0 ? 'Regenerate' : 'Ask Eva to generate'}
              </Button>
            </div>
            <ScrollArea className="flex-1">
              <div className="p-4">
                {studio.symbols?.length > 0 ? (
                  <>
                    {['nature', 'action', 'concept', 'emotion', 'quantity', 'grammar', 'time', 'space'].map(cat => {
                      const catSymbols = studio.symbols.filter(s => s.category === cat);
                      if (!catSymbols.length) return null;
                      return (
                        <div key={cat} className="mb-6">
                          <div className="flex items-center gap-2 mb-3">
                            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{cat}</span>
                            <div className="flex-1 h-px bg-border/40" />
                            <span className="text-[10px] text-muted-foreground">{catSymbols.length}</span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {catSymbols.map(sym => (
                              <SymbolCard
                                key={sym.id}
                                symbol={sym}
                                ttsLang={ttsLang}
                                onClick={() => { setSelectedSymbol(sym); speak(sym.ttsText, ttsLang, 0.65); }}
                              />
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center h-64 text-center gap-3">
                    <Sparkles className="h-10 w-10 text-violet-400/40" />
                    <p className="text-muted-foreground text-sm">Eva will design original characters for {studio.languageName},<br />drawing from {studio.inspirations?.join(', ')}.</p>
                    <Button onClick={() => symbolsMut.mutate()} disabled={symbolsMut.isPending} className="gap-2 mt-2">
                      {symbolsMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                      Generate alphabet ({symbolsMut.isPending ? 'working...' : '~30 seconds'})
                    </Button>
                  </div>
                )}
              </div>
            </ScrollArea>
          </TabsContent>

          {/* Grammar tab */}
          <TabsContent value="grammar" className="flex-1 overflow-hidden flex flex-col mt-0">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border/40 shrink-0">
              <div>
                <h2 className="font-semibold text-sm">{studio.grammar?.length > 0 ? `${studio.grammar.length} grammar rules` : 'No grammar yet'}</h2>
                <p className="text-xs text-muted-foreground">Word order: <span className="font-mono text-foreground">{studio.wordOrder}</span> · {studio.toneLanguage ? 'Tonal' : 'Non-tonal'}</p>
              </div>
              <Button
                size="sm"
                onClick={() => grammarMut.mutate()}
                disabled={grammarMut.isPending}
                className="gap-2"
                data-testid="button-generate-grammar"
              >
                {grammarMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {studio.grammar?.length > 0 ? 'Regenerate' : 'Generate grammar'}
              </Button>
            </div>
            {studio.grammar?.length > 0 && (
              <div className="px-4 py-2 border-b border-border/30 flex gap-2 overflow-x-auto shrink-0">
                {grammarCategories.map(cat => (
                  <button
                    key={cat}
                    onClick={() => setGrammarCategory(cat)}
                    className={`px-3 py-1 rounded-full text-xs whitespace-nowrap border transition-all ${grammarCategory === cat ? 'bg-violet-500 text-white border-violet-500' : 'border-border text-muted-foreground hover:border-violet-400/40'}`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
            <ScrollArea className="flex-1">
              <div className="p-4 space-y-3">
                {filteredGrammar.length > 0 ? filteredGrammar.map(rule => (
                  <Card key={rule.id} className="border-border/50" data-testid={`grammar-rule-${rule.id}`}>
                    <CardHeader className="pb-2 pt-3 px-4">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-[10px]">{rule.category}</Badge>
                        <CardTitle className="text-sm">{rule.name}</CardTitle>
                      </div>
                    </CardHeader>
                    <CardContent className="px-4 pb-3 space-y-2">
                      <p className="text-sm font-medium text-foreground/90">{rule.rule}</p>
                      <p className="text-xs text-muted-foreground">{rule.description}</p>
                      <div className="rounded-lg bg-muted/40 px-3 py-2 border border-border/30">
                        <div className="flex items-center gap-2">
                          <span
                            className="text-sm font-mono text-violet-400 cursor-pointer hover:text-violet-300"
                            onClick={() => speak(rule.example.conlang, ttsLang)}
                            title="Click to hear"
                          >
                            {rule.example.conlang}
                          </span>
                          <Volume2 className="h-3 w-3 text-muted-foreground/40" />
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5">{rule.example.english}</div>
                      </div>
                    </CardContent>
                  </Card>
                )) : (
                  <div className="flex flex-col items-center justify-center h-64 text-center gap-3">
                    <ListOrdered className="h-10 w-10 text-violet-400/40" />
                    <p className="text-muted-foreground text-sm">Eva will create a complete grammar system<br />with syntax, morphology, and more.</p>
                    <Button onClick={() => grammarMut.mutate()} disabled={grammarMut.isPending} className="gap-2 mt-2">
                      {grammarMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                      Generate grammar
                    </Button>
                  </div>
                )}
              </div>
            </ScrollArea>
          </TabsContent>

          {/* Dictionary tab */}
          <TabsContent value="dictionary" className="flex-1 overflow-hidden flex flex-col mt-0">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border/40 shrink-0">
              <h2 className="font-semibold text-sm">{studio.dictionary?.length > 0 ? `${studio.dictionary.length} words (6 levels)` : 'No dictionary yet'}</h2>
              <Button
                size="sm"
                onClick={() => dictMut.mutate()}
                disabled={dictMut.isPending || studio.symbols?.length === 0}
                className="gap-2"
                data-testid="button-generate-dictionary"
              >
                {dictMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {studio.dictionary?.length > 0 ? 'Regenerate' : 'Generate dictionary'}
              </Button>
            </div>
            {studio.dictionary?.length > 0 && (
              <div className="px-4 py-2 border-b border-border/30 flex flex-wrap gap-2 shrink-0">
                <div className="flex items-center gap-1.5 flex-1 min-w-40">
                  <Search className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  <input
                    value={dictSearch}
                    onChange={e => setDictSearch(e.target.value)}
                    placeholder="Search words..."
                    className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/50"
                    data-testid="input-dict-search"
                  />
                </div>
                <div className="flex gap-1.5 flex-wrap">
                  {['all', 1, 2, 3, 4, 5, 6].map(lvl => (
                    <button
                      key={lvl}
                      onClick={() => setDictLevel(lvl as number | 'all')}
                      className={`px-2.5 py-1 rounded-full text-xs border transition-all ${dictLevel === lvl ? 'bg-violet-500 text-white border-violet-500' : 'border-border text-muted-foreground'}`}
                      data-testid={`btn-level-${lvl}`}
                    >
                      {lvl === 'all' ? 'All' : `L${lvl}`}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <ScrollArea className="flex-1">
              <div className="p-4">
                {filteredDict.length > 0 ? (
                  <div className="grid gap-2">
                    {filteredDict.map(entry => (
                      <div
                        key={entry.id}
                        className="flex items-start gap-3 p-3 rounded-xl border border-border/40 bg-card/50 hover:border-violet-400/30 transition-all cursor-pointer"
                        onClick={() => speak(entry.pronunciation, ttsLang)}
                        data-testid={`dict-entry-${entry.id}`}
                      >
                        <div className="shrink-0 pt-0.5">
                          <span
                            className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded ${levelColors[entry.level] ?? 'bg-muted text-muted-foreground'}`}
                          >
                            L{entry.level}
                          </span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-baseline gap-2 flex-wrap">
                            <span className="font-mono font-semibold text-sm text-violet-400">{entry.word}</span>
                            <span className="text-[10px] text-muted-foreground">{entry.pronunciation}</span>
                            <span className="text-[10px] text-muted-foreground/50">{entry.partOfSpeech}</span>
                          </div>
                          <div className="text-sm text-foreground/90">{entry.english}</div>
                          {entry.example?.conlang && (
                            <div className="mt-1 text-xs text-muted-foreground">
                              <span className="font-mono text-violet-400/70">{entry.example.conlang}</span>
                              {' · '}
                              <span className="italic">{entry.example.english}</span>
                            </div>
                          )}
                        </div>
                        <Volume2 className="h-3.5 w-3.5 text-muted-foreground/40 shrink-0 mt-0.5" />
                      </div>
                    ))}
                  </div>
                ) : studio.dictionary?.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-64 text-center gap-3">
                    <BookOpen className="h-10 w-10 text-violet-400/40" />
                    <p className="text-muted-foreground text-sm">Eva will build a 120-word dictionary<br />organized across 6 proficiency levels.</p>
                    <Button onClick={() => dictMut.mutate()} disabled={dictMut.isPending || studio.symbols?.length === 0} className="gap-2 mt-2">
                      {dictMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                      Generate dictionary (~60s)
                    </Button>
                  </div>
                ) : (
                  <p className="text-center text-muted-foreground text-sm py-8">No results for "{dictSearch}"</p>
                )}
              </div>
            </ScrollArea>
          </TabsContent>

          {/* Translator tab */}
          <TabsContent value="translator" className="flex-1 overflow-hidden flex flex-col mt-0">
            <div className="px-4 py-3 border-b border-border/40 space-y-2 shrink-0">
              <h2 className="font-semibold text-sm">Translate into {studio.languageName || 'your conlang'}</h2>
              <div className="flex gap-2">
                <div className="flex-1 flex gap-2">
                  <Input
                    value={urlInput}
                    onChange={e => setUrlInput(e.target.value)}
                    placeholder="Paste a URL to translate its content..."
                    className="text-sm"
                    data-testid="input-url"
                    onKeyDown={e => { if (e.key === 'Enter' && urlInput.trim()) translateUrlMut.mutate(urlInput.trim()); }}
                  />
                  <Button
                    onClick={() => translateUrlMut.mutate(urlInput.trim())}
                    disabled={!urlInput.trim() || translateUrlMut.isPending}
                    className="gap-1.5 shrink-0"
                    data-testid="button-translate-url"
                  >
                    {translateUrlMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
                    Fetch
                  </Button>
                </div>
              </div>
              <div className="flex gap-2">
                <textarea
                  value={textInput}
                  onChange={e => setTextInput(e.target.value)}
                  placeholder="Or type any text here to translate..."
                  rows={2}
                  className="flex-1 rounded-xl border border-border/60 bg-card/80 px-3 py-2 text-sm resize-none focus:outline-none focus:border-violet-400/50 placeholder:text-muted-foreground/40"
                  data-testid="input-translate-text"
                />
                <Button
                  onClick={() => translateTextMut.mutate(textInput)}
                  disabled={!textInput.trim() || translateTextMut.isPending}
                  variant="outline"
                  className="self-end gap-1.5 shrink-0"
                  data-testid="button-translate-text"
                >
                  {translateTextMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Languages className="h-3.5 w-3.5" />}
                  Translate
                </Button>
              </div>
            </div>

            <ScrollArea className="flex-1">
              <div className="p-4">
                {translatedTokens.length > 0 ? (
                  <>
                    <div className="mb-3 flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Click any word to hear it · <span className="text-violet-400">violet words</span> are in the dictionary</span>
                    </div>
                    <div className="p-4 rounded-2xl bg-card/60 border border-border/40 text-base leading-loose font-mono">
                      {translatedTokens.map((token, i) => (
                        <TokenSpan
                          key={i}
                          token={token}
                          ttsLang={ttsLang}
                          onClickKnown={t => setSelectedToken(t)}
                        />
                      ))}
                    </div>
                    {selectedToken && (
                      <div className="mt-4 p-4 rounded-xl bg-violet-500/10 border border-violet-500/20">
                        <div className="flex items-center justify-between">
                          <div>
                            <span className="font-mono font-bold text-violet-400 text-lg">{selectedToken.conlang}</span>
                            <span className="ml-3 text-muted-foreground text-sm">{selectedToken.pronunciation}</span>
                          </div>
                          <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => speak(selectedToken.pronunciation, ttsLang)}>
                            <Volume2 className="h-4 w-4" />
                          </Button>
                        </div>
                        <div className="text-sm mt-1"><span className="text-muted-foreground">English: </span>{selectedToken.english}</div>
                        <div className="text-sm"><span className="text-muted-foreground">Original: </span>{selectedToken.original}</div>
                        <Button size="sm" variant="ghost" className="mt-2 text-xs" onClick={() => setSelectedToken(null)}>Dismiss</Button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center h-64 text-center gap-3 text-muted-foreground">
                    <Globe className="h-10 w-10 opacity-30" />
                    <p className="text-sm">Paste a URL above to translate a webpage,<br />or type text directly below it.</p>
                  </div>
                )}
              </div>
            </ScrollArea>
          </TabsContent>
        </Tabs>
      </div>

      {selectedSymbol && (
        <SymbolDetail symbol={selectedSymbol} ttsLang={ttsLang} onClose={() => setSelectedSymbol(null)} />
      )}
    </div>
  );
}
