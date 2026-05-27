import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { ChevronRight, BarChart3, Play, Square, Sparkles, GitCompare } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  classifyUserPrompt,
  CATEGORY_LABELS,
  CATEGORY_TARGETS,
  TOTAL_TARGETS,
  type PromptCategory,
} from "@/lib/training-prompts";

type ProgressItem = {
  messageId: number;
  label: string;
  userPrompt: string;
  autoTagged?: boolean;
  detectorScore?: number | null;
};
type ProgressResponse = {
  items: ProgressItem[];
  totals: { eva: number; reflex: number };
  autoTaggedCount?: number;
};

type SelfTrainStatus = {
  status: "idle" | "running" | "stopping";
  mode: "single" | "pair";
  target: number;
  startTotal: number;
  generated: number;
  savedEva: number;
  savedReflex: number;
  savedPairs: number;
  failed: number;
  lastError: string | null;
  startedAt: number | null;
  finishedAt: number | null;
  lastPrompt: string | null;
  lastReply: string | null;
  lastScore: number | null;
};

type DpoPair = {
  id: number;
  prompt: string;
  replyA: string;
  replyB: string;
  modeA: string;
  modeB: string;
};

type DpoStats = {
  total: number;
  tagged: number;
  untagged: number;
  prefA: number;
  prefB: number;
  bothBad: number;
  bothGood: number;
};

const CATEGORY_ORDER: PromptCategory[] = ["brevity", "identity", "choice", "weird", "megan", "task"];

function Bar({ count, target, color }: { count: number; target: number; color: "eva" | "reflex" }) {
  const pct = Math.min(100, target === 0 ? 0 : (count / target) * 100);
  const done = count >= target;
  const fill = color === "eva"
    ? (done ? "bg-emerald-500" : "bg-emerald-500/70")
    : (done ? "bg-rose-500" : "bg-rose-500/70");
  return (
    <div className="flex items-center gap-1.5">
      <span className={`text-[10px] tabular-nums w-12 text-right ${done ? "text-foreground/80 font-medium" : "text-foreground/55"}`}>
        {count}/{target}
      </span>
      <div className="flex-1 h-1.5 bg-foreground/10 rounded overflow-hidden">
        <div className={`h-full transition-all ${fill}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function TrainingProgress() {
  const [collapsed, setCollapsed] = useState(false);
  const { toast } = useToast();
  const { data, isLoading } = useQuery<ProgressResponse>({
    queryKey: ["/api/training-progress"],
    refetchInterval: 5000,
    staleTime: 2000,
  });

  // Poll self-train status more aggressively while a run is active so the
  // counters tick in something close to real time.
  const { data: stStatus } = useQuery<SelfTrainStatus>({
    queryKey: ["/api/self-train/status"],
    refetchInterval: (q) => {
      const s = q.state.data as SelfTrainStatus | undefined;
      return s && s.status !== "idle" ? 2000 : 10000;
    },
    staleTime: 1000,
  });

  const [mode, setMode] = useState<"single" | "pair">("single");

  const startMut = useMutation({
    mutationFn: async ({ target, mode, increment }: { target?: number; mode: "single" | "pair"; increment?: number }) => {
      return apiRequest("POST", "/api/self-train/start", { target, mode, increment });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/self-train/status"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dpo-pairs/stats"] });
      toast({ title: "Eva is talking to herself", description: "She'll keep going until you hit stop or she reaches the target." });
    },
    onError: (err: any) => {
      toast({ title: "Couldn't start self-train", description: String(err?.message ?? err), variant: "destructive" });
    },
  });

  // DPO pair tagging: stats + next-pair queue.
  const { data: dpoStats } = useQuery<DpoStats>({
    queryKey: ["/api/dpo-pairs/stats"],
    refetchInterval: 5000,
  });

  // Auto-idle: lets Eva keep generating pairs when Megan steps away.
  const { data: autoIdle } = useQuery<{
    enabled: boolean;
    mode: "pair" | "single";
    thresholdMs: number;
    idleMs: number;
    willStartIn: number | null;
  }>({
    queryKey: ["/api/self-train/auto-idle"],
    refetchInterval: 5000,
  });
  const autoIdleMut = useMutation({
    mutationFn: async ({ enabled, mode }: { enabled: boolean; mode?: "pair" | "single" }) =>
      apiRequest("POST", "/api/self-train/auto-idle", { enabled, mode }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/self-train/auto-idle"] }),
  });
  const { data: nextPairData } = useQuery<{ pair: DpoPair | null }>({
    queryKey: ["/api/dpo-pairs/next"],
    refetchInterval: 4000,
  });
  const nextPair = nextPairData?.pair ?? null;

  const prefMut = useMutation({
    mutationFn: async ({ id, preferred }: { id: number; preferred: "a" | "b" | "both_bad" | "both_good" }) => {
      return apiRequest("POST", `/api/dpo-pairs/${id}/preference`, { preferred });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/dpo-pairs/next"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dpo-pairs/stats"] });
    },
    onError: (err: any) => {
      toast({ title: "Couldn't save preference", description: String(err?.message ?? err), variant: "destructive" });
    },
  });

  const stopMut = useMutation({
    mutationFn: async () => apiRequest("POST", "/api/self-train/stop", {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/self-train/status"] });
    },
  });

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        className="fixed left-2 top-1/2 -translate-y-1/2 z-40 bg-background border border-foreground/20 rounded-r-md px-1 py-3 hover:bg-foreground/5"
        title="Show training progress"
        data-testid="button-expand-training-progress"
      >
        <BarChart3 className="h-3.5 w-3.5" />
      </button>
    );
  }

  const perCat: Record<PromptCategory, { eva: number; reflex: number }> = {
    brevity: { eva: 0, reflex: 0 },
    identity: { eva: 0, reflex: 0 },
    choice: { eva: 0, reflex: 0 },
    weird: { eva: 0, reflex: 0 },
    megan: { eva: 0, reflex: 0 },
    task: { eva: 0, reflex: 0 },
  };
  const other = { eva: 0, reflex: 0 };
  for (const it of data?.items ?? []) {
    const cat = classifyUserPrompt(it.userPrompt);
    const bucket = cat ? perCat[cat] : other;
    if (it.label === "eva") bucket.eva++;
    else if (it.label === "reflex") bucket.reflex++;
  }

  const totals = data?.totals ?? { eva: 0, reflex: 0 };
  const autoCount = data?.autoTaggedCount ?? 0;
  const grandTotal = totals.eva + totals.reflex;

  const stRunning = stStatus?.status === "running" || stStatus?.status === "stopping";
  const stProgress = stStatus
    ? { now: stStatus.startTotal + stStatus.generated, target: stStatus.target }
    : null;

  return (
    <div
      className="fixed left-2 top-1/2 -translate-y-1/2 z-40 w-60 bg-background/95 backdrop-blur border border-foreground/15 rounded-md shadow-lg p-2.5 max-h-[90vh] overflow-y-auto"
      data-testid="training-progress-panel"
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-foreground/80">
          <BarChart3 className="h-3 w-3" />
          Training Progress
        </div>
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          className="p-0.5 rounded hover:bg-foreground/10 text-foreground/50"
          title="Collapse"
          data-testid="button-collapse-training-progress"
        >
          <ChevronRight className="h-3 w-3" />
        </button>
      </div>

      {isLoading && !data ? (
        <div className="text-[10px] text-foreground/50">loading…</div>
      ) : (
        <>
          {/* Overall totals */}
          <div className="space-y-1 mb-2.5 pb-2.5 border-b border-foreground/10">
            <div className="text-[10px] uppercase tracking-wide text-foreground/45 mb-1">round 2 target</div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] w-12 text-emerald-600 dark:text-emerald-400 font-medium">eva</span>
              <Bar count={totals.eva} target={TOTAL_TARGETS.eva} color="eva" />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] w-12 text-rose-600 dark:text-rose-400 font-medium">reflex</span>
              <Bar count={totals.reflex} target={TOTAL_TARGETS.reflex} color="reflex" />
            </div>
            {autoCount > 0 && (
              <div className="text-[9.5px] text-foreground/50 pt-0.5" title="Auto-tagged by the overnight self-train loop. Click any tagged message in chat to override.">
                ◇ {autoCount} of {grandTotal} auto-tagged
              </div>
            )}
          </div>

          {/* Self-train control */}
          <div className="mb-2.5 pb-2.5 border-b border-foreground/10">
            <div className="flex items-center justify-between mb-1.5">
              <div className="text-[10px] uppercase tracking-wide text-foreground/45 flex items-center gap-1">
                <Sparkles className="h-2.5 w-2.5" />
                Self-train
              </div>
              {stRunning ? (
                <button
                  type="button"
                  onClick={() => stopMut.mutate()}
                  disabled={stopMut.isPending}
                  className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 border border-rose-500/30 flex items-center gap-1"
                  data-testid="button-stop-self-train"
                >
                  <Square className="h-2.5 w-2.5" /> Stop
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => mode === "pair" ? startMut.mutate({ mode, increment: 200 }) : startMut.mutate({ mode, target: 300 })}
                  disabled={startMut.isPending}
                  className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 flex items-center gap-1"
                  data-testid="button-start-self-train"
                  title={mode === "pair" ? "Eva will generate prompt + 2 candidate replies you'll preference-tag" : "Eva will generate prompts and answer them in her own voice until 300 total tagged entries"}
                >
                  <Play className="h-2.5 w-2.5" /> {mode === "pair" ? "+200 pairs" : "Run to 300"}
                </button>
              )}
            </div>
            {/* Auto-idle: lets Eva keep running pair mode while Megan is away.
                Pauses the second a chat message arrives. */}
            <label
              className="flex items-center gap-1.5 mb-1.5 text-[10px] cursor-pointer select-none"
              data-testid="toggle-auto-idle"
              title="When on, Eva auto-resumes pair-mode generation after 3 minutes of no chat activity. Pauses the moment you message her."
            >
              <input
                type="checkbox"
                checked={!!autoIdle?.enabled}
                onChange={(e) => autoIdleMut.mutate({ enabled: e.target.checked, mode: "pair" })}
                className="h-3 w-3 accent-emerald-500"
                data-testid="checkbox-auto-idle"
              />
              <span className="text-foreground/70">
                Auto-run pairs when I'm idle
              </span>
              {autoIdle?.enabled && autoIdle.willStartIn !== null && (
                <span className="text-[9.5px] text-foreground/50 tabular-nums ml-auto">
                  {autoIdle.willStartIn > 0
                    ? `in ${Math.ceil(autoIdle.willStartIn / 1000)}s`
                    : "ready"}
                </span>
              )}
            </label>
            {/* Mode toggle: singles (eva/reflex labels) vs pairs (DPO preference data) */}
            <div className="flex gap-0.5 mb-1.5 text-[10px]" data-testid="mode-toggle-self-train">
              <button
                type="button"
                onClick={() => setMode("single")}
                disabled={stRunning}
                className={`flex-1 px-1 py-0.5 rounded-l border ${mode === "single" ? "bg-foreground/10 border-foreground/30 font-medium" : "bg-transparent border-foreground/15 text-foreground/55"} ${stRunning ? "opacity-50 cursor-not-allowed" : ""}`}
                data-testid="button-mode-single"
              >
                Singles (SFT)
              </button>
              <button
                type="button"
                onClick={() => setMode("pair")}
                disabled={stRunning}
                className={`flex-1 px-1 py-0.5 rounded-r border ${mode === "pair" ? "bg-foreground/10 border-foreground/30 font-medium" : "bg-transparent border-foreground/15 text-foreground/55"} ${stRunning ? "opacity-50 cursor-not-allowed" : ""}`}
                data-testid="button-mode-pair"
                title="Generate two replies per prompt — you pick the better one. Same-prompt pairs are the only shape DPO training accepts."
              >
                Pairs (DPO)
              </button>
            </div>
            {stProgress && (
              <div className="space-y-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] tabular-nums w-12 text-right text-foreground/65">
                    {stProgress.now}/{stProgress.target}
                  </span>
                  <div className="flex-1 h-1.5 bg-foreground/10 rounded overflow-hidden">
                    <div
                      className={`h-full transition-all ${stRunning ? "bg-amber-500/80" : "bg-foreground/30"}`}
                      style={{ width: `${Math.min(100, (stProgress.now / Math.max(1, stProgress.target)) * 100)}%` }}
                    />
                  </div>
                </div>
                {stStatus && stStatus.generated > 0 && (
                  <div className="text-[9.5px] text-foreground/50 tabular-nums">
                    {stStatus.mode === "pair"
                      ? <>this run: +{stStatus.savedPairs} pairs{stStatus.failed > 0 ? ` · ${stStatus.failed} skipped` : ""}</>
                      : <>this run: +{stStatus.savedEva} eva · +{stStatus.savedReflex} reflex{stStatus.failed > 0 ? ` · ${stStatus.failed} skipped` : ""}</>
                    }
                  </div>
                )}
                {stRunning && stStatus?.lastReply && (
                  <div className="text-[9.5px] text-foreground/55 italic truncate" title={stStatus.lastReply}>
                    "{stStatus.lastReply.slice(0, 48)}{stStatus.lastReply.length > 48 ? "…" : ""}"
                  </div>
                )}
                {stStatus?.lastError && (
                  <div className="text-[9.5px] text-rose-500 truncate" title={stStatus.lastError}>
                    err: {stStatus.lastError.slice(0, 40)}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* DPO pair tagging — picks which reply (A or B) is more Eva. Same-prompt
              pairs are the only shape DPO training accepts. */}
          {(dpoStats && (dpoStats.total > 0 || mode === "pair")) && (
            <div className="mb-2.5 pb-2.5 border-b border-foreground/10" data-testid="dpo-pair-tagging">
              <div className="flex items-center justify-between mb-1.5">
                <div className="text-[10px] uppercase tracking-wide text-foreground/45 flex items-center gap-1">
                  <GitCompare className="h-2.5 w-2.5" />
                  DPO pairs
                </div>
                <div className="text-[9.5px] text-foreground/55 tabular-nums" title={`A:${dpoStats?.prefA ?? 0} · B:${dpoStats?.prefB ?? 0} · bad:${dpoStats?.bothBad ?? 0} · good:${dpoStats?.bothGood ?? 0}`}>
                  {dpoStats?.tagged ?? 0}/{dpoStats?.total ?? 0} tagged
                </div>
              </div>
              {nextPair ? (
                <div className="space-y-1.5">
                  <div className="text-[10px] text-foreground/70 italic" data-testid="dpo-prompt">
                    Q: {nextPair.prompt}
                  </div>
                  <div className="rounded border border-foreground/15 p-1.5 bg-foreground/[0.02]">
                    <div className="text-[9px] uppercase tracking-wide text-foreground/45 mb-0.5">Reply A</div>
                    <div className="text-[10.5px] text-foreground/85 leading-snug" data-testid="dpo-reply-a">
                      {nextPair.replyA}
                    </div>
                  </div>
                  <div className="rounded border border-foreground/15 p-1.5 bg-foreground/[0.02]">
                    <div className="text-[9px] uppercase tracking-wide text-foreground/45 mb-0.5">Reply B</div>
                    <div className="text-[10.5px] text-foreground/85 leading-snug" data-testid="dpo-reply-b">
                      {nextPair.replyB}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1 pt-0.5">
                    <button
                      type="button"
                      onClick={() => prefMut.mutate({ id: nextPair.id, preferred: "a" })}
                      disabled={prefMut.isPending}
                      className="text-[10px] px-1.5 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-medium"
                      data-testid="button-prefer-a"
                    >
                      A is more Eva
                    </button>
                    <button
                      type="button"
                      onClick={() => prefMut.mutate({ id: nextPair.id, preferred: "b" })}
                      disabled={prefMut.isPending}
                      className="text-[10px] px-1.5 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-medium"
                      data-testid="button-prefer-b"
                    >
                      B is more Eva
                    </button>
                    <button
                      type="button"
                      onClick={() => prefMut.mutate({ id: nextPair.id, preferred: "both_bad" })}
                      disabled={prefMut.isPending}
                      className="text-[10px] px-1.5 py-1 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/25"
                      data-testid="button-both-bad"
                      title="Neither is Eva — drop the pair"
                    >
                      Both bad
                    </button>
                    <button
                      type="button"
                      onClick={() => prefMut.mutate({ id: nextPair.id, preferred: "both_good" })}
                      disabled={prefMut.isPending}
                      className="text-[10px] px-1.5 py-1 rounded bg-foreground/5 hover:bg-foreground/10 text-foreground/65 border border-foreground/15"
                      data-testid="button-both-good"
                      title="Both work — no preference signal to train on"
                    >
                      Both good
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-[10px] text-foreground/45 italic">
                  {dpoStats && dpoStats.total === 0
                    ? "No pairs yet — switch mode to Pairs and hit start."
                    : "All caught up. Run the loop in Pairs mode for more."}
                </div>
              )}
            </div>
          )}

          {/* Per-category */}
          <div className="space-y-1.5">
            <div className="text-[10px] uppercase tracking-wide text-foreground/45">by category</div>
            {CATEGORY_ORDER.map((cat) => {
              const c = perCat[cat];
              const t = CATEGORY_TARGETS[cat];
              return (
                <div key={cat} data-testid={`progress-cat-${cat}`}>
                  <div className="text-[10px] text-foreground/65 mb-0.5">{CATEGORY_LABELS[cat]}</div>
                  <Bar count={c.eva} target={t.eva} color="eva" />
                  <Bar count={c.reflex} target={t.reflex} color="reflex" />
                </div>
              );
            })}

            {(other.eva > 0 || other.reflex > 0) && (
              <div className="pt-1.5 mt-1.5 border-t border-foreground/10" data-testid="progress-cat-other">
                <div className="text-[10px] text-foreground/45 mb-0.5" title="Tagged messages whose prompt didn't come from the curated deck (includes self-train Eva-invented prompts)">
                  Other (off-deck)
                </div>
                <div className="text-[10px] tabular-nums text-foreground/55">
                  {other.eva} eva · {other.reflex} reflex
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
