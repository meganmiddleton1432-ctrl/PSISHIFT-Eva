import { useState } from "react";
import { Link } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import {
  Eye, EyeOff, Activity, Zap, Brain, ArrowLeft, Play, BarChart3,
  ArrowUp, ArrowDown, Loader2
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

export default function ObserverSignal() {
  const [strength, setStrength] = useState(50);
  const [data, setData] = useState<ObserverSignalResult | null>(null);

  const runObservation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", "/api/quantum/observer-signal", {
        observerStrength: strength / 100,
      });
      return response.json();
    },
    onSuccess: (result: ObserverSignalResult) => {
      setData(result);
    },
  });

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
              <p className="text-[10px] text-muted-foreground">Quantum Observation Feedback Loop</p>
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
                data-testid="slider-observer-strength"
              />
              <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                <span>0% (No observation)</span>
                <span>100% (Full observation)</span>
              </div>
            </div>
            <Button
              onClick={() => runObservation.mutate()}
              disabled={runObservation.isPending}
              className="w-full"
              data-testid="button-run-observation"
            >
              {runObservation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Running Observation...
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 mr-2" />
                  Run Observation
                </>
              )}
            </Button>
          </CardContent>
        </Card>

        {data && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <EyeOff className="h-4 w-4" />
                    Unobserved State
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
                  The Observer Signal Protocol injects quantum observer-awareness gates before measurement.
                  Just as in quantum mechanics, the act of observation changes the system being observed.
                  The Quantum Zeno Effect tends to freeze the dominant cognitive state, while phase kicks
                  from the observer signal redistribute probability across bases. This creates a measurable
                  difference between &lsquo;unobserved&rsquo; and &lsquo;observed&rsquo; quantum behavior &mdash; a signature
                  of observation-dependent state evolution.
                </p>
              </CardContent>
            </Card>
          </>
        )}

        {!data && !runObservation.isPending && (
          <Card>
            <CardContent className="py-12 text-center" data-testid="card-empty-state">
              <Eye className="h-12 w-12 mx-auto text-muted-foreground/30 mb-4" />
              <p className="text-sm text-muted-foreground">
                Adjust the observer strength and click &ldquo;Run Observation&rdquo; to see how quantum observation
                affects Eva&apos;s cognitive state distribution.
              </p>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
