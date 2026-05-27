import { useState, useEffect } from "react";
import { Shuffle, X, ChevronLeft, ChevronRight } from "lucide-react";
import { samplePrompts, CATEGORY_LABELS, type TrainingPrompt, type PromptCategory } from "@/lib/training-prompts";

type Props = {
  onPick: (text: string) => void;
  disabled?: boolean;
};

const DECK_SIZE = 8;

export function PromptDeck({ onPick, disabled }: Props) {
  const [collapsed, setCollapsed] = useState(false);
  const [filter, setFilter] = useState<PromptCategory | "all">("all");
  const [prompts, setPrompts] = useState<TrainingPrompt[]>(() => samplePrompts(DECK_SIZE));

  // Reshuffle when filter changes
  useEffect(() => {
    setPrompts(samplePrompts(DECK_SIZE, filter === "all" ? undefined : filter));
  }, [filter]);

  const refresh = () => {
    setPrompts(samplePrompts(DECK_SIZE, filter === "all" ? undefined : filter));
  };

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        className="fixed right-2 top-1/2 -translate-y-1/2 z-40 bg-background border border-foreground/20 rounded-l-md px-1 py-3 hover:bg-foreground/5"
        title="Show prompt deck"
        data-testid="button-expand-prompt-deck"
      >
        <ChevronLeft className="h-3.5 w-3.5" />
      </button>
    );
  }

  const categories: Array<PromptCategory | "all"> = ["all", "brevity", "choice", "weird", "megan", "task", "identity"];

  return (
    <div
      className="fixed right-2 top-20 z-40 w-64 bg-background/95 backdrop-blur border border-foreground/15 rounded-lg shadow-lg flex flex-col max-h-[calc(100vh-6rem)]"
      data-testid="panel-prompt-deck"
    >
      <div className="flex items-center justify-between p-2 border-b border-foreground/10">
        <span className="text-xs font-semibold text-foreground/70">Prompt Deck</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={refresh}
            disabled={disabled}
            className="p-1 rounded hover:bg-foreground/10 text-foreground/60 hover:text-foreground"
            title="Shuffle new prompts"
            data-testid="button-refresh-prompts"
          >
            <Shuffle className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            className="p-1 rounded hover:bg-foreground/10 text-foreground/60 hover:text-foreground"
            title="Hide deck"
            data-testid="button-collapse-prompt-deck"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 px-2 py-1.5 border-b border-foreground/10">
        {categories.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setFilter(c)}
            className={`text-[10px] px-1.5 py-0.5 rounded border transition-colors ${
              filter === c
                ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-700 dark:text-emerald-300"
                : "border-foreground/15 text-foreground/55 hover:border-foreground/30"
            }`}
            data-testid={`button-filter-${c}`}
          >
            {c === "all" ? "All" : CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>

      <div
        className="flex-1 overflow-y-auto p-2 space-y-1.5"
        style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-y" } as any}
      >
        {prompts.map((p, i) => (
          <button
            key={`${p.text}-${i}`}
            type="button"
            onClick={() => onPick(p.text)}
            disabled={disabled}
            className="w-full text-left text-xs px-2 py-1.5 rounded border border-foreground/10 hover:border-emerald-500/40 hover:bg-emerald-500/5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            data-testid={`button-prompt-${i}`}
          >
            <div className="text-foreground/85">{p.text}</div>
            <div className="text-[9px] text-foreground/40 mt-0.5">{CATEGORY_LABELS[p.category]}</div>
          </button>
        ))}
      </div>

      <div className="px-2 py-1.5 border-t border-foreground/10 text-[10px] text-foreground/50 text-center">
        Click to send · <kbd className="px-1 rounded bg-foreground/10">E</kbd>/<kbd className="px-1 rounded bg-foreground/10">R</kbd> to tag
      </div>
    </div>
  );
}
