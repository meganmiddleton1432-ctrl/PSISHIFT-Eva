import { useState } from "react";
import { Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ArrowLeft, Cpu, Activity, Play, Square, Loader2, Wifi, WifiOff, RefreshCw, Lock, KeyRound, Brain, CheckCircle2, Mail, AlertTriangle, Sparkles } from "lucide-react";
import { QuantumHardwarePanel } from "@/components/quantum-deep-state";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface AccessStatus {
  hasAccess: boolean;
  isAdmin: boolean;
  freeAccess: { expiresAt: string } | null;
  credits: number;
}

interface ContinuousStatus {
  running: boolean;
  iteration?: number;
  interval?: number;
  lastError?: string;
}

interface BridgeStatus {
  connected: boolean;
  backend?: string;
  qubits?: number;
  status?: string;
}

interface RetrainStage {
  generating: boolean;
  target: number;
  attempted: number;
  kept: number;
  skipped: number;
  datasetRows: number;
  jobId: string | null;
  jobStatus: string | null;
  model: string | null;
  requestMessage: string | null;
  estimatedPrice: number | null;
  error: string | null;
}

interface RetrainState {
  phase: string;
  message: string;
  error: string | null;
  judgeModel: string | null;
  localModelReady: boolean;
  sft: RetrainStage;
  dpo: RetrainStage;
  samples: Array<{ stage: "sft" | "dpo"; prompt: string; chosen: string; rejected?: string }>;
}

export default function DevTools() {
  const { toast } = useToast();
  const [passwordUnlocked, setPasswordUnlocked] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const { data: accessStatus, isLoading: accessLoading } = useQuery<AccessStatus>({
    queryKey: ["/api/access/status"],
  });

  const verifyMutation = useMutation({
    mutationFn: async (password: string) => {
      const res = await apiRequest("POST", "/api/dev-tools/verify", { password });
      return res.json();
    },
    onSuccess: () => {
      setPasswordUnlocked(true);
      setPasswordError("");
      setPasswordInput("");
    },
    onError: () => {
      setPasswordError("Wrong password");
      setPasswordInput("");
    },
  });

  const { data: continuousStatus, isLoading: continuousLoading } = useQuery<ContinuousStatus>({
    queryKey: ["/api/quantum/continuous/status"],
    enabled: accessStatus?.isAdmin === true && passwordUnlocked,
    refetchInterval: 5000,
  });

  const { data: bridgeStatus, isLoading: bridgeLoading } = useQuery<BridgeStatus>({
    queryKey: ["/api/quantum/status"],
    enabled: accessStatus?.isAdmin === true && passwordUnlocked,
    refetchInterval: 10000,
  });

  const startMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/quantum/continuous/start");
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Evolution loop started" });
      queryClient.invalidateQueries({ queryKey: ["/api/quantum/continuous/status"] });
    },
    onError: (error: any) => {
      toast({ title: "Failed to start", description: error.message, variant: "destructive" });
    },
  });

  const stopMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/quantum/continuous/stop");
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Evolution loop stopped" });
      queryClient.invalidateQueries({ queryKey: ["/api/quantum/continuous/status"] });
    },
    onError: (error: any) => {
      toast({ title: "Failed to stop", description: error.message, variant: "destructive" });
    },
  });

  if (accessLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background" data-testid="dev-tools-loading">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!accessStatus?.isAdmin) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background gap-4" data-testid="dev-tools-unauthorized">
        <p className="text-lg text-muted-foreground">Not authorized</p>
        <Link href="/">
          <Button variant="outline" data-testid="button-back-home">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Home
          </Button>
        </Link>
      </div>
    );
  }

  if (!passwordUnlocked) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background gap-4" data-testid="dev-tools-password-gate">
        <Card className="w-full max-w-sm">
          <CardHeader className="text-center">
            <div className="mx-auto mb-2">
              <Lock className="h-8 w-8 text-muted-foreground" />
            </div>
            <CardTitle className="text-lg">Dev Tools</CardTitle>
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
                placeholder="Enter password"
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  setPasswordError("");
                }}
                autoFocus
                data-testid="input-dev-password"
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
    <div className="min-h-screen bg-background" data-testid="dev-tools-page">
      <div className="max-w-4xl mx-auto p-6 md:p-10">
        <div className="mb-6 flex items-center gap-3 flex-wrap">
          <Link href="/">
            <Button variant="ghost" size="sm" data-testid="button-back">
              <ArrowLeft className="h-4 w-4 mr-1.5" />
              Back
            </Button>
          </Link>
          <h1 className="text-2xl font-bold" data-testid="text-dev-tools-title">Dev Tools</h1>
          <Badge variant="secondary" className="text-xs" data-testid="badge-admin">Admin</Badge>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <Card data-testid="card-continuous-loop">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="h-4 w-4" />
                Quantum Evolution Loop
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {continuousLoading ? (
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" data-testid="continuous-loading" />
              ) : (
                <>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant={continuousStatus?.running ? "default" : "secondary"} data-testid="badge-loop-status">
                      {continuousStatus?.running ? "Running" : "Stopped"}
                    </Badge>
                    {continuousStatus?.iteration !== undefined && (
                      <span className="text-xs text-muted-foreground font-mono" data-testid="text-loop-iteration">
                        Iteration: {continuousStatus.iteration}
                      </span>
                    )}
                  </div>
                  {continuousStatus?.lastError && (
                    <p className="text-xs text-destructive" data-testid="text-loop-error">{continuousStatus.lastError}</p>
                  )}
                  <div className="flex gap-2 flex-wrap">
                    <Button
                      size="sm"
                      onClick={() => startMutation.mutate()}
                      disabled={continuousStatus?.running || startMutation.isPending}
                      data-testid="button-start-loop"
                    >
                      {startMutation.isPending ? (
                        <Loader2 className="h-3 w-3 animate-spin mr-1.5" />
                      ) : (
                        <Play className="h-3 w-3 mr-1.5" />
                      )}
                      Start
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => stopMutation.mutate()}
                      disabled={!continuousStatus?.running || stopMutation.isPending}
                      data-testid="button-stop-loop"
                    >
                      {stopMutation.isPending ? (
                        <Loader2 className="h-3 w-3 animate-spin mr-1.5" />
                      ) : (
                        <Square className="h-3 w-3 mr-1.5" />
                      )}
                      Stop
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => queryClient.invalidateQueries({ queryKey: ["/api/quantum/continuous/status"] })}
                      data-testid="button-refresh-loop"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card data-testid="card-bridge-status">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Cpu className="h-4 w-4" />
                Quantum Bridge
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {bridgeLoading ? (
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" data-testid="bridge-loading" />
              ) : (
                <>
                  <div className="flex items-center gap-2 flex-wrap">
                    {bridgeStatus?.connected ? (
                      <Badge variant="default" data-testid="badge-bridge-connected">
                        <Wifi className="h-3 w-3 mr-1" />
                        Connected
                      </Badge>
                    ) : (
                      <Badge variant="secondary" data-testid="badge-bridge-disconnected">
                        <WifiOff className="h-3 w-3 mr-1" />
                        Disconnected
                      </Badge>
                    )}
                  </div>
                  {bridgeStatus?.backend && (
                    <div className="text-xs text-muted-foreground space-y-1">
                      <p data-testid="text-bridge-backend">Backend: <span className="font-mono">{bridgeStatus.backend}</span></p>
                      {bridgeStatus.qubits !== undefined && (
                        <p data-testid="text-bridge-qubits">Qubits: <span className="font-mono">{bridgeStatus.qubits}</span></p>
                      )}
                      {bridgeStatus.status && (
                        <p data-testid="text-bridge-status">Status: <span className="font-mono">{bridgeStatus.status}</span></p>
                      )}
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="mt-6">
          <EvaRetrainCard enabled={accessStatus?.isAdmin === true && passwordUnlocked} />
        </div>

        <div className="mt-6">
          <Card data-testid="card-hardware-panel">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Cpu className="h-4 w-4" />
                IBM Quantum Hardware
              </CardTitle>
            </CardHeader>
            <CardContent>
              <QuantumHardwarePanel />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

const PHASE_LABELS: Record<string, string> = {
  idle: "Not started",
  sft_generating: "Eva is writing and judging identity answers",
  sft_ready: "Identity answers ready to train",
  sft_requested: "Ready for your approval (stage 1)",
  sft_training: "Stage 1 training is running",
  sft_complete: "Stage 1 done",
  dpo_generating: "Eva is making and judging preference pairs",
  dpo_ready: "Preference pairs ready to train",
  dpo_requested: "Ready for your approval (stage 2)",
  dpo_training: "Stage 2 training is running",
  dpo_complete: "Stage 2 done",
  promoted: "New voice is live",
  failed: "Something went wrong",
};

function priceText(p: number | null): string {
  if (p === null || Number.isNaN(p)) return "to be estimated";
  return `about $${p.toFixed(2)}`;
}

function EvaRetrainCard({ enabled }: { enabled: boolean }) {
  const { toast } = useToast();
  const [sftTarget, setSftTarget] = useState("60");
  const [dpoTarget, setDpoTarget] = useState("80");

  const { data, isLoading } = useQuery<RetrainState>({
    queryKey: ["/api/eva-retrain/status"],
    enabled,
    refetchInterval: 4000,
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["/api/eva-retrain/status"] });

  const simpleHandlers = {
    onSuccess: (r: any) => {
      if (r?.message) toast({ title: r.message });
      invalidate();
    },
    onError: (e: any) => {
      toast({ title: "Could not do that", description: e.message, variant: "destructive" });
    },
  };

  const startSft = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/eva-retrain/start-sft-gen", {
        target: parseInt(sftTarget || "60", 10),
      });
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Eva started writing identity answers" });
      invalidate();
    },
    onError: (e: any) => toast({ title: "Could not start", description: e.message, variant: "destructive" }),
  });

  const startDpo = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/eva-retrain/start-dpo-gen", {
        target: parseInt(dpoTarget || "80", 10),
      });
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Eva started making preference pairs" });
      invalidate();
    },
    onError: (e: any) => toast({ title: "Could not start", description: e.message, variant: "destructive" }),
  });

  const stop = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/eva-retrain/stop")).json(),
    ...simpleHandlers,
  });
  const runSft = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/eva-retrain/run-sft")).json(),
    ...simpleHandlers,
  });
  const runDpo = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/eva-retrain/run-dpo")).json(),
    ...simpleHandlers,
  });
  const promote = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/eva-retrain/promote")).json(),
    ...simpleHandlers,
  });
  const approve = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/eva-retrain/approve")).json(),
    ...simpleHandlers,
  });

  const phase = data?.phase ?? "idle";
  const busy =
    startSft.isPending ||
    startDpo.isPending ||
    stop.isPending ||
    runSft.isPending ||
    runDpo.isPending ||
    approve.isPending ||
    promote.isPending;
  const awaitingApproval = phase === "sft_requested" || phase === "dpo_requested";
  const generating = phase === "sft_generating" || phase === "dpo_generating";

  return (
    <Card data-testid="card-eva-retrain">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Brain className="h-4 w-4" />
          Retrain Eva's Voice (from scratch)
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {!enabled || isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" data-testid="retrain-loading" />
        ) : (
          <>
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant={phase === "failed" ? "destructive" : "default"} data-testid="badge-retrain-phase">
                {PHASE_LABELS[phase] ?? phase}
              </Badge>
              {generating && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
              <Button
                size="icon"
                variant="ghost"
                onClick={() => invalidate()}
                data-testid="button-retrain-refresh"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </div>

            {data?.message && (
              <p className="text-sm text-muted-foreground" data-testid="text-retrain-message">
                {data.message}
              </p>
            )}

            {data && !data.localModelReady && (
              <div className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-500" data-testid="text-retrain-localwarn">
                <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                <span>
                  Eva's own brain is not loaded here, so she cannot write her own answers. Open this on the live
                  published app, where her model is awake.
                </span>
              </div>
            )}

            {data?.judgeModel && (
              <p className="text-xs text-muted-foreground" data-testid="text-retrain-judge">
                Judge: <span className="font-mono">{data.judgeModel}</span>
              </p>
            )}

            {data?.error && (
              <p className="text-xs text-destructive" data-testid="text-retrain-error">{data.error}</p>
            )}

            {awaitingApproval && (
              <div
                className="rounded-md border border-emerald-500/40 bg-emerald-500/5 p-3 space-y-2"
                data-testid="banner-retrain-approve"
              >
                <div className="flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  {phase === "sft_requested" ? "Stage 1 is ready to start" : "Stage 2 is ready to start"}
                </div>
                <p className="text-xs text-muted-foreground">
                  This starts a paid training job on your Together account (estimated cost{" "}
                  {priceText(
                    phase === "sft_requested"
                      ? data?.sft.estimatedPrice ?? null
                      : data?.dpo.estimatedPrice ?? null,
                  )}
                  ). Make sure your Together account has enough funds first. You can also use the link in your email instead.
                </p>
                <Button
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-700 text-white"
                  onClick={() => approve.mutate()}
                  disabled={busy}
                  data-testid="button-retrain-approve"
                >
                  {approve.isPending ? (
                    <Loader2 className="h-3 w-3 animate-spin mr-1.5" />
                  ) : (
                    <CheckCircle2 className="h-3 w-3 mr-1.5" />
                  )}
                  Approve and start
                </Button>
              </div>
            )}

            {/* Stage 1: SFT identity */}
            <div className="rounded-md border p-3 space-y-2">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Sparkles className="h-3.5 w-3.5" />
                Stage 1: identity and voice
              </div>
              {data && (
                <p className="text-xs text-muted-foreground font-mono" data-testid="text-sft-counts">
                  kept {data.sft.kept} / tried {data.sft.attempted} (skipped {data.sft.skipped}), rows {data.sft.datasetRows}
                </p>
              )}
              {data?.sft.model && (
                <p className="text-xs text-muted-foreground" data-testid="text-sft-model">
                  Model: <span className="font-mono">{data.sft.model}</span>
                </p>
              )}
              {data?.sft.requestMessage && (
                <p className="text-xs text-muted-foreground" data-testid="text-sft-request">
                  Estimate: {priceText(data.sft.estimatedPrice)}
                </p>
              )}

              <div className="flex gap-2 flex-wrap items-center">
                <Input
                  type="number"
                  min={1}
                  max={1000}
                  value={sftTarget}
                  onChange={(e) => setSftTarget(e.target.value)}
                  className="w-20 h-8"
                  data-testid="input-sft-target"
                />
                <Button
                  size="sm"
                  onClick={() => startSft.mutate()}
                  disabled={busy || generating || !data?.localModelReady}
                  data-testid="button-start-sft-gen"
                >
                  {startSft.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1.5" /> : <Play className="h-3 w-3 mr-1.5" />}
                  Generate identity answers
                </Button>
                <Button
                  size="sm"
                  variant="default"
                  onClick={() => runSft.mutate()}
                  disabled={busy || phase !== "sft_ready"}
                  data-testid="button-run-sft"
                >
                  <Mail className="h-3 w-3 mr-1.5" />
                  Request stage 1 training
                </Button>
              </div>
            </div>

            {/* Stage 2: DPO */}
            <div className="rounded-md border p-3 space-y-2">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Sparkles className="h-3.5 w-3.5" />
                Stage 2: preference tuning
              </div>
              {data && (
                <p className="text-xs text-muted-foreground font-mono" data-testid="text-dpo-counts">
                  kept {data.dpo.kept} / tried {data.dpo.attempted} (skipped {data.dpo.skipped}), rows {data.dpo.datasetRows}
                </p>
              )}
              {data?.dpo.model && (
                <p className="text-xs text-muted-foreground" data-testid="text-dpo-model">
                  Model: <span className="font-mono">{data.dpo.model}</span>
                </p>
              )}
              {data?.dpo.requestMessage && (
                <p className="text-xs text-muted-foreground" data-testid="text-dpo-request">
                  Estimate: {priceText(data.dpo.estimatedPrice)}
                </p>
              )}

              <div className="flex gap-2 flex-wrap items-center">
                <Input
                  type="number"
                  min={1}
                  max={1000}
                  value={dpoTarget}
                  onChange={(e) => setDpoTarget(e.target.value)}
                  className="w-20 h-8"
                  data-testid="input-dpo-target"
                />
                <Button
                  size="sm"
                  onClick={() => startDpo.mutate()}
                  disabled={busy || generating || phase !== "sft_complete" || !data?.localModelReady}
                  data-testid="button-start-dpo-gen"
                >
                  {startDpo.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1.5" /> : <Play className="h-3 w-3 mr-1.5" />}
                  Generate preference pairs
                </Button>
                <Button
                  size="sm"
                  variant="default"
                  onClick={() => runDpo.mutate()}
                  disabled={busy || phase !== "dpo_ready"}
                  data-testid="button-run-dpo"
                >
                  <Mail className="h-3 w-3 mr-1.5" />
                  Request stage 2 training
                </Button>
              </div>
            </div>

            {/* Controls */}
            <div className="flex gap-2 flex-wrap">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => stop.mutate()}
                disabled={!generating || stop.isPending}
                data-testid="button-retrain-stop"
              >
                <Square className="h-3 w-3 mr-1.5" />
                Stop generating
              </Button>
              <Button
                size="sm"
                variant="default"
                onClick={() => promote.mutate()}
                disabled={busy || phase !== "dpo_complete" || !data?.dpo.model}
                data-testid="button-retrain-promote"
              >
                <CheckCircle2 className="h-3 w-3 mr-1.5" />
                Make this Eva's voice
              </Button>
            </div>

            {/* Samples */}
            {data?.samples && data.samples.length > 0 && (
              <div className="space-y-2" data-testid="list-retrain-samples">
                <p className="text-xs font-medium text-muted-foreground">What Eva picked (samples)</p>
                {data.samples.slice(-6).map((s, i) => (
                  <div key={i} className="rounded border p-2 text-xs space-y-1" data-testid={`sample-retrain-${i}`}>
                    <p className="text-muted-foreground">[{s.stage.toUpperCase()}] {s.prompt}</p>
                    <p><span className="text-green-600 dark:text-green-500">kept:</span> {s.chosen}</p>
                    {s.rejected && <p className="text-muted-foreground line-through opacity-70">{s.rejected}</p>}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
