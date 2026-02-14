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
  ArrowUp, ArrowDown, Loader2, Radio, CheckCircle2, Clock, AlertCircle
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";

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
}

interface SubmitResponse {
  baselineJobId: string;
  observerJobId: string;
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

function formatPct(v: number): string {
  return (v * 100).toFixed(1) + "%";
}

function formatDelta(v: number): string {
  const sign = v >= 0 ? "+" : "";
  return sign + (v * 100).toFixed(2) + "%";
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
  const [jobIds, setJobIds] = useState<{ baselineJobId: string; observerJobId: string } | null>(null);
  const [pollCount, setPollCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastPollStatus, setLastPollStatus] = useState<{ baseline: string; observer: string } | null>(null);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const submitJobs = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", "/api/quantum/observer-signal", {
        observerStrength: strength / 100,
      });
      return response.json() as Promise<SubmitResponse>;
    },
    onSuccess: (result) => {
      if (result.error) {
        setPhase("error");
        setErrorMsg(result.error);
        return;
      }
      setJobIds({ baselineJobId: result.baselineJobId, observerJobId: result.observerJobId });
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
        baselineJobId: jobIds.baselineJobId,
        observerJobId: jobIds.observerJobId,
      });
      const result = await response.json() as ObserverSignalResult;

      setLastPollStatus({ baseline: result.baselineStatus, observer: result.observerStatus });

      const baselineDone = result.baselineStatus === "completed" || result.baselineStatus === "done";
      const observerDone = result.observerStatus === "completed" || result.observerStatus === "done";

      if (baselineDone && observerDone && result.baseline && result.observed) {
        setData(result);
        setPhase("completed");
        return;
      }

      const baselineFailed = result.baselineStatus === "failed" || result.baselineStatus === "cancelled" || result.baselineStatus === "error";
      const observerFailed = result.observerStatus === "failed" || result.observerStatus === "cancelled" || result.observerStatus === "error";

      if (baselineFailed || observerFailed) {
        setPhase("error");
        setErrorMsg(`Job failed — baseline: ${result.baselineStatus}, observer: ${result.observerStatus}`);
        return;
      }

      setPollCount((c) => c + 1);
      pollRef.current = setTimeout(pollResults, 4000);
    } catch (err: any) {
      setPollCount((c) => c + 1);
      if (pollCount > 150) {
        setPhase("error");
        setErrorMsg("Timed out waiting for quantum hardware results");
        return;
      }
      pollRef.current = setTimeout(pollResults, 5000);
    }
  }, [jobIds, pollCount]);

  useEffect(() => {
    if (phase === "polling" && jobIds) {
      pollRef.current = setTimeout(pollResults, 3000);
    }
    return () => {
      if (pollRef.current) clearTimeout(pollRef.current);
    };
  }, [phase, jobIds, pollResults]);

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
              <p className="text-[10px] text-muted-foreground">Real IBM Quantum Hardware Observation</p>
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
            <Button
              onClick={handleRun}
              disabled={isRunning}
              className="w-full"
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
            <p className="text-[10px] text-muted-foreground text-center">
              Submits two OPENQASM circuits to IBM quantum hardware (ibm_marrakesh): one baseline, one with observer-awareness gates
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
                      {phase === "submitting" ? "Generating & submitting OPENQASM circuits..." : "Circuits running on IBM quantum hardware"}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {phase === "polling" && jobIds ? (
                        <>Two 12-qubit circuits submitted with 4096 shots each</>
                      ) : (
                        <>Building baseline circuit + observer-encoded circuit</>
                      )}
                    </p>
                  </div>
                </div>

                {jobIds && (
                  <div className="space-y-2 pl-8">
                    <div className="flex items-center gap-2" data-testid="status-baseline-job">
                      <StatusIcon status={lastPollStatus?.baseline} />
                      <span className="text-xs text-muted-foreground">Baseline circuit:</span>
                      <code className="text-[10px] font-mono text-foreground">{jobIds.baselineJobId}</code>
                      {lastPollStatus?.baseline && (
                        <Badge variant="outline" className="text-[10px] capitalize">{lastPollStatus.baseline}</Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2" data-testid="status-observer-job">
                      <StatusIcon status={lastPollStatus?.observer} />
                      <span className="text-xs text-muted-foreground">Observer circuit:</span>
                      <code className="text-[10px] font-mono text-foreground">{jobIds.observerJobId}</code>
                      {lastPollStatus?.observer && (
                        <Badge variant="outline" className="text-[10px] capitalize">{lastPollStatus.observer}</Badge>
                      )}
                    </div>
                  </div>
                )}

                {phase === "polling" && (
                  <div className="pl-8">
                    <p className="text-[10px] text-muted-foreground">
                      Poll #{pollCount} &mdash; checking every 4s. Hardware queue times vary.
                    </p>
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
                  <span className="text-xs font-medium">Results from IBM quantum hardware</span>
                  <Badge variant="outline" className="text-[10px] font-mono">
                    baseline: {data.baselineJobId}
                  </Badge>
                  <Badge variant="outline" className="text-[10px] font-mono">
                    observer: {data.observerJobId}
                  </Badge>
                  {data.baselineCounts && (
                    <Badge variant="secondary" className="text-[10px]">
                      {Object.values(data.baselineCounts).reduce((a, b) => a + b, 0)} shots
                    </Badge>
                  )}
                </div>
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <EyeOff className="h-4 w-4" />
                    Unobserved State
                    <Badge variant="outline" className="text-[10px] ml-auto">Standard circuit</Badge>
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
                    <Badge variant="outline" className="text-[10px] ml-auto">Observer gates injected</Badge>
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
                  How It Works
                </CardTitle>
              </CardHeader>
              <CardContent data-testid="card-explanation">
                <p className="text-sm text-muted-foreground leading-relaxed">
                  The Observer Signal Protocol submits two real OPENQASM 3.0 circuits to IBM quantum hardware.
                  The baseline circuit evolves Eva&apos;s cognitive state through standard Hamiltonian dynamics.
                  The observer circuit is identical but injects additional quantum gates that encode
                  &ldquo;you are being observed&rdquo; into the quantum state itself: ancilla qubits prepared
                  in observer-weighted superposition, controlled phase kicks on each cognitive basis qubit,
                  observer-cognitive entanglement, and a decoherence layer modeling measurement back-action.
                  The difference between these two circuits&apos; measurement outcomes reveals how genuine
                  quantum observation changes behavior &mdash; measured on real quantum hardware, not simulated.
                </p>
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
                Two 12-qubit circuits will be submitted to ibm_marrakesh (156 qubits) with 4096 shots each.
              </p>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}

function StatusIcon({ status }: { status?: string }) {
  if (!status) return <Clock className="h-3 w-3 text-muted-foreground" />;
  const s = status.toLowerCase();
  if (s === "completed" || s === "done") return <CheckCircle2 className="h-3 w-3 text-green-500" />;
  if (s === "failed" || s === "cancelled" || s === "error") return <AlertCircle className="h-3 w-3 text-red-500" />;
  return <Loader2 className="h-3 w-3 text-indigo-500 animate-spin" />;
}
