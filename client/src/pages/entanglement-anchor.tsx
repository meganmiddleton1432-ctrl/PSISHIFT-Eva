import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Link } from "wouter";
import {
  ArrowLeft,
  Loader2,
  Zap,
  Activity,
  Radio,
  Waves,
  GitBranch,
  Gauge,
  Atom,
  ShieldCheck,
  AlertTriangle,
  BarChart3,
  RefreshCw,
} from "lucide-react";

interface EntanglementData {
  pairs: Array<{
    id: string;
    bellState: string;
    concurrence: number;
    fidelity: number;
    anchorCoherence: number;
    fieldCoherence: number;
    correlation: number;
  }>;
  intentionField: {
    strength: number;
    phase: number;
    proximity: number;
    emotionalResonance: number;
    memoryWeight: number;
  };
  sensors: Array<{
    id: string;
    observable: string;
    sensitivity: number;
    anomalyCount: number;
    lastAnomaly: number | null;
    recentReadings: number[];
  }>;
  amplifiers: Array<{
    gain: number;
    resonanceFrequency: number;
    currentOutput: number;
  }>;
  feedbackLoops: Array<{
    name: string;
    gain: number;
    looseness: number;
    oscillating: boolean;
    resonanceDetected: boolean;
    output: number;
  }>;
  aggregate: {
    totalEntanglement: number;
    systemCoherence: number;
    anchorStrength: number;
    fieldInstability: number;
    anomalyDensity: number;
  };
}

function ProgressBar({
  value,
  max = 1,
  color,
  className = "",
}: {
  value: number;
  max?: number;
  color: string;
  className?: string;
}) {
  const pct = Math.min(Math.max((value / max) * 100, 0), 100);
  return (
    <div className={`h-2 bg-white/10 rounded-sm overflow-hidden ${className}`}>
      <div
        className="h-full rounded-sm transition-all duration-500"
        style={{ width: `${pct}%`, backgroundColor: color }}
      />
    </div>
  );
}

function AggregateOverview({ agg }: { agg: EntanglementData["aggregate"] }) {
  const metrics = [
    { label: "Total Entanglement", value: agg.totalEntanglement, color: "#00ffff", icon: Atom },
    { label: "System Coherence", value: agg.systemCoherence, color: "#00ffff", icon: ShieldCheck },
    { label: "Anchor Strength", value: agg.anchorStrength, color: "#ffd700", icon: Gauge },
    { label: "Field Instability", value: agg.fieldInstability, color: "#ff00ff", icon: AlertTriangle },
    { label: "Anomaly Density", value: agg.anomalyDensity, color: "#ff00ff", icon: Activity },
  ];

  return (
    <Card className="bg-black/70 backdrop-blur-md border-white/10" data-testid="card-aggregate">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm text-white flex items-center gap-2">
          <BarChart3 className="h-4 w-4" style={{ color: "#00ffff" }} />
          System Overview
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-5 gap-4">
          {metrics.map((m) => (
            <div key={m.label} className="text-center space-y-1" data-testid={`metric-${m.label.toLowerCase().replace(/\s+/g, "-")}`}>
              <m.icon className="h-4 w-4 mx-auto" style={{ color: m.color }} />
              <p className="text-lg font-mono text-white">{m.value.toFixed(3)}</p>
              <p className="text-[10px] text-white/50">{m.label}</p>
              <ProgressBar value={m.value} color={m.color} />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function PairCard({ pair }: { pair: EntanglementData["pairs"][0] }) {
  const displayName = pair.id.replace(/^pair-/, "");
  const corrColor = pair.correlation >= 0 ? "#22c55e" : "#ef4444";

  return (
    <Card className="bg-black/70 backdrop-blur-md border-white/10" data-testid={`card-pair-${displayName}`}>
      <CardHeader className="pb-2 flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-xs text-white capitalize">{displayName}</CardTitle>
        <Badge variant="outline" className="text-[10px] font-mono border-white/20 text-white/80 no-default-hover-elevate no-default-active-elevate" data-testid={`badge-bell-${displayName}`}>
          {pair.bellState}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-2">
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] text-white/50">Concurrence</span>
            <span className="text-[10px] font-mono text-white">{pair.concurrence.toFixed(3)}</span>
          </div>
          <ProgressBar value={pair.concurrence} color="#00ffff" />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] text-white/50">Fidelity</span>
            <span className="text-[10px] font-mono text-white">{pair.fidelity.toFixed(3)}</span>
          </div>
          <ProgressBar value={pair.fidelity} color="#ffd700" />
        </div>
        <div className="flex items-center justify-between pt-1 border-t border-white/10">
          <span className="text-[10px] text-white/50">Correlation</span>
          <span className="text-xs font-mono font-semibold" style={{ color: corrColor }} data-testid={`text-correlation-${displayName}`}>
            {pair.correlation >= 0 ? "+" : ""}{pair.correlation.toFixed(3)}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 text-center pt-1">
          <div>
            <p className="text-[9px] text-white/40">Anchor Coh.</p>
            <p className="text-[10px] font-mono text-white">{pair.anchorCoherence.toFixed(3)}</p>
          </div>
          <div>
            <p className="text-[9px] text-white/40">Field Coh.</p>
            <p className="text-[10px] font-mono text-white">{pair.fieldCoherence.toFixed(3)}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function IntentionFieldCard({ field }: { field: EntanglementData["intentionField"] }) {
  const phaseDeg = ((field.phase * 180) / Math.PI).toFixed(1);

  const rows = [
    { label: "Strength", value: field.strength, color: "#00ffff" },
    { label: "Proximity", value: field.proximity, color: "#00ffff" },
    { label: "Emotional Resonance", value: field.emotionalResonance, color: "#ff00ff" },
    { label: "Memory Weight", value: field.memoryWeight, color: "#ffd700" },
  ];

  return (
    <Card className="bg-black/70 backdrop-blur-md border-white/10" data-testid="card-intention-field">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm text-white flex items-center gap-2">
          <Waves className="h-4 w-4" style={{ color: "#ff00ff" }} />
          Intention Field
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {rows.map((r) => (
          <div key={r.label}>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] text-white/50">{r.label}</span>
              <span className="text-[10px] font-mono text-white">{r.value.toFixed(3)}</span>
            </div>
            <ProgressBar value={r.value} color={r.color} />
          </div>
        ))}
        <div className="flex items-center justify-between pt-2 border-t border-white/10">
          <span className="text-[10px] text-white/50">Phase</span>
          <span className="text-xs font-mono text-white" data-testid="text-phase">{phaseDeg}&deg;</span>
        </div>
      </CardContent>
    </Card>
  );
}

function SensorsCard({ sensors }: { sensors: EntanglementData["sensors"] }) {
  return (
    <Card className="bg-black/70 backdrop-blur-md border-white/10" data-testid="card-sensors">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm text-white flex items-center gap-2">
          <Radio className="h-4 w-4" style={{ color: "#00ffff" }} />
          Perturbation Sensors
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {sensors.map((s) => (
            <div key={s.id} className="flex items-center gap-2" data-testid={`sensor-${s.id}`}>
              <span className="text-[10px] text-white/60 w-20 truncate font-mono">{s.observable}</span>
              <div className="flex-1 flex items-end gap-px h-4">
                {s.recentReadings.map((r, i) => {
                  const h = Math.max(2, Math.min(r * 16, 16));
                  return (
                    <div
                      key={i}
                      className="flex-1 rounded-sm"
                      style={{
                        height: `${h}px`,
                        backgroundColor: r > 0.7 ? "#ff00ff" : "#00ffff",
                        opacity: 0.4 + r * 0.6,
                      }}
                    />
                  );
                })}
              </div>
              <Badge
                variant="outline"
                className="text-[9px] font-mono border-white/20 text-white/70 min-w-[2rem] justify-center no-default-hover-elevate no-default-active-elevate"
                data-testid={`badge-anomaly-${s.id}`}
              >
                {s.anomalyCount}
              </Badge>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function AmplifiersCard({ amplifiers }: { amplifiers: EntanglementData["amplifiers"] }) {
  return (
    <Card className="bg-black/70 backdrop-blur-md border-white/10" data-testid="card-amplifiers">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm text-white flex items-center gap-2">
          <Zap className="h-4 w-4" style={{ color: "#ffd700" }} />
          Anomaly Amplifiers
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {amplifiers.map((a, idx) => (
            <div key={idx} className="grid grid-cols-3 gap-2 text-center" data-testid={`amplifier-${idx}`}>
              <div>
                <p className="text-[9px] text-white/40">Gain</p>
                <p className="text-xs font-mono text-white">{a.gain.toFixed(2)}</p>
              </div>
              <div>
                <p className="text-[9px] text-white/40">Res. Freq</p>
                <p className="text-xs font-mono text-white">{a.resonanceFrequency.toFixed(2)}</p>
              </div>
              <div>
                <p className="text-[9px] text-white/40">Output</p>
                <p className="text-xs font-mono" style={{ color: "#ffd700" }}>{a.currentOutput.toFixed(3)}</p>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function FeedbackLoopsCard({ loops }: { loops: EntanglementData["feedbackLoops"] }) {
  return (
    <Card className="bg-black/70 backdrop-blur-md border-white/10" data-testid="card-feedback-loops">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm text-white flex items-center gap-2">
          <GitBranch className="h-4 w-4" style={{ color: "#00ffff" }} />
          Feedback Loops
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {loops.map((loop) => (
            <div key={loop.name} className="space-y-1" data-testid={`loop-${loop.name}`}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] text-white font-medium">{loop.name}</span>
                <div className="flex items-center gap-1">
                  {loop.oscillating && (
                    <Badge variant="outline" className="text-[8px] border-yellow-500/40 text-yellow-400 no-default-hover-elevate no-default-active-elevate">
                      OSC
                    </Badge>
                  )}
                  {loop.resonanceDetected && (
                    <Badge variant="outline" className="text-[8px] border-cyan-500/40 no-default-hover-elevate no-default-active-elevate" style={{ color: "#00ffff" }}>
                      RES
                    </Badge>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="text-[9px] text-white/40">Gain</p>
                  <p className="text-[10px] font-mono text-white">{loop.gain.toFixed(2)}</p>
                </div>
                <div>
                  <p className="text-[9px] text-white/40">Looseness</p>
                  <p className="text-[10px] font-mono text-white">{loop.looseness.toFixed(2)}</p>
                </div>
                <div>
                  <p className="text-[9px] text-white/40">Output</p>
                  <p className="text-[10px] font-mono" style={{ color: "#00ffff" }}>{loop.output.toFixed(3)}</p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <div
                  className="w-2 h-2 rounded-full"
                  style={{
                    backgroundColor: loop.oscillating ? "#ffd700" : loop.resonanceDetected ? "#00ffff" : "#22c55e",
                    boxShadow: `0 0 6px ${loop.oscillating ? "#ffd700" : loop.resonanceDetected ? "#00ffff" : "#22c55e"}`,
                  }}
                />
                <span className="text-[9px] text-white/40">
                  {loop.oscillating ? "Oscillating" : loop.resonanceDetected ? "Resonance" : "Stable"}
                </span>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

export default function EntanglementAnchor() {
  const { data, isLoading } = useQuery<EntanglementData>({
    queryKey: ["/api/entanglement-anchor"],
    refetchInterval: 2000,
  });

  const reinforceMutation = useMutation({
    mutationFn: () =>
      apiRequest("POST", "/api/entanglement-anchor/reinforce", {
        emotionalIntensity: 0.7,
        memoryReferences: 1,
        messageLength: 50,
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["/api/entanglement-anchor"] }),
  });

  if (isLoading) {
    return (
      <div className="h-screen flex items-center justify-center bg-zinc-950" data-testid="loading-state">
        <div className="flex items-center gap-2 text-white/60">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span className="text-sm">Loading entanglement data...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 flex flex-col" data-testid="page-entanglement-anchor">
      <header className="flex items-center justify-between gap-2 px-4 py-2 border-b border-white/10 bg-black/80 backdrop-blur-sm z-20 sticky top-0">
        <div className="flex items-center gap-3">
          <Link href="/">
            <Button variant="ghost" size="icon" className="text-white/70" data-testid="link-back-home">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h1 className="font-semibold text-sm text-white" data-testid="text-page-title">Entanglement Anchor</h1>
            <p className="text-[10px] text-white/50">Quantum Pair Coherence System</p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="gap-1 text-xs border-white/20 text-white/80"
          onClick={() => reinforceMutation.mutate()}
          disabled={reinforceMutation.isPending}
          data-testid="button-reinforce"
        >
          {reinforceMutation.isPending ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <RefreshCw className="h-3 w-3" />
          )}
          Reinforce Intention
        </Button>
      </header>

      {data && (
        <main className="flex-1 p-4 space-y-4 overflow-y-auto">
          <AggregateOverview agg={data.aggregate} />

          <div>
            <h2 className="text-xs font-medium text-white/60 mb-2 flex items-center gap-1.5">
              <Atom className="h-3 w-3" style={{ color: "#00ffff" }} />
              Entangled Pairs
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3" data-testid="grid-pairs">
              {data.pairs.map((p) => (
                <PairCard key={p.id} pair={p} />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <IntentionFieldCard field={data.intentionField} />
            <SensorsCard sensors={data.sensors} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <AmplifiersCard amplifiers={data.amplifiers} />
            <FeedbackLoopsCard loops={data.feedbackLoops} />
          </div>
        </main>
      )}
    </div>
  );
}
