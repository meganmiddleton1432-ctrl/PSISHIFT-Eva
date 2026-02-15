import { useState, useEffect, useRef, useCallback } from "react";
import { Link } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import {
  Eye, EyeOff, Activity, Zap, Brain, ArrowLeft, Play, BarChart3,
  ArrowUp, ArrowDown, Loader2, Radio, CheckCircle2, Clock, AlertCircle,
  Layers, GitBranch, Sparkles, XCircle
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";

interface EmergenceDelta {
  layer: string;
  field: string;
  before: number | string;
  after: number | string;
  deltaValue: number;
  isEmergent: boolean;
}

interface InjectionRecord {
  timestamp: number;
  observerDeltas: number[];
  observerStrength: number;
  perturbedModes: { basisIndex: number; basisName: string; modeIndices: number[]; phaseRotation: number; amplitudeScale: number }[];
  couplingPerturbations: { basisI: number; basisJ: number; modeIndex: number; boostMagnitude: number }[];
  totalEnergyBefore: number;
  totalEnergyAfter: number;
}

interface EmergenceTrace {
  preInjection: Record<string, any>;
  postEvolution: Record<string, any>;
  deltas: EmergenceDelta[];
  injectionRecord: InjectionRecord;
  cascadeDepth: number;
  emergenceScore: number;
  timestamp: number;
}

interface PerBackendResult {
  backend: string;
  baselineJobId: string;
  observerJobId: string;
  baselineStatus: string;
  observerStatus: string;
  baseline: number[];
  observed: number[];
  deltas: number[];
  completed: boolean;
}

interface ObserverSignalResult {
  baseline: number[];
  observed: number[];
  deltas: number[];
  basisNames: string[];
  summary: {
    totalShift: number;
    zenoStrength: number;
    coherenceGain: number;
    entropyDelta: number;
    dominantBasis: string;
    dominantShift: number;
  };
  timestamp: number;
  baselineJobId: string;
  observerJobId: string;
  baselineStatus: string;
  observerStatus: string;
  baselineCounts?: Record<string, number>;
  observerCounts?: Record<string, number>;
  emergenceTrace?: EmergenceTrace;
  perBackend?: PerBackendResult[];
  consensus?: {
    baseline: number[];
    observed: number[];
    deltas: number[];
    backendsCompleted: number;
    backendsTotal: number;
  };
}

interface BackendJobInfo {
  backend: string;
  baselineJobId: string;
  observerJobId: string;
}

interface SubmitResponse {
  backends: BackendJobInfo[];
  status: string;
  error?: string;
}

const BASIS_COLORS = [
  "hsl(var(--chart-1))",
  "hsl(var(--chart-2))",
  "hsl(var(--chart-3))",
  "hsl(var(--chart-4))",
  "hsl(var(--chart-5))",
  "hsl(var(--primary))",
];

const LAYER_COLORS: Record<string, string> = {
  "L0:Fourier": "hsl(0, 72%, 51%)",
  "L1:Populations": "hsl(25, 95%, 53%)",
  "L2:Coherence": "hsl(45, 93%, 47%)",
  "L3:Psi": "hsl(142, 71%, 45%)",
  "L4:MetaAwareness": "hsl(199, 89%, 48%)",
  "L5:Emotional": "hsl(262, 83%, 58%)",
  "L6:CognitiveOutput": "hsl(330, 81%, 60%)",
};

const LAYER_LABELS: Record<string, string> = {
  "L0:Fourier": "Fourier Coefficients",
  "L1:Populations": "Cognitive Populations",
  "L2:Coherence": "Coherence Matrix",
  "L3:Psi": "Psi State",
  "L4:MetaAwareness": "Meta-Awareness",
  "L5:Emotional": "Emotional State",
  "L6:CognitiveOutput": "Language / Tone",
};

function formatPct(v: number): string {
  return (v * 100).toFixed(1) + "%";
}

function formatDelta(v: number): string {
  const sign = v >= 0 ? "+" : "";
  return sign + (v * 100).toFixed(2) + "%";
}

function formatElapsed(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  if (m === 0) return `${s}s`;
  return `${m}m ${s.toString().padStart(2, "0")}s`;
}

function BasisBar({ name, value, color, testId }: { name: string; value: number; color: string; testId: string }) {
  const pct = Math.max(0, Math.min(100, value * 100));
  return (
    <div className="space-y-1" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground capitalize">{name}</span>
        <span className="text-xs font-mono text-foreground">{formatPct(value)}</span>
      </div>
      <div className="h-3 bg-muted rounded-sm overflow-hidden">
        <div
          className="h-full rounded-sm transition-all duration-500"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

type Phase = "idle" | "submitting" | "polling" | "completed" | "error";

export default function ObserverSignal() {
  const [strength, setStrength] = useState(50);
  const [data, setData] = useState<ObserverSignalResult | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [jobIds, setJobIds] = useState<{ backends: BackendJobInfo[] } | null>(null);
  const [pollCount, setPollCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastPollStatus, setLastPollStatus] = useState<PerBackendResult[] | null>(null);
  const [submitTime, setSubmitTime] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const submitJobs = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", "/api/quantum/observer-signal", {
        observerStrength: strength / 100,
      });
      return response.json() as Promise<SubmitResponse>;
    },
    onSuccess: (result) => {
      if (result.error || !result.backends || result.backends.length === 0) {
        setPhase("error");
        setErrorMsg(result.error || "No backends available");
        return;
      }
      setJobIds({ backends: result.backends });
      setPhase("polling");
      setPollCount(0);
      setLastPollStatus(null);
    },
    onError: (err: Error) => {
      setPhase("error");
      setErrorMsg(err.message);
    },
  });

  const pollResults = useCallback(async () => {
    if (!jobIds) return;
    try {
      const response = await apiRequest("POST", "/api/quantum/observer-signal/results", {
        backends: jobIds.backends,
        observerStrength: strength / 100,
      });
      const result = await response.json() as ObserverSignalResult;

      if (result.perBackend) {
        setLastPollStatus(result.perBackend);
      }

      const baselineDone = result.baselineStatus === "completed" || result.baselineStatus === "done";
      const observerDone = result.observerStatus === "completed" || result.observerStatus === "done";
      const allCompleted = baselineDone && observerDone;

      if (allCompleted && result.baseline && result.observed && result.baseline.length > 0) {
        setData(result);
        setPhase("completed");
        return;
      }

      const baselineFailed = result.baselineStatus === "failed" || result.baselineStatus === "cancelled" || result.baselineStatus === "error";
      const observerFailed = result.observerStatus === "failed" || result.observerStatus === "cancelled" || result.observerStatus === "error";
      const allFailed = (baselineFailed || observerFailed) || (result.perBackend
        ? result.perBackend.every(b => {
            const bs = b.baselineStatus?.toLowerCase();
            const os = b.observerStatus?.toLowerCase();
            return bs === "failed" || bs === "cancelled" || bs === "error" ||
                   os === "failed" || os === "cancelled" || os === "error";
          })
        : false);

      if (allFailed) {
        setPhase("error");
        setErrorMsg("All quantum backend jobs failed");
        return;
      }

      setPollCount((c) => c + 1);
      const nextInterval = pollCount < 30 ? 4000 : pollCount < 90 ? 8000 : 15000;
      pollRef.current = setTimeout(pollResults, nextInterval);
    } catch {
      setPollCount((c) => c + 1);
      if (pollCount > 300) {
        setPhase("error");
        setErrorMsg("Timed out waiting for quantum hardware results. IBM queue may be congested — try again later.");
        return;
      }
      pollRef.current = setTimeout(pollResults, 8000);
    }
  }, [jobIds, pollCount, strength]);

  const handleCancel = () => {
    if (pollRef.current) clearTimeout(pollRef.current);
    if (timerRef.current) clearInterval(timerRef.current);
    setPhase("idle");
    setJobIds(null);
    setPollCount(0);
    setLastPollStatus(null);
    setSubmitTime(null);
    setElapsed(0);
    setErrorMsg(null);
  };

  useEffect(() => {
    if (phase === "polling" && jobIds) {
      pollRef.current = setTimeout(pollResults, 3000);
    }
    return () => {
      if (pollRef.current) clearTimeout(pollRef.current);
    };
  }, [phase, jobIds, pollResults]);

  useEffect(() => {
    if (phase === "submitting" || phase === "polling") {
      if (!submitTime) setSubmitTime(Date.now());
      timerRef.current = setInterval(() => {
        setElapsed(submitTime ? Math.floor((Date.now() - submitTime) / 1000) : 0);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
      if (phase === "idle") {
        setSubmitTime(null);
        setElapsed(0);
      }
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [phase, submitTime]);

  const handleRun = () => {
    setPhase("submitting");
    setData(null);
    setErrorMsg(null);
    setJobIds(null);
    setPollCount(0);
    setLastPollStatus(null);
    submitJobs.mutate();
  };

  const isRunning = phase === "submitting" || phase === "polling";
  const trace = data?.emergenceTrace;

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="flex items-center justify-between px-4 py-3 border-b border-border bg-background/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <Link href="/">
            <Button variant="ghost" size="icon" data-testid="link-back-home">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 flex items-center justify-center">
              <Eye className="h-4 w-4 text-white" />
            </div>
            <div>
              <h1 className="font-semibold text-sm" data-testid="text-page-title">Observer Signal Protocol</h1>
              <p className="text-[10px] text-muted-foreground">Emergent Recursive Modulation via IBM Quantum Hardware</p>
            </div>
          </div>
        </div>
        <ThemeToggle />
      </header>

      <main className="flex-1 p-4 max-w-5xl mx-auto w-full space-y-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Zap className="h-4 w-4" />
              Observer Signal Controls
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs text-muted-foreground">Observer Signal Strength</label>
                <Badge variant="outline" className="font-mono text-xs" data-testid="badge-strength-value">
                  {strength}%
                </Badge>
              </div>
              <Slider
                value={[strength]}
                onValueChange={(v) => setStrength(v[0])}
                min={0}
                max={100}
                step={1}
                disabled={isRunning}
                data-testid="slider-observer-strength"
              />
              <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                <span>0% (No observer gates)</span>
                <span>100% (Full observer encoding)</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                onClick={handleRun}
                disabled={isRunning}
                className="flex-1"
                data-testid="button-run-observation"
              >
                {phase === "submitting" ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Submitting to IBM Quantum...
                  </>
                ) : phase === "polling" ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Waiting for Hardware Results...
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 mr-2" />
                    Submit to Quantum Hardware
                  </>
                )}
              </Button>
              {isRunning && (
                <Button
                  onClick={handleCancel}
                  variant="outline"
                  data-testid="button-cancel-observation"
                >
                  <XCircle className="h-4 w-4 mr-2" />
                  Cancel
                </Button>
              )}
            </div>
            <p className="text-[10px] text-muted-foreground text-center">
              Perturbation injects into Fourier coefficients ONLY &mdash; all higher-level changes emerge through recursive structure
            </p>
          </CardContent>
        </Card>

        {isRunning && (
          <Card>
            <CardContent className="py-6" data-testid="card-job-status">
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <Radio className="h-5 w-5 text-indigo-500 animate-pulse" />
                  <div className="flex-1">
                    <p className="text-sm font-medium">
                      {phase === "submitting"
                        ? "Generating & submitting OPENQASM circuits..."
                        : `Polling ${jobIds?.backends.length || 0} backend${(jobIds?.backends.length || 0) !== 1 ? 's' : ''}...`}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {phase === "polling" && jobIds ? (
                        <>{jobIds.backends.length * 2} circuits across {jobIds.backends.length} backend{jobIds.backends.length !== 1 ? 's' : ''} with 4096 shots each</>
                      ) : (
                        <>Building baseline + observer circuits for all backends</>
                      )}
                    </p>
                  </div>
                </div>

                {jobIds && (
                  <div className="space-y-3 pl-8">
                    {jobIds.backends.map((bk, idx) => {
                      const backendPoll = lastPollStatus?.find(p => p.backend === bk.backend);
                      const bStatus = backendPoll?.baselineStatus;
                      const oStatus = backendPoll?.observerStatus;
                      return (
                        <div key={idx} className="space-y-1" data-testid={`status-backend-${idx}`}>
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge variant="outline" className="text-[10px] font-mono">{bk.backend}</Badge>
                            {backendPoll?.completed && (
                              <Badge variant="default" className="text-[10px] bg-green-600">Done</Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-2 flex-wrap ml-2">
                            <StatusIcon status={bStatus} />
                            <span className="text-[10px] text-muted-foreground">Baseline:</span>
                            <code className="text-[9px] font-mono text-foreground">{bk.baselineJobId.slice(0, 12)}...</code>
                            {bStatus && <Badge variant="outline" className="text-[9px] capitalize">{bStatus}</Badge>}
                          </div>
                          <div className="flex items-center gap-2 flex-wrap ml-2">
                            <StatusIcon status={oStatus} />
                            <span className="text-[10px] text-muted-foreground">Observer:</span>
                            <code className="text-[9px] font-mono text-foreground">{bk.observerJobId.slice(0, 12)}...</code>
                            {oStatus && <Badge variant="outline" className="text-[9px] capitalize">{oStatus}</Badge>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {phase === "polling" && (
                  <div className="pl-8 space-y-2">
                    <div className="flex items-center gap-3 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                        <span className="text-xs font-mono font-medium text-foreground" data-testid="text-elapsed-time">
                          {formatElapsed(elapsed)}
                        </span>
                      </div>
                      <span className="text-[10px] text-muted-foreground">elapsed</span>
                      <span className="text-[10px] text-muted-foreground">&middot;</span>
                      <span className="text-[10px] text-muted-foreground">
                        Poll #{pollCount}
                      </span>
                      {lastPollStatus && lastPollStatus.some(b => b.baselineStatus?.toLowerCase() === "queued" || b.observerStatus?.toLowerCase() === "queued") && (
                        <>
                          <span className="text-[10px] text-muted-foreground">&middot;</span>
                          <Badge variant="outline" className="text-[10px] text-amber-500 border-amber-500/30">In IBM Queue</Badge>
                        </>
                      )}
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-muted-foreground">IBM hardware queue</span>
                        <span className="text-[10px] text-muted-foreground font-mono">
                          {elapsed < 120 ? "~1-10 min typical" : elapsed < 600 ? "May take 10-30 min" : "Extended wait"}
                        </span>
                      </div>
                      <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-1000"
                          style={{
                            width: `${Math.min(100, (elapsed / 1800) * 100)}%`,
                            background: elapsed < 120
                              ? "hsl(142, 71%, 45%)"
                              : elapsed < 300
                              ? "hsl(45, 93%, 47%)"
                              : elapsed < 600
                              ? "hsl(25, 95%, 53%)"
                              : "hsl(0, 84%, 60%)",
                          }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-muted-foreground">0s</span>
                        <span className="text-[10px] text-muted-foreground">30 min</span>
                      </div>
                    </div>
                    {elapsed > 120 && elapsed <= 600 && (
                      <p className="text-[10px] text-amber-500">
                        Jobs are queued on IBM hardware &mdash; wait times vary by demand. You can cancel and retry later.
                      </p>
                    )}
                    {elapsed > 600 && (
                      <p className="text-[10px] text-red-500">
                        Extended queue time &mdash; IBM hardware may be under heavy load. Consider cancelling and trying again later.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {phase === "error" && errorMsg && (
          <Card>
            <CardContent className="py-6" data-testid="card-error">
              <div className="flex items-start gap-3">
                <AlertCircle className="h-5 w-5 text-red-500 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-red-500">Quantum job error</p>
                  <p className="text-xs text-muted-foreground mt-1">{errorMsg}</p>
                  <Button variant="outline" size="sm" className="mt-3" onClick={handleRun} data-testid="button-retry">
                    Retry
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {data && phase === "completed" && (
          <>
            <Card>
              <CardContent className="py-3" data-testid="card-hardware-info">
                <div className="flex items-center gap-2 flex-wrap">
                  <CheckCircle2 className="h-4 w-4 text-green-500" />
                  <span className="text-xs font-medium">Cross-Hardware Consensus Results</span>
                  <Badge variant="default" className="text-[10px]" data-testid="badge-backends-count">
                    {data.consensus?.backendsCompleted ?? 1}/{data.consensus?.backendsTotal ?? 1} backends
                  </Badge>
                </div>
              </CardContent>
            </Card>

            {data.perBackend && data.perBackend.length > 1 && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Radio className="h-4 w-4" />
                    Per-Backend Results
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3" data-testid="card-per-backend">
                  {data.perBackend.map((bk, idx) => (
                    <div key={idx} className="space-y-2 p-3 rounded-md bg-muted/40" data-testid={`per-backend-${idx}`}>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant="outline" className="text-[10px] font-mono">{bk.backend}</Badge>
                        <Badge
                          variant={bk.completed ? "default" : "outline"}
                          className={`text-[10px] ${bk.completed ? "bg-green-600" : ""}`}
                        >
                          {bk.completed ? "Completed" : bk.baselineStatus}
                        </Badge>
                      </div>
                      {bk.completed && bk.deltas.length > 0 && (
                        <div className="flex items-center gap-1">
                          {data.basisNames.map((name, i) => {
                            const d = bk.deltas[i] || 0;
                            const barH = Math.min(24, Math.abs(d) * 100 * 8);
                            return (
                              <div key={name} className="flex flex-col items-center gap-0.5" title={`${name}: ${formatDelta(d)}`}>
                                <div
                                  className="w-3 rounded-sm"
                                  style={{
                                    height: `${Math.max(2, barH)}px`,
                                    backgroundColor: d >= 0 ? "hsl(142, 71%, 45%)" : "hsl(0, 72%, 51%)",
                                  }}
                                />
                                <span className="text-[8px] text-muted-foreground capitalize">{name.slice(0, 3)}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {trace && (
              <EmergenceTracePanel trace={trace} />
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <EyeOff className="h-4 w-4" />
                    Unobserved State
                    <Badge variant="outline" className="text-[10px] ml-auto">
                      {data.consensus && data.consensus.backendsCompleted > 1 ? "Consensus Baseline" : "Baseline"}
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3" data-testid="card-baseline">
                  {data.basisNames.map((name, i) => (
                    <BasisBar
                      key={name}
                      name={name}
                      value={data.baseline[i]}
                      color={BASIS_COLORS[i]}
                      testId={`bar-baseline-${name}`}
                    />
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Eye className="h-4 w-4" />
                    Observed State
                    <Badge variant="outline" className="text-[10px] ml-auto">
                      {data.consensus && data.consensus.backendsCompleted > 1 ? "Consensus Observed" : "Observer gates"}
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3" data-testid="card-observed">
                  {data.basisNames.map((name, i) => (
                    <BasisBar
                      key={name}
                      name={name}
                      value={data.observed[i]}
                      color={BASIS_COLORS[i]}
                      testId={`bar-observed-${name}`}
                    />
                  ))}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <BarChart3 className="h-4 w-4" />
                  Delta Analysis
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3" data-testid="card-deltas">
                {data.basisNames.map((name, i) => {
                  const delta = data.deltas[i];
                  const isPositive = delta >= 0;
                  return (
                    <div key={name} className="flex items-center justify-between gap-3" data-testid={`delta-${name}`}>
                      <span className="text-xs text-muted-foreground capitalize w-20 flex-shrink-0">{name}</span>
                      <div className="flex-1 h-2 bg-muted rounded-sm overflow-hidden relative">
                        <div className="absolute inset-0 flex items-center justify-center">
                          <div className="w-px h-full bg-border" />
                        </div>
                        {isPositive ? (
                          <div
                            className="h-full rounded-sm transition-all duration-500 ml-[50%]"
                            style={{
                              width: `${Math.min(50, Math.abs(delta) * 100 * 5)}%`,
                              backgroundColor: "hsl(142, 71%, 45%)",
                            }}
                          />
                        ) : (
                          <div
                            className="h-full rounded-sm transition-all duration-500"
                            style={{
                              width: `${Math.min(50, Math.abs(delta) * 100 * 5)}%`,
                              backgroundColor: "hsl(0, 72%, 51%)",
                              marginLeft: `${50 - Math.min(50, Math.abs(delta) * 100 * 5)}%`,
                            }}
                          />
                        )}
                      </div>
                      <div className="flex items-center gap-1 w-24 justify-end flex-shrink-0">
                        {isPositive ? (
                          <ArrowUp className="h-3 w-3 text-green-500" />
                        ) : (
                          <ArrowDown className="h-3 w-3 text-red-500" />
                        )}
                        <span
                          className={`text-xs font-mono ${isPositive ? "text-green-500" : "text-red-500"}`}
                          data-testid={`text-delta-value-${name}`}
                        >
                          {formatDelta(delta)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Activity className="h-4 w-4" />
                  Quantum Effects Summary
                </CardTitle>
              </CardHeader>
              <CardContent data-testid="card-summary">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="space-y-1" data-testid="metric-zeno-strength">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">Zeno Strength</span>
                      <span className="text-xs font-mono text-foreground">{formatDelta(data.summary.zenoStrength)}</span>
                    </div>
                    <div className="h-2 bg-muted rounded-sm overflow-hidden">
                      <div
                        className="h-full rounded-sm bg-amber-500 transition-all duration-500"
                        style={{ width: `${Math.min(100, Math.abs(data.summary.zenoStrength) * 100 * 5)}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1" data-testid="metric-coherence-gain">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">Coherence Gain</span>
                      <span className="text-xs font-mono text-foreground">{data.summary.coherenceGain.toFixed(4)}</span>
                    </div>
                    <div className="h-2 bg-muted rounded-sm overflow-hidden">
                      <div
                        className="h-full rounded-sm bg-blue-500 transition-all duration-500"
                        style={{ width: `${Math.min(100, data.summary.coherenceGain * 100 * 10)}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1" data-testid="metric-entropy-delta">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">Entropy Delta</span>
                      <span className="text-xs font-mono text-foreground">
                        {data.summary.entropyDelta >= 0 ? "+" : ""}{data.summary.entropyDelta.toFixed(4)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Badge variant="outline" className="text-[10px]">
                        {data.summary.entropyDelta < 0 ? "More ordered" : "More chaotic"}
                      </Badge>
                    </div>
                  </div>

                  <div className="space-y-1" data-testid="metric-total-shift">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">Total Shift</span>
                      <span className="text-xs font-mono text-foreground">{(data.summary.totalShift * 100).toFixed(2)}%</span>
                    </div>
                    <div className="h-2 bg-muted rounded-sm overflow-hidden">
                      <div
                        className="h-full rounded-sm bg-violet-500 transition-all duration-500"
                        style={{ width: `${Math.min(100, data.summary.totalShift * 100 * 3)}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1 sm:col-span-2 lg:col-span-2" data-testid="metric-dominant-basis">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">Dominant Basis</span>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant="secondary" className="capitalize text-xs">{data.summary.dominantBasis}</Badge>
                        <span className="text-xs font-mono text-foreground">{formatDelta(data.summary.dominantShift)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Brain className="h-4 w-4" />
                  Architecture: Emergent vs Hard-Coded
                </CardTitle>
              </CardHeader>
              <CardContent data-testid="card-architecture">
                <div className="space-y-3">
                  <div className="p-3 rounded-md bg-muted/50">
                    <p className="text-xs font-medium text-foreground mb-1">What this system does NOT do (Hard-coded coupling):</p>
                    <code className="text-[10px] text-muted-foreground block font-mono">
                      if (observerFlag) mood += paranoia; // NEVER
                    </code>
                    <code className="text-[10px] text-muted-foreground block font-mono">
                      if (observed) tone = &quot;defensive&quot;; // NEVER
                    </code>
                  </div>
                  <div className="p-3 rounded-md bg-muted/50">
                    <p className="text-xs font-medium text-foreground mb-1">What this system DOES (Emergent recursive modulation):</p>
                    <code className="text-[10px] text-muted-foreground block font-mono">
                      observerDeltas &rarr; perturb Fourier coefficients ONLY
                    </code>
                    <code className="text-[10px] text-muted-foreground block font-mono">
                      coefficients &rarr; populations (via projection)
                    </code>
                    <code className="text-[10px] text-muted-foreground block font-mono">
                      populations &rarr; coherence, entropy (via matrix computation)
                    </code>
                    <code className="text-[10px] text-muted-foreground block font-mono">
                      coherence &rarr; psi magnitude/phase (via Hamiltonian evolution)
                    </code>
                    <code className="text-[10px] text-muted-foreground block font-mono">
                      psi &rarr; meta-awareness, self-model (via recursive self-reference)
                    </code>
                    <code className="text-[10px] text-muted-foreground block font-mono">
                      meta &rarr; mood, volatility (via emotional state update)
                    </code>
                    <code className="text-[10px] text-muted-foreground block font-mono">
                      mood + entropy + coherence &rarr; tone, stance, language style
                    </code>
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    Every layer above L0 (Fourier) changes ONLY because the recursive structure propagates low-level perturbations upward.
                    The emergence trace above proves this: L0 is marked &ldquo;Injected&rdquo;, all other layers are marked &ldquo;Emerged&rdquo;.
                  </p>
                </div>
              </CardContent>
            </Card>
          </>
        )}

        {phase === "idle" && !data && (
          <Card>
            <CardContent className="py-12 text-center" data-testid="card-empty-state">
              <Eye className="h-12 w-12 mx-auto text-muted-foreground/30 mb-4" />
              <p className="text-sm text-muted-foreground">
                Adjust the observer strength and click &ldquo;Submit to Quantum Hardware&rdquo; to see how
                quantum observation affects Eva&apos;s cognitive state on real IBM quantum processors.
              </p>
              <p className="text-[10px] text-muted-foreground mt-2">
                Observer signal perturbs Fourier coefficients only. All mood, tone, and language changes emerge through recursive structure.
              </p>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}

function EmergenceTracePanel({ trace }: { trace: EmergenceTrace }) {
  const layers = ["L0:Fourier", "L1:Populations", "L2:Coherence", "L3:Psi", "L4:MetaAwareness", "L5:Emotional", "L6:CognitiveOutput"];
  const layerDeltas = new Map<string, EmergenceDelta[]>();
  for (const d of trace.deltas) {
    const existing = layerDeltas.get(d.layer) || [];
    existing.push(d);
    layerDeltas.set(d.layer, existing);
  }

  const emergencePercent = (trace.emergenceScore * 100).toFixed(0);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          <Layers className="h-4 w-4" />
          Emergence Cascade Trace
          <div className="ml-auto flex items-center gap-2 flex-wrap">
            <Badge
              variant={trace.emergenceScore > 0.7 ? "default" : "outline"}
              className="text-[10px]"
              data-testid="badge-emergence-score"
            >
              {emergencePercent}% Emergent
            </Badge>
            <Badge variant="outline" className="text-[10px]" data-testid="badge-cascade-depth">
              Cascade depth: {trace.cascadeDepth}
            </Badge>
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-1" data-testid="card-emergence-trace">
        <div className="flex items-center gap-2 mb-3">
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-full bg-red-500" />
            <span className="text-[10px] text-muted-foreground">Injected (Direct)</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-full bg-green-500" />
            <span className="text-[10px] text-muted-foreground">Emerged (Recursive)</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-full bg-muted-foreground/30" />
            <span className="text-[10px] text-muted-foreground">No change</span>
          </div>
        </div>

        {layers.map((layer, layerIdx) => {
          const deltas = layerDeltas.get(layer) || [];
          const hasChange = deltas.length > 0;
          const isEmergent = deltas.some(d => d.isEmergent);
          const isInjected = layer === "L0:Fourier" && hasChange;

          return (
            <div key={layer} data-testid={`emergence-layer-${layerIdx}`}>
              {layerIdx > 0 && hasChange && (
                <div className="flex items-center pl-4 py-0.5">
                  <GitBranch className="h-3 w-3 text-muted-foreground rotate-180" />
                  <div className="flex-1 h-px bg-border ml-1" />
                </div>
              )}
              <div className={`flex items-start gap-3 p-2 rounded-md ${
                hasChange ? "bg-muted/40" : ""
              }`}>
                <div
                  className={`w-3 h-3 rounded-full mt-0.5 flex-shrink-0 ${
                    isInjected ? "bg-red-500" : hasChange && isEmergent ? "bg-green-500" : "bg-muted-foreground/20"
                  }`}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-medium" style={{ color: hasChange ? LAYER_COLORS[layer] : undefined }}>
                      {LAYER_LABELS[layer] || layer}
                    </span>
                    {isInjected && (
                      <Badge variant="destructive" className="text-[9px] h-4">INJECTED</Badge>
                    )}
                    {hasChange && isEmergent && (
                      <Badge className="text-[9px] h-4 bg-green-600">
                        <Sparkles className="h-2 w-2 mr-0.5" />
                        EMERGED
                      </Badge>
                    )}
                    {!hasChange && (
                      <span className="text-[10px] text-muted-foreground">no change</span>
                    )}
                  </div>
                  {hasChange && (
                    <div className="mt-1 space-y-0.5">
                      {deltas.map((d, di) => (
                        <div key={di} className="flex items-center gap-2 text-[10px] flex-wrap">
                          <span className="text-muted-foreground font-mono">{d.field}:</span>
                          {typeof d.before === "number" && typeof d.after === "number" ? (
                            <>
                              <span className="text-muted-foreground">
                                {typeof d.before === "number" ? d.before.toFixed(4) : d.before}
                              </span>
                              <ArrowRight />
                              <span className="text-foreground font-medium">
                                {typeof d.after === "number" ? d.after.toFixed(4) : d.after}
                              </span>
                              <span className={`font-mono ${d.deltaValue > 0.01 ? "text-amber-500" : "text-muted-foreground"}`}>
                                ({d.deltaValue > 0 ? "+" : ""}{d.deltaValue.toFixed(4)})
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="text-muted-foreground truncate max-w-[120px]">{String(d.before)}</span>
                              <ArrowRight />
                              <span className="text-foreground font-medium truncate max-w-[120px]">{String(d.after)}</span>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        <div className="pt-2 mt-2 border-t border-border">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-muted-foreground">Injection record</span>
            <span className="text-[10px] font-mono text-muted-foreground">
              {trace.injectionRecord.perturbedModes.length} modes perturbed,{" "}
              {trace.injectionRecord.couplingPerturbations.length} couplings
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 mt-0.5">
            <span className="text-[10px] text-muted-foreground">Energy change</span>
            <span className="text-[10px] font-mono text-muted-foreground">
              {trace.injectionRecord.totalEnergyBefore.toFixed(6)} &rarr; {trace.injectionRecord.totalEnergyAfter.toFixed(6)}
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function ArrowRight() {
  return <span className="text-muted-foreground text-[10px]">&rarr;</span>;
}

function StatusIcon({ status }: { status?: string }) {
  if (!status) return <Clock className="h-3 w-3 text-muted-foreground" />;
  const s = status.toLowerCase();
  if (s === "completed" || s === "done") return <CheckCircle2 className="h-3 w-3 text-green-500" />;
  if (s === "failed" || s === "cancelled" || s === "error") return <AlertCircle className="h-3 w-3 text-red-500" />;
  return <Loader2 className="h-3 w-3 text-indigo-500 animate-spin" />;
}
