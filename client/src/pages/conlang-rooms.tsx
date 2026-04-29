// Conlang chat rooms — lobby + per-room view.
//
// Two routes share this file:
//   /conlang-rooms          → lobby (create/join rooms)
//   /conlang-rooms/:roomId  → live chat room
//
// Key design points the user asked for:
//   • Each message shows WHICH conlang the sender is speaking. Click that
//     badge to inspect the sender's full vocab/grammar/syntax in a side
//     sheet — even if you have no idea what their language is.
//   • The composer keyboard renders YOUR conlang's symbols/dictionary.
//   • Messages embed the sender's glyphs (svgPath + romanization), so a
//     recipient with a totally different conlang can still read them.

import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useRoute, useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Separator } from "@/components/ui/separator";
import {
  Loader2, Send, Delete, ArrowLeft, Users, Plus, Languages, BookOpen, Volume2, Sparkles,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { speak } from "@/lib/conlang-tts";

// ── Types matching server/conlang-rooms.ts ────────────────────────────────

interface StudioSymbol {
  id: string; romanization: string; meaning: string; phoneme: string;
  ttsText: string; category: string; strokes: any[]; svgPath: string;
}
interface DictionaryEntry {
  id: string; word: string; english: string; level: number;
  partOfSpeech: string; pronunciation: string; symbolIds: string[];
  example: { conlang: string; english: string };
}
interface ConlangStudioData {
  id: string; languageName: string; ttsLang: string; scriptName?: string;
  symbols: StudioSymbol[]; dictionary: DictionaryEntry[]; status: string;
}

type MsgToken =
  | { kind: "symbol"; romanization: string; meaning: string; svgPath: string }
  | { kind: "word"; word: string; english: string; symbols: { romanization: string; svgPath: string }[] }
  | { kind: "space" };

interface RoomMessage {
  id: string; senderId: string; conlangText: string; englishGloss: string;
  tokens: MsgToken[]; sentAt: number;
}

interface RoomMember {
  userId: string; displayName: string; snapshotId: string; joinedAt: number;
  languageName: string; scriptName?: string; scriptStyle?: string;
  wordOrder?: string; toneLanguage?: boolean; ttsLang: string;
  languageDescription: string; phonologyNotes: string; inspirations: string[];
  symbolCount: number; wordCount: number; grammarCount: number;
}

interface RoomView {
  id: string; name: string; createdAt: number;
  members: RoomMember[]; messages: RoomMessage[];
}

interface RoomListEntry {
  id: string; name: string; createdAt: number; memberCount: number;
  messageCount: number; lastActivityAt: number;
  languages: Array<{
    snapshotId: string;
    languageName: string;
    displayName: string;
    scriptName?: string;
    ttsLang: string;
  }>;
}

interface LanguageDirectoryEntry {
  key: string;
  snapshotId: string;
  languageName: string;
  displayName: string;
  scriptName?: string;
  scriptStyle?: string;
  wordOrder?: string;
  toneLanguage?: boolean;
  inspirations: string[];
  ttsLang: string;
  symbolCount: number;
  wordCount: number;
  grammarCount: number;
  rooms: Array<{ id: string; name: string; messageCount: number; lastActivityAt: number }>;
  lastActivityAt: number;
}

// ── Local identity ────────────────────────────────────────────────────────

function getLocalIdentity(): { userId: string; displayName: string } {
  let userId = localStorage.getItem("conlangUserId") || "";
  if (!userId) {
    userId = (crypto as any).randomUUID
      ? (crypto as any).randomUUID()
      : `u-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem("conlangUserId", userId);
  }
  // Auto-fill a friendly default name on first visit so the Join button is
  // never silently disabled for "no name set". The user can rename anytime
  // in the identity card; we only seed when there is no saved value at all.
  let displayName = localStorage.getItem("conlangDisplayName") || "";
  if (!displayName.trim()) {
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    displayName = `Guest-${suffix}`;
    localStorage.setItem("conlangDisplayName", displayName);
  }
  return { userId, displayName };
}

// Glyph stores each visitor's personal conlang in localStorage so two
// strangers who both visit /glyph end up with two genuinely different
// languages, instead of sharing the single PSISHIFT studio file. Returns
// null if the visitor hasn't built or imported one yet, in which case the
// page falls back to the global studio (signed-in PSISHIFT users).
const PERSONAL_STUDIO_KEY = "glyphPersonalStudio";
function getPersonalStudio(): ConlangStudioData | null {
  try {
    const raw = localStorage.getItem(PERSONAL_STUDIO_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.symbols) || parsed.symbols.length === 0) return null;
    return parsed as ConlangStudioData;
  } catch { return null; }
}

// ── Glyph rendering (server-supplied svgPath, no need to know the schema) ─

function PathGlyph({ svgPath, size = 26, filled = false }: { svgPath: string; size?: number; filled?: boolean }) {
  if (!svgPath) return null;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className="overflow-visible">
      <path
        d={svgPath}
        stroke="currentColor"
        strokeWidth="3"
        fill={filled ? "currentColor" : "none"}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StudioSymbolGlyph({ symbol, size = 26 }: { symbol: StudioSymbol; size?: number }) {
  const filled = (symbol as any).strokes?.some(
    (s: any) => s.type === "dot" || s.type === "loop" || s.type === "mark"
  );
  return <PathGlyph svgPath={symbol.svgPath} size={size} filled={!!filled} />;
}

// ── Message rendering ─────────────────────────────────────────────────────

function MessageBubble({
  message, sender, mine, onInspectLanguage,
}: {
  message: RoomMessage;
  sender: RoomMember | undefined;
  mine: boolean;
  onInspectLanguage: (t: InspectTarget) => void;
}) {
  const langLabel = sender?.languageName ?? "Unknown language";
  const speakable = useMemo(() => message.englishGloss?.trim() || message.conlangText?.trim() || "", [message]);
  return (
    <div
      className={`flex ${mine ? "justify-end" : "justify-start"}`}
      data-testid={`message-${message.id}`}
    >
      <div className={`max-w-[85%] flex flex-col gap-1 ${mine ? "items-end" : "items-start"}`}>
        {/* Sender + clickable language badge — even users with a totally
            different conlang need to know who is speaking what. */}
        <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
          <span className="font-medium" data-testid={`text-sender-${message.id}`}>
            {sender?.displayName ?? "Unknown user"}
          </span>
          <button
            type="button"
            onClick={() => sender && onInspectLanguage({
              snapshotId: sender.snapshotId,
              languageName: sender.languageName,
              byline: `${sender.displayName}'s constructed language`,
              scriptName: sender.scriptName,
            })}
            disabled={!sender}
            className="inline-flex items-center gap-1 rounded-full border border-violet-400/50 bg-violet-400/10 px-2 py-0.5 text-violet-700 dark:text-violet-300 hover-elevate active-elevate-2 disabled:opacity-50"
            title="Click to view this language's vocab, grammar, and syntax"
            data-testid={`button-inspect-language-${message.id}`}
          >
            <Languages className="h-3 w-3" />
            <span className="font-medium">{langLabel}</span>
          </button>
        </div>

        <Card
          className={`px-3 py-2 ${mine ? "bg-violet-500/15 border-violet-500/30" : "bg-card/80"}`}
        >
          <CardContent className="p-0">
            {/* Glyph row — always render the embedded svgPaths so the
                recipient can SEE the sender's writing. */}
            {message.tokens.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 mb-1.5" data-testid={`glyphs-${message.id}`}>
                {message.tokens.map((t, i) => {
                  if (t.kind === "space") return <span key={i} className="w-2" />;
                  if (t.kind === "symbol") {
                    return (
                      <span key={i} className="inline-flex items-center text-foreground" title={`${t.romanization} • ${t.meaning}`}>
                        <PathGlyph svgPath={t.svgPath} size={26} />
                      </span>
                    );
                  }
                  // word
                  return (
                    <span
                      key={i}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-border/60 bg-background/40"
                      title={`${t.word} → ${t.english}`}
                    >
                      {t.symbols.map((s, j) => (
                        <span key={j} className="text-foreground">
                          <PathGlyph svgPath={s.svgPath} size={22} />
                        </span>
                      ))}
                    </span>
                  );
                })}
              </div>
            )}
            {/* Romanized + English gloss */}
            <div className="text-sm font-medium text-foreground" data-testid={`text-conlang-${message.id}`}>
              {message.conlangText || <span className="italic text-muted-foreground">(glyphs only)</span>}
            </div>
            {message.englishGloss && message.englishGloss.trim() !== message.conlangText.trim() && (
              <div className="text-xs text-muted-foreground mt-0.5" data-testid={`text-english-${message.id}`}>
                ≈ {message.englishGloss}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="flex items-center gap-2 px-1 text-[10px] text-muted-foreground">
          <span>{new Date(message.sentAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
          {speakable && (
            <button
              type="button"
              onClick={() => speak(speakable, sender?.ttsLang || "en-US")}
              className="inline-flex items-center gap-1 hover:text-foreground"
              title={`Speak (${sender?.ttsLang || "en-US"})`}
              data-testid={`button-speak-${message.id}`}
            >
              <Volume2 className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Side sheet that shows another user's full language ────────────────────
// Decoupled from RoomMember so the lobby's Languages tab can open it for
// any snapshot, not just for a sender in the current room.

interface InspectTarget {
  snapshotId: string;
  languageName: string;
  byline?: string;       // e.g. "Alex's constructed language"
  scriptName?: string;
}

function LanguageInspector({
  target, open, onClose,
}: { target: InspectTarget | null; open: boolean; onClose: () => void }) {
  // Lazy-load preview only when the sheet is open AND we have a snapshotId.
  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/conlang-snapshots", target?.snapshotId],
    enabled: !!(open && target?.snapshotId),
    staleTime: 30_000,
  });
  const [search, setSearch] = useState("");
  const [dictPage, setDictPage] = useState<{ entries: any[]; total: number } | null>(null);
  const [dictLoading, setDictLoading] = useState(false);

  // Reset search when target changes
  useEffect(() => {
    setSearch("");
    setDictPage(null);
  }, [target?.snapshotId]);

  // Lazy-fetch dictionary page when search changes (debounced)
  useEffect(() => {
    if (!open || !target?.snapshotId) return;
    const t = setTimeout(async () => {
      setDictLoading(true);
      try {
        const url = `/api/conlang-snapshots/${target.snapshotId}/dictionary?limit=200${
          search.trim() ? `&search=${encodeURIComponent(search.trim())}` : ""
        }`;
        const r = await fetch(url);
        if (r.ok) setDictPage(await r.json());
      } finally {
        setDictLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [search, open, target?.snapshotId]);

  return (
    <Sheet open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="right" className="w-full sm:max-w-xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle data-testid="text-inspector-title">
            {target?.languageName ?? "Language"}
          </SheetTitle>
          <SheetDescription>
            {target?.byline ?? ""}
            {target?.scriptName ? ` — script: ${target.scriptName}` : ""}
          </SheetDescription>
        </SheetHeader>

        {isLoading || !data ? (
          <div className="py-8 flex justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <Tabs defaultValue="overview" className="mt-4">
            <TabsList className="w-full grid grid-cols-5">
              <TabsTrigger value="overview" data-testid="tab-overview">Overview</TabsTrigger>
              <TabsTrigger value="alphabet" data-testid="tab-alphabet">Alphabet</TabsTrigger>
              <TabsTrigger value="dictionary" data-testid="tab-dictionary">Vocab</TabsTrigger>
              <TabsTrigger value="grammar" data-testid="tab-grammar">Grammar</TabsTrigger>
              <TabsTrigger value="syntax" data-testid="tab-syntax">Syntax</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="mt-3 space-y-3 text-sm">
              <div>
                <div className="text-xs text-muted-foreground">Description</div>
                <p className="mt-1">{data.languageDescription || "(no description)"}</p>
              </div>
              <Separator />
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div><div className="text-muted-foreground">Script style</div><div className="font-medium">{data.scriptStyle || "—"}</div></div>
                <div><div className="text-muted-foreground">Word order</div><div className="font-medium">{data.wordOrder || "—"}</div></div>
                <div><div className="text-muted-foreground">Tonal</div><div className="font-medium">{data.toneLanguage ? "Yes" : "No"}</div></div>
                <div><div className="text-muted-foreground">TTS voice</div><div className="font-medium">{data.ttsLang || "—"}</div></div>
                <div className="col-span-2"><div className="text-muted-foreground">Inspirations</div><div className="font-medium">{(data.inspirations || []).join(", ") || "—"}</div></div>
              </div>
              {data.phonologyNotes && (
                <>
                  <Separator />
                  <div>
                    <div className="text-xs text-muted-foreground">Phonology notes</div>
                    <p className="mt-1 text-xs whitespace-pre-wrap">{data.phonologyNotes}</p>
                  </div>
                </>
              )}
            </TabsContent>

            <TabsContent value="alphabet" className="mt-3">
              <div className="text-xs text-muted-foreground mb-2">{(data.symbols || []).length} symbols</div>
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                {(data.symbols || []).map((s: any) => (
                  <Card key={s.id} className="p-2 flex flex-col items-center gap-1 text-center" data-testid={`inspect-symbol-${s.id}`}>
                    <PathGlyph svgPath={s.svgPath} size={36} />
                    <div className="text-xs font-medium">{s.romanization}</div>
                    <div className="text-[10px] text-muted-foreground line-clamp-1">{s.meaning}</div>
                  </Card>
                ))}
              </div>
            </TabsContent>

            <TabsContent value="dictionary" className="mt-3">
              <Input
                placeholder="Search words or English meanings…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="mb-2"
                data-testid="input-dict-search"
              />
              {dictLoading ? (
                <div className="py-6 flex justify-center"><Loader2 className="h-4 w-4 animate-spin" /></div>
              ) : (
                <>
                  <div className="text-xs text-muted-foreground mb-2">
                    {dictPage ? `${dictPage.entries.length} of ${dictPage.total} entries` : `${data.totalWords ?? (data.dictionaryPreview?.length ?? 0)} entries`}
                  </div>
                  <div className="space-y-1">
                    {((dictPage?.entries) ?? data.dictionaryPreview ?? []).map((w: any) => (
                      <div key={w.id} className="flex items-center justify-between gap-3 px-2 py-1.5 rounded border border-border/40 text-sm" data-testid={`inspect-word-${w.id}`}>
                        <div className="flex flex-col">
                          <span className="font-medium">{w.word}</span>
                          <span className="text-[11px] text-muted-foreground">{w.partOfSpeech} · {w.pronunciation}</span>
                        </div>
                        <span className="text-xs text-right text-muted-foreground">{w.english}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </TabsContent>

            <TabsContent value="grammar" className="mt-3 space-y-2">
              <div className="text-xs text-muted-foreground mb-1">{(data.grammar || []).length} grammar rules</div>
              {(data.grammar || []).length === 0 && (
                <div className="text-sm text-muted-foreground italic">No grammar rules generated yet.</div>
              )}
              {(data.grammar || []).map((g: any) => (
                <Card key={g.id} className="p-3" data-testid={`inspect-grammar-${g.id}`}>
                  {/* The studio's grammar schema is { name, rule, description },
                      not { title }. Rule text is the most informative line so
                      it goes first; description provides flavor. */}
                  <div className="text-sm font-medium">{g.name || g.title || "Rule"}</div>
                  {g.rule && <div className="text-xs mt-1">{g.rule}</div>}
                  {g.description && (
                    <div className="text-xs text-muted-foreground mt-1">{g.description}</div>
                  )}
                  {g.example && (
                    <div className="text-xs mt-2 px-2 py-1 rounded bg-background/40 border border-border/40">
                      <span className="font-medium">{g.example.conlang}</span> — {g.example.english}
                    </div>
                  )}
                </Card>
              ))}
              {(data.particles || []).length > 0 && (
                <>
                  <Separator className="my-2" />
                  <div className="text-xs text-muted-foreground">Particles</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(data.particles || []).map((p: any) => (
                      <Badge key={p.id} variant="outline" className="text-xs" data-testid={`inspect-particle-${p.id}`}>
                        {p.word} — {p.function}
                      </Badge>
                    ))}
                  </div>
                </>
              )}
            </TabsContent>

            <TabsContent value="syntax" className="mt-3">
              {!data.syntaxGuide ? (
                <div className="text-sm text-muted-foreground italic">No syntax guide generated yet.</div>
              ) : (
                <div className="space-y-3 text-sm" data-testid="container-syntax-guide">
                  <p>{data.syntaxGuide.overview}</p>
                  <div>
                    <div className="text-xs text-muted-foreground mb-1">Rules</div>
                    <ul className="list-disc pl-5 space-y-1 text-xs">
                      {(data.syntaxGuide.rules || []).map((r: string, i: number) => <li key={i}>{r}</li>)}
                    </ul>
                  </div>
                  {(data.syntaxGuide.examples || []).length > 0 && (
                    <div>
                      <div className="text-xs text-muted-foreground mb-1">Examples</div>
                      <div className="space-y-1.5">
                        {data.syntaxGuide.examples.map((ex: any, i: number) => (
                          <div key={i} className="text-xs px-2 py-1.5 rounded border border-border/40 bg-background/40">
                            <div className="font-medium">{ex.conlang}</div>
                            <div className="text-muted-foreground">{ex.english}</div>
                            {ex.breakdown && <div className="italic text-[10px] mt-0.5">{ex.breakdown}</div>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </TabsContent>
          </Tabs>
        )}
      </SheetContent>
    </Sheet>
  );
}

// ── Lobby (no roomId) ─────────────────────────────────────────────────────

function Lobby() {
  const [location, setLocation] = useLocation();
  const { toast } = useToast();
  const [identity, setIdentity] = useState(getLocalIdentity());
  const [roomName, setRoomName] = useState("");
  const [displayName, setDisplayNameState] = useState(identity.displayName);
  const [personalStudio, setPersonalStudio] = useState<ConlangStudioData | null>(getPersonalStudio());
  const [inspecting, setInspecting] = useState<InspectTarget | null>(null);

  // Glyph users land here without a PSISHIFT account, so we run with NO
  // global-studio dependency when a personal conlang exists in localStorage.
  const isGlyphMode = location.startsWith("/glyph");

  function setDisplayName(v: string) {
    setDisplayNameState(v);
    localStorage.setItem("conlangDisplayName", v);
  }

  const { data, isLoading } = useQuery<{ rooms: RoomListEntry[] }>({
    queryKey: ["/api/conlang-rooms"],
    refetchInterval: 5000,
  });
  // Cross-room directory: every conlang anybody has brought to chat,
  // deduped per (creator × language) so each language is one card.
  const { data: langDir, isLoading: langLoading } = useQuery<{ languages: LanguageDirectoryEntry[] }>({
    queryKey: ["/api/conlang-languages"],
    refetchInterval: 5000,
  });

  // Only fall back to the global studio if the visitor doesn't already have
  // a personal one. Glyph users never need this — keeps the query off the
  // unauth path so it doesn't 401 noisily.
  const { data: globalStudio } = useQuery<ConlangStudioData>({
    queryKey: ["/api/studio/conlang"],
    enabled: !personalStudio && !isGlyphMode,
  });
  const studio = personalStudio || globalStudio;

  const createMut = useMutation({
    mutationFn: async (name: string) => {
      const r = await apiRequest("POST", "/api/conlang-rooms", { name });
      return r.json();
    },
    onSuccess: async (room: any) => {
      // Auto-join the room we just created with the local identity.
      await joinRoomAndGo(room.id);
    },
    onError: (e: Error) => toast({ title: "Couldn't create room", description: e.message, variant: "destructive" }),
  });

  // ── Quick-build: one-tap language generation right from the lobby ────────
  // Many users land here with an empty global studio (name set, but 0
  // symbols/words from a stale reset). They shouldn't have to leave the
  // page and figure out the full studio just to chat. This mutation calls
  // the same `/api/glyph/generate` endpoint Glyph uses, persists the
  // result to localStorage as a personal studio, and unlocks the join
  // buttons in place. If a roomId is passed, we auto-join right after.
  const quickBuildMut = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", "/api/glyph/generate", {
        languageName: undefined, // server picks a fun random name
        inspirations: ["poetic", "minimal"],
        scriptStyle: "alphabetic",
        wordOrder: "SVO",
        toneLanguage: false,
        symbolCount: 28,
      });
      return r.json();
    },
    onSuccess: (studio: ConlangStudioData & { languageName?: string }) => {
      try {
        localStorage.setItem(PERSONAL_STUDIO_KEY, JSON.stringify(studio));
        setPersonalStudio(studio as ConlangStudioData);
        toast({
          title: `${studio.languageName || "Your language"} is ready`,
          description: `${studio.symbols?.length || 0} symbols, ${studio.dictionary?.length || 0} words. You can join rooms now.`,
        });
      } catch (e: any) {
        toast({ title: "Couldn't save your language", description: e.message, variant: "destructive" });
      }
    },
    onError: (e: Error) => toast({
      title: "Couldn't build a language",
      description: e.message, variant: "destructive",
    }),
  });

  async function joinRoomAndGo(roomId: string) {
    if (!displayName.trim()) {
      toast({ title: "Pick a display name first", description: "So others know who's speaking." });
      return;
    }
    try {
      const r = await apiRequest("POST", `/api/conlang-rooms/${roomId}/join`, {
        userId: identity.userId,
        displayName: displayName.trim(),
        // Send the personal conlang from localStorage if we have one. The
        // server prefers it over the global studio, so each Glyph visitor
        // truly chats in their own language.
        ...(personalStudio ? { personalStudio } : {}),
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body?.error || "Join failed");
      queryClient.invalidateQueries({ queryKey: ["/api/conlang-rooms", roomId] });
      const dest = isGlyphMode ? `/glyph/rooms/${roomId}` : `/conlang-rooms/${roomId}`;
      setLocation(dest);
    } catch (e: any) {
      toast({ title: "Couldn't join room", description: e.message, variant: "destructive" });
    }
  }

  const myLanguage = studio?.languageName?.trim() || "Unnamed language";
  const symbolCount = studio?.symbols?.length || 0;
  const wordCount = studio?.dictionary?.length || 0;

  return (
    <div className="min-h-screen bg-background p-4 sm:p-6">
      <div className="max-w-3xl mx-auto space-y-4">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href={isGlyphMode ? "/glyph" : "/"}>
              <Button variant="ghost" size="sm" data-testid="link-home">
                <ArrowLeft className="h-4 w-4 mr-1" /> {isGlyphMode ? "Glyph" : "Home"}
              </Button>
            </Link>
            <h1 className="text-2xl font-semibold" data-testid="text-page-title">
              {isGlyphMode ? "Glyph Chat Rooms" : "Conlang Chat Rooms"}
            </h1>
          </div>
          <Link href={isGlyphMode ? "/glyph" : "/conlang-studio"}>
            <Button variant="outline" size="sm" data-testid="link-studio">
              {isGlyphMode ? "My Language" : "Open Studio"}
            </Button>
          </Link>
        </header>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Your identity in chat</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="text-xs text-muted-foreground mb-1">Display name (visible to others)</div>
                <Input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Alex"
                  maxLength={40}
                  data-testid="input-display-name"
                />
              </div>
              <div>
                <div className="text-xs text-muted-foreground mb-1">Your conlang (snapshotted on join)</div>
                <div className="px-3 py-2 rounded border border-border/60 bg-card/40 text-sm flex items-center gap-2" data-testid="text-my-language">
                  <Languages className="h-4 w-4 text-violet-500" />
                  <span className="font-medium">{myLanguage}</span>
                  <span className="text-xs text-muted-foreground">· {symbolCount} symbols · {wordCount} words</span>
                </div>
              </div>
            </div>
            {symbolCount === 0 && (
              <div className="space-y-2" data-testid="text-no-language-warning">
                <div className="text-xs text-amber-600 dark:text-amber-400">
                  You don't have a language with any symbols yet, so the join buttons are turned off.
                  Build one in one tap and chat right away, or open the full studio to design every detail.
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Button
                    size="sm"
                    onClick={() => quickBuildMut.mutate()}
                    disabled={quickBuildMut.isPending}
                    data-testid="button-quick-build-language"
                  >
                    {quickBuildMut.isPending
                      ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Building your language…</>
                      : <><Sparkles className="h-4 w-4 mr-1" /> Quick-build a language for me</>}
                  </Button>
                  <Link href={isGlyphMode ? "/glyph" : "/conlang-studio"}>
                    <Button size="sm" variant="outline" data-testid="link-open-studio-from-warning">
                      {isGlyphMode ? "Build one in Glyph" : "Open the studio"}
                    </Button>
                  </Link>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Create-room card — surfaced above the tabs because the user
            asked for a clear "make my own room with my conlang" path.
            The label spells out which conlang the room will use, so it's
            obvious that the room is keyed to *your* language. */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Plus className="h-4 w-4" /> Start a new room with your language
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder={`Room name (e.g. '${myLanguage} chat')`}
                maxLength={80}
                data-testid="input-room-name"
              />
              <Button
                onClick={() => createMut.mutate(roomName.trim() || `${myLanguage} chat`)}
                disabled={createMut.isPending || symbolCount === 0}
                data-testid="button-create-room"
              >
                {createMut.isPending ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Plus className="h-4 w-4 mr-1" />}
                Create & join
              </Button>
            </div>
            {symbolCount > 0 && (
              <p className="text-xs text-muted-foreground" data-testid="text-create-hint">
                Your room will speak <span className="font-medium text-foreground">{myLanguage}</span>
                {" "}({symbolCount} symbols, {wordCount} words). Friends who join can bring their own conlang
                and you'll see each other's glyphs in real time.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Browse tab: rooms vs. languages. The user asked for both views —
            "make available rooms based on created user conlang" maps to the
            Languages tab, where each card lets you inspect the full
            alphabet/dictionary/grammar/syntax and jump into a room using it. */}
        <Tabs defaultValue="rooms">
          <TabsList className="grid grid-cols-2 w-full">
            <TabsTrigger value="rooms" data-testid="tab-browse-rooms">
              <Users className="h-4 w-4 mr-1" /> Rooms ({data?.rooms?.length ?? 0})
            </TabsTrigger>
            <TabsTrigger value="languages" data-testid="tab-browse-languages">
              <Languages className="h-4 w-4 mr-1" /> Languages ({langDir?.languages?.length ?? 0})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="rooms" className="mt-3">
            <Card>
              <CardContent className="p-3">
                {isLoading ? (
                  <div className="py-6 flex justify-center"><Loader2 className="h-4 w-4 animate-spin" /></div>
                ) : !data?.rooms?.length ? (
                  <div className="text-sm text-muted-foreground italic" data-testid="text-no-rooms">
                    No rooms yet. Create one above and share the URL with a friend.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {data.rooms.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 rounded border border-border/60 hover-elevate"
                        data-testid={`room-row-${r.id}`}
                      >
                        <div className="flex flex-col min-w-0 flex-1">
                          <div className="font-medium truncate">{r.name}</div>
                          <div className="text-xs text-muted-foreground truncate">
                            {r.memberCount} member{r.memberCount === 1 ? "" : "s"}
                            {r.messageCount > 0 && <> · {r.messageCount} messages</>}
                          </div>
                          {r.languages.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 mt-1.5" data-testid={`room-langs-${r.id}`}>
                              {r.languages.map((lang) => (
                                <button
                                  key={lang.snapshotId}
                                  type="button"
                                  onClick={() => setInspecting({
                                    snapshotId: lang.snapshotId,
                                    languageName: lang.languageName,
                                    byline: `${lang.displayName}'s constructed language`,
                                    scriptName: lang.scriptName,
                                  })}
                                  className="inline-flex items-center gap-1 rounded-full border border-violet-400/50 bg-violet-400/10 px-2 py-0.5 text-[11px] text-violet-700 dark:text-violet-300 hover-elevate active-elevate-2"
                                  title={`Inspect ${lang.languageName} (alphabet, dictionary, grammar, syntax)`}
                                  data-testid={`button-room-lang-${r.id}-${lang.snapshotId}`}
                                >
                                  <Languages className="h-3 w-3" />
                                  <span className="font-medium">{lang.languageName}</span>
                                  <BookOpen className="h-3 w-3 opacity-60" />
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        <Button
                          size="sm"
                          onClick={() => joinRoomAndGo(r.id)}
                          disabled={symbolCount === 0}
                          data-testid={`button-join-${r.id}`}
                        >
                          Join
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="languages" className="mt-3">
            <Card>
              <CardContent className="p-3">
                {langLoading ? (
                  <div className="py-6 flex justify-center"><Loader2 className="h-4 w-4 animate-spin" /></div>
                ) : !langDir?.languages?.length ? (
                  <div className="text-sm text-muted-foreground italic" data-testid="text-no-languages">
                    No conlangs in chat yet. The first time someone joins a room, their language shows up here.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {langDir.languages.map((lang) => {
                      const topRoom = lang.rooms[0];
                      return (
                        <Card
                          key={lang.key}
                          className="p-3 flex flex-col gap-2 hover-elevate"
                          data-testid={`lang-card-${lang.key}`}
                        >
                          <div className="flex items-start gap-2">
                            <Languages className="h-4 w-4 text-violet-500 mt-0.5 shrink-0" />
                            <div className="min-w-0 flex-1">
                              <div className="font-medium truncate" data-testid={`lang-name-${lang.key}`}>
                                {lang.languageName}
                              </div>
                              <div className="text-[11px] text-muted-foreground truncate">
                                by {lang.displayName}
                                {lang.scriptStyle && <> · {lang.scriptStyle}</>}
                                {lang.wordOrder && <> · {lang.wordOrder}</>}
                              </div>
                            </div>
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {lang.symbolCount} symbols · {lang.wordCount} words · {lang.grammarCount} rules
                          </div>
                          {lang.inspirations.length > 0 && (
                            <div className="text-[11px] text-muted-foreground italic truncate">
                              inspired by {lang.inspirations.slice(0, 4).join(", ")}
                            </div>
                          )}
                          <div className="text-[11px] text-muted-foreground">
                            in {lang.rooms.length} room{lang.rooms.length === 1 ? "" : "s"}
                            {topRoom && <>: <span className="font-medium text-foreground">{topRoom.name}</span></>}
                          </div>
                          <div className="flex gap-1 mt-1">
                            <Button
                              size="sm"
                              variant="outline"
                              className="flex-1"
                              onClick={() => setInspecting({
                                snapshotId: lang.snapshotId,
                                languageName: lang.languageName,
                                byline: `${lang.displayName}'s constructed language`,
                                scriptName: lang.scriptName,
                              })}
                              data-testid={`button-inspect-lang-${lang.key}`}
                            >
                              <BookOpen className="h-3 w-3 mr-1" /> Inspect
                            </Button>
                            {topRoom && (
                              <Button
                                size="sm"
                                className="flex-1"
                                onClick={() => joinRoomAndGo(topRoom.id)}
                                disabled={symbolCount === 0}
                                data-testid={`button-join-lang-${lang.key}`}
                              >
                                Join room
                              </Button>
                            )}
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        <LanguageInspector
          target={inspecting}
          open={!!inspecting}
          onClose={() => setInspecting(null)}
        />

        <p className="text-xs text-muted-foreground text-center">
          Tip: open this same URL in another browser (or share with a friend) to chat across two different conlangs.
        </p>
      </div>
    </div>
  );
}

// ── Per-room view ─────────────────────────────────────────────────────────

type InputToken =
  | { kind: "word"; entry: DictionaryEntry }
  | { kind: "symbol"; symbol: StudioSymbol }
  | { kind: "space" };

function Room({ roomId }: { roomId: string }) {
  const [location, setLocation] = useLocation();
  const { toast } = useToast();
  const [identity] = useState(getLocalIdentity());
  const [personalStudio] = useState<ConlangStudioData | null>(getPersonalStudio());
  const isGlyphMode = location.startsWith("/glyph");
  const scrollRef = useRef<HTMLDivElement>(null);

  // Composer state — same model as the existing /conlang-keyboard page.
  const [tokens, setTokens] = useState<InputToken[]>([]);
  const [partial, setPartial] = useState("");
  const [partialSyms, setPartialSyms] = useState<StudioSymbol[]>([]);
  const [keyboardTab, setKeyboardTab] = useState<"letters" | "words">("letters");
  const [wordSearch, setWordSearch] = useState("");
  const [inspecting, setInspecting] = useState<InspectTarget | null>(null);

  const { data: room, isLoading, error } = useQuery<RoomView>({
    queryKey: ["/api/conlang-rooms", roomId],
    refetchInterval: 2000,
    refetchOnWindowFocus: true,
  });

  // Same fallback chain as the Lobby: prefer the visitor's personal Glyph
  // conlang from localStorage, only hit the global studio API when needed.
  const { data: globalStudio } = useQuery<ConlangStudioData>({
    queryKey: ["/api/studio/conlang"],
    enabled: !personalStudio && !isGlyphMode,
  });
  const studio = personalStudio || globalStudio;

  const me = useMemo(() => room?.members.find((m) => m.userId === identity.userId), [room, identity.userId]);

  // Auto-scroll to newest message
  useEffect(() => {
    if (scrollRef.current) {
      const sa = scrollRef.current.querySelector("[data-radix-scroll-area-viewport]") as HTMLElement | null;
      if (sa) sa.scrollTop = sa.scrollHeight;
    }
  }, [room?.messages.length]);

  // Auto-join if we landed via shared URL and aren't a member yet.
  const [autoJoinTried, setAutoJoinTried] = useState(false);
  useEffect(() => {
    if (autoJoinTried || !room || !studio) return;
    if (me) return; // already a member
    if (!studio.symbols?.length) return; // can't join without a language
    setAutoJoinTried(true);
    const displayName = localStorage.getItem("conlangDisplayName") || "Anonymous";
    apiRequest("POST", `/api/conlang-rooms/${roomId}/join`, {
      userId: identity.userId,
      displayName,
      // Send the personal conlang too — without this, the server would
      // snapshot the global studio for shared-URL Glyph visitors.
      ...(personalStudio ? { personalStudio } : {}),
    })
      .then(() => queryClient.invalidateQueries({ queryKey: ["/api/conlang-rooms", roomId] }))
      .catch(() => { /* user can manually go back to lobby and join */ });
  }, [autoJoinTried, room, studio, me, identity.userId, roomId, personalStudio]);

  const symbols = studio?.symbols ?? [];
  const dictionary = studio?.dictionary ?? [];
  const wordByRoman = useMemo(() => {
    const m = new Map<string, DictionaryEntry>();
    for (const w of dictionary) m.set(w.word.toLowerCase(), w);
    return m;
  }, [dictionary]);

  // ── Composer actions ─────────────────────────────────────────────────────
  function pressSymbol(sym: StudioSymbol) {
    setPartial((p) => p + sym.romanization);
    setPartialSyms((s) => [...s, sym]);
  }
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
  function pressWord(entry: DictionaryEntry) {
    flushPartial();
    setTokens((t) => [...t, { kind: "word", entry }, { kind: "space" }]);
  }
  function pressSpace() {
    flushPartial();
    setTokens((t) => {
      if (t.length === 0 || t[t.length - 1].kind === "space") return t;
      return [...t, { kind: "space" }];
    });
  }
  function pressBackspace() {
    if (partialSyms.length > 0) {
      const ns = partialSyms.slice(0, -1);
      setPartialSyms(ns);
      setPartial(ns.map((s) => s.romanization).join(""));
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

  // ── Outgoing message build ───────────────────────────────────────────────
  function buildOutgoing(): { conlangText: string; englishGloss: string; tokens: MsgToken[] } {
    const snapshot: InputToken[] = [...tokens];
    if (partial || partialSyms.length > 0) {
      const exact = wordByRoman.get(partial.toLowerCase());
      if (exact) snapshot.push({ kind: "word", entry: exact });
      else for (const s of partialSyms) snapshot.push({ kind: "symbol", symbol: s });
    }
    const conlangParts: string[] = [];
    const englishParts: string[] = [];
    const wireTokens: MsgToken[] = [];
    for (const tok of snapshot) {
      if (tok.kind === "word") {
        conlangParts.push(tok.entry.word);
        englishParts.push(tok.entry.english);
        const sym = tok.entry.symbolIds
          .map((id) => symbols.find((s) => s.id === id))
          .filter(Boolean) as StudioSymbol[];
        wireTokens.push({
          kind: "word",
          word: tok.entry.word,
          english: tok.entry.english,
          symbols: sym.map((s) => ({ romanization: s.romanization, svgPath: s.svgPath })),
        });
      } else if (tok.kind === "symbol") {
        conlangParts.push(tok.symbol.romanization);
        englishParts.push(`[${tok.symbol.meaning.split(",")[0].trim()}]`);
        wireTokens.push({
          kind: "symbol",
          romanization: tok.symbol.romanization,
          meaning: tok.symbol.meaning,
          svgPath: tok.symbol.svgPath,
        });
      } else if (tok.kind === "space") {
        if (conlangParts.length && conlangParts[conlangParts.length - 1] !== " ") {
          conlangParts.push(" ");
          englishParts.push(" ");
          wireTokens.push({ kind: "space" });
        }
      }
    }
    return {
      conlangText: conlangParts.join("").trim().replace(/\s+/g, " "),
      englishGloss: englishParts.join("").trim().replace(/\s+/g, " "),
      tokens: wireTokens,
    };
  }

  const sendMut = useMutation({
    mutationFn: async (vars: { conlangText: string; englishGloss: string; tokens: MsgToken[] }) => {
      const r = await apiRequest("POST", `/api/conlang-rooms/${roomId}/messages`, {
        userId: identity.userId,
        ...vars,
      });
      return r.json();
    },
    onSuccess: () => {
      pressClear();
      queryClient.invalidateQueries({ queryKey: ["/api/conlang-rooms", roomId] });
    },
    onError: (e: Error) => toast({ title: "Couldn't send", description: e.message, variant: "destructive" }),
  });

  function pressSend() {
    const out = buildOutgoing();
    if (!out.conlangText.trim() && out.tokens.length === 0) return;
    sendMut.mutate(out);
  }

  // ── Render ───────────────────────────────────────────────────────────────
  if (isLoading) {
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  }
  if (error || !room) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 p-6 text-center">
        <h1 className="text-xl font-semibold">Room not found</h1>
        <Link href={isGlyphMode ? "/glyph/rooms" : "/conlang-rooms"}>
          <Button data-testid="link-back-lobby">Back to lobby</Button>
        </Link>
      </div>
    );
  }

  const filteredWords = wordSearch.trim()
    ? dictionary.filter((w) =>
        w.word.toLowerCase().includes(wordSearch.toLowerCase()) ||
        w.english.toLowerCase().includes(wordSearch.toLowerCase()))
    : dictionary;

  const partialDisplay = partialSyms.length > 0 ? partialSyms : null;

  return (
    <div className="h-screen bg-background flex flex-col overflow-hidden">
      {/* Header */}
      <header className="border-b border-border/60 px-4 py-2 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Link href={isGlyphMode ? "/glyph/rooms" : "/conlang-rooms"}>
            <Button variant="ghost" size="sm" data-testid="link-back-lobby">
              <ArrowLeft className="h-4 w-4 mr-1" /> Lobby
            </Button>
          </Link>
          <div className="min-w-0">
            <h1 className="text-base font-semibold leading-none truncate" data-testid="text-room-name">{room.name}</h1>
            <p className="text-xs text-muted-foreground mt-0.5 truncate">
              {room.members.length} member{room.members.length === 1 ? "" : "s"}
              {room.members.length > 0 && <> · {room.members.map((m) => m.languageName).join(", ")}</>}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {room.members.map((m) => (
            <button
              key={m.userId}
              type="button"
              onClick={() => setInspecting({
                snapshotId: m.snapshotId,
                languageName: m.languageName,
                byline: `${m.displayName}'s constructed language`,
                scriptName: m.scriptName,
              })}
              className="text-xs px-2 py-1 rounded-full border border-border/60 hover-elevate inline-flex items-center gap-1"
              title={`View ${m.displayName}'s ${m.languageName} — alphabet, dictionary, grammar, syntax`}
              data-testid={`button-member-${m.userId}`}
            >
              <Languages className="h-3 w-3" />
              <span className="truncate max-w-[8rem]">{m.displayName}</span>
              <BookOpen className="h-3 w-3 opacity-60" />
            </button>
          ))}
        </div>
      </header>

      {/* Chat history */}
      <ScrollArea ref={scrollRef} className="flex-1 min-h-0 px-4 py-4">
        <div className="max-w-3xl mx-auto flex flex-col gap-3">
          {!me && (
            <div className="text-center text-amber-600 dark:text-amber-400 text-sm py-2 px-3 rounded border border-amber-500/30 bg-amber-500/10">
              You haven't joined this room yet. Build a conlang in the studio first, then return to the lobby to join.
            </div>
          )}
          {room.messages.length === 0 && (
            <div className="text-center text-muted-foreground text-sm py-12" data-testid="text-empty-room">
              No messages yet. Tap your alphabet below to say something in your language.
            </div>
          )}
          {room.messages.map((msg) => {
            const sender = room.members.find((m) => m.userId === msg.senderId);
            return (
              <MessageBubble
                key={msg.id}
                message={msg}
                sender={sender}
                mine={msg.senderId === identity.userId}
                onInspectLanguage={(t) => setInspecting(t)}
              />
            );
          })}
        </div>
      </ScrollArea>

      {/* Composer */}
      <div className="border-t border-border/60 bg-card/40 backdrop-blur-sm shrink-0">
        <div className="max-w-3xl mx-auto p-3 flex flex-col gap-2">
          {/* Input preview */}
          <Card className="bg-background/60">
            <CardContent className="p-3 min-h-[56px] flex flex-wrap items-center gap-1" data-testid="container-composer-preview">
              {tokens.length === 0 && !partial && (
                <span className="text-sm text-muted-foreground italic">
                  Tap symbols or words below to compose in {studio?.languageName?.trim() || "your language"}…
                </span>
              )}
              {tokens.map((tok, i) => {
                if (tok.kind === "space") return <span key={i} className="w-2" />;
                if (tok.kind === "symbol") return (
                  <span key={i} className="text-foreground"><StudioSymbolGlyph symbol={tok.symbol} size={26} /></span>
                );
                return (
                  <span key={i} className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded border border-border/60 bg-background/40" title={`${tok.entry.word} → ${tok.entry.english}`}>
                    {tok.entry.symbolIds
                      .map((id) => symbols.find((s) => s.id === id))
                      .filter(Boolean)
                      .map((s, j) => (
                        <span key={j} className="text-foreground"><StudioSymbolGlyph symbol={s as StudioSymbol} size={22} /></span>
                      ))}
                  </span>
                );
              })}
              {partialDisplay && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded border border-violet-400/60 bg-violet-400/10" title={`In-progress: ${partial}`}>
                  {partialDisplay.map((s, i) => (
                    <span key={i} className="text-violet-700 dark:text-violet-300"><StudioSymbolGlyph symbol={s} size={22} /></span>
                  ))}
                </span>
              )}
            </CardContent>
          </Card>

          {/* Keyboard tabs */}
          <Tabs value={keyboardTab} onValueChange={(v) => setKeyboardTab(v as any)}>
            <div className="flex items-center justify-between gap-2">
              <TabsList className="h-8">
                <TabsTrigger value="letters" className="text-xs" data-testid="tab-letters">Letters</TabsTrigger>
                <TabsTrigger value="words" className="text-xs" data-testid="tab-words">Words</TabsTrigger>
              </TabsList>
              <div className="flex items-center gap-1">
                <Button size="sm" variant="ghost" onClick={pressSpace} data-testid="button-space">Space</Button>
                <Button size="sm" variant="ghost" onClick={pressBackspace} data-testid="button-backspace"><Delete className="h-4 w-4" /></Button>
                <Button size="sm" variant="ghost" onClick={pressClear} data-testid="button-clear">Clear</Button>
                <Button size="sm" onClick={pressSend} disabled={sendMut.isPending || (!tokens.length && !partial)} data-testid="button-send">
                  {sendMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </Button>
              </div>
            </div>
            <TabsContent value="letters" className="mt-2">
              <div className="max-h-[34vh] overflow-y-auto pr-1">
                <div className="grid grid-cols-6 sm:grid-cols-10 gap-1.5">
                  {symbols.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => pressSymbol(s)}
                      className="flex flex-col items-center justify-center gap-0.5 p-1.5 rounded border border-border/60 hover-elevate active-elevate-2 bg-card"
                      title={`${s.romanization} • ${s.meaning}`}
                      data-testid={`key-symbol-${s.id}`}
                    >
                      <StudioSymbolGlyph symbol={s} size={26} />
                      <span className="text-[10px] text-muted-foreground leading-none">{s.romanization}</span>
                    </button>
                  ))}
                </div>
              </div>
            </TabsContent>
            <TabsContent value="words" className="mt-2 space-y-2">
              <Input
                placeholder="Search words…"
                value={wordSearch}
                onChange={(e) => setWordSearch(e.target.value)}
                className="h-8 text-sm"
                data-testid="input-word-search"
              />
              <div className="max-h-[30vh] overflow-y-auto pr-1">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {filteredWords.slice(0, 200).map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => pressWord(w)}
                      className="flex flex-col items-start gap-0.5 p-1.5 rounded border border-border/60 hover-elevate active-elevate-2 bg-card text-left"
                      data-testid={`key-word-${w.id}`}
                    >
                      <div className="flex items-center gap-0.5">
                        {w.symbolIds
                          .map((id) => symbols.find((s) => s.id === id))
                          .filter(Boolean)
                          .slice(0, 4)
                          .map((s, j) => (
                            <span key={j} className="text-foreground"><StudioSymbolGlyph symbol={s as StudioSymbol} size={18} /></span>
                          ))}
                      </div>
                      <div className="text-xs font-medium leading-none">{w.word}</div>
                      <div className="text-[10px] text-muted-foreground leading-none">{w.english}</div>
                    </button>
                  ))}
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </div>

      <LanguageInspector
        target={inspecting}
        open={!!inspecting}
        onClose={() => setInspecting(null)}
      />
    </div>
  );
}

// ── Default export: route between lobby and per-room view ────────────────

export default function ConlangRoomsPage() {
  // Same component is mounted under two URL prefixes — the original
  // `/conlang-rooms/:roomId` (signed-in PSISHIFT users) and the public
  // `/glyph/rooms/:roomId` (Glyph sister-app). Match either so we can
  // reach the in-room view from both surfaces.
  const [matchClassic, classicParams] = useRoute<{ roomId: string }>("/conlang-rooms/:roomId");
  const [matchGlyph,   glyphParams]   = useRoute<{ roomId: string }>("/glyph/rooms/:roomId");
  const roomId = (matchClassic && classicParams?.roomId)
    || (matchGlyph && glyphParams?.roomId)
    || null;
  if (roomId) return <Room roomId={roomId} />;
  return <Lobby />;
}
