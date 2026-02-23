import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Atom,
  Play,
  Square,
  RefreshCw,
  Eye,
  FlaskConical,
  CheckCircle,
  XCircle,
  Clock,
  Loader2,
  ChevronDown,
  ChevronRight,
} from "lucide-react";

interface StatisticalResult {
  n: number;
  matches: number;
  accuracy: number;
  expectedAccuracy: number;
  pValue: number;
  chiSquared: number;
  confidenceInterval: [number, number];
  significanceLevel: string;
  effectSize: number;
}

interface ExperimentRun {
  id: number;
  runId: string;
  mode: string;
  config: {
    mode: string;
    targetRounds: number;
    backend: string;
    delayBetweenRoundsMs: number;
    batchSize: number;
    initialState?: string;
    asymmetry?: number;
    nonlinearModel?: string;
    evolutionSteps?: number;
  };
  status: string;
  targetRounds: number;
  completedRounds: number;
  basisAccuracy: number | null;
  epsilonFinal: number | null;
  epsilonPeak: number | null;
  pValue: number | null;
  chiSquared: number | null;
  confidenceInterval: [number, number] | null;
  hardwareVerified: boolean;
  blindingKey: string | null;
  summary: {
    matches: number;
    total: number;
    significanceLevel: string;
    effectSize: number;
  } | null;
  startedAt: string;
  completedAt: string | null;
}

interface ExperimentRound {
  roundIndex: number;
  aliceBasis: string;
  aliceOutcome: number;
  bobInferredBasis: string;
  basisMatch: boolean;
  epsilon: number;
  biasShift: number;
  intervalType: string;
  hardwareVerified: boolean;
  isControl: boolean;
}

interface RunDetail {
  run: ExperimentRun;
  stats: StatisticalResult;
  epsilonHistory: number[];
  recentRounds: ExperimentRound[];
}

interface AnalysisData {
  weinberg: StatisticalResult;
  control: StatisticalResult;
  blinded: { weinbergRounds: StatisticalResult; controlRounds: StatisticalResult } | null;
  totalRounds: number;
  totalRuns: number;
}

function SignificanceBadge({ level }: { level: string }) {
  if (level === "highly significant") {
    return <Badge variant="default" data-testid="badge-highly-significant">{level}</Badge>;
  }
  if (level === "significant") {
    return <Badge variant="default" data-testid="badge-significant">{level}</Badge>;
  }
  if (level === "suggestive") {
    return <Badge variant="outline" className="text-yellow-600 border-yellow-500 dark:text-yellow-400" data-testid="badge-suggestive">{level}</Badge>;
  }
  return <Badge variant="secondary" data-testid="badge-not-significant">{level}</Badge>;
}

function StatCard({ title, stats, icon }: { title: string; stats: StatisticalResult; icon: React.ReactNode }) {
  return (
    <Card data-testid={`card-stats-${title.toLowerCase().replace(/\s/g, "-")}`}>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm text-muted-foreground flex items-center gap-2 flex-wrap">
          {icon} {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div>
            <span className="text-muted-foreground">Rounds</span>
            <p className="font-mono" data-testid={`text-n-${title.toLowerCase().replace(/\s/g, "-")}`}>{stats.n}</p>
          </div>
          <div>
            <span className="text-muted-foreground">Accuracy</span>
            <p className="font-mono" data-testid={`text-accuracy-${title.toLowerCase().replace(/\s/g, "-")}`}>{(stats.accuracy * 100).toFixed(2)}%</p>
          </div>
          <div>
            <span className="text-muted-foreground">p-value</span>
            <p className="font-mono" data-testid={`text-pvalue-${title.toLowerCase().replace(/\s/g, "-")}`}>{stats.pValue.toFixed(6)}</p>
          </div>
          <div>
            <span className="text-muted-foreground">Chi-squared</span>
            <p className="font-mono">{stats.chiSquared.toFixed(4)}</p>
          </div>
          <div>
            <span className="text-muted-foreground">Effect Size</span>
            <p className="font-mono">{stats.effectSize.toFixed(6)}</p>
          </div>
          <div>
            <span className="text-muted-foreground">CI</span>
            <p className="font-mono text-xs">[{stats.confidenceInterval[0].toFixed(4)}, {stats.confidenceInterval[1].toFixed(4)}]</p>
          </div>
        </div>
        <div className="pt-1">
          <SignificanceBadge level={stats.significanceLevel} />
        </div>
      </CardContent>
    </Card>
  );
}

function EpsilonSparkline({ history }: { history: number[] }) {
  if (!history || history.length === 0) return <p className="text-sm text-muted-foreground">No epsilon data</p>;

  const max = Math.max(...history);
  const min = Math.min(...history);
  const range = max - min || 1;
  const height = 8;
  const blocks = [" ", "\u2581", "\u2582", "\u2583", "\u2584", "\u2585", "\u2586", "\u2587", "\u2588"];

  const sampled = history.length > 80
    ? history.filter((_, i) => i % Math.ceil(history.length / 80) === 0)
    : history;

  const line = sampled.map((v) => {
    const normalized = (v - min) / range;
    const idx = Math.min(Math.floor(normalized * (blocks.length - 1)), blocks.length - 1);
    return blocks[idx];
  }).join("");

  return (
    <div data-testid="epsilon-sparkline">
      <pre className="font-mono text-sm leading-none text-primary">{line}</pre>
      <div className="flex justify-between text-xs text-muted-foreground font-mono mt-1">
        <span>min: {min.toFixed(6)}</span>
        <span>max: {max.toFixed(6)}</span>
        <span>final: {history[history.length - 1].toFixed(6)}</span>
      </div>
    </div>
  );
}

export default function Experiments() {
  const [showStartForm, setShowStartForm] = useState(false);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);

  const [formMode, setFormMode] = useState("weinberg");
  const [formBackend, setFormBackend] = useState("simulator");
  const [formTargetRounds, setFormTargetRounds] = useState("100");
  const [formDelay, setFormDelay] = useState("500");
  const [formBatchSize, setFormBatchSize] = useState("10");
  const [formNonlinearModel, setFormNonlinearModel] = useState("weinberg");
  const [formEvolutionSteps, setFormEvolutionSteps] = useState("1");
  const [formInitialState, setFormInitialState] = useState("symmetric");
  const [formAsymmetry, setFormAsymmetry] = useState("0.2");

  const activeQuery = useQuery<{ runId: string; mode: string; running: boolean; completedRounds: number; targetRounds: number } | null>({
    queryKey: ["/api/experiments/active"],
    refetchInterval: (query) => {
      return query.state.data ? 2000 : 5000;
    },
  });

  const isActive = !!activeQuery.data;

  const runsQuery = useQuery<ExperimentRun[]>({
    queryKey: ["/api/experiments/runs"],
    refetchInterval: isActive ? 5000 : false,
  });

  const analysisQuery = useQuery<AnalysisData>({
    queryKey: ["/api/experiments/analysis"],
    refetchInterval: isActive ? 5000 : false,
  });

  const runDetailQuery = useQuery<RunDetail>({
    queryKey: ["/api/experiments/run", selectedRunId],
    enabled: !!selectedRunId,
    refetchInterval: isActive && selectedRunId === activeQuery.data?.runId ? 3000 : false,
  });

  const startMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/experiments/start", {
        mode: formMode,
        backend: formBackend,
        targetRounds: parseInt(formTargetRounds),
        delayBetweenRoundsMs: parseInt(formDelay),
        batchSize: parseInt(formBatchSize),
        nonlinearModel: formNonlinearModel,
        evolutionSteps: parseInt(formEvolutionSteps) > 1 ? parseInt(formEvolutionSteps) : undefined,
        initialState: formInitialState,
        asymmetry: formInitialState === 'asymmetric' ? parseFloat(formAsymmetry) : undefined,
      });
      return res.json();
    },
    onSuccess: () => {
      setShowStartForm(false);
      queryClient.invalidateQueries({ queryKey: ["/api/experiments/active"] });
      queryClient.invalidateQueries({ queryKey: ["/api/experiments/runs"] });
    },
  });

  const stopMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/experiments/stop");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/experiments/active"] });
      queryClient.invalidateQueries({ queryKey: ["/api/experiments/runs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/experiments/analysis"] });
    },
  });

  const revealMutation = useMutation({
    mutationFn: async (runId: string) => {
      const res = await apiRequest("POST", `/api/experiments/reveal/${runId}`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/experiments/runs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/experiments/analysis"] });
      if (selectedRunId) {
        queryClient.invalidateQueries({ queryKey: ["/api/experiments/run", selectedRunId] });
      }
    },
  });

  const activeRun = activeQuery.data;
  const activeRunDetail = runsQuery.data?.find(r => r.runId === activeRun?.runId);

  return (
    <div className="min-h-screen p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-row flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Atom className="h-8 w-8 text-primary" />
          <div>
            <h1 className="text-3xl font-bold" data-testid="text-page-title">Experiment Engine</h1>
            <p className="text-muted-foreground text-sm">Weinberg nonlinear QM experiment dashboard</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              queryClient.invalidateQueries({ queryKey: ["/api/experiments/runs"] });
              queryClient.invalidateQueries({ queryKey: ["/api/experiments/analysis"] });
              queryClient.invalidateQueries({ queryKey: ["/api/experiments/active"] });
            }}
            data-testid="button-refresh"
          >
            <RefreshCw />
          </Button>
          {isActive ? (
            <Button
              variant="destructive"
              onClick={() => stopMutation.mutate()}
              disabled={stopMutation.isPending}
              data-testid="button-stop-experiment"
            >
              {stopMutation.isPending ? <Loader2 className="animate-spin" /> : <Square />}
              Stop Experiment
            </Button>
          ) : (
            <Button
              onClick={() => setShowStartForm(!showStartForm)}
              data-testid="button-start-experiment"
            >
              <Play />
              Start Experiment
            </Button>
          )}
        </div>
      </div>

      {activeRun && (
        <Card data-testid="card-active-experiment">
          <CardContent className="pt-6">
            <div className="flex items-center gap-4 flex-wrap">
              <div className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                <span className="font-medium">Active Experiment</span>
              </div>
              <Badge variant="outline" data-testid="badge-active-run-id">{activeRun.runId}</Badge>
              <Badge variant="secondary" data-testid="badge-active-mode">{activeRun.mode}</Badge>
              <span className="font-mono text-sm text-muted-foreground" data-testid="text-active-progress">
                {activeRun.completedRounds}/{activeRun.targetRounds} rounds
              </span>
              {activeRun.targetRounds > 0 && (
                <div className="w-24 h-2 bg-muted rounded-full overflow-hidden" data-testid="progress-bar">
                  <div
                    className="h-full bg-primary rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, (activeRun.completedRounds / activeRun.targetRounds) * 100)}%` }}
                  />
                </div>
              )}
              {activeRunDetail?.basisAccuracy != null && (
                <span className="font-mono text-sm" data-testid="text-active-accuracy">
                  {(activeRunDetail.basisAccuracy * 100).toFixed(2)}% accuracy
                </span>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {showStartForm && !isActive && (
        <Card data-testid="card-start-form">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2 flex-wrap">
              <FlaskConical className="h-4 w-4" /> Configure Experiment
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="exp-mode">Mode</Label>
                <Select value={formMode} onValueChange={setFormMode}>
                  <SelectTrigger data-testid="select-mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="weinberg">Weinberg</SelectItem>
                    <SelectItem value="control">Control</SelectItem>
                    <SelectItem value="blinded">Blinded</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="exp-backend">Backend</Label>
                <Select value={formBackend} onValueChange={setFormBackend}>
                  <SelectTrigger data-testid="select-backend">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="simulator">Simulator</SelectItem>
                    <SelectItem value="ionq">IonQ</SelectItem>
                    <SelectItem value="ibm">IBM</SelectItem>
                    <SelectItem value="quantinuum">Quantinuum (Azure)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="exp-target">Target Rounds</Label>
                <Input
                  id="exp-target"
                  type="number"
                  value={formTargetRounds}
                  onChange={(e) => setFormTargetRounds(e.target.value)}
                  data-testid="input-target-rounds"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="exp-delay">Delay (ms)</Label>
                <Input
                  id="exp-delay"
                  type="number"
                  value={formDelay}
                  onChange={(e) => setFormDelay(e.target.value)}
                  data-testid="input-delay"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="exp-batch">Batch Size</Label>
                <Input
                  id="exp-batch"
                  type="number"
                  value={formBatchSize}
                  onChange={(e) => setFormBatchSize(e.target.value)}
                  data-testid="input-batch-size"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="exp-model">Nonlinear Model</Label>
                <Select value={formNonlinearModel} onValueChange={setFormNonlinearModel}>
                  <SelectTrigger data-testid="select-nonlinear-model">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="weinberg">Weinberg NLSE</SelectItem>
                    <SelectItem value="doebner-goldin">Doebner-Goldin</SelectItem>
                    <SelectItem value="psishift">PSISHIFT (Entanglement Feedback)</SelectItem>
                    <SelectItem value="adaptive-psishift">Adaptive PSISHIFT (Coupling \u221D C\u00B2)</SelectItem>
                    <SelectItem value="hybrid-psishift">Hybrid PSISHIFT (Weinberg + Mixing)</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {formNonlinearModel === 'weinberg'
                    ? 'Self-interaction: phase \u221D |\u03C8|\u00B2 (\u03C7=0.12)'
                    : formNonlinearModel === 'psishift'
                      ? 'Concurrence-driven amplitude mixing + subsystem feedback'
                      : formNonlinearModel === 'adaptive-psishift'
                        ? 'Coupling scales with concurrence\u00B2 \u2014 self-amplifying feedback loop'
                        : formNonlinearModel === 'hybrid-psishift'
                          ? 'Weinberg phase kicks + entanglement-driven amplitude mixing'
                          : 'Diffusion currents + logarithmic nonlinearity'}
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="exp-steps">Evolution Steps</Label>
                <Input
                  id="exp-steps"
                  type="number"
                  min="1"
                  max="1000"
                  value={formEvolutionSteps}
                  onChange={(e) => setFormEvolutionSteps(e.target.value)}
                  data-testid="input-evolution-steps"
                />
                <p className="text-xs text-muted-foreground">
                  {parseInt(formEvolutionSteps) > 1
                    ? `Iterates nonlinear evolution ${formEvolutionSteps}× with ε/${formEvolutionSteps} per step (compounds feedback)`
                    : 'Single-shot evolution (default)'}
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="exp-state">Initial State</Label>
                <Select value={formInitialState} onValueChange={setFormInitialState}>
                  <SelectTrigger data-testid="select-initial-state">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="symmetric">Symmetric |Φ+⟩</SelectItem>
                    <SelectItem value="asymmetric">Asymmetric</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {formInitialState === 'asymmetric' && (
                <div className="space-y-1.5">
                  <Label htmlFor="exp-asymmetry">Asymmetry (0-0.95)</Label>
                  <Input
                    id="exp-asymmetry"
                    type="number"
                    step="0.05"
                    min="0"
                    max="0.95"
                    value={formAsymmetry}
                    onChange={(e) => setFormAsymmetry(e.target.value)}
                    data-testid="input-asymmetry"
                  />
                  <p className="text-xs text-muted-foreground">
                    α₀₀={Math.sqrt(0.5 + parseFloat(formAsymmetry || "0.2") / 2).toFixed(3)}, α₁₁={Math.sqrt(Math.max(0, 0.5 - parseFloat(formAsymmetry || "0.2") / 2)).toFixed(3)}
                  </p>
                </div>
              )}
              <div className="flex items-end">
                <Button
                  onClick={() => startMutation.mutate()}
                  disabled={startMutation.isPending}
                  className="w-full"
                  data-testid="button-submit-start"
                >
                  {startMutation.isPending ? <Loader2 className="animate-spin" /> : <Play />}
                  Launch
                </Button>
              </div>
            </div>
            {startMutation.isError && (
              <p className="text-sm text-destructive mt-3" data-testid="text-start-error">{startMutation.error.message}</p>
            )}
          </CardContent>
        </Card>
      )}

      <div>
        <h2 className="text-xl font-semibold mb-4 flex items-center gap-2" data-testid="text-section-analysis">
          <FlaskConical className="h-5 w-5" /> Comparative Analysis
        </h2>
        {analysisQuery.isLoading ? (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading analysis...
          </div>
        ) : analysisQuery.data ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <StatCard title="Weinberg" stats={analysisQuery.data.weinberg} icon={<Atom className="h-4 w-4" />} />
              <StatCard title="Control" stats={analysisQuery.data.control} icon={<XCircle className="h-4 w-4" />} />
              {analysisQuery.data.blinded ? (
                <Card data-testid="card-stats-blinded">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-muted-foreground flex items-center gap-2 flex-wrap">
                      <Eye className="h-4 w-4" /> Blinded
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div>
                      <p className="text-xs text-muted-foreground mb-1">Weinberg Rounds</p>
                      <div className="grid grid-cols-2 gap-1 text-xs">
                        <div><span className="text-muted-foreground">n:</span> <span className="font-mono">{analysisQuery.data.blinded.weinbergRounds.n}</span></div>
                        <div><span className="text-muted-foreground">acc:</span> <span className="font-mono">{(analysisQuery.data.blinded.weinbergRounds.accuracy * 100).toFixed(2)}%</span></div>
                        <div><span className="text-muted-foreground">p:</span> <span className="font-mono">{analysisQuery.data.blinded.weinbergRounds.pValue.toFixed(6)}</span></div>
                        <div><SignificanceBadge level={analysisQuery.data.blinded.weinbergRounds.significanceLevel} /></div>
                      </div>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground mb-1">Control Rounds</p>
                      <div className="grid grid-cols-2 gap-1 text-xs">
                        <div><span className="text-muted-foreground">n:</span> <span className="font-mono">{analysisQuery.data.blinded.controlRounds.n}</span></div>
                        <div><span className="text-muted-foreground">acc:</span> <span className="font-mono">{(analysisQuery.data.blinded.controlRounds.accuracy * 100).toFixed(2)}%</span></div>
                        <div><span className="text-muted-foreground">p:</span> <span className="font-mono">{analysisQuery.data.blinded.controlRounds.pValue.toFixed(6)}</span></div>
                        <div><SignificanceBadge level={analysisQuery.data.blinded.controlRounds.significanceLevel} /></div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <StatCard title="Blinded" stats={{ n: 0, matches: 0, accuracy: 0, expectedAccuracy: 0.5, pValue: 1, chiSquared: 0, confidenceInterval: [0, 1], significanceLevel: "not significant", effectSize: 0 }} icon={<Eye className="h-4 w-4" />} />
              )}
            </div>
            <div className="flex gap-4 text-sm text-muted-foreground">
              <span data-testid="text-total-rounds">Total Rounds: <span className="font-mono text-foreground">{analysisQuery.data.totalRounds}</span></span>
              <span data-testid="text-total-runs">Total Runs: <span className="font-mono text-foreground">{analysisQuery.data.totalRuns}</span></span>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No analysis data available. Run an experiment to begin.</p>
        )}
      </div>

      <div>
        <h2 className="text-xl font-semibold mb-4 flex items-center gap-2" data-testid="text-section-runs">
          <Clock className="h-5 w-5" /> Run History
        </h2>
        {runsQuery.isLoading ? (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading runs...
          </div>
        ) : runsQuery.data && runsQuery.data.length > 0 ? (
          <Card>
            <CardContent className="pt-4">
              <div className="overflow-x-auto">
                <table className="w-full text-sm" data-testid="table-runs">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-2 pr-2 text-muted-foreground"></th>
                      <th className="text-left py-2 px-2 text-muted-foreground">Run ID</th>
                      <th className="text-left py-2 px-2 text-muted-foreground">Mode</th>
                      <th className="text-left py-2 px-2 text-muted-foreground">Backend</th>
                      <th className="text-left py-2 px-2 text-muted-foreground">Status</th>
                      <th className="text-right py-2 px-2 text-muted-foreground">Rounds</th>
                      <th className="text-right py-2 px-2 text-muted-foreground">Accuracy</th>
                      <th className="text-right py-2 px-2 text-muted-foreground">p-value</th>
                      <th className="text-left py-2 px-2 text-muted-foreground">Significance</th>
                      <th className="text-left py-2 px-2 text-muted-foreground">Started</th>
                      <th className="text-left py-2 pl-2 text-muted-foreground">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runsQuery.data.map((run) => (
                      <RunRow
                        key={run.runId}
                        run={run}
                        isExpanded={expandedRunId === run.runId}
                        isSelected={selectedRunId === run.runId}
                        onToggleExpand={() => {
                          if (expandedRunId === run.runId) {
                            setExpandedRunId(null);
                            setSelectedRunId(null);
                          } else {
                            setExpandedRunId(run.runId);
                            setSelectedRunId(run.runId);
                          }
                        }}
                        onReveal={() => revealMutation.mutate(run.runId)}
                        revealPending={revealMutation.isPending}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        ) : (
          <p className="text-sm text-muted-foreground">No experiment runs yet.</p>
        )}
      </div>

      {selectedRunId && runDetailQuery.data && (
        <RunDetailSection detail={runDetailQuery.data} isLoading={runDetailQuery.isLoading} />
      )}
    </div>
  );
}

function RunRow({
  run,
  isExpanded,
  isSelected,
  onToggleExpand,
  onReveal,
  revealPending,
}: {
  run: ExperimentRun;
  isExpanded: boolean;
  isSelected: boolean;
  onToggleExpand: () => void;
  onReveal: () => void;
  revealPending: boolean;
}) {
  const statusIcon = run.status === "running" ? (
    <Loader2 className="h-3 w-3 animate-spin inline-block" />
  ) : run.status === "completed" ? (
    <CheckCircle className="h-3 w-3 text-green-500 inline-block" />
  ) : (
    <XCircle className="h-3 w-3 text-destructive inline-block" />
  );

  return (
    <tr
      className={`border-b last:border-0 cursor-pointer hover-elevate ${isSelected ? "bg-muted/50" : ""}`}
      onClick={onToggleExpand}
      data-testid={`row-run-${run.runId}`}
    >
      <td className="py-2 pr-2">
        {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
      </td>
      <td className="py-2 px-2 font-mono text-xs" data-testid={`text-run-id-${run.runId}`}>{run.runId}</td>
      <td className="py-2 px-2">
        <Badge variant="secondary" className="text-xs">{run.mode}</Badge>
      </td>
      <td className="py-2 px-2 text-xs">
        {run.config?.backend || "simulator"}
        {run.config?.initialState === 'asymmetric' && (
          <span className="ml-1 text-muted-foreground">(a={run.config.asymmetry ?? 0.2})</span>
        )}
        {run.config?.nonlinearModel === 'doebner-goldin' && (
          <Badge variant="outline" className="ml-1 text-xs">D-G</Badge>
        )}
        {run.config?.nonlinearModel === 'psishift' && (
          <Badge variant="outline" className="ml-1 text-xs bg-purple-500/10 text-purple-400 border-purple-500/30">PSI</Badge>
        )}
        {run.config?.nonlinearModel === 'adaptive-psishift' && (
          <Badge variant="outline" className="ml-1 text-xs bg-emerald-500/10 text-emerald-400 border-emerald-500/30">A-PSI</Badge>
        )}
        {run.config?.nonlinearModel === 'hybrid-psishift' && (
          <Badge variant="outline" className="ml-1 text-xs bg-cyan-500/10 text-cyan-400 border-cyan-500/30">H-PSI</Badge>
        )}
        {run.config?.evolutionSteps && run.config.evolutionSteps > 1 && (
          <Badge variant="outline" className="ml-1 text-xs bg-amber-500/10 text-amber-400 border-amber-500/30">{run.config.evolutionSteps}×</Badge>
        )}
      </td>
      <td className="py-2 px-2">
        <span className="flex items-center gap-1 text-xs">
          {statusIcon} {run.status}
        </span>
      </td>
      <td className="py-2 px-2 text-right font-mono text-xs">{run.completedRounds}/{run.targetRounds}</td>
      <td className="py-2 px-2 text-right font-mono text-xs">
        {run.basisAccuracy != null ? `${(run.basisAccuracy * 100).toFixed(2)}%` : "-"}
      </td>
      <td className="py-2 px-2 text-right font-mono text-xs">
        {run.pValue != null ? run.pValue.toFixed(6) : "-"}
      </td>
      <td className="py-2 px-2">
        {run.summary?.significanceLevel ? (
          <SignificanceBadge level={run.summary.significanceLevel} />
        ) : (
          <span className="text-xs text-muted-foreground">-</span>
        )}
      </td>
      <td className="py-2 px-2 text-xs text-muted-foreground">
        {new Date(run.startedAt).toLocaleString()}
      </td>
      <td className="py-2 pl-2">
        {run.mode === "blinded" && run.blindingKey && run.status === "completed" && (
          <Button
            size="sm"
            variant="outline"
            onClick={(e) => { e.stopPropagation(); onReveal(); }}
            disabled={revealPending}
            data-testid={`button-reveal-${run.runId}`}
          >
            {revealPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Eye className="h-3 w-3" />}
            Reveal
          </Button>
        )}
      </td>
    </tr>
  );
}

function RunDetailSection({ detail, isLoading }: { detail: RunDetail; isLoading: boolean }) {
  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading run detail...
      </div>
    );
  }

  const { run, stats, epsilonHistory, recentRounds } = detail;

  return (
    <div className="space-y-4" data-testid="run-detail-section">
      <h2 className="text-xl font-semibold flex items-center gap-2" data-testid="text-section-detail">
        <Atom className="h-5 w-5" /> Run Detail: {run.runId}
      </h2>

      <Card data-testid="card-run-stats">
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center justify-between gap-4 flex-wrap">
            <span>Statistical Summary</span>
            <SignificanceBadge level={stats.significanceLevel} />
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <p className="text-sm text-muted-foreground">Rounds</p>
              <p className="font-mono text-lg" data-testid="text-detail-n">{stats.n}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Accuracy</p>
              <p className="font-mono text-lg" data-testid="text-detail-accuracy">{(stats.accuracy * 100).toFixed(2)}%</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">p-value</p>
              <p className="font-mono text-lg" data-testid="text-detail-pvalue">{stats.pValue.toFixed(6)}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Chi-squared</p>
              <p className="font-mono text-lg" data-testid="text-detail-chi">{stats.chiSquared.toFixed(4)}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Effect Size</p>
              <p className="font-mono" data-testid="text-detail-effect">{stats.effectSize.toFixed(6)}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Expected</p>
              <p className="font-mono">{(stats.expectedAccuracy * 100).toFixed(1)}%</p>
            </div>
            <div className="col-span-2">
              <p className="text-sm text-muted-foreground">Confidence Interval</p>
              <p className="font-mono" data-testid="text-detail-ci">[{stats.confidenceInterval[0].toFixed(4)}, {stats.confidenceInterval[1].toFixed(4)}]</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card data-testid="card-epsilon-evolution">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Epsilon Evolution</CardTitle>
        </CardHeader>
        <CardContent>
          <EpsilonSparkline history={epsilonHistory} />
        </CardContent>
      </Card>

      {recentRounds && recentRounds.length > 0 && (
        <Card data-testid="card-recent-rounds">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Recent Rounds ({recentRounds.length})</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-xs" data-testid="table-recent-rounds">
                <thead>
                  <tr className="border-b">
                    <th className="text-left py-2 pr-2 text-muted-foreground">Round</th>
                    <th className="text-left py-2 px-2 text-muted-foreground">Alice Basis</th>
                    <th className="text-right py-2 px-2 text-muted-foreground">Alice Out</th>
                    <th className="text-left py-2 px-2 text-muted-foreground">Bob Basis</th>
                    <th className="text-center py-2 px-2 text-muted-foreground">Match</th>
                    <th className="text-right py-2 px-2 text-muted-foreground">Epsilon</th>
                    <th className="text-right py-2 px-2 text-muted-foreground">Bias Shift</th>
                    <th className="text-left py-2 px-2 text-muted-foreground">Interval</th>
                    <th className="text-center py-2 pl-2 text-muted-foreground">HW</th>
                  </tr>
                </thead>
                <tbody>
                  {recentRounds.map((round, idx) => (
                    <tr key={idx} className="border-b last:border-0" data-testid={`row-round-${round.roundIndex}`}>
                      <td className="py-1.5 pr-2 font-mono">{round.roundIndex}</td>
                      <td className="py-1.5 px-2 font-mono">{round.aliceBasis}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{round.aliceOutcome}</td>
                      <td className="py-1.5 px-2 font-mono">{round.bobInferredBasis}</td>
                      <td className="py-1.5 px-2 text-center">
                        {round.basisMatch ? (
                          <CheckCircle className="h-3.5 w-3.5 text-green-500 inline-block" data-testid={`icon-match-${round.roundIndex}`} />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-red-500 inline-block" data-testid={`icon-mismatch-${round.roundIndex}`} />
                        )}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono">{round.epsilon.toFixed(6)}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{round.biasShift.toFixed(6)}</td>
                      <td className="py-1.5 px-2">{round.intervalType}</td>
                      <td className="py-1.5 pl-2 text-center">
                        {round.hardwareVerified ? (
                          <CheckCircle className="h-3.5 w-3.5 text-green-500 inline-block" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-muted-foreground inline-block" />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
