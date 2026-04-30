import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Sparkles, Loader2, Languages, MessageSquare, Download, ArrowRight } from "lucide-react";

const PERSONAL_STUDIO_KEY = "glyphPersonalStudio";

// Curated short list — the full studio supports ~120, but Glyph's first
// experience should fit on one screen, so we offer the most recognizable
// language families across scripts plus a free-form "other" field.
const INSPIRATION_CHIPS = [
  "Japanese", "Mandarin", "Korean", "Arabic", "Hebrew", "Sanskrit",
  "Hindi", "Thai", "Tibetan", "Greek", "Latin", "Russian",
  "Hawaiian", "Swahili", "Maori", "Cherokee", "Egyptian Hieroglyphs",
  "Cuneiform", "Old Norse", "Esperanto", "Mayan", "Tifinagh",
];

const SCRIPT_STYLES: { val: string; label: string; sub: string }[] = [
  { val: "auto",          label: "Auto",          sub: "Match my inspirations (recommended)" },
  { val: "alphabetic",    label: "Alphabetic",    sub: "Symbol = sound (like Latin)" },
  { val: "syllabic",      label: "Syllabic",      sub: "Symbol = syllable (like Cherokee)" },
  { val: "logographic",   label: "Logographic",   sub: "Symbol = concept (like Hanzi)" },
  { val: "abugida",       label: "Abugida",       sub: "Consonant + vowel mark (Brahmic)" },
  { val: "devanagari",    label: "Devanagari",    sub: "Headline bar + matras (Hindi)" },
  { val: "abjad",         label: "Abjad",         sub: "Consonant-only (Phoenician)" },
  { val: "square-hebrew", label: "Square Hebrew", sub: "Roof bar + nikud (Hebrew)" },
  { val: "cursive",       label: "Cursive",       sub: "Connected flowing strokes (Arabic)" },
  { val: "kana",          label: "Kana",          sub: "Brush syllables (Japanese)" },
  { val: "hangul",        label: "Hangul",        sub: "Jamo blocks (Korean)" },
  { val: "featural",      label: "Featural",      sub: "Strokes encode sound (boxed jamo)" },
  { val: "cuneiform",     label: "Cuneiform",     sub: "Wedge clusters (Sumerian)" },
  { val: "pictographic",  label: "Pictographic",  sub: "Picture = word (early scripts)" },
  { val: "hieroglyphic",  label: "Hieroglyphic",  sub: "Cartouche glyphs (Egyptian)" },
  { val: "mayan-block",   label: "Mayan Block",   sub: "Rounded block glyphs (Mayan)" },
  { val: "runic",         label: "Runic",         sub: "Carved angular shapes (Futhark)" },
];

const WORD_ORDERS = ["SOV", "SVO", "VSO", "VOS", "OVS", "OSV"];

interface PersonalStudioPreview {
  languageName?: string;
  scriptStyle?: string;
  symbols?: { id: string; svgPath?: string; romanization?: string }[];
  dictionary?: unknown[];
}

function loadPersonal(): PersonalStudioPreview | null {
  try {
    const raw = localStorage.getItem(PERSONAL_STUDIO_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.symbols) || parsed.symbols.length === 0) return null;
    return parsed;
  } catch { return null; }
}

export default function Glyph() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [personal, setPersonal] = useState<PersonalStudioPreview | null>(null);
  const [languageName, setLanguageName] = useState("");
  const [insps, setInsps] = useState<string[]>(["Japanese", "Tibetan"]);
  const [extraInsp, setExtraInsp] = useState("");
  const [scriptStyle, setScriptStyle] = useState("auto");
  const [wordOrder, setWordOrder] = useState("SVO");
  const [toneLanguage, setToneLanguage] = useState(false);

  useEffect(() => {
    setPersonal(loadPersonal());
    document.title = "Glyph — Chat in your own language";
  }, []);

  function toggleInsp(name: string) {
    setInsps((cur) => cur.includes(name) ? cur.filter((x) => x !== name) : [...cur, name].slice(0, 6));
  }

  const composedInsps = useMemo(() => {
    const all = [...insps];
    if (extraInsp.trim()) all.push(extraInsp.trim());
    return all.slice(0, 6);
  }, [insps, extraInsp]);

  const generateMut = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", "/api/glyph/generate", {
        languageName: languageName.trim() || undefined,
        inspirations: composedInsps.length > 0 ? composedInsps : ["poetic", "minimal"],
        scriptStyle,
        wordOrder,
        toneLanguage,
        symbolCount: 28,
      });
      return r.json();
    },
    onSuccess: (studio: any) => {
      try {
        localStorage.setItem(PERSONAL_STUDIO_KEY, JSON.stringify(studio));
        setPersonal(studio);
        toast({
          title: `${studio.languageName} is ready`,
          description: `${studio.symbols?.length || 0} symbols, ${studio.dictionary?.length || 0} words.`,
        });
      } catch (e: any) {
        toast({ title: "Couldn't save your language", description: e.message, variant: "destructive" });
      }
    },
    onError: (e: Error) => toast({
      title: "Couldn't build your language",
      description: e.message, variant: "destructive",
    }),
  });

  const importMut = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("GET", "/api/glyph/import-studio");
      return r.json();
    },
    onSuccess: (studio: any) => {
      try {
        localStorage.setItem(PERSONAL_STUDIO_KEY, JSON.stringify(studio));
        setPersonal(studio);
        toast({ title: `Imported ${studio.languageName}` });
      } catch (e: any) {
        toast({ title: "Couldn't save the imported language", description: e.message, variant: "destructive" });
      }
    },
    onError: (e: Error) => toast({
      title: "Nothing to import yet",
      description: e.message, variant: "destructive",
    }),
  });

  function clearPersonal() {
    localStorage.removeItem(PERSONAL_STUDIO_KEY);
    setPersonal(null);
    toast({ title: "Cleared your language" });
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-violet-950/20 via-background to-background">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">

        {/* Hero */}
        <header className="text-center space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-violet-500/30 bg-violet-500/10 text-violet-300 text-xs">
            <Sparkles className="h-3 w-3" /> A sister-app of PSISHIFT-Eva
          </div>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight" data-testid="text-glyph-title">
            <span className="bg-gradient-to-r from-violet-400 via-fuchsia-400 to-rose-400 bg-clip-text text-transparent">
              Glyph
            </span>
          </h1>
          <p className="text-lg text-muted-foreground max-w-xl mx-auto" data-testid="text-glyph-tagline">
            Build a language. Chat in it. See theirs.
          </p>
          <p className="text-sm text-muted-foreground max-w-2xl mx-auto">
            Two people, two completely different writing systems, one conversation. Each message
            comes with a clickable badge that opens your conversation partner's full alphabet,
            dictionary, grammar, and syntax.
          </p>
        </header>

        {/* Existing personal studio */}
        {personal && (
          <Card className="border-violet-500/40" data-testid="card-personal-studio">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Languages className="h-4 w-4 text-violet-400" /> Your language
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-baseline justify-between gap-3 flex-wrap">
                <div>
                  <div className="text-2xl font-semibold" data-testid="text-personal-name">
                    {personal.languageName || "Untitled"}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {personal.symbols?.length || 0} symbols · {personal.dictionary?.length || 0} words ·{" "}
                    {personal.scriptStyle || "alphabetic"}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="ghost" size="sm" onClick={clearPersonal} data-testid="button-clear-personal">
                    Clear
                  </Button>
                  <Button onClick={() => setLocation("/glyph/rooms")} data-testid="button-go-to-rooms">
                    <MessageSquare className="h-4 w-4 mr-1" /> Open Chat Rooms <ArrowRight className="h-4 w-4 ml-1" />
                  </Button>
                </div>
              </div>

              {/* Quick glyph preview strip */}
              <div className="flex items-center gap-3 overflow-x-auto py-2" data-testid="row-glyph-preview">
                {(personal.symbols || []).slice(0, 14).map((s) => (
                  <div key={s.id} className="flex flex-col items-center gap-1 min-w-[44px]">
                    <svg width={36} height={36} viewBox="0 0 100 100" className="text-violet-300">
                      <path d={s.svgPath || ""} stroke="currentColor" strokeWidth="3" fill="none"
                        strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span className="text-[10px] text-muted-foreground">{s.romanization}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Builder */}
        <Card data-testid="card-builder">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              {personal ? "Or build a different one" : "Build your language"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="language-name">Language name (optional)</Label>
              <Input
                id="language-name"
                value={languageName}
                onChange={(e) => setLanguageName(e.target.value)}
                placeholder="e.g. Whisperwrite, Nahari, Solbound"
                maxLength={40}
                data-testid="input-language-name"
              />
            </div>

            <div className="space-y-2">
              <Label>Inspirations <span className="text-xs text-muted-foreground">(pick up to 6)</span></Label>
              <div className="flex flex-wrap gap-2" data-testid="row-inspirations">
                {INSPIRATION_CHIPS.map((name) => {
                  const active = insps.includes(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => toggleInsp(name)}
                      className={`px-3 py-1 rounded-full text-xs border transition-colors hover-elevate ${
                        active
                          ? "bg-violet-500/20 border-violet-400/60 text-violet-200"
                          : "bg-card/40 border-border/50 text-muted-foreground"
                      }`}
                      data-testid={`chip-insp-${name}`}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
              <Input
                value={extraInsp}
                onChange={(e) => setExtraInsp(e.target.value)}
                placeholder="Add another inspiration (free text)"
                maxLength={40}
                data-testid="input-extra-inspiration"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label>Script style</Label>
                <Select value={scriptStyle} onValueChange={setScriptStyle}>
                  <SelectTrigger data-testid="select-script-style">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SCRIPT_STYLES.map((s) => (
                      <SelectItem key={s.val} value={s.val}>
                        <div className="flex flex-col text-left">
                          <span>{s.label}</span>
                          <span className="text-xs text-muted-foreground">{s.sub}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Word order</Label>
                <Select value={wordOrder} onValueChange={setWordOrder}>
                  <SelectTrigger data-testid="select-word-order">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {WORD_ORDERS.map((o) => (
                      <SelectItem key={o} value={o}>{o}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Tonal</Label>
                <div className="h-10 flex items-center gap-3 px-3 rounded-md border border-border/50 bg-card/40">
                  <Switch
                    checked={toneLanguage}
                    onCheckedChange={setToneLanguage}
                    data-testid="switch-tonal"
                  />
                  <span className="text-sm text-muted-foreground">
                    {toneLanguage ? "Pitch carries meaning" : "Flat tone"}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <Button
                onClick={() => generateMut.mutate()}
                disabled={generateMut.isPending}
                className="flex-1"
                data-testid="button-generate"
              >
                {generateMut.isPending
                  ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Building your language…</>
                  : <><Sparkles className="h-4 w-4 mr-2" /> Build my language</>
                }
              </Button>
              <Button
                variant="outline"
                onClick={() => importMut.mutate()}
                disabled={importMut.isPending}
                data-testid="button-import-studio"
              >
                {importMut.isPending
                  ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  : <Download className="h-4 w-4 mr-2" />}
                Import from PSISHIFT
              </Button>
            </div>

            <p className="text-xs text-muted-foreground">
              Generation uses the same engine as PSISHIFT's full studio: ~28 hand-drawn symbols,
              grammar rules, particles, syntax, and a multi-thousand-word dictionary. Saved only
              in your browser.
            </p>
          </CardContent>
        </Card>

        {/* How it works */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">How a Glyph chat works</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
            <div className="space-y-1">
              <Badge variant="outline" className="text-violet-300 border-violet-400/40">1</Badge>
              <div className="font-medium">You build a language</div>
              <div className="text-xs text-muted-foreground">
                Symbols, grammar, dictionary — yours alone, in this browser.
              </div>
            </div>
            <div className="space-y-1">
              <Badge variant="outline" className="text-fuchsia-300 border-fuchsia-400/40">2</Badge>
              <div className="font-medium">You share a room link</div>
              <div className="text-xs text-muted-foreground">
                Your friend visits Glyph too and builds their own — totally different.
              </div>
            </div>
            <div className="space-y-1">
              <Badge variant="outline" className="text-rose-300 border-rose-400/40">3</Badge>
              <div className="font-medium">You chat across both</div>
              <div className="text-xs text-muted-foreground">
                Each message shows a badge — tap it to inspect the sender's whole language.
              </div>
            </div>
          </CardContent>
        </Card>

        <footer className="text-center text-xs text-muted-foreground pt-4 pb-8">
          Glyph shares a backend with{" "}
          <Link href="/" className="underline hover:text-foreground" data-testid="link-psishift">
            PSISHIFT-Eva
          </Link>
          . No account required to chat here.
        </footer>
      </div>
    </div>
  );
}
