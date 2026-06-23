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
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Could not run", description: data.error || label, variant: "destructive" });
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
          <div className="text-center text-muted-foreground p-8 text-sm" data-testid="text-empty">
            Nothing open yet. Type a web address above and tap Go, or ask Eva to open something.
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
