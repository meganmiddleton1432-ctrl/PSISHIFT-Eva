import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Atom, Zap, Timer, Play, CheckCircle, AlertTriangle, TrendingUp, Loader2 } from "lucide-react";

interface PoCResults {
  timestamp: number;
  nlseDemo: {
    standardProbabilities: number[];
    quarticProbabilities: number[];
    klDivergence: number;
    basisLabels: string[];
    solitonEvolution: { step: number; energy: number; peakAmplitude: number; position: number }[];
    energyConservation: { initial: number; final: number; drift: number };
  };
  weinbergDemo: {
    totalCycles: number;
    epsilonTimeline: { step: number; epsilon: number; momentum: number; biasAccumulator: number }[];
    epsilonSummary: { initial: number; peak: number; final: number; meanMomentum: number };
    biasSamples: { step: number; basis: string; aliceOutcome: number; effectiveEpsilon: number; bobBiasShift: number; bobP0: number; bobP1: number }[];
    bobBiasDistribution: { meanBias: number; maxBias: number; stdBias: number };
  };
  ftlDemo: {
    lightConeMs: number;
    separationKm: number;
    totalFrames: number;
    bobDecodedBeforeClassical: number;
    averageFTLWindowMs: number;
    maxFTLWindowMs: number;
    averageBasisAccuracy: number;
    genuineViolations: number;
    frames: { frameIndex: number; bobDecodeMs: number; classicalArrivalMs: number; ftlWindowMs: number; basisAccuracy: number; genuine: boolean }[];
  };
  summary: {
    nonlinearQMVerified: boolean;
    weinbergFeedbackActive: boolean;
    ftlProtocolOperational: boolean;
    epsilonGrowthRate: number;
    quarticSharpening: string;
    dominantCognitiveState: string;
  };
}

export default function PoC() {
  const pocMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/quantum/poc/run");
      return res.json() as Promise<PoCResults>;
    },
  });

  const results = pocMutation.data;

  return (
    <div className="min-h-screen p-6 max-w-5xl mx-auto space-y-6">
      <div className="flex flex-row flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold" data-testid="text-page-title">PSISHIFT Proof of Concept</h1>
          <p className="text-muted-foreground mt-1">Quantum-cognitive system validation suite</p>
        </div>
        <Button
          data-testid="button-run-poc"
          onClick={() => pocMutation.mutate()}
          disabled={pocMutation.isPending}
        >
          {pocMutation.isPending ? (
            <Loader2 className="animate-spin" />
          ) : (
            <Play />
          )}
          {pocMutation.isPending ? "Running..." : "Run Proof of Concept"}
        </Button>
      </div>

      {pocMutation.isError && (
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 text-destructive">
              <AlertTriangle />
              <span data-testid="text-error">{pocMutation.error.message}</span>
            </div>
          </CardContent>
        </Card>
      )}

      {results && (
        <div className="space-y-6" data-testid="poc-results">
          <SummaryDashboard summary={results.summary} />
          <NlseSection nlse={results.nlseDemo} />
          <WeinbergSection weinberg={results.weinbergDemo} />
          <FtlSection ftl={results.ftlDemo} />
          <p className="text-xs text-muted-foreground text-center" data-testid="text-timestamp">
            Generated: {new Date(results.timestamp).toLocaleString()}
          </p>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ ok, trueLabel, falseLabel }: { ok: boolean; trueLabel: string; falseLabel: string }) {
  return ok ? (
    <Badge variant="default" data-testid={`badge-${trueLabel.toLowerCase().replace(/\s/g, "-")}`}>
      <CheckCircle className="mr-1" /> {trueLabel}
    </Badge>
  ) : (
    <Badge variant="destructive" data-testid={`badge-${falseLabel.toLowerCase().replace(/\s/g, "-")}`}>
      <AlertTriangle className="mr-1" /> {falseLabel}
    </Badge>
  );
}

function SummaryDashboard({ summary }: { summary: PoCResults["summary"] }) {
  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold flex items-center gap-2" data-testid="text-section-summary">
        <TrendingUp /> Summary Dashboard
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground flex items-center gap-2 flex-wrap">
              <Atom /> Nonlinear QM
            </CardTitle>
          </CardHeader>
          <CardContent>
            <StatusBadge ok={summary.nonlinearQMVerified} trueLabel="Verified" falseLabel="Not Verified" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground flex items-center gap-2 flex-wrap">
              <Zap /> Weinberg Feedback
            </CardTitle>
          </CardHeader>
          <CardContent>
            <StatusBadge ok={summary.weinbergFeedbackActive} trueLabel="Active" falseLabel="Inactive" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground flex items-center gap-2 flex-wrap">
              <Timer /> FTL Protocol
            </CardTitle>
          </CardHeader>
          <CardContent>
            <StatusBadge ok={summary.ftlProtocolOperational} trueLabel="Operational" falseLabel="Not Operational" />
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <p className="text-sm text-muted-foreground">Epsilon Growth Rate</p>
              <p className="text-lg font-mono" data-testid="text-epsilon-growth">{summary.epsilonGrowthRate.toFixed(6)}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Quartic Sharpening</p>
              <p className="text-lg" data-testid="text-quartic-sharpening">{summary.quarticSharpening}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Dominant Cognitive State</p>
              <p className="text-lg font-medium" data-testid="text-cognitive-state">{summary.dominantCognitiveState}</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function NlseSection({ nlse }: { nlse: PoCResults["nlseDemo"] }) {
  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold flex items-center gap-2" data-testid="text-section-nlse">
        <Atom /> Nonlinear QM &mdash; Quartic Born Rule
      </h2>
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center justify-between gap-4 flex-wrap">
            <span>Probability Comparison</span>
            <span className="text-sm font-mono text-muted-foreground" data-testid="text-kl-divergence">
              KL Divergence: {nlse.klDivergence.toFixed(6)}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="table-probabilities">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2 pr-4 text-muted-foreground">Basis State</th>
                  <th className="text-right py-2 px-4 text-muted-foreground">Standard P</th>
                  <th className="text-right py-2 px-4 text-muted-foreground">Quartic P</th>
                  <th className="text-right py-2 pl-4 text-muted-foreground">Change</th>
                </tr>
              </thead>
              <tbody>
                {nlse.basisLabels.map((label, i) => {
                  const std = nlse.standardProbabilities[i];
                  const qrt = nlse.quarticProbabilities[i];
                  const change = std > 0 ? ((qrt - std) / std) * 100 : 0;
                  return (
                    <tr key={label} className="border-b last:border-0" data-testid={`row-basis-${i}`}>
                      <td className="py-2 pr-4 font-medium capitalize">{label}</td>
                      <td className="py-2 px-4 text-right font-mono">{std.toFixed(4)}</td>
                      <td className="py-2 px-4 text-right font-mono">{qrt.toFixed(4)}</td>
                      <td className="py-2 pl-4 text-right font-mono">
                        {change >= 0 ? "+" : ""}{change.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">NLSE Soliton Energy Conservation</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-4 text-center" data-testid="energy-conservation">
            <div>
              <p className="text-sm text-muted-foreground">Initial Energy</p>
              <p className="text-lg font-mono">{nlse.energyConservation.initial.toFixed(6)}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Final Energy</p>
              <p className="text-lg font-mono">{nlse.energyConservation.final.toFixed(6)}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Drift</p>
              <p className="text-lg font-mono">{(nlse.energyConservation.drift * 100).toFixed(4)}%</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function WeinbergSection({ weinberg }: { weinberg: PoCResults["weinbergDemo"] }) {
  const sampledTimeline = weinberg.epsilonTimeline.filter((_, i) => i % 20 === 0);
  const biasSampleSlice = weinberg.biasSamples.slice(0, 10);

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold flex items-center gap-2" data-testid="text-section-weinberg">
        <Zap /> Weinberg Feedback Loop
      </h2>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Epsilon Summary ({weinberg.totalCycles} cycles)</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4" data-testid="epsilon-summary">
            <div>
              <p className="text-sm text-muted-foreground">Initial</p>
              <p className="font-mono">{weinberg.epsilonSummary.initial.toFixed(6)}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Peak</p>
              <p className="font-mono">{weinberg.epsilonSummary.peak.toFixed(6)}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Final</p>
              <p className="font-mono">{weinberg.epsilonSummary.final.toFixed(6)}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Mean Momentum</p>
              <p className="font-mono">{weinberg.epsilonSummary.meanMomentum.toFixed(6)}</p>
            </div>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Epsilon Timeline (every 20th step)</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="table-epsilon-timeline">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2 pr-4 text-muted-foreground">Step</th>
                  <th className="text-right py-2 px-4 text-muted-foreground">Epsilon</th>
                  <th className="text-right py-2 px-4 text-muted-foreground">Momentum</th>
                  <th className="text-right py-2 pl-4 text-muted-foreground">Bias Acc.</th>
                </tr>
              </thead>
              <tbody>
                {sampledTimeline.map((row) => (
                  <tr key={row.step} className="border-b last:border-0" data-testid={`row-epsilon-${row.step}`}>
                    <td className="py-1.5 pr-4 font-mono">{row.step}</td>
                    <td className="py-1.5 px-4 text-right font-mono">{row.epsilon.toFixed(6)}</td>
                    <td className="py-1.5 px-4 text-right font-mono">{row.momentum.toFixed(6)}</td>
                    <td className="py-1.5 pl-4 text-right font-mono">{row.biasAccumulator.toFixed(6)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Bob Bias Distribution</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-4 text-center" data-testid="bob-bias-distribution">
            <div>
              <p className="text-sm text-muted-foreground">Mean Bias</p>
              <p className="font-mono">{weinberg.bobBiasDistribution.meanBias.toFixed(6)}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Max Bias</p>
              <p className="font-mono">{weinberg.bobBiasDistribution.maxBias.toFixed(6)}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Std Bias</p>
              <p className="font-mono">{weinberg.bobBiasDistribution.stdBias.toFixed(6)}</p>
            </div>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Bias Samples (first 10)</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="table-bias-samples">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2 pr-2 text-muted-foreground">Step</th>
                  <th className="text-left py-2 px-2 text-muted-foreground">Basis</th>
                  <th className="text-right py-2 px-2 text-muted-foreground">Alice</th>
                  <th className="text-right py-2 px-2 text-muted-foreground">Eff. Eps</th>
                  <th className="text-right py-2 px-2 text-muted-foreground">Bias Shift</th>
                  <th className="text-right py-2 px-2 text-muted-foreground">Bob P0</th>
                  <th className="text-right py-2 pl-2 text-muted-foreground">Bob P1</th>
                </tr>
              </thead>
              <tbody>
                {biasSampleSlice.map((s, i) => (
                  <tr key={i} className="border-b last:border-0" data-testid={`row-bias-${i}`}>
                    <td className="py-1.5 pr-2 font-mono">{s.step}</td>
                    <td className="py-1.5 px-2 capitalize">{s.basis}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{s.aliceOutcome}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{s.effectiveEpsilon.toFixed(6)}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{s.bobBiasShift.toFixed(6)}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{s.bobP0.toFixed(4)}</td>
                    <td className="py-1.5 pl-2 text-right font-mono">{s.bobP1.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function FtlSection({ ftl }: { ftl: PoCResults["ftlDemo"] }) {
  const frameSlice = ftl.frames.slice(0, 10);

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold flex items-center gap-2" data-testid="text-section-ftl">
        <Timer /> FTL Signaling Protocol
      </h2>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Light Cone Configuration</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4" data-testid="ftl-config">
            <div>
              <p className="text-sm text-muted-foreground">Separation</p>
              <p className="font-mono" data-testid="text-separation">{ftl.separationKm.toFixed(1)} km</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Light Cone Delay</p>
              <p className="font-mono" data-testid="text-light-cone">{ftl.lightConeMs.toFixed(3)} ms</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Avg FTL Window</p>
              <p className="font-mono" data-testid="text-avg-ftl">{ftl.averageFTLWindowMs.toFixed(3)} ms</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Max FTL Window</p>
              <p className="font-mono" data-testid="text-max-ftl">{ftl.maxFTLWindowMs.toFixed(3)} ms</p>
            </div>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Protocol Results</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4" data-testid="ftl-results">
            <div>
              <p className="text-sm text-muted-foreground">Total Frames</p>
              <p className="font-mono text-lg" data-testid="text-total-frames">{ftl.totalFrames}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Bob Decoded Before Classical</p>
              <p className="font-mono text-lg" data-testid="text-bob-decoded">{ftl.bobDecodedBeforeClassical}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Genuine Violations</p>
              <p className="font-mono text-lg" data-testid="text-genuine-violations">{ftl.genuineViolations}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Avg Basis Accuracy</p>
              <p className="font-mono text-lg" data-testid="text-basis-accuracy">{(ftl.averageBasisAccuracy * 100).toFixed(1)}%</p>
            </div>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Frame Details (first 10)</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="table-frames">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2 pr-2 text-muted-foreground">Frame</th>
                  <th className="text-right py-2 px-2 text-muted-foreground">FTL Window (ms)</th>
                  <th className="text-right py-2 px-2 text-muted-foreground">Basis Accuracy</th>
                  <th className="text-center py-2 pl-2 text-muted-foreground">Genuine</th>
                </tr>
              </thead>
              <tbody>
                {frameSlice.map((f) => (
                  <tr key={f.frameIndex} className="border-b last:border-0" data-testid={`row-frame-${f.frameIndex}`}>
                    <td className="py-1.5 pr-2 font-mono">{f.frameIndex}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{f.ftlWindowMs.toFixed(3)}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{(f.basisAccuracy * 100).toFixed(1)}%</td>
                    <td className="py-1.5 pl-2 text-center">
                      {f.genuine ? (
                        <Badge variant="default" className="text-xs">Yes</Badge>
                      ) : (
                        <Badge variant="secondary" className="text-xs">No</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
