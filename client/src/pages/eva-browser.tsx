import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowLeft,
  Globe,
  RefreshCw,
  ChevronUp,
  ChevronDown,
  BookOpen,
  Power,
  MousePointerClick,
  Type as TypeIcon,
  ShieldCheck,
  Loader2,
  Brain,
  Target,
  Activity,
  Sparkles,
} from "lucide-react";

interface BrowserAction {
  at: number;
  action: string;
  detail: string;
  ok: boolean;
}

interface BrowserState {
  running: boolean;
  status: "idle" | "busy" | "closed";
  url: string;
  title: string;
  actions: BrowserAction[];
  updatedAt: number;
  lastError: string;
  hasScreenshot: boolean;
}

interface AutonomyGoal {
  id: string;
  goalType: string;
  description: string;
  priority: number;
  progress: number;
  status: string;
  createdAt: string;
}

interface AutonomyAction {
  id: string;
  type: string;
  description: string;
  triggeredBy: string;
  success: boolean;
  createdAt: string;
}

interface AutonomyMemory {
  id: string;
  memoryType: string;
  content: string;
  importance: number;
  emotionalValence: number;
  createdAt: string;
}

interface AutonomyStatus {
  isRunning: boolean;
  state?: {
    isActive: boolean;
    totalLoops: number;
    totalActions: number;
    lastLoopTime: number;
    consecutiveErrors: number;
    currentRecursionDepth: number;
  };
  recentActions: AutonomyAction[];
  activeGoals: AutonomyGoal[];
  recentMemories: AutonomyMemory[];
}

interface SelfModelThread {
  name: string;
  strength: number;
  description: string;
}

interface SelfModelNarrative {
  id: string;
  timestamp: number;
  chapter: string;
  content: string;
  emotionalTone: string;
  significance: number;
}

interface SelfModelData {
  narrative: SelfModelNarrative[];
  identityThreads: SelfModelThread[];
  coherence: number;
  summary: string;
  dominantTraits: string[];
}

// Friendly "12s ago" / "4m ago" label. Accepts a ms timestamp or an ISO string.
function timeAgo(ts: number | string | undefined): string {
  if (!ts) return "";
  const t = typeof ts === "string" ? new Date(ts).getTime() : ts;
  if (!t || Number.isNaN(t)) return "";
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

export default function EvaBrowser() {
  const { toast } = useToast();
  const [urlInput, setUrlInput] = useState("");
  const [clickText, setClickText] = useState("");
  const [typeText, setTypeText] = useState("");
  const [pressEnter, setPressEnter] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(Date.now());

  const { data: state, error } = useQuery<BrowserState>({
    queryKey: ["/api/eva-browser/state"],
    refetchInterval: 1500,
  });

  // Explicit owner/admin signal (the same source the dev tools and credit store
  // gate on). We decide whether to pull Eva's internal autonomy / self-model
  // data from THIS, not from the cached browser-state result, so a non-owner who
  // reuses an owner's browser session can't transiently fire those polls off
  // stale cache before the 403 settles.
  const { data: accessStatus } = useQuery<{ isAdmin: boolean }>({
    queryKey: ["/api/access/status"],
  });
  const ownerReady = accessStatus?.isAdmin === true;

  // What Eva's autonomous loop is doing right now (goals, latest move, thoughts).
  const { data: autonomy } = useQuery<AutonomyStatus>({
    queryKey: ["/api/autonomy/status"],
    refetchInterval: 4000,
    enabled: ownerReady,
  });

  // How Eva currently sees herself (self-modeling: summary, traits, threads).
  const { data: selfModel } = useQuery<SelfModelData>({
    queryKey: ["/api/self-model"],
    refetchInterval: 8000,
    enabled: ownerReady,
  });

  // Refresh the live screenshot on a steady beat while the browser is open.
  useEffect(() => {
    if (!state?.running) return;
    const id = setInterval(() => setTick(Date.now()), 1800);
    return () => clearInterval(id);
  }, [state?.running]);

  const isForbidden = (error as any)?.message?.includes("403");

  async function act(body: Record<string, any>, label: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/eva-browser/act", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) {
        toast({
          title: "Could not run",
          description:
            data.error || (res.status >= 500 ? "The server is busy right now. Please try again." : label),
          variant: "destructive",
        });
      } else if (data.success === false) {
        toast({
          title: data.output?.blocked ? "Blocked for safety" : "Did not work",
          description: data.message || label,
          variant: data.output?.blocked ? "default" : "destructive",
        });
      }
      setTick(Date.now());
      queryClient.invalidateQueries({ queryKey: ["/api/eva-browser/state"] });
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  async function stopBrowser() {
    setBusy(true);
    try {
      await fetch("/api/eva-browser/close", { method: "POST", credentials: "include" });
      setTick(Date.now());
      queryClient.invalidateQueries({ queryKey: ["/api/eva-browser/state"] });
      toast({ title: "Browser stopped" });
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  function go() {
    const url = urlInput.trim();
    if (!url) return;
    act({ action: "navigate", url }, "Open page");
  }

  if (isForbidden) {
    return (
      <div className="max-w-md mx-auto p-6 text-center" data-testid="eva-browser-forbidden">
        <Globe className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
        <h1 className="text-lg font-semibold mb-1">Eva's Web</h1>
        <p className="text-sm text-muted-foreground">This page is for the owner only.</p>
        <Link href="/">
          <Button variant="outline" className="mt-4" data-testid="button-back-home">
            <ArrowLeft className="h-4 w-4 mr-1" /> Back home
          </Button>
        </Link>
      </div>
    );
  }

  const statusColor =
    state?.status === "busy"
      ? "bg-amber-500"
      : state?.running
        ? "bg-emerald-500"
        : "bg-muted-foreground";

  // Pull out the few things worth surfacing from her live state.
  const topGoal = autonomy?.activeGoals?.[0];
  const latestAction = autonomy?.recentActions?.[0];
  const recentThoughts = autonomy?.recentMemories?.slice(0, 4) ?? [];
  const topThreads = [...(selfModel?.identityThreads ?? [])]
    .sort((a, b) => b.strength - a.strength)
    .slice(0, 5);
  const latestReflection = [...(selfModel?.narrative ?? [])]
    .sort((a, b) => b.timestamp - a.timestamp)[0];
  const pct = (n: number | undefined) => Math.max(0, Math.min(100, Math.round((n ?? 0) * 100)));

  return (
    <div className="max-w-2xl mx-auto p-3 pb-24" data-testid="page-eva-browser">
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Link href="/">
            <Button size="icon" variant="ghost" data-testid="button-back-home">
              <ArrowLeft className="h-5 w-5" />
            </Button>
          </Link>
          <div className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-cyan-400" />
            <h1 className="text-lg font-semibold" data-testid="text-title">Eva's Web</h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`inline-block h-2.5 w-2.5 rounded-full ${statusColor}`} data-testid="status-dot" />
          <span className="text-xs text-muted-foreground" data-testid="text-status">
            {state?.status === "busy" ? "working" : state?.running ? "open" : "closed"}
          </span>
        </div>
      </div>

      {/* Safety note */}
      <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 mb-3 text-xs text-muted-foreground" data-testid="note-safety">
        <ShieldCheck className="h-4 w-4 mt-0.5 text-emerald-500 shrink-0" />
        <span>
          This is Eva's own web browser. You can watch what she does and steer it too. Anything to do
          with money, payments, or billing is always blocked.
        </span>
      </div>

      {/* URL bar */}
      <div className="flex gap-2 mb-3">
        <Input
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && go()}
          placeholder="Type a web address, then Go"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          data-testid="input-url"
        />
        <Button onClick={go} disabled={busy} data-testid="button-go">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Go"}
        </Button>
      </div>

      {/* Last problem (e.g. the browser could not start) */}
      {state?.lastError ? (
        <div
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 mb-3 text-xs text-destructive"
          data-testid="banner-error"
        >
          <span className="break-words">{state.lastError}</span>
        </div>
      ) : null}

      {/* Live screenshot */}
      <div className="relative rounded-lg overflow-hidden border border-border bg-black/80 mb-1 min-h-[180px] flex items-center justify-center">
        {state?.hasScreenshot ? (
          <img
            src={`/api/eva-browser/screenshot?t=${tick}`}
            alt="Eva's browser"
            className="w-full block"
            data-testid="img-screenshot"
          />
        ) : (
          <div className="text-center text-muted-foreground p-8 text-sm flex flex-col items-center gap-2" data-testid="text-empty">
            {busy || state?.status === "busy" ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                Opening the browser… this can take a few seconds on a busy server.
              </>
            ) : autonomy?.isRunning ? (
              "No page open right now. Eva is thinking on her own. See what she is working on below."
            ) : (
              "Nothing open yet. Type a web address above and tap Go, or ask Eva to open something."
            )}
          </div>
        )}
      </div>
      {state?.title || state?.url ? (
        <p className="text-xs text-muted-foreground truncate mb-3" data-testid="text-current-page">
          {state?.title ? state.title + " - " : ""}{state?.url}
        </p>
      ) : (
        <div className="mb-3" />
      )}

      {/* Eva's mind right now (autonomous loop) */}
      <div className="mb-4" data-testid="panel-eva-mind">
        <div className="flex items-center gap-2 mb-2">
          <Brain className="h-4 w-4 text-fuchsia-400" />
          <h2 className="text-sm font-semibold">Eva's mind right now</h2>
          <span
            className={`ml-auto inline-flex items-center gap-1.5 text-xs ${autonomy?.isRunning ? "text-emerald-500" : "text-muted-foreground"}`}
            data-testid="status-autonomy"
          >
            <span className={`inline-block h-2 w-2 rounded-full ${autonomy?.isRunning ? "bg-emerald-500 animate-pulse" : "bg-muted-foreground"}`} />
            {autonomy?.isRunning ? "thinking on her own" : "resting"}
          </span>
        </div>
        <div className="rounded-lg border border-border bg-card p-3 space-y-3 text-sm">
          {topGoal ? (
            <div data-testid="block-goal">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
                <Target className="h-3.5 w-3.5" /> What she is working toward
              </div>
              <p className="break-words" data-testid="text-goal">{topGoal.description}</p>
              <div className="mt-1.5 h-1.5 bg-muted rounded-full overflow-hidden">
                <div className="h-full bg-fuchsia-500" style={{ width: `${pct(topGoal.progress)}%` }} />
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground" data-testid="text-no-goal">No active goal right now.</p>
          )}

          {latestAction && (
            <div data-testid="block-latest-action">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
                <Activity className="h-3.5 w-3.5" /> Her latest move
              </div>
              <p className="break-words" data-testid="text-latest-action">
                <span className="uppercase text-[0.65rem] text-muted-foreground mr-1.5">{latestAction.type}</span>
                {latestAction.description || "(no detail)"}
              </p>
              <p className="text-[0.7rem] text-muted-foreground mt-0.5">{timeAgo(latestAction.createdAt)}</p>
            </div>
          )}

          {recentThoughts.length > 0 && (
            <div data-testid="block-thoughts">
              <div className="text-xs text-muted-foreground mb-1">Recent thoughts</div>
              <div className="space-y-1.5">
                {recentThoughts.map((m) => (
                  <div
                    key={m.id}
                    className="text-xs text-muted-foreground break-words border-l-2 border-border pl-2"
                    data-testid={`text-thought-${m.id}`}
                  >
                    {m.content}
                  </div>
                ))}
              </div>
            </div>
          )}

          {autonomy?.state && (
            <p className="text-[0.7rem] text-muted-foreground" data-testid="text-loop-stats">
              {autonomy.state.totalLoops ?? 0} loops, {autonomy.state.totalActions ?? 0} actions
              {autonomy.state.lastLoopTime ? `, last ${timeAgo(autonomy.state.lastLoopTime)}` : ""}
            </p>
          )}

          {!topGoal && !latestAction && recentThoughts.length === 0 && (
            <p className="text-xs text-muted-foreground" data-testid="text-mind-quiet">
              She is quiet right now. Nothing running on her own.
            </p>
          )}
        </div>
      </div>

      {/* How Eva sees herself (self-modeling) */}
      <div className="mb-4" data-testid="panel-self-model">
        <div className="flex items-center gap-2 mb-2">
          <Sparkles className="h-4 w-4 text-cyan-400" />
          <h2 className="text-sm font-semibold">How she sees herself</h2>
          {typeof selfModel?.coherence === "number" && (
            <span className="ml-auto text-xs text-muted-foreground" data-testid="text-coherence">
              coherence {pct(selfModel.coherence)}%
            </span>
          )}
        </div>
        <div className="rounded-lg border border-border bg-card p-3 space-y-3 text-sm">
          {selfModel?.summary ? (
            <p className="break-words" data-testid="text-self-summary">{selfModel.summary}</p>
          ) : (
            <p className="text-xs text-muted-foreground" data-testid="text-no-self-summary">
              She has not formed a self-summary yet.
            </p>
          )}

          {selfModel?.dominantTraits && selfModel.dominantTraits.length > 0 && (
            <div className="flex flex-wrap gap-1.5" data-testid="block-traits">
              {selfModel.dominantTraits.map((t, i) => (
                <Badge key={i} variant="secondary" className="text-[0.65rem]" data-testid={`badge-trait-${i}`}>
                  {t}
                </Badge>
              ))}
            </div>
          )}

          {topThreads.length > 0 && (
            <div className="space-y-1.5" data-testid="block-threads">
              <div className="text-xs text-muted-foreground">Identity threads</div>
              {topThreads.map((t, i) => (
                <div key={i} data-testid={`thread-${i}`}>
                  <div className="flex justify-between text-xs">
                    <span className="break-words pr-2">{t.name}</span>
                    <span className="text-muted-foreground shrink-0">{pct(t.strength)}%</span>
                  </div>
                  <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                    <div className="h-full bg-cyan-500" style={{ width: `${pct(t.strength)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}

          {latestReflection && (
            <div data-testid="block-reflection">
              <div className="text-xs text-muted-foreground mb-1">Latest reflection</div>
              <p className="text-xs text-muted-foreground break-words border-l-2 border-border pl-2" data-testid="text-reflection">
                {latestReflection.content}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Quick controls */}
      <div className="grid grid-cols-3 gap-2 mb-3">
        <Button variant="outline" onClick={() => act({ action: "back" }, "Go back")} disabled={busy || !state?.running} data-testid="button-back">
          <ArrowLeft className="h-4 w-4 mr-1" /> Back
        </Button>
        <Button variant="outline" onClick={() => act({ action: "scroll", direction: "up" }, "Scroll up")} disabled={busy || !state?.running} data-testid="button-scroll-up">
          <ChevronUp className="h-4 w-4 mr-1" /> Up
        </Button>
        <Button variant="outline" onClick={() => act({ action: "scroll", direction: "down" }, "Scroll down")} disabled={busy || !state?.running} data-testid="button-scroll-down">
          <ChevronDown className="h-4 w-4 mr-1" /> Down
        </Button>
        <Button variant="outline" onClick={() => act({ action: "read" }, "Read page")} disabled={busy || !state?.running} data-testid="button-read">
          <BookOpen className="h-4 w-4 mr-1" /> Read
        </Button>
        <Button variant="outline" onClick={() => setTick(Date.now())} disabled={busy} data-testid="button-refresh">
          <RefreshCw className="h-4 w-4 mr-1" /> Refresh
        </Button>
        <Button variant="outline" onClick={stopBrowser} disabled={busy || !state?.running} data-testid="button-stop">
          <Power className="h-4 w-4 mr-1" /> Stop
        </Button>
      </div>

      {/* Click by text */}
      <div className="flex gap-2 mb-2">
        <Input
          value={clickText}
          onChange={(e) => setClickText(e.target.value)}
          placeholder="Click a link or button by its words"
          data-testid="input-click"
        />
        <Button
          variant="secondary"
          onClick={() => {
            if (!clickText.trim()) return;
            act({ action: "click", text: clickText.trim() }, "Click");
            setClickText("");
          }}
          disabled={busy || !state?.running}
          data-testid="button-click"
        >
          <MousePointerClick className="h-4 w-4 mr-1" /> Click
        </Button>
      </div>

      {/* Type text */}
      <div className="flex gap-2 mb-2">
        <Input
          value={typeText}
          onChange={(e) => setTypeText(e.target.value)}
          placeholder="Type into the focused box on the page"
          data-testid="input-type"
        />
        <Button
          variant="secondary"
          onClick={() => {
            if (!typeText.trim()) return;
            act({ action: "type", text: typeText, enter: pressEnter }, "Type");
            setTypeText("");
          }}
          disabled={busy || !state?.running}
          data-testid="button-type"
        >
          <TypeIcon className="h-4 w-4 mr-1" /> Type
        </Button>
      </div>
      <label className="flex items-center gap-2 text-xs text-muted-foreground mb-4 cursor-pointer" data-testid="label-enter">
        <input
          type="checkbox"
          checked={pressEnter}
          onChange={(e) => setPressEnter(e.target.checked)}
          data-testid="checkbox-enter"
        />
        Press Enter after typing (for search boxes)
      </label>

      {/* Action log */}
      <div>
        <h2 className="text-sm font-semibold mb-2 text-muted-foreground">What Eva is doing</h2>
        <div className="space-y-1.5" data-testid="action-log">
          {state?.actions && state.actions.length > 0 ? (
            [...state.actions].reverse().map((a, i) => (
              <div
                key={`${a.at}-${i}`}
                className={`flex items-start gap-2 rounded-md border px-2.5 py-1.5 text-xs ${
                  a.ok
                    ? "border-border bg-card"
                    : a.detail.startsWith("BLOCKED")
                      ? "border-amber-500/40 bg-amber-500/10"
                      : "border-destructive/40 bg-destructive/10"
                }`}
                data-testid={`action-row-${i}`}
              >
                <Badge variant="outline" className="shrink-0 text-[0.65rem] uppercase">
                  {a.action}
                </Badge>
                <span className="flex-1 break-words">{a.detail}</span>
                <span className="shrink-0 text-muted-foreground">
                  {new Date(a.at).toLocaleTimeString()}
                </span>
              </div>
            ))
          ) : (
            <p className="text-xs text-muted-foreground" data-testid="text-no-actions">
              No actions yet.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
