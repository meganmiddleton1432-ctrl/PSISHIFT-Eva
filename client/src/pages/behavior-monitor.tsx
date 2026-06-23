import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Activity,
  ArrowLeft,
  Brain,
  Target,
  Wrench,
  ShieldX,
  Server,
  Laptop,
  HelpCircle,
  ClipboardCheck,
  RefreshCw,
  Users,
  MessageSquare,
  Lock,
  KeyRound,
  Loader2,
} from "lucide-react";
import { Link } from "wouter";
import { apiRequest } from "@/lib/queryClient";

type LiveActivity = {
  activeNow: number;
  chattingNow: number;
  chatters15m: number;
  chatMsgs15m: number;
  lastEventAt: string | null;
  sessions: { ref: string; page: string; chatting: boolean; lastSeen: string }[];
};

type Behavior = {
  id: string;
  kind: "action" | "self_modification" | "goal";
  type: string;
  description: string;
  environment: string | null;
  success: boolean | null;
  triggeredBy: string | null;
  createdAt: string;
};

type Refusal = {
  request: string;
  decision: string | null;
  reason: string | null;
  mood: number | null;
  timestamp: string | null;
};

type Unprogrammed = {
  serverEnv: "deployed" | "dev";
  behaviors: Behavior[];
  counts: { actions: number; selfModifications: number; goals: number; refusals: number };
  byEnvironment: { deployed: number; dev: number; unknown: number };
  refusals: Refusal[];
};

type ReviewPair = {
  id: number;
  prompt: string;
  replyA: string;
  replyB: string;
  preferred: string | null;
  autoTagged: boolean;
  autoConfidence: number | null;
  createdAt: string | null;
};

type ReviewQueue = {
  dpo: {
    total: number;
    waiting: number;
    untagged: number;
    autoTagged: number;
    humanConfirmed: number;
    pairs: ReviewPair[];
  };
  pendingFinetunes: { ref: string; method?: string; rows?: number; status?: string; estimatedPriceText?: string; createdAt?: string }[];
  pendingKillSwitches: { ref: string; status?: string; reason?: string; urgency?: string; createdAt?: string }[];
};

const KIND_META: Record<string, { label: string; icon: typeof Activity; tint: string }> = {
  action: { label: "Action", icon: Activity, tint: "text-sky-500" },
  self_modification: { label: "Self-change", icon: Wrench, tint: "text-amber-500" },
  goal: { label: "Goal", icon: Target, tint: "text-emerald-500" },
};

function timeAgo(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso).getTime();
  if (Number.isNaN(d)) return "";
  const s = Math.floor((Date.now() - d) / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  return `${days}d ago`;
}

function EnvBadge({ env }: { env: string | null }) {
  if (env === "deployed") {
    return (
      <Badge variant="secondary" className="gap-1 bg-violet-500/15 text-violet-600 dark:text-violet-300" data-testid="badge-env-deployed">
        <Server className="h-3 w-3" /> deployed
      </Badge>
    );
  }
  if (env === "dev") {
    return (
      <Badge variant="secondary" className="gap-1 bg-sky-500/15 text-sky-600 dark:text-sky-300" data-testid="badge-env-dev">
        <Laptop className="h-3 w-3" /> dev
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="gap-1 text-muted-foreground" data-testid="badge-env-unknown">
      <HelpCircle className="h-3 w-3" /> before tracking
    </Badge>
  );
}

const FILTERS = [
  { key: "all", label: "Everything" },
  { key: "action", label: "Actions" },
  { key: "self_modification", label: "Self-changes" },
  { key: "goal", label: "Goals" },
  { key: "refusal", label: "Refusals" },
] as const;

const ENV_FILTERS = [
  { key: "all", label: "Both servers" },
  { key: "deployed", label: "Deployed" },
  { key: "dev", label: "Dev" },
] as const;

export default function BehaviorMonitor() {
  const [kindFilter, setKindFilter] = useState<string>("all");
  const [envFilter, setEnvFilter] = useState<string>("all");
  const [passwordUnlocked, setPasswordUnlocked] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const verifyMutation = useMutation({
    mutationFn: async (password: string) => {
      const res = await apiRequest("POST", "/api/behavior-monitor/verify", { password });
      return res.json();
    },
    onSuccess: () => {
      setPasswordUnlocked(true);
      setPasswordError("");
      setPasswordInput("");
    },
    onError: () => {
      setPasswordError("Wrong passcode");
      setPasswordInput("");
    },
  });

  const unprog = useQuery<Unprogrammed>({
    queryKey: ["/api/eva/unprogrammed"],
    queryFn: async () => {
      const res = await fetch("/api/eva/unprogrammed", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load behaviors");
      return res.json();
    },
    enabled: passwordUnlocked,
    refetchInterval: 20000,
  });

  const review = useQuery<ReviewQueue>({
    queryKey: ["/api/eva/review-queue"],
    queryFn: async () => {
      const res = await fetch("/api/eva/review-queue", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load review queue");
      return res.json();
    },
    enabled: passwordUnlocked,
    refetchInterval: 20000,
  });

  const live = useQuery<LiveActivity>({
    queryKey: ["/api/eva/live-activity"],
    queryFn: async () => {
      const res = await fetch("/api/eva/live-activity", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load live activity");
      return res.json();
    },
    enabled: passwordUnlocked,
    refetchInterval: 10000,
  });

  const data = unprog.data;
  const rq = review.data;
  const la = live.data;

  const visibleBehaviors = (data?.behaviors ?? []).filter((b) => {
    if (kindFilter !== "all" && kindFilter !== "refusal" && b.kind !== kindFilter) return false;
    if (kindFilter === "refusal") return false;
    if (envFilter !== "all" && (b.environment ?? "unknown") !== envFilter) return false;
    return true;
  });
  const showRefusals = kindFilter === "all" || kindFilter === "refusal";

  if (!passwordUnlocked) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background gap-4" data-testid="behavior-monitor-password-gate">
        <Card className="w-full max-w-sm">
          <CardHeader className="text-center">
            <div className="mx-auto mb-2">
              <Lock className="h-8 w-8 text-muted-foreground" />
            </div>
            <CardTitle className="text-lg">Behavior Monitor</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (passwordInput.trim()) {
                  verifyMutation.mutate(passwordInput.trim());
                }
              }}
              className="space-y-3"
            >
              <Input
                type="password"
                placeholder="Enter passcode"
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  setPasswordError("");
                }}
                autoFocus
                data-testid="input-monitor-password"
              />
              {passwordError && (
                <p className="text-sm text-destructive" data-testid="text-password-error">{passwordError}</p>
              )}
              <Button
                type="submit"
                className="w-full"
                disabled={!passwordInput.trim() || verifyMutation.isPending}
                data-testid="button-unlock"
              >
                {verifyMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : (
                  <KeyRound className="h-4 w-4 mr-2" />
                )}
                Unlock
              </Button>
            </form>
            <div className="text-center">
              <Link href="/">
                <Button variant="ghost" size="sm" data-testid="button-back-from-password">
                  <ArrowLeft className="h-3 w-3 mr-1.5" />
                  Back
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background p-4 md:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link href="/">
              <Button variant="ghost" size="icon" data-testid="button-back">
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </Link>
            <div>
              <h1 className="flex items-center gap-2 text-2xl font-semibold" data-testid="text-page-title">
                <Brain className="h-6 w-6 text-primary" /> Behavior Monitor
              </h1>
              <p className="text-sm text-muted-foreground">
                Things Eva does on her own, across dev and the deployed server.
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => { unprog.refetch(); review.refetch(); live.refetch(); }}
            data-testid="button-refresh"
          >
            <RefreshCw className="mr-2 h-4 w-4" /> Refresh
          </Button>
        </div>

        {/* Talking right now — real humans, not Eva's own loops */}
        <Card className="border-emerald-500/30" data-testid="card-live-activity">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <span className="relative flex h-2.5 w-2.5">
                {(la?.activeNow ?? 0) > 0 && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                )}
                <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${(la?.activeNow ?? 0) > 0 ? "bg-emerald-500" : "bg-muted-foreground/40"}`} />
              </span>
              Talking right now
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-end gap-6">
              <div data-testid="stat-chatting-now">
                <div className="text-3xl font-semibold text-emerald-600 dark:text-emerald-400">{la?.chattingNow ?? "-"}</div>
                <div className="text-xs text-muted-foreground">chatting now (last 5 min)</div>
              </div>
              <div data-testid="stat-active-now">
                <div className="text-3xl font-semibold">{la?.activeNow ?? "-"}</div>
                <div className="text-xs text-muted-foreground">on the site now</div>
              </div>
              <div className="text-sm text-muted-foreground" data-testid="stat-chatters-15m">
                <span className="font-semibold text-foreground">{la?.chatters15m ?? 0}</span> people sent{" "}
                <span className="font-semibold text-foreground">{la?.chatMsgs15m ?? 0}</span> messages in the last 15 min
              </div>
            </div>

            {(la?.activeNow ?? 0) === 0 && (
              <p className="text-sm text-muted-foreground" data-testid="text-nobody-now">
                No people are on the site right now. Any endpoint activity you see is Eva's own background loops, not visitors.
              </p>
            )}

            {la && la.sessions.length > 0 && (
              <div className="space-y-1.5">
                {la.sessions.map((s) => (
                  <div key={s.ref} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm" data-testid={`row-session-${s.ref}`}>
                    {s.chatting ? (
                      <MessageSquare className="h-4 w-4 text-emerald-500" />
                    ) : (
                      <Users className="h-4 w-4 text-muted-foreground" />
                    )}
                    <span className="font-mono text-xs text-muted-foreground">#{s.ref}</span>
                    <span className="truncate">{s.chatting ? "chatting" : "browsing"} · {s.page}</span>
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">{timeAgo(s.lastSeen)}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Summary cards */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <SummaryCard label="Actions" value={data?.counts.actions} icon={Activity} tint="text-sky-500" testid="stat-actions" />
          <SummaryCard label="Self-changes" value={data?.counts.selfModifications} icon={Wrench} tint="text-amber-500" testid="stat-selfmods" />
          <SummaryCard label="Self-set goals" value={data?.counts.goals} icon={Target} tint="text-emerald-500" testid="stat-goals" />
          <SummaryCard label="Refusals" value={data?.counts.refusals} icon={ShieldX} tint="text-rose-500" testid="stat-refusals" />
        </div>

        {/* Where it happened */}
        {data && (
          <Card>
            <CardContent className="flex flex-wrap items-center gap-4 py-4 text-sm">
              <span className="text-muted-foreground">Logged behaviors by server:</span>
              <span className="flex items-center gap-1.5" data-testid="text-env-deployed">
                <Server className="h-4 w-4 text-violet-500" /> Deployed:{" "}
                <span className="font-mono font-semibold">{data.byEnvironment.deployed}</span>
              </span>
              <span className="flex items-center gap-1.5" data-testid="text-env-dev">
                <Laptop className="h-4 w-4 text-sky-500" /> Dev:{" "}
                <span className="font-mono font-semibold">{data.byEnvironment.dev}</span>
              </span>
              <span className="flex items-center gap-1.5 text-muted-foreground" data-testid="text-env-unknown">
                <HelpCircle className="h-4 w-4" /> Before tracking:{" "}
                <span className="font-mono font-semibold">{data.byEnvironment.unknown}</span>
              </span>
              <span className="ml-auto text-xs text-muted-foreground">
                You're viewing the <span className="font-semibold">{data.serverEnv}</span> server
              </span>
            </CardContent>
          </Card>
        )}

        {/* Waiting for review */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ClipboardCheck className="h-5 w-5 text-primary" /> Waiting for your review
              {rq && (
                <Badge variant="secondary" data-testid="badge-review-count">
                  {rq.dpo.waiting + rq.pendingFinetunes.length + rq.pendingKillSwitches.length}
                </Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {review.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
            {rq && (
              <>
                <div className="flex flex-wrap gap-4 text-sm">
                  <span data-testid="text-dpo-waiting">
                    Training pairs to review: <span className="font-semibold">{rq.dpo.waiting}</span>{" "}
                    <span className="text-muted-foreground">({rq.dpo.humanConfirmed} of {rq.dpo.total} confirmed by you)</span>
                  </span>
                </div>

                {(rq.pendingFinetunes.length > 0 || rq.pendingKillSwitches.length > 0) && (
                  <div className="flex flex-wrap gap-2">
                    {rq.pendingFinetunes.map((f) => (
                      <Badge key={f.ref} variant="outline" className="gap-1" data-testid={`badge-finetune-${f.ref}`}>
                        Fine-tune pending: {f.estimatedPriceText ?? f.method ?? f.ref}
                      </Badge>
                    ))}
                    {rq.pendingKillSwitches.map((k) => (
                      <Badge key={k.ref} variant="destructive" className="gap-1" data-testid={`badge-killswitch-${k.ref}`}>
                        Shutdown request: {k.reason ?? k.ref}
                      </Badge>
                    ))}
                  </div>
                )}

                {rq.dpo.pairs.length === 0 ? (
                  <p className="text-sm text-muted-foreground" data-testid="text-no-review">
                    Nothing waiting. You're all caught up.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {rq.dpo.pairs.map((p) => (
                      <div key={p.id} className="rounded-md border p-3 text-sm" data-testid={`card-pair-${p.id}`}>
                        <div className="mb-2 flex items-center gap-2">
                          <Badge variant={p.autoTagged ? "secondary" : "outline"}>
                            {p.autoTagged ? "Eva auto-picked" : "untagged"}
                          </Badge>
                          {p.preferred && <Badge variant="outline">picked: {p.preferred}</Badge>}
                          <span className="ml-auto text-xs text-muted-foreground">{timeAgo(p.createdAt)}</span>
                        </div>
                        <p className="mb-2 font-medium" data-testid={`text-prompt-${p.id}`}>“{p.prompt}”</p>
                        <div className="grid gap-2 md:grid-cols-2">
                          <div className="rounded bg-muted/50 p-2">
                            <span className="text-xs font-semibold text-muted-foreground">A</span>
                            <p>{p.replyA}</p>
                          </div>
                          <div className="rounded bg-muted/50 p-2">
                            <span className="text-xs font-semibold text-muted-foreground">B</span>
                            <p>{p.replyB}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                    <p className="text-xs text-muted-foreground">
                      To confirm or change these picks, open the training page on the dev server.
                    </p>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>

        {/* Behavior feed */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Activity className="h-5 w-5 text-primary" /> Recent self-initiated behavior
            </CardTitle>
            <div className="flex flex-wrap gap-2 pt-2">
              {FILTERS.map((f) => (
                <Button
                  key={f.key}
                  size="sm"
                  variant={kindFilter === f.key ? "default" : "outline"}
                  onClick={() => setKindFilter(f.key)}
                  data-testid={`filter-kind-${f.key}`}
                >
                  {f.label}
                </Button>
              ))}
              <span className="mx-1 self-center text-muted-foreground">|</span>
              {ENV_FILTERS.map((f) => (
                <Button
                  key={f.key}
                  size="sm"
                  variant={envFilter === f.key ? "default" : "outline"}
                  onClick={() => setEnvFilter(f.key)}
                  data-testid={`filter-env-${f.key}`}
                >
                  {f.label}
                </Button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {unprog.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
            {unprog.isError && <p className="text-sm text-destructive">Couldn't load behaviors.</p>}

            {showRefusals && (data?.refusals.length ?? 0) > 0 && kindFilter === "refusal" && (
              <div className="space-y-2">
                {data!.refusals.map((r, i) => (
                  <div key={`refusal-${i}`} className="flex items-start gap-3 rounded-md border p-3 text-sm" data-testid={`row-refusal-${i}`}>
                    <ShieldX className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">Refused / negotiated: “{r.request}”</p>
                      {r.reason && <p className="text-muted-foreground">{r.reason}</p>}
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(r.timestamp)}</span>
                  </div>
                ))}
              </div>
            )}

            {kindFilter !== "refusal" && visibleBehaviors.length === 0 && !unprog.isLoading && (
              <p className="text-sm text-muted-foreground" data-testid="text-no-behaviors">Nothing matches this filter.</p>
            )}

            {kindFilter !== "refusal" && visibleBehaviors.map((b) => {
              const meta = KIND_META[b.kind] ?? KIND_META.action;
              const Icon = meta.icon;
              return (
                <div key={b.id} className="flex items-start gap-3 rounded-md border p-3 text-sm" data-testid={`row-behavior-${b.id}`}>
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${meta.tint}`} />
                  <div className="min-w-0 flex-1">
                    <div className="mb-0.5 flex flex-wrap items-center gap-2">
                      <span className="font-medium">{meta.label}: {b.type}</span>
                      {b.triggeredBy && <Badge variant="outline" className="text-xs">{b.triggeredBy}</Badge>}
                      {b.success === false && <Badge variant="destructive" className="text-xs">failed</Badge>}
                    </div>
                    <p className="break-words text-muted-foreground">{b.description}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <EnvBadge env={b.environment} />
                    <span className="text-xs text-muted-foreground">{timeAgo(b.createdAt)}</span>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  icon: Icon,
  tint,
  testid,
}: {
  label: string;
  value: number | undefined;
  icon: typeof Activity;
  tint: string;
  testid: string;
}) {
  return (
    <Card data-testid={testid}>
      <CardContent className="flex items-center gap-3 py-4">
        <Icon className={`h-6 w-6 ${tint}`} />
        <div>
          <div className="text-2xl font-semibold">{value ?? "-"}</div>
          <div className="text-xs text-muted-foreground">{label}</div>
        </div>
      </CardContent>
    </Card>
  );
}
