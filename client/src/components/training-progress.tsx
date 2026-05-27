import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, BarChart3 } from "lucide-react";
import {
  classifyUserPrompt,
  CATEGORY_LABELS,
  CATEGORY_TARGETS,
  TOTAL_TARGETS,
  type PromptCategory,
} from "@/lib/training-prompts";

type ProgressItem = { messageId: number; label: string; userPrompt: string };
type ProgressResponse = { items: ProgressItem[]; totals: { eva: number; reflex: number } };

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
  const { data, isLoading } = useQuery<ProgressResponse>({
    queryKey: ["/api/training-progress"],
    refetchInterval: 5000,
    staleTime: 2000,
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

  // Build per-category counts. Items whose userPrompt doesn't match the
  // curated deck go into "other" so the totals still match the table count.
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

  return (
    <div
      className="fixed left-2 top-1/2 -translate-y-1/2 z-40 w-56 bg-background/95 backdrop-blur border border-foreground/15 rounded-md shadow-lg p-2.5"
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
          </div>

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
                <div className="text-[10px] text-foreground/45 mb-0.5" title="Tagged messages whose prompt didn't come from the curated deck">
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
