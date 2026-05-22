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
import { useAuth } from "@/hooks/use-auth";
import {
  Sparkles, Loader2, Languages, MessageSquare, Download, ArrowRight,
  Trash2, CheckCircle2, Dice5, Globe,
} from "lucide-react";

// The currently-active language, read by /glyph/rooms and other surfaces.
// Always a mirror of `library.languages[library.activeId]` so existing
// readers keep working without migration.
const PERSONAL_STUDIO_KEY = "glyphPersonalStudio";
// Multi-language library (added so building a new language no longer wipes
// out the previous one).
const LIBRARY_KEY = "glyphLanguageLibrary";

const INSPIRATION_CHIPS = [
  "Japanese", "Mandarin", "Korean", "Arabic", "Hebrew", "Sanskrit",
  "Hindi", "Thai", "Tibetan", "Greek", "Latin", "Russian",
  "Hawaiian", "Swahili", "Maori", "Cherokee", "Egyptian Hieroglyphs",
  "Cuneiform", "Old Norse", "Esperanto", "Mayan", "Tifinagh",
];

const WORD_ORDERS = ["SOV", "SVO", "VSO", "VOS", "OVS", "OSV"];

interface PersonalStudioPreview {
  languageName?: string;
  scriptStyle?: string;
  symbols?: { id: string; svgPath?: string; romanization?: string }[];
  dictionary?: unknown[];
}

interface SavedLanguage {
  id: string;
  savedAt: number;
  studio: PersonalStudioPreview & Record<string, any>;
  // True iff a POST to /api/saved-conlangs returned ok for this entry.
  // Drives the "On Explore" badge so we never show a green Globe for a
  // language that didn't actually make it onto the public feed.
  publishedToExplore?: boolean;
}

interface Library {
  activeId: string | null;
  languages: SavedLanguage[];
}

function newId() {
  return "lang_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

function loadLibrary(): Library {
  // Migrate the legacy single-language key into a one-entry library so
  // existing users don't lose what they had.
  try {
    const raw = localStorage.getItem(LIBRARY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.languages)) return parsed;
    }
  } catch { /* fall through to migration */ }

  try {
    const legacy = localStorage.getItem(PERSONAL_STUDIO_KEY);
    if (legacy) {
      const studio = JSON.parse(legacy);
      if (studio && Array.isArray(studio.symbols) && studio.symbols.length > 0) {
        const id = newId();
        const lib: Library = {
          activeId: id,
          languages: [{ id, savedAt: Date.now(), studio }],
        };
        localStorage.setItem(LIBRARY_KEY, JSON.stringify(lib));
        return lib;
      }
    }
  } catch { /* ignore */ }

  return { activeId: null, languages: [] };
}

function saveLibrary(lib: Library) {
  try {
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(lib));
    // Keep PERSONAL_STUDIO_KEY in sync so downstream surfaces (chat rooms,
    // imports) still find the active language without changes.
    const active = lib.languages.find((l) => l.id === lib.activeId);
    if (active) {
      localStorage.setItem(PERSONAL_STUDIO_KEY, JSON.stringify(active.studio));
    } else {
      localStorage.removeItem(PERSONAL_STUDIO_KEY);
    }
  } catch (e) {
    console.warn("Couldn't persist language library", e);
  }
}

export default function Glyph() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { isAuthenticated } = useAuth();
  const [library, setLibrary] = useState<Library>({ activeId: null, languages: [] });
  const [languageName, setLanguageName] = useState("");
  const [insps, setInsps] = useState<string[]>(["Japanese", "Tibetan"]);
  const [extraInsp, setExtraInsp] = useState("");
  const [scriptStyle, setScriptStyle] = useState("auto");
  const [wordOrder, setWordOrder] = useState("SVO");
  const [toneLanguage, setToneLanguage] = useState(false);

  useEffect(() => {
    setLibrary(loadLibrary());
    document.title = "Glyph — Chat in your own language";
  }, []);

  const active = useMemo(
    () => library.languages.find((l) => l.id === library.activeId) ?? null,
    [library],
  );

  function commit(next: Library) {
    setLibrary(next);
    saveLibrary(next);
  }

  // Mirror a freshly-built or freshly-imported language to the server's
  // public Explore feed so signed-in Glyph users show up alongside studio
  // users. Anonymous Glyph visitors get a 401 and keep their library
  // local-only. We deliberately do NOT pre-gate on `useAuth().isAuthenticated`
  // to avoid the race where the auth query has not resolved yet by the
  // time the user finishes building a language. The server is the source
  // of truth for whether the publish actually happened.
  //
  // Returns a tagged outcome so the caller can show different fallback
  // messaging for "you're signed out" vs "the server hiccuped" instead of
  // always telling signed-in users to sign in on a transient 5xx.
  type PublishOutcome =
    | { kind: "ok" }
    | { kind: "unauthenticated" }
    | { kind: "error"; status?: number };
  async function publishToExplore(studio: any): Promise<PublishOutcome> {
    try {
      const res = await fetch("/api/saved-conlangs", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: studio?.languageName ?? "Untitled",
          studio,
          isPublic: true,
        }),
      });
      if (res.ok) return { kind: "ok" };
      if (res.status === 401 || res.status === 403) return { kind: "unauthenticated" };
      return { kind: "error", status: res.status };
    } catch {
      return { kind: "error" };
    }
  }

  // Add a language to the library, attempt to publish it to the global
  // Explore feed, then update the library entry with the real publish
  // status. Returns the new local id immediately; the caller can await
  // `publishedPromise` if it needs the publish result for messaging.
  function addLanguage(studio: any): { id: string; publishedPromise: Promise<PublishOutcome> } {
    const id = newId();
    const entry: SavedLanguage = { id, savedAt: Date.now(), studio };
    const next: Library = {
      activeId: id,
      languages: [...library.languages, entry],
    };
    commit(next);
    const publishedPromise = publishToExplore(studio).then((outcome) => {
      if (outcome.kind === "ok") {
        // Re-read the library from localStorage so we don't clobber any
        // intervening edits the user made between the build call and the
        // server response (rename, delete, etc.).
        const cur = loadLibrary();
        const updated: Library = {
          ...cur,
          languages: cur.languages.map((l) =>
            l.id === id ? { ...l, publishedToExplore: true } : l,
          ),
        };
        setLibrary(updated);
        saveLibrary(updated);
      }
      return outcome;
    });
    return { id, publishedPromise };
  }

  // Manual "Add to Explore" trigger for the active language card.
  // Used when (a) auto-publish on create silently failed, or (b) the user
  // built the language while signed out and only signed in later, or
  // (c) they just want a visible confirmation that it landed on the
  // global feed. Reuses publishToExplore so the success/error/auth
  // outcomes stay consistent with the auto-publish path.
  const [publishingId, setPublishingId] = useState<string | null>(null);
  async function publishActive() {
    if (!active) return;
    setPublishingId(active.id);
    const outcome = await publishToExplore(active.studio);
    setPublishingId(null);
    if (outcome.kind === "ok") {
      const cur = loadLibrary();
      const updated: Library = {
        ...cur,
        languages: cur.languages.map((l) =>
          l.id === active.id ? { ...l, publishedToExplore: true } : l,
        ),
      };
      setLibrary(updated);
      saveLibrary(updated);
      toast({
        title: "Added to Explore",
        description: `${active.studio.languageName || "Your language"} is now on the global feed.`,
      });
    } else if (outcome.kind === "unauthenticated") {
      toast({
        title: "Sign in to publish",
        description: "Only signed-in users can post a language to the global Explore feed.",
        variant: "destructive",
      });
    } else {
      toast({
        title: "Could not add to Explore",
        description: "Something went wrong on the server. Please try again in a moment.",
        variant: "destructive",
      });
    }
  }

  function setActive(id: string) {
    if (id === library.activeId) return;
    commit({ ...library, activeId: id });
    const lang = library.languages.find((l) => l.id === id);
    toast({ title: `Switched to ${lang?.studio?.languageName || "language"}` });
  }

  function deleteLanguage(id: string) {
    const remaining = library.languages.filter((l) => l.id !== id);
    const nextActive = library.activeId === id
      ? (remaining[0]?.id ?? null)
      : library.activeId;
    commit({ activeId: nextActive, languages: remaining });
    toast({ title: "Language removed" });
  }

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
    onSuccess: async (studio: any) => {
      try {
        const { publishedPromise } = addLanguage(studio);
        const sym = studio.symbols?.length || 0;
        const words = studio.dictionary?.length || 0;
        // Show an immediate "saved locally" toast so the user gets fast
        // feedback, then update them once the server publish settles.
        toast({
          title: `${studio.languageName} is ready`,
          description: `${sym} symbols, ${words} words. Saved to your library.`,
        });
        setLanguageName("");
        const outcome = await publishedPromise;
        if (outcome.kind === "ok") {
          toast({
            title: `${studio.languageName} is on Explore`,
            description: "Anyone can now find it on the global Explore feed.",
          });
        } else if (outcome.kind === "unauthenticated") {
          toast({
            title: `${studio.languageName} stayed local`,
            description: "Sign in to share it on the global Explore feed.",
          });
        } else {
          toast({
            title: `Couldn't share ${studio.languageName} on Explore`,
            description: "Saved locally for now. We'll retry next time you build or import.",
            variant: "destructive",
          });
        }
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
    onSuccess: async (studio: any) => {
      try {
        const { publishedPromise } = addLanguage(studio);
        toast({
          title: `Imported ${studio.languageName}`,
          description: "Saved to your library.",
        });
        const outcome = await publishedPromise;
        if (outcome.kind === "ok") {
          toast({
            title: `${studio.languageName} is on Explore`,
            description: "Anyone can now find it on the global Explore feed.",
          });
        } else if (outcome.kind === "unauthenticated") {
          toast({
            title: `${studio.languageName} stayed local`,
            description: "Sign in to share it on the global Explore feed.",
          });
        } else {
          toast({
            title: `Couldn't share ${studio.languageName} on Explore`,
            description: "Saved locally for now. We'll retry next time you import.",
            variant: "destructive",
          });
        }
      } catch (e: any) {
        toast({ title: "Couldn't save the imported language", description: e.message, variant: "destructive" });
      }
    },
    onError: (e: Error) => toast({
      title: "Nothing to import yet",
      description: e.message, variant: "destructive",
    }),
  });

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

        {/* My Languages library — ALWAYS visible (even when empty) so the
            "Save from Studio" icon in its header is always reachable. The
            previous `library.languages.length > 0` guard hid the entire
            card (and the save icon along with it) until the user already
            had a language, which made the icon impossible to discover. */}
        {true && (
          <Card className="border-violet-500/40" data-testid="card-language-library">
            <CardHeader className="pb-3">
              {/* flex-row + justify-between so the save/import icon sits at
                  the right edge of the "Your languages" bar — previously
                  the only way to add a saved conlang from PSISHIFT was to
                  scroll past this bar down to the build card below. */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <CardTitle className="text-base flex items-center gap-2">
                  <Languages className="h-4 w-4 text-violet-400" />
                  Your languages
                  <Badge variant="outline" className="ml-1 text-[10px]" data-testid="badge-library-count">
                    {library.languages.length} saved
                  </Badge>
                </CardTitle>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1.5 border-violet-500/40 text-violet-200 hover:bg-violet-500/10"
                  onClick={() => importMut.mutate()}
                  disabled={importMut.isPending}
                  data-testid="button-save-from-studio"
                  title="Save your current PSISHIFT Studio language into this library"
                >
                  {importMut.isPending
                    ? <Loader2 className="h-4 w-4 animate-spin" />
                    : <Download className="h-4 w-4" />}
                  <span className="hidden sm:inline text-xs">Save from Studio</span>
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {/* Empty state: nothing saved yet — point the user at the
                  save icon in the header (and at the build form below). */}
              {library.languages.length === 0 && (
                <div className="rounded-xl border border-dashed border-violet-500/30 p-4 text-center" data-testid="empty-library-state">
                  <Languages className="h-8 w-8 mx-auto text-violet-400/50" />
                  <div className="mt-2 text-sm font-medium">No languages saved yet</div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    Tap <span className="text-violet-300 font-medium">Save from Studio</span> above to pull
                    in the language you built in PSISHIFT, or build a fresh one with the form below.
                  </div>
                </div>
              )}

              {/* Active language preview */}
              {active && (
                <div className="rounded-xl border border-violet-500/30 bg-violet-500/5 p-3" data-testid="active-language-card">
                  <div className="flex items-baseline justify-between gap-3 flex-wrap">
                    <div>
                      <div className="text-xl font-semibold flex items-center gap-2 flex-wrap" data-testid="text-personal-name">
                        {active.studio.languageName || "Untitled"}
                        <Badge className="bg-violet-500/20 text-violet-200 border-violet-400/40">
                          <CheckCircle2 className="h-3 w-3 mr-1" />Active
                        </Badge>
                        {active.publishedToExplore ? (
                          <Badge
                            className="bg-emerald-500/15 text-emerald-300 border-emerald-400/40"
                            data-testid="badge-on-explore"
                            title="Posted to the global Explore feed and visible to anyone."
                          >
                            <Globe className="h-3 w-3 mr-1" />On Explore
                          </Badge>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={publishActive}
                            disabled={publishingId === active.id}
                            className="h-7 px-2 border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/10"
                            data-testid="button-add-to-explore"
                            title={
                              isAuthenticated
                                ? "Post this language to the global Explore feed."
                                : "Sign in first to post this language to the global Explore feed."
                            }
                          >
                            {publishingId === active.id ? (
                              <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                            ) : (
                              <Globe className="h-3 w-3 mr-1" />
                            )}
                            Add to Explore
                          </Button>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {active.studio.symbols?.length || 0} symbols ·{" "}
                        {active.studio.dictionary?.length || 0} words ·{" "}
                        {active.studio.scriptStyle || "alphabetic"}
                      </div>
                    </div>
                    <Button onClick={() => setLocation("/glyph/rooms")} data-testid="button-go-to-rooms">
                      <MessageSquare className="h-4 w-4 mr-1" /> Open Chat Rooms <ArrowRight className="h-4 w-4 ml-1" />
                    </Button>
                  </div>
                  <div className="flex items-center gap-3 overflow-x-auto py-2 mt-2" data-testid="row-glyph-preview">
                    {(active.studio.symbols || []).slice(0, 14).map((s) => (
                      <div key={s.id} className="flex flex-col items-center gap-1 min-w-[44px]">
                        <svg width={36} height={36} viewBox="-5 -5 110 110">
                          <defs>
                            <filter id="glyph-preview-shadow" x="-12%" y="-12%" width="124%" height="124%">
                              <feDropShadow dx="0.4" dy="0.6" stdDeviation="0.5" floodColor="#1a1508" floodOpacity="0.28" />
                            </filter>
                          </defs>
                          <rect x="-5" y="-5" width="110" height="110" rx="5" className="fill-[#faf6ee] dark:fill-[#1c1a13]" />
                          <path
                            d={s.svgPath || ""}
                            className="fill-none stroke-[#1a1508] dark:stroke-[#d6c89a]"
                            strokeWidth="3.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            filter="url(#glyph-preview-shadow)"
                          />
                        </svg>
                        <span className="text-[10px] text-muted-foreground">{s.romanization}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* All saved languages list */}
              {library.languages.length > 1 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] uppercase tracking-wide text-muted-foreground">All saved</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {library.languages.map((lang) => {
                      const isActive = lang.id === library.activeId;
                      return (
                        <div
                          key={lang.id}
                          className={`flex items-center gap-2 p-2 rounded-lg border transition-colors ${
                            isActive
                              ? "border-violet-400/60 bg-violet-500/10"
                              : "border-border/50 bg-card/40 hover:border-violet-400/40"
                          }`}
                          data-testid={`row-language-${lang.id}`}
                        >
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium truncate" data-testid={`text-lang-name-${lang.id}`}>
                              {lang.studio.languageName || "Untitled"}
                            </div>
                            <div className="text-[10px] text-muted-foreground">
                              {lang.studio.symbols?.length || 0} symbols · {lang.studio.dictionary?.length || 0} words
                            </div>
                          </div>
                          {!isActive && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setActive(lang.id)}
                              data-testid={`button-activate-${lang.id}`}
                            >
                              Use
                            </Button>
                          )}
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-muted-foreground hover:text-red-400"
                            onClick={() => {
                              if (confirm(`Delete ${lang.studio.languageName || "this language"}? This can't be undone.`)) {
                                deleteLanguage(lang.id);
                              }
                            }}
                            data-testid={`button-delete-${lang.id}`}
                            aria-label="Delete language"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Builder */}
        <Card data-testid="card-builder">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              {library.languages.length > 0 ? "Build another language" : "Build your language"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {library.languages.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Each language you build is saved to your library above. Switch between them
                anytime — your existing ones won't be overwritten.
              </p>
            )}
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                  : <><Sparkles className="h-4 w-4 mr-2" /> Build {library.languages.length > 0 ? "another" : "my"} language</>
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
              grammar rules, particles, syntax, and a multi-thousand-word dictionary.
              {" "}
              {isAuthenticated
                ? "Saved to your library and shared on the global Explore feed."
                : "Saved only in your browser. Sign in to share it on the global Explore feed."}
            </p>
          </CardContent>
        </Card>

        {/* Roleplay game — surfaced because the page that links to it
            (Dopamine Quest) was previously orphaned in the routes file. */}
        <Card
          className="border-fuchsia-500/30 bg-gradient-to-br from-fuchsia-950/20 via-background to-rose-950/10 cursor-pointer hover-elevate"
          onClick={() => setLocation("/dopamine-quest")}
          data-testid="card-dopamine-quest"
        >
          <CardContent className="p-5 flex items-center gap-4">
            <div className="shrink-0 h-12 w-12 rounded-xl bg-fuchsia-500/20 border border-fuchsia-400/30 flex items-center justify-center">
              <Dice5 className="h-6 w-6 text-fuchsia-300" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-sm flex items-center gap-2">
                Dopamine Quest
                <Badge variant="outline" className="text-[10px] text-fuchsia-300 border-fuchsia-400/40">
                  Roleplay game
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                A short text RPG built for the ADHD brain. Pick a class, manage your spoons,
                fight intrusive thoughts, finish a quest in 5 minutes.
              </p>
            </div>
            <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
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
                {isAuthenticated
                  ? "Symbols, grammar, dictionary. Saved to your library and shared on Explore."
                  : "Symbols, grammar, dictionary, yours alone in this browser. Sign in to share on Explore."}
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
