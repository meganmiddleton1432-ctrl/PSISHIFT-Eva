// Anki-style spaced repetition flashcards for any conlang.
//
// - Cards are built from the studio's alphabet symbols and dictionary.
// - Each card has TWO directions (front->back and back->front); the user
//   sees them as separate cards so both recognition AND recall get drilled.
// - Spaced repetition uses a simplified SM-2 algorithm:
//     * Press AGAIN  -> reset interval; show again in this session.
//     * Press HARD   -> ease - 0.15, small interval growth.
//     * Press GOOD   -> standard ease growth, normal interval.
//     * Press EASY   -> ease + 0.15, large interval bonus.
// - Card state is persisted to localStorage per language so progress
//   survives reloads. The store key includes the language name so you can
//   build multiple conlangs without their decks colliding.
//
// All visual effects are pure CSS (3D flip, color-coded buttons,
// shimmer on the "mastered" badge). No external animation libs.
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Brain, RefreshCcw, Sparkles, Volume2, ArrowLeft, ArrowRight,
  Trophy, Zap, BookOpen, Type, Flame, Eye, EyeOff,
} from "lucide-react";

interface StudioSymbol {
  id: string; romanization: string; meaning: string; phoneme: string;
  ttsText: string; category: string; svgPath: string;
}
interface DictionaryEntry {
  id: string; word: string; english: string; level: 1|2|3|4|5|6;
  partOfSpeech: string; pronunciation: string; symbolIds: string[];
  example?: { conlang: string; english: string };
}
interface StudioLite {
  id: string;
  languageName: string;
  ttsLang: string;
  symbols: StudioSymbol[];
  dictionary: DictionaryEntry[];
}

type Direction = "front" | "back";
type CardKind = "glyph" | "word";
type Source = "alphabet" | "dictionary" | "both";

// One row of state per card. Stored in localStorage, keyed by cardKey.
interface CardState {
  ease: number;        // SM-2 ease factor, clamped [1.3, 3.0]
  interval: number;    // days until next review (0 = same session)
  reps: number;        // successful reviews in a row
  lapses: number;      // total times AGAIN was pressed
  due: number;         // unix ms when this card is next due
}
type Store = Record<string, CardState>;

const DEFAULT_STATE: CardState = { ease: 2.5, interval: 0, reps: 0, lapses: 0, due: 0 };

const MS = { min: 60_000, hour: 3_600_000, day: 86_400_000 };

function storageKey(langName: string) {
  return `conlang-flashcards-v1:${(langName || "untitled").trim().toLowerCase()}`;
}

function loadStore(langName: string): Store {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(storageKey(langName));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (typeof parsed !== "object" || !parsed) return {};
    // Drop any rows whose stored numbers got corrupted (NaN / Infinity /
    // wrong type). Without this a single bad value would poison every
    // future grade calculation since arithmetic with NaN propagates.
    const out: Store = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!val || typeof val !== "object") continue;
      const v = val as Partial<CardState>;
      const ok = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
      if (ok(v.ease) && ok(v.interval) && ok(v.reps) && ok(v.lapses) && ok(v.due)) {
        out[key] = { ease: v.ease, interval: v.interval, reps: v.reps, lapses: v.lapses, due: v.due };
      }
    }
    return out;
  } catch { return {}; }
}

function saveStore(langName: string, store: Store) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(langName), JSON.stringify(store));
  } catch { /* private mode quota — ignore */ }
}

function getState(store: Store, key: string): CardState {
  return store[key] ?? DEFAULT_STATE;
}

// Compute the next state for a given grade. Mirrors Anki's intervals
// closely enough that the UI labels (1m / 6m / 10m / 1d / 4d) match the
// math under the hood.
type Grade = "again" | "hard" | "good" | "easy";
function applyGrade(prev: CardState, grade: Grade, now: number): CardState {
  let { ease, interval, reps, lapses } = prev;
  // Clamp ease between SM-2 floor and a generous ceiling.
  const clampEase = (e: number) => Math.max(1.3, Math.min(3.0, e));

  if (grade === "again") {
    ease = clampEase(ease - 0.2);
    interval = 0;
    reps = 0;
    lapses += 1;
    return { ease, interval, reps, lapses, due: now + 1 * MS.min };
  }
  if (reps === 0) {
    // First successful repetition uses session-relative timings so the
    // user sees the card again soon to lock in the memory.
    if (grade === "hard") return { ease: clampEase(ease - 0.15), interval: 0,    reps: 1, lapses, due: now + 6  * MS.min };
    if (grade === "good") return { ease,                         interval: 0,    reps: 1, lapses, due: now + 10 * MS.min };
    /* easy */            return { ease: clampEase(ease + 0.15), interval: 1,    reps: 1, lapses, due: now + 1  * MS.day };
  }
  if (reps === 1) {
    if (grade === "hard") return { ease: clampEase(ease - 0.15), interval: 1,  reps: 2, lapses, due: now + 1 * MS.day };
    if (grade === "good") return { ease,                         interval: 3,  reps: 2, lapses, due: now + 3 * MS.day };
    /* easy */            return { ease: clampEase(ease + 0.15), interval: 6,  reps: 2, lapses, due: now + 6 * MS.day };
  }
  // Standard SM-2 growth from rep 2+.
  const baseInterval = Math.max(1, interval);
  if (grade === "hard") {
    const next = Math.max(1, Math.round(baseInterval * 1.2));
    return { ease: clampEase(ease - 0.15), interval: next, reps: reps + 1, lapses, due: now + next * MS.day };
  }
  if (grade === "good") {
    const next = Math.max(1, Math.round(baseInterval * ease));
    return { ease, interval: next, reps: reps + 1, lapses, due: now + next * MS.day };
  }
  // easy
  const next = Math.max(1, Math.round(baseInterval * ease * 1.3));
  return { ease: clampEase(ease + 0.15), interval: next, reps: reps + 1, lapses, due: now + next * MS.day };
}

function previewLabel(prev: CardState, grade: Grade): string {
  const next = applyGrade(prev, grade, 0);
  const ms = next.due;
  if (ms < MS.hour) return `${Math.round(ms / MS.min)}m`;
  if (ms < MS.day)  return `${Math.round(ms / MS.hour)}h`;
  if (ms < MS.day * 30) return `${Math.round(ms / MS.day)}d`;
  if (ms < MS.day * 365) return `${Math.round(ms / (MS.day * 30))}mo`;
  return `${Math.round(ms / (MS.day * 365))}y`;
}

interface Card {
  key: string;
  kind: CardKind;
  direction: Direction;
  front: { text?: string; svgPath?: string; sub?: string };
  back:  { text?: string; svgPath?: string; sub?: string; example?: string };
  ttsText?: string;        // word/syllable to speak when the user taps the speaker
}

function buildDeck(studio: StudioLite, source: Source): Card[] {
  const deck: Card[] = [];
  const wantSyms = source !== "dictionary";
  const wantDict = source !== "alphabet";

  if (wantSyms) {
    for (const s of studio.symbols ?? []) {
      // glyph -> meaning  (recognition)
      deck.push({
        key: `glyph:${s.id}:front`,
        kind: "glyph",
        direction: "front",
        front: { svgPath: s.svgPath, sub: "Glyph" },
        back:  { text: s.meaning || s.romanization, sub: s.romanization, example: s.phoneme ? `[${s.phoneme}]` : undefined },
        ttsText: s.ttsText || s.romanization,
      });
      // meaning -> glyph (recall)
      deck.push({
        key: `glyph:${s.id}:back`,
        kind: "glyph",
        direction: "back",
        front: { text: s.meaning || s.romanization, sub: "Draw or recall" },
        back:  { svgPath: s.svgPath, text: s.romanization, sub: s.phoneme ? `[${s.phoneme}]` : undefined },
        ttsText: s.ttsText || s.romanization,
      });
    }
  }
  if (wantDict) {
    for (const e of studio.dictionary ?? []) {
      const ex = e.example ? `${e.example.conlang}\n${e.example.english}` : undefined;
      // conlang -> english
      deck.push({
        key: `word:${e.id}:front`,
        kind: "word",
        direction: "front",
        front: { text: e.word, sub: e.pronunciation || e.partOfSpeech },
        back:  { text: e.english, sub: `${e.partOfSpeech} · L${e.level}`, example: ex },
        ttsText: e.word,
      });
      // english -> conlang
      deck.push({
        key: `word:${e.id}:back`,
        kind: "word",
        direction: "back",
        front: { text: e.english, sub: `${e.partOfSpeech} · L${e.level}` },
        back:  { text: e.word, sub: e.pronunciation || e.partOfSpeech, example: ex },
        ttsText: e.word,
      });
    }
  }
  return deck;
}

function summarize(deck: Card[], store: Store, now: number) {
  let due = 0, learning = 0, mastered = 0, fresh = 0;
  for (const c of deck) {
    const st = store[c.key];
    if (!st) { fresh += 1; continue; }
    if (st.interval >= 21)        mastered += 1;
    else if (st.interval >= 1)    learning += 1;
    if (st.due <= now)            due += 1;
  }
  return { due, learning, mastered, fresh, total: deck.length };
}

// Pull a small batch (max 25) of due/new cards. Due come first, then new
// fillers; everything stays shuffled within bucket so two consecutive
// reviews of the same word don't game the spacing.
function pickQueue(deck: Card[], store: Store, now: number, target = 25): Card[] {
  const dueCards: Card[] = [];
  const newCards: Card[] = [];
  for (const c of deck) {
    const st = store[c.key];
    if (!st) newCards.push(c);
    else if (st.due <= now) dueCards.push(c);
  }
  const shuffle = <T,>(arr: T[]) => {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  const due = shuffle(dueCards).slice(0, target);
  const fresh = shuffle(newCards).slice(0, Math.max(0, target - due.length));
  return [...due, ...fresh];
}

// ── Glyph SVG renderer (matches the one used elsewhere in the notebook) ──
function Glyph({ svgPath, size = 120, className = "" }: { svgPath: string; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden>
      <path d={svgPath} stroke="currentColor" strokeWidth={4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

interface Props {
  studio?: StudioLite;
  loading?: boolean;
  speak?: (text: string, lang: string) => void; // optional TTS hook
}

export function FlashcardsPanel({ studio, loading, speak }: Props) {
  const [source, setSource] = useState<Source>("both");
  const [store, setStore] = useState<Store>({});
  const [queue, setQueue] = useState<Card[]>([]);
  const [idx, setIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [sessionStats, setSessionStats] = useState({ correct: 0, wrong: 0 });

  // Load saved store whenever the language changes.
  const langName = studio?.languageName || "untitled";
  useEffect(() => { setStore(loadStore(langName)); }, [langName]);

  const deck = useMemo(() => studio ? buildDeck(studio, source) : [], [studio, source]);
  const summary = useMemo(() => summarize(deck, store, Date.now()), [deck, store]);

  const startSession = () => {
    if (!studio) return;
    const q = pickQueue(deck, store, Date.now(), 25);
    setQueue(q);
    setIdx(0);
    setRevealed(false);
    setSessionStats({ correct: 0, wrong: 0 });
  };

  const grade = (g: Grade) => {
    if (queue.length === 0) return;
    const card = queue[idx];
    const prev = getState(store, card.key);
    const now = Date.now();
    const next = applyGrade(prev, g, now);
    const newStore = { ...store, [card.key]: next };
    setStore(newStore);
    saveStore(langName, newStore);
    setSessionStats(s => g === "again"
      ? { correct: s.correct, wrong: s.wrong + 1 }
      : { correct: s.correct + 1, wrong: s.wrong });

    // If the user got it wrong (Again), bring it back later in this same
    // session — append it to the end of the queue.
    if (g === "again") {
      setQueue(q => [...q, card]);
    }
    if (idx + 1 >= queue.length) {
      // Session complete — reset queue.
      setQueue([]);
      setIdx(0);
    } else {
      setIdx(i => i + 1);
    }
    setRevealed(false);
  };

  const resetDeck = () => {
    if (!confirm("Reset all flashcard progress for this language? This cannot be undone.")) return;
    saveStore(langName, {});
    setStore({});
    setQueue([]);
    setIdx(0);
    setRevealed(false);
  };

  // ── Render states ──────────────────────────────────────────────────────
  if (loading) {
    return <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground" data-testid="flashcards-loading">Loading…</div>;
  }
  if (!studio || (deck.length === 0)) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-md text-center space-y-3">
          <Brain className="h-12 w-12 mx-auto text-violet-400/70" />
          <h2 className="text-lg font-semibold">No flashcards yet</h2>
          <p className="text-sm text-muted-foreground">
            Generate at least a few alphabet symbols or a dictionary in the studio first. Flashcards build automatically from both.
          </p>
        </div>
      </div>
    );
  }

  // ── Setup screen (no active session) ───────────────────────────────────
  if (queue.length === 0) {
    return (
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-2xl mx-auto space-y-5">
          <div className="text-center">
            <Brain className="h-12 w-12 mx-auto text-violet-400 mb-2" />
            <h2 className="text-2xl font-bold bg-gradient-to-r from-violet-300 to-fuchsia-300 bg-clip-text text-transparent">
              Flashcards
            </h2>
            <p className="text-sm text-muted-foreground mt-1">
              Spaced-repetition deck for <span className="text-foreground font-medium">{studio.languageName || "your conlang"}</span>. Drill a few cards a day. The ones you forget come back sooner.
            </p>
          </div>

          {/* Stats grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" data-testid="flashcards-summary">
            <StatChip icon={Flame}  color="text-orange-400"   bg="bg-orange-500/10"   label="Due"      value={summary.due} testId="stat-due" />
            <StatChip icon={Sparkles} color="text-fuchsia-400" bg="bg-fuchsia-500/10" label="New"      value={summary.fresh} testId="stat-new" />
            <StatChip icon={Zap}    color="text-sky-400"      bg="bg-sky-500/10"      label="Learning" value={summary.learning} testId="stat-learning" />
            <StatChip icon={Trophy} color="text-amber-400"    bg="bg-amber-500/10"    label="Mastered" value={summary.mastered} testId="stat-mastered" />
          </div>

          {/* Source pickers */}
          <div className="rounded-xl border border-border/40 bg-card/40 p-3">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground mb-2">Card source</div>
            <div className="grid grid-cols-3 gap-2">
              <SourceBtn active={source === "alphabet"}   onClick={() => setSource("alphabet")}   icon={Type}     label="Alphabet" sub={`${studio.symbols?.length ?? 0} glyphs`} testId="source-alphabet" />
              <SourceBtn active={source === "dictionary"} onClick={() => setSource("dictionary")} icon={BookOpen} label="Words"    sub={`${studio.dictionary?.length ?? 0} words`} testId="source-dictionary" />
              <SourceBtn active={source === "both"}       onClick={() => setSource("both")}       icon={Sparkles} label="Both"     sub="Alphabet + words" testId="source-both" />
            </div>
          </div>

          {/* Begin */}
          <div className="flex items-center gap-2">
            <Button
              size="lg"
              onClick={startSession}
              className="flex-1 gap-2 bg-gradient-to-r from-violet-500 to-fuchsia-500 hover:opacity-90"
              data-testid="button-start-session"
            >
              <Brain className="h-4 w-4" />
              {summary.due > 0
                ? `Study ${Math.min(summary.due, 25)} due card${summary.due === 1 ? "" : "s"}`
                : `Learn ${Math.min(summary.fresh, 25)} new card${summary.fresh === 1 ? "" : "s"}`}
            </Button>
            <Button variant="outline" size="lg" onClick={resetDeck} className="gap-1.5" data-testid="button-reset-deck">
              <RefreshCcw className="h-3.5 w-3.5" /> Reset
            </Button>
          </div>

          <p className="text-xs text-muted-foreground text-center">
            Sessions are 25 cards max so you don't burn out. Progress saves automatically.
          </p>
        </div>
      </div>
    );
  }

  // ── Active session ─────────────────────────────────────────────────────
  const card = queue[idx];
  const prev = getState(store, card.key);
  const ttsLang = studio.ttsLang || "en-US";

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Top bar */}
      <div className="px-4 py-2.5 border-b border-border/40 bg-card/30 shrink-0 flex items-center gap-3" data-testid="flashcards-toolbar">
        <span className="text-xs text-muted-foreground font-mono" data-testid="text-progress">
          {idx + 1} / {queue.length}
        </span>
        <div className="flex-1" />
        <span className="text-xs">
          <span className="text-emerald-400 font-mono" data-testid="text-correct">✓ {sessionStats.correct}</span>
          <span className="mx-2 text-muted-foreground/40">·</span>
          <span className="text-rose-400 font-mono" data-testid="text-wrong">✗ {sessionStats.wrong}</span>
        </span>
        <Button size="sm" variant="ghost" onClick={() => setQueue([])} className="h-7 text-xs" data-testid="button-end-session">
          End
        </Button>
      </div>

      {/* Card */}
      <div className="flex-1 flex items-center justify-center p-4 sm:p-6 overflow-hidden">
        <div className="w-full max-w-md">
          <div
            role="button"
            tabIndex={0}
            aria-label={revealed ? "Hide answer" : "Show answer"}
            className={`relative w-full aspect-[3/4] cursor-pointer select-none [perspective:1200px] focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 rounded-2xl`}
            onClick={() => setRevealed(r => !r)}
            onKeyDown={(e) => {
              if (e.key === " " || e.key === "Enter") {
                e.preventDefault();
                setRevealed(r => !r);
              }
            }}
            data-testid="flashcard"
          >
            <div
              className={`absolute inset-0 transition-transform duration-500 [transform-style:preserve-3d] ${revealed ? "[transform:rotateY(180deg)]" : ""}`}
            >
              {/* FRONT */}
              <CardFace side="front" card={card} accent={card.kind === "glyph" ? "violet" : "fuchsia"} />
              {/* BACK */}
              <CardFace side="back" card={card} accent={card.kind === "glyph" ? "violet" : "fuchsia"} />
            </div>
          </div>

          {/* Card meta */}
          <div className="mt-3 flex items-center justify-between text-[11px] text-muted-foreground">
            <Badge variant="outline" className="text-[10px] gap-1" data-testid="badge-card-kind">
              {card.kind === "glyph" ? <Type className="h-3 w-3" /> : <BookOpen className="h-3 w-3" />}
              {card.kind === "glyph" ? "Alphabet" : "Word"}
              <span className="opacity-60">·</span>
              {card.direction === "front" ? <ArrowRight className="h-3 w-3" /> : <ArrowLeft className="h-3 w-3" />}
            </Badge>
            <div className="flex items-center gap-2">
              {card.ttsText && speak && (
                <Button size="icon" variant="ghost" className="h-6 w-6" onClick={(e) => { e.stopPropagation(); speak(card.ttsText!, ttsLang); }} data-testid="button-speak">
                  <Volume2 className="h-3.5 w-3.5" />
                </Button>
              )}
              <span className="font-mono opacity-70">
                {revealed ? <span className="inline-flex items-center gap-1"><EyeOff className="h-3 w-3" /> Hide</span>
                          : <span className="inline-flex items-center gap-1"><Eye   className="h-3 w-3" /> Tap to flip</span>}
              </span>
            </div>
          </div>

          {/* Grade buttons — appear only when card is revealed */}
          <div className={`grid grid-cols-4 gap-2 mt-3 transition-opacity ${revealed ? "opacity-100" : "opacity-0 pointer-events-none"}`}>
            <GradeBtn label="Again" sub={previewLabel(prev, "again")} onClick={() => grade("again")} variant="rose"    testId="button-grade-again" />
            <GradeBtn label="Hard"  sub={previewLabel(prev, "hard")}  onClick={() => grade("hard")}  variant="orange"  testId="button-grade-hard" />
            <GradeBtn label="Good"  sub={previewLabel(prev, "good")}  onClick={() => grade("good")}  variant="emerald" testId="button-grade-good" />
            <GradeBtn label="Easy"  sub={previewLabel(prev, "easy")}  onClick={() => grade("easy")}  variant="sky"     testId="button-grade-easy" />
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────

function CardFace({ side, card, accent }: { side: "front" | "back"; card: Card; accent: "violet" | "fuchsia" }) {
  const data = side === "front" ? card.front : card.back;
  const accentBorder = accent === "violet" ? "border-violet-500/30" : "border-fuchsia-500/30";
  const accentText   = accent === "violet" ? "text-violet-300"      : "text-fuchsia-300";
  return (
    <div className={`absolute inset-0 rounded-2xl border ${accentBorder} bg-gradient-to-br from-card/90 to-card/60 backdrop-blur shadow-xl flex flex-col items-center justify-center p-5 ${side === "back" ? "[transform:rotateY(180deg)] [backface-visibility:hidden]" : "[backface-visibility:hidden]"}`}>
      <div className={`text-[10px] uppercase tracking-[0.18em] ${accentText} font-semibold mb-3`}>
        {side === "front" ? "Question" : "Answer"}
      </div>

      <div className="flex-1 flex flex-col items-center justify-center gap-3 w-full">
        {data.svgPath && (
          <Glyph svgPath={data.svgPath} size={160} className={accentText} />
        )}
        {data.text && (
          <div className="text-center">
            <div className={`text-3xl sm:text-4xl font-bold ${data.svgPath ? accentText : "text-foreground"}`} data-testid={`face-${side}-text`}>
              {data.text}
            </div>
            {data.sub && (
              <div className="text-sm text-muted-foreground mt-2 font-mono">{data.sub}</div>
            )}
          </div>
        )}
        {!data.text && data.sub && (
          <div className="text-sm text-muted-foreground mt-2 font-mono">{data.sub}</div>
        )}
      </div>

      {data.example && (
        <div className="mt-3 pt-3 border-t border-border/30 w-full">
          <div className="text-[9px] uppercase tracking-wider text-muted-foreground mb-1">Example</div>
          <pre className="text-xs text-foreground/80 whitespace-pre-wrap font-sans">{data.example}</pre>
        </div>
      )}
    </div>
  );
}

function StatChip({ icon: Icon, color, bg, label, value, testId }: {
  icon: typeof Brain; color: string; bg: string; label: string; value: number; testId: string;
}) {
  return (
    <div className={`rounded-xl border border-border/40 ${bg} p-2.5`} data-testid={testId}>
      <div className="flex items-center gap-1.5">
        <Icon className={`h-3.5 w-3.5 ${color}`} />
        <span className={`text-[10px] uppercase tracking-wider font-semibold ${color}`}>{label}</span>
      </div>
      <div className="text-2xl font-bold font-mono mt-0.5" data-testid={`${testId}-value`}>{value}</div>
    </div>
  );
}

function SourceBtn({ active, onClick, icon: Icon, label, sub, testId }: {
  active: boolean; onClick: () => void; icon: typeof Brain; label: string; sub: string; testId: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`text-left rounded-lg border p-2.5 transition-all hover-elevate active-elevate-2 ${active ? "border-violet-400/70 bg-violet-500/10" : "border-border/40 bg-card/40 hover:border-violet-400/40"}`}
      data-testid={`button-${testId}`}
    >
      <div className="flex items-center gap-1.5 mb-1">
        <Icon className={`h-3.5 w-3.5 ${active ? "text-violet-300" : "text-muted-foreground"}`} />
        <span className={`text-xs font-semibold ${active ? "text-violet-200" : "text-foreground"}`}>{label}</span>
      </div>
      <div className="text-[10px] text-muted-foreground">{sub}</div>
    </button>
  );
}

function GradeBtn({ label, sub, onClick, variant, testId }: {
  label: string; sub: string; onClick: () => void;
  variant: "rose" | "orange" | "emerald" | "sky";
  testId: string;
}) {
  const cls: Record<string, string> = {
    rose:    "bg-rose-500/15    border-rose-500/50    text-rose-200    hover:bg-rose-500/30",
    orange:  "bg-orange-500/15  border-orange-500/50  text-orange-200  hover:bg-orange-500/30",
    emerald: "bg-emerald-500/15 border-emerald-500/50 text-emerald-200 hover:bg-emerald-500/30",
    sky:     "bg-sky-500/15     border-sky-500/50     text-sky-200     hover:bg-sky-500/30",
  };
  return (
    <button
      onClick={onClick}
      className={`rounded-lg border ${cls[variant]} px-2 py-2 transition-colors flex flex-col items-center justify-center hover-elevate active-elevate-2`}
      data-testid={testId}
    >
      <span className="text-sm font-bold leading-tight">{label}</span>
      <span className="text-[10px] font-mono opacity-80">{sub}</span>
    </button>
  );
}
