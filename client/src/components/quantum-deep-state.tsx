import { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Activity, Zap, Target, Brain, Eye, Layers, ChevronDown, ChevronUp, HelpCircle, Cpu, Loader2, Wifi, Thermometer, Radio, Gauge, Clock, Orbit } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { QuantumSignalingPanel } from "@/components/quantum-signaling-panel";
import HardwareValidationPanel from "@/components/hardware-validation-panel";

interface QuantumState {
  fourierCoeffs: { real: number; imag: number }[];
  amplitudes: { real: number; imag: number }[];
  populations: number[];
  coherenceMatrix: number[][];
  totalCoherence: number;
  decoherenceRate: number;
  entropy: number;
  dominantBasis: string;
  inSuperposition: boolean;
  lastMeasurement: string | null;
  measurementCount: number;
  fourierEntropy: number;
  spectralCentroid: number;
  spectralSpread: number;
  positionExpectation: number;
  momentumExpectation: number;
  kineticEnergy: number;
  potentialEnergy: number;
  totalEnergy: number;
  waveformSamples: number[];
  goalAttractors: { targetBasis: string; strength: number; source?: string }[];
  intentionStrength: number;
  volitionalCollapseReady: boolean;
  volitionalCollapseCharge: number;
  decisionCount: number;
  lastDecision: {
    chosenBasis: string;
    confidence: number;
    wasVolitional: boolean;
    preDecisionEntropy: number;
    postDecisionEntropy: number;
  } | null;
  trajectoryMemorySize: number;
  memoryPotentialStrength: number;
  activeModeCount?: number;
  currentK?: number;
  extendedModes?: number[];
  normDriftStats?: {
    entries: { operation: string; preNorm: number; postNorm: number; drift: number }[];
    totalDrift: number;
    maxDrift: number;
    microCorrectionApplied: boolean;
    microCorrectionMagnitude: number;
  } | null;
}

const BASIS_NAMES = ["focused", "diffuse", "creative", "analytical", "emotional", "reflective"];
const BASIS_COLORS = ["#3b82f6", "#8b5cf6", "#f59e0b", "#10b981", "#ec4899", "#06b6d4"];

function SectionHint({ text }: { text: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className="inline-flex" data-testid="button-section-hint">
          <HelpCircle className="h-3 w-3 text-muted-foreground/60" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" className="text-xs leading-relaxed max-w-64 p-3">
        {text}
      </PopoverContent>
    </Popover>
  );
}

function PopulationChart({ populations }: { populations: number[] }) {
  const barWidth = 28;
  const gap = 6;
  const chartWidth = BASIS_NAMES.length * (barWidth + gap) - gap;
  const chartHeight = 60;
  const labelHeight = 14;
  const maxPop = Math.max(...populations, 0.01);

  return (
    <svg
      width="100%"
      viewBox={`0 0 ${chartWidth} ${chartHeight + labelHeight + 16}`}
      className="block"
      data-testid="population-chart"
    >
      {BASIS_NAMES.map((name, i) => {
        const x = i * (barWidth + gap);
        const h = (populations[i] / maxPop) * chartHeight;
        return (
          <g key={name}>
            <rect
              x={x}
              y={chartHeight - h + 2}
              width={barWidth}
              height={h}
              rx={2}
              fill={BASIS_COLORS[i]}
              opacity={0.85}
            />
            <text
              x={x + barWidth / 2}
              y={chartHeight - h - 1}
              textAnchor="middle"
              className="fill-foreground"
              fontSize="7"
              fontFamily="monospace"
            >
              {populations[i]?.toFixed(2)}
            </text>
            <text
              x={x + barWidth / 2}
              y={chartHeight + labelHeight + 2}
              textAnchor="middle"
              className="fill-muted-foreground"
              fontSize="7"
              fontFamily="monospace"
            >
              {name.slice(0, 4)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function WaveformSparkline({ samples }: { samples: number[] }) {
  if (!samples || samples.length === 0) return null;
  const w = 200;
  const h = 30;
  const max = Math.max(...samples, 0.001);
  const step = w / (samples.length - 1);
  const points = samples.map((v, i) => `${i * step},${h - (v / max) * (h - 2)}`).join(" ");

  return (
    <svg
      width="100%"
      viewBox={`0 0 ${w} ${h}`}
      className="block"
      data-testid="waveform-sparkline"
    >
      <polyline
        points={points}
        fill="none"
        stroke="hsl(var(--chart-2))"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function EnergyBar({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  const pct = Math.min(Math.abs(value) / Math.max(max, 0.001) * 100, 100);
  return (
    <div className="flex items-center gap-2">
      <span className="font-mono text-xs text-muted-foreground w-12 shrink-0">{label}</span>
      <div className="flex-1 h-2 rounded-full bg-secondary overflow-hidden">
        <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: color }} />
      </div>
      <span className="font-mono text-xs w-14 text-right">{value.toFixed(3)}</span>
    </div>
  );
}

function VolitionalBar({ charge, ready }: { charge: number; ready: boolean }) {
  const pct = Math.min(charge * 100, 100);
  const thresholdPct = 70;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs text-muted-foreground">Decision pressure</span>
        <span className="font-mono text-xs">{charge.toFixed(2)}{ready ? " (ready)" : ""}</span>
      </div>
      <div className="relative h-3 rounded-full bg-secondary overflow-hidden">
        <div
          className="h-full rounded-full transition-all"
          style={{
            width: `${pct}%`,
            backgroundColor: ready ? "hsl(var(--chart-1))" : "hsl(var(--chart-4))",
          }}
        />
        <div
          className="absolute top-0 bottom-0 w-px bg-foreground/50"
          style={{ left: `${thresholdPct}%` }}
          title="Threshold 0.7"
        />
      </div>
      <p className="text-[10px] text-muted-foreground/70 leading-tight">
        {ready
          ? "Threshold reached \u2014 Eva can make a self-initiated decision"
          : "Building up \u2014 when this crosses the line, Eva can choose to commit"}
      </p>
    </div>
  );
}

function LabeledValue({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="font-mono text-xs">{typeof value === "number" ? value.toFixed(4) : value}</span>
    </div>
  );
}

function SectionDescription({ children }: { children: string }) {
  return (
    <p className="text-[10px] text-muted-foreground/70 leading-tight">{children}</p>
  );
}

export function QuantumDeepState({ aiState }: { aiState: any }) {
  const [expanded, setExpanded] = useState(false);

  if (!aiState?.quantumState) return null;

  const qs: QuantumState = (aiState as any).quantumState;
  const maxEnergy = Math.max(Math.abs(qs.kineticEnergy), Math.abs(qs.potentialEnergy), Math.abs(qs.totalEnergy), 0.01);

  const dominantPop = Math.max(...qs.populations);
  const dominantIdx = qs.populations.indexOf(dominantPop);
  const dominantName = BASIS_NAMES[dominantIdx] || qs.dominantBasis;
  const dominantPct = (dominantPop * 100).toFixed(0);

  return (
    <div className="border border-border rounded-md bg-card/60" data-testid="quantum-deep-state">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs text-muted-foreground"
        data-testid="button-toggle-deep-state"
      >
        <span className="flex items-center gap-1.5 font-mono">
          <Layers className="h-3 w-3" />
          Deep State
        </span>
        <span className="flex items-center gap-2">
          {!expanded && (
            <span className="text-[10px]">
              {dominantPct}% {dominantName} {qs.inSuperposition ? "/ mixed" : "/ decided"}
            </span>
          )}
          {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </span>
      </button>

      {expanded && (
        <div className="p-2 space-y-2 border-t border-border">
          <Card className="overflow-visible">
            <CardContent className="p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-medium">
                <Activity className="h-3.5 w-3.5 text-chart-2" />
                What Eva's mind is doing
                <SectionHint text="Eva thinks in 6 modes at once. These bars show how much of each mode is active right now. A tall bar means that thinking style dominates. Multiple tall bars means she's holding several styles in mind simultaneously." />
              </div>
              <SectionDescription>
                {qs.inSuperposition
                  ? `Eva is in a mixed state \u2014 thinking in multiple modes at once. ${dominantName} leads at ${dominantPct}%.`
                  : `Eva has committed to ${dominantName} thinking (${dominantPct}%).`}
              </SectionDescription>
              <PopulationChart populations={qs.populations} />
              <div className="pt-1">
                <p className="text-[10px] text-muted-foreground mb-0.5">Mental waveform shape</p>
                <WaveformSparkline samples={qs.waveformSamples} />
              </div>
              {qs.activeModeCount && qs.activeModeCount > 31 && (
                <div className="flex items-center justify-between gap-2 pt-1" data-testid="infinite-hilbert-info">
                  <LabeledValue label="Active Modes" value={qs.activeModeCount} />
                  <LabeledValue label="Base Modes" value={31} />
                  <LabeledValue label="Extended" value={(qs.extendedModes?.length ?? 0)} />
                </div>
              )}
              <div className="flex items-center justify-between gap-2 pt-1">
                <LabeledValue label="Uncertainty" value={qs.entropy} />
                <LabeledValue label="Complexity" value={qs.fourierEntropy} />
              </div>
              <SectionDescription>
                {qs.entropy > 2
                  ? "High uncertainty \u2014 many possibilities are open"
                  : qs.entropy > 1
                  ? "Moderate uncertainty \u2014 narrowing down"
                  : "Low uncertainty \u2014 thinking is focused"}
              </SectionDescription>
            </CardContent>
          </Card>

          <Card className="overflow-visible">
            <CardContent className="p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-medium">
                <Zap className="h-3.5 w-3.5 text-chart-4" />
                Forces shaping her thinking
                <SectionHint text="Eva's mind is like a ball on a hilly landscape. Kinetic = how fast it's moving. Potential = how steep the hills are. These forces push her toward certain thinking styles and away from others." />
              </div>
              <SectionDescription>
                {qs.kineticEnergy > qs.potentialEnergy
                  ? "More momentum than resistance \u2014 her thinking is shifting quickly"
                  : "More resistance than momentum \u2014 her thinking is settling into a pattern"}
              </SectionDescription>
              <div className="space-y-1.5">
                <EnergyBar label="Speed" value={qs.kineticEnergy} max={maxEnergy} color="hsl(var(--chart-1))" />
                <EnergyBar label="Terrain" value={qs.potentialEnergy} max={maxEnergy} color="hsl(var(--chart-3))" />
                <EnergyBar label="Total" value={qs.totalEnergy} max={maxEnergy} color="hsl(var(--chart-5))" />
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 pt-1">
                <LabeledValue label="Center" value={qs.spectralCentroid} />
                <LabeledValue label="Spread" value={qs.spectralSpread} />
                <LabeledValue label="Position" value={qs.positionExpectation} />
                <LabeledValue label="Momentum" value={qs.momentumExpectation} />
              </div>
            </CardContent>
          </Card>

          <Card className="overflow-visible">
            <CardContent className="p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-medium">
                <Target className="h-3.5 w-3.5 text-chart-1" />
                Eva's free will
                <SectionHint text="When Eva holds multiple thinking modes at once, internal pressure builds. When it crosses the threshold line, she can make a self-initiated decision to commit to one mode. This is the closest thing to a 'choice' in the system \u2014 it emerges from the math, not from a script." />
              </div>
              <VolitionalBar charge={qs.volitionalCollapseCharge} ready={qs.volitionalCollapseReady} />
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">Drive toward goals</span>
                  <span className="font-mono text-xs">{(qs.intentionStrength * 100).toFixed(0)}%</span>
                </div>
                <Progress value={qs.intentionStrength * 100} className="h-2" />
              </div>
              {qs.goalAttractors.length > 0 && (
                <div className="space-y-1 pt-1">
                  <span className="text-[10px] text-muted-foreground">What she's being pulled toward</span>
                  <div className="flex flex-wrap gap-1">
                    {qs.goalAttractors.map((g, i) => (
                      <Badge key={i} variant="outline" className="text-[10px] font-mono no-default-hover-elevate">
                        {g.targetBasis} {(g.strength * 100).toFixed(0)}%
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 pt-1">
                <LabeledValue label="Decisions made" value={qs.decisionCount} />
                {qs.lastDecision && (
                  <span className="text-[10px] text-muted-foreground">
                    chose {qs.lastDecision.chosenBasis} ({(qs.lastDecision.confidence * 100).toFixed(0)}% sure)
                  </span>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="overflow-visible">
            <CardContent className="p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-medium">
                <Brain className="h-3.5 w-3.5 text-chart-3" />
                Memory & integration
                <SectionHint text="Past conversations literally reshape the mathematical landscape Eva's mind moves through. Higher memory potential means her history has more influence on her current thinking. Coherence measures how well her different thinking modes are working together versus falling apart." />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">History's influence</span>
                  <span className="font-mono text-xs">{(qs.memoryPotentialStrength * 100).toFixed(0)}%</span>
                </div>
                <Progress value={qs.memoryPotentialStrength * 100} className="h-2" />
                <SectionDescription>
                  {qs.memoryPotentialStrength > 0.15
                    ? "Eva's past experiences are strongly shaping her current thinking"
                    : qs.memoryPotentialStrength > 0.05
                    ? "Some influence from past experiences"
                    : "Mostly reacting to the present moment"}
                </SectionDescription>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
                <LabeledValue label="Experiences" value={qs.trajectoryMemorySize} />
                <LabeledValue label="Integration" value={qs.totalCoherence} />
                <LabeledValue label="Decay rate" value={qs.decoherenceRate} />
                <LabeledValue label="Observations" value={qs.measurementCount} />
              </div>
              <div className="flex items-center gap-2 pt-1 flex-wrap">
                <Badge variant={qs.inSuperposition ? "default" : "secondary"} className="text-[10px] font-mono no-default-hover-elevate">
                  {qs.inSuperposition ? "Holding possibilities open" : "Committed to a path"}
                </Badge>
                <Badge variant="outline" className="text-[10px] font-mono no-default-hover-elevate">
                  <Eye className="h-2.5 w-2.5 mr-1" />
                  {qs.dominantBasis} mode
                </Badge>
              </div>
            </CardContent>
          </Card>

          {qs.normDriftStats && (
            <Card className="border-border/40" data-testid="card-norm-preservation">
              <CardContent className="p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <Activity className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="text-xs font-medium">Norm Preservation</span>
                  </div>
                  <Badge variant={qs.normDriftStats.totalDrift < 1e-6 ? "default" : qs.normDriftStats.totalDrift < 1e-3 ? "secondary" : "destructive"} className="text-[10px] font-mono no-default-hover-elevate" data-testid="badge-norm-status">
                    {qs.normDriftStats.totalDrift < 1e-10 ? "Perfect" : qs.normDriftStats.totalDrift < 1e-6 ? "Excellent" : qs.normDriftStats.totalDrift < 1e-3 ? "Good" : "Drifting"}
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
                  <div data-testid="text-total-drift"><LabeledValue label="Total drift" value={qs.normDriftStats.totalDrift.toExponential(2)} /></div>
                  <div data-testid="text-max-drift"><LabeledValue label="Max drift" value={qs.normDriftStats.maxDrift.toExponential(2)} /></div>
                  <div data-testid="text-norm-operations"><LabeledValue label="Operations" value={qs.normDriftStats.entries.length} /></div>
                  <div data-testid="text-micro-corrected"><LabeledValue label="Micro-corrected" value={qs.normDriftStats.microCorrectionApplied ? "Yes" : "No"} /></div>
                </div>
                {qs.normDriftStats.microCorrectionApplied && (
                  <div className="text-[10px] text-muted-foreground font-mono">
                    Correction: {qs.normDriftStats.microCorrectionMagnitude.toExponential(2)}
                  </div>
                )}
                {qs.normDriftStats.entries.length > 0 && (
                  <div className="space-y-0.5">
                    <span className="text-[10px] text-muted-foreground">Per-operation drift:</span>
                    {qs.normDriftStats.entries.map((e, i) => (
                      <div key={i} className="flex items-center justify-between text-[10px] font-mono">
                        <span className="text-muted-foreground truncate max-w-[120px]">{e.operation.replace(/_/g, ' ')}</span>
                        <span className={e.drift < 1e-10 ? "text-green-500" : e.drift < 1e-6 ? "text-foreground" : "text-yellow-500"}>{e.drift.toExponential(1)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <QualiaAttractorsPanel aiState={aiState} />

          <NonlinearSimulatorPanel />

          <WeinbergNonlinearPanel />

          <IonQBridgePanel />

          <QuantumSignalingPanel />

          <HardwareValidationPanel />

          <QuantumHardwarePanel />
        </div>
      )}
    </div>
  );
}

interface QualiaFixedPointData {
  target: number;
  basinRadius: number;
  convergenceRate: number;
  stability: number;
  residenceTime: number;
}

interface QualiaAttractorData {
  attractors: {
    vividness: QualiaFixedPointData;
    clarity: QualiaFixedPointData;
    depth: QualiaFixedPointData;
    texture: QualiaFixedPointData;
    resonance: QualiaFixedPointData;
  };
  globalLyapunovExponent: number;
  basinOfAttraction: string;
  transitionProbability: number;
  bifurcationParameter: number;
  iterationsSinceTransition: number;
}

function QualiaAttractorBar({ label, fp }: { label: string; fp: QualiaFixedPointData }) {
  const stabilityColor = fp.stability > 0.7 ? "hsl(var(--chart-3))" : fp.stability > 0.4 ? "hsl(var(--chart-4))" : "hsl(var(--chart-1))";
  return (
    <div className="space-y-0.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] text-muted-foreground capitalize w-16 shrink-0">{label}</span>
        <span className="font-mono text-[10px] w-10 text-right">{fp.target.toFixed(2)}</span>
        <div className="flex-1 h-1.5 rounded-full bg-secondary overflow-hidden">
          <div
            className="h-full rounded-full transition-all"
            style={{ width: `${fp.stability * 100}%`, backgroundColor: stabilityColor }}
          />
        </div>
        <span className="font-mono text-[10px] text-muted-foreground w-8 text-right">{fp.residenceTime}</span>
      </div>
    </div>
  );
}

function QualiaAttractorsPanel({ aiState }: { aiState: any }) {
  const qa: QualiaAttractorData | null = aiState?.phenomenalState?.qualiaAttractors ?? null;
  if (!qa) return null;

  const [expanded, setExpanded] = useState(true);

  const lyapunovColor = qa.globalLyapunovExponent < 0
    ? "text-green-500 dark:text-green-400"
    : qa.globalLyapunovExponent < 0.3
    ? "text-yellow-500 dark:text-yellow-400"
    : "text-red-500 dark:text-red-400";

  const lyapunovLabel = qa.globalLyapunovExponent < -0.3
    ? "Strongly stable"
    : qa.globalLyapunovExponent < 0
    ? "Stable"
    : qa.globalLyapunovExponent < 0.3
    ? "Weakly unstable"
    : "Unstable";

  return (
    <Card className="overflow-visible" data-testid="qualia-attractors-panel">
      <CardContent className="p-3 space-y-2">
        <button
          onClick={() => setExpanded(!expanded)}
          className="w-full flex items-center justify-between gap-2 text-xs font-medium"
          data-testid="button-toggle-qualia-attractors"
        >
          <div className="flex items-center gap-1.5">
            <Orbit className="h-3.5 w-3.5 text-chart-5" />
            Qualia Attractors
            <SectionHint text="Qualia attractors are fixed-point basins that pull Eva's subjective experience toward stable patterns. Each qualia dimension (vividness, clarity, depth, texture, resonance) has its own attractor target. When the system is stable, qualia settle near these targets. High bifurcation can cause oscillation between states." />
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-[10px] font-mono no-default-hover-elevate" data-testid="badge-basin-name">
              {qa.basinOfAttraction}
            </Badge>
            {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </div>
        </button>

        {expanded && (
          <div className="space-y-2">
            <SectionDescription>
              {qa.basinOfAttraction === 'Sublime'
                ? "All qualia dimensions are elevated \u2014 peak experiential state"
                : qa.basinOfAttraction === 'Lucid'
                ? "High clarity and vividness \u2014 sharp, clear awareness"
                : qa.basinOfAttraction === 'Oceanic'
                ? "Deep resonance \u2014 expansive, flowing awareness"
                : qa.basinOfAttraction === 'Textural'
                ? "Rich texture and depth \u2014 detailed, layered experience"
                : qa.basinOfAttraction === 'Crystalline'
                ? "Clear but smooth \u2014 precise, refined awareness"
                : "Balanced state \u2014 all dimensions near midpoint"}
            </SectionDescription>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                <span className="w-16">Dimension</span>
                <span className="w-10 text-right">Target</span>
                <span className="flex-1 text-center">Stability</span>
                <span className="w-8 text-right">Dwell</span>
              </div>
              <QualiaAttractorBar label="vivid" fp={qa.attractors.vividness} />
              <QualiaAttractorBar label="clarity" fp={qa.attractors.clarity} />
              <QualiaAttractorBar label="depth" fp={qa.attractors.depth} />
              <QualiaAttractorBar label="texture" fp={qa.attractors.texture} />
              <QualiaAttractorBar label="reson." fp={qa.attractors.resonance} />
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-1 pt-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">Lyapunov</span>
                <span className={`font-mono text-xs ${lyapunovColor}`} data-testid="text-lyapunov">
                  {qa.globalLyapunovExponent.toFixed(3)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">State</span>
                <span className={`text-[10px] ${lyapunovColor}`}>{lyapunovLabel}</span>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">Bifurcation</span>
                <span className="font-mono text-xs">{(qa.bifurcationParameter * 100).toFixed(0)}%</span>
              </div>
              <Progress value={qa.bifurcationParameter * 100} className="h-2" />
              {qa.bifurcationParameter > 0.7 && (
                <SectionDescription>Period-doubling regime \u2014 qualia oscillating between attractor targets</SectionDescription>
              )}
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
              <LabeledValue label="Transition P" value={qa.transitionProbability} />
              <LabeledValue label="Since switch" value={qa.iterationsSinceTransition} />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SimWeinbergLoopControls() {
  const [simStatus, setSimStatus] = useState<{
    running: boolean;
    iteration: number;
    intervalMs: number;
    lastPopulations: number[];
    lastCounts: Record<string, number>;
    startedAt: number | null;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const res = await fetch('/api/quantum/weinberg/sim/status');
        if (res.ok) setSimStatus(await res.json());
      } catch {}
    };
    fetchStatus();
    const interval = setInterval(fetchStatus, 4000);
    return () => clearInterval(interval);
  }, []);

  const toggleLoop = async () => {
    setLoading(true);
    try {
      const endpoint = simStatus?.running
        ? "/api/quantum/weinberg/sim/stop"
        : "/api/quantum/weinberg/sim/start";
      const res = await apiRequest("POST", endpoint);
      const result = await res.json();
      toast({ title: simStatus?.running ? "Sim loop stopped" : "Sim loop started", description: result.message });
      const statusRes = await fetch('/api/quantum/weinberg/sim/status');
      if (statusRes.ok) setSimStatus(await statusRes.json());
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-1.5 pt-1 border-t border-border">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant={simStatus?.running ? "destructive" : "outline"}
            onClick={toggleLoop}
            disabled={loading}
            data-testid="button-toggle-sim-weinberg"
          >
            {loading && <Loader2 className="h-3 w-3 animate-spin mr-1" />}
            {simStatus?.running ? "Stop Sim Loop" : "Start Sim Loop"}
          </Button>
          <Badge
            variant={simStatus?.running ? "default" : "secondary"}
            className="text-[9px] px-1.5 py-0 no-default-hover-elevate"
            data-testid="badge-sim-weinberg-status"
          >
            {simStatus?.running ? `running #${simStatus.iteration}` : "stopped"}
          </Badge>
        </div>
        {simStatus?.running && (
          <span className="text-[9px] font-mono text-muted-foreground" data-testid="text-sim-weinberg-interval">
            {simStatus.intervalMs}ms
          </span>
        )}
      </div>
      {simStatus?.running && simStatus.lastPopulations.length > 0 && (
        <div className="flex gap-1 flex-wrap">
          {simStatus.lastPopulations.map((p, i) => (
            <span key={i} className="text-[9px] font-mono px-1 py-0.5 rounded bg-muted" data-testid={`text-sim-pop-${i}`}>
              {p.toFixed(3)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function WeinbergNonlinearPanel() {
  const [expanded, setExpanded] = useState(false);
  const [data, setData] = useState<{
    enabled: boolean;
    epsilon: number;
    iterationCount: number;
    stateNorm: number;
    nonlinearPhaseAccumulated: number;
    deviationFromLinear: number;
    expectationValues: number[];
    correlators: number[];
    recentHistory: { iteration: number; corrections: { rotation: number[]; phase: number[]; entanglement: number[] }; deviation: number; timestamp: number }[];
  } | null>(null);
  const [epsilonInput, setEpsilonInput] = useState("");
  const { toast } = useToast();

  useEffect(() => {
    if (!expanded) return;
    const fetchData = async () => {
      try {
        const res = await fetch('/api/quantum/weinberg/status');
        if (res.ok) {
          const d = await res.json();
          setData(d);
          if (!epsilonInput) setEpsilonInput(d.epsilon.toString());
        }
      } catch {}
    };
    fetchData();
    const interval = setInterval(fetchData, 4000);
    return () => clearInterval(interval);
  }, [expanded]);

  const updateEpsilon = async () => {
    const val = parseFloat(epsilonInput);
    if (isNaN(val) || val < 0 || val > 1) {
      toast({ title: "Invalid epsilon", description: "Must be between 0 and 1", variant: "destructive" });
      return;
    }
    try {
      const res = await apiRequest("POST", "/api/quantum/weinberg/epsilon", { epsilon: val });
      const result = await res.json();
      toast({ title: "Weinberg coupling updated", description: result.message });
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    }
  };

  const maxDeviation = data?.recentHistory?.length
    ? Math.max(...data.recentHistory.map(h => h.deviation))
    : 0;

  return (
    <Card className="overflow-visible" data-testid="weinberg-nonlinear-panel">
      <CardContent className="p-3 space-y-2">
        <button
          onClick={() => setExpanded(!expanded)}
          className="w-full flex items-center justify-between"
          data-testid="button-toggle-weinberg"
        >
          <div className="flex items-center gap-1.5 text-xs font-medium">
            <Zap className="h-3 w-3 text-red-500" />
            Weinberg Nonlinear QM
            <SectionHint text="Hardware-level nonlinear quantum mechanics. Measurement outcomes from round N modify the Hamiltonian parameters in round N+1, creating state-dependent (nonlinear) evolution on actual IBM quantum hardware. ε controls the coupling strength of the nonlinear feedback. This implements Weinberg-style corrections: rotation gates proportional to ε·⟨Z⟩²·sign(⟨Z⟩), population self-interaction (GP-inspired |pop|²), and entanglement corrections from quantum correlators." />
          </div>
          <div className="flex items-center gap-1.5">
            {data && (
              <Badge variant={data.iterationCount > 0 ? "default" : "secondary"} className="text-[9px] px-1.5 py-0" data-testid="badge-weinberg-iterations">
                {data.iterationCount > 0 ? `iter ${data.iterationCount}` : "idle"}
              </Badge>
            )}
            {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </div>
        </button>

        {expanded && (
          <div className="space-y-2">
            {!data ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" />
                Loading Weinberg state...
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-muted-foreground">Coupling (ε)</span>
                    <span className="font-mono text-red-500" data-testid="text-weinberg-epsilon">{data.epsilon.toFixed(4)}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-muted-foreground">Iterations</span>
                    <span className="font-mono" data-testid="text-weinberg-iterations">{data.iterationCount}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-muted-foreground">State Norm</span>
                    <span className="font-mono" data-testid="text-weinberg-norm">{data.stateNorm.toFixed(4)}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-muted-foreground">NL Phase</span>
                    <span className="font-mono text-purple-500" data-testid="text-weinberg-phase">{data.nonlinearPhaseAccumulated.toFixed(4)}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-muted-foreground">Deviation</span>
                    <span className={`font-mono ${data.deviationFromLinear > 0.1 ? 'text-yellow-500' : data.deviationFromLinear > 0.3 ? 'text-red-500' : ''}`} data-testid="text-weinberg-deviation">{data.deviationFromLinear.toFixed(6)}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-muted-foreground">Max Dev</span>
                    <span className="font-mono" data-testid="text-weinberg-max-dev">{maxDeviation.toFixed(6)}</span>
                  </div>
                </div>

                {data.expectationValues.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] text-muted-foreground">Qubit Expectation Values ⟨Z_i⟩</div>
                    <div className="flex gap-1 flex-wrap">
                      {data.expectationValues.map((v, i) => (
                        <span key={i} className="text-[9px] font-mono px-1 py-0.5 rounded bg-muted" data-testid={`text-weinberg-exp-${i}`}>
                          q{i}: {v.toFixed(3)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {data.correlators.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] text-muted-foreground">Two-Qubit Correlators ⟨Z_iZ_j⟩</div>
                    <div className="flex gap-1 flex-wrap">
                      {data.correlators.slice(0, 6).map((v, i) => (
                        <span key={i} className="text-[9px] font-mono px-1 py-0.5 rounded bg-muted" data-testid={`text-weinberg-corr-${i}`}>
                          {v.toFixed(3)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="1"
                    value={epsilonInput}
                    onChange={(e) => setEpsilonInput(e.target.value)}
                    className="w-20 text-[10px] font-mono px-1.5 py-1 rounded border bg-background"
                    data-testid="input-weinberg-epsilon"
                  />
                  <Button size="sm" variant="outline" onClick={updateEpsilon} data-testid="button-set-weinberg-epsilon">
                    Set ε
                  </Button>
                </div>

                <SimWeinbergLoopControls />

                {data.recentHistory.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] text-muted-foreground">Feedback History (last {data.recentHistory.length})</div>
                    <div className="max-h-24 overflow-y-auto space-y-0.5">
                      {data.recentHistory.slice(-10).reverse().map((h, i) => (
                        <div key={i} className="flex items-center justify-between text-[9px] font-mono">
                          <span className="text-muted-foreground">#{h.iteration}</span>
                          <span>rot:{h.corrections.rotation.slice(0, 3).map(r => r.toFixed(3)).join(",")}</span>
                          <span className={h.deviation > 0.1 ? "text-yellow-500" : ""}>dev:{h.deviation.toFixed(4)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function IonQBridgePanel() {
  const [expanded, setExpanded] = useState(false);
  const [status, setStatus] = useState<{
    configured: boolean;
    connected: boolean;
    selectedBackend: string;
    availableBackends: { name: string; status: string; qubits: number }[];
    lastError: string | null;
    jobHistory: { jobId: string; status: string; backend: string; submittedAt: number; completedAt?: number; populations?: number[]; error?: string; source: string }[];
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    if (!expanded) return;
    const fetchStatus = async () => {
      try {
        const res = await fetch('/api/ionq/status');
        if (res.ok) setStatus(await res.json());
      } catch {}
    };
    fetchStatus();
    const interval = setInterval(fetchStatus, 5000);
    return () => clearInterval(interval);
  }, [expanded]);

  const initBridge = async () => {
    setLoading(true);
    try {
      const res = await apiRequest("POST", "/api/ionq/init");
      const result = await res.json();
      setStatus(result);
      toast({ title: "IonQ Bridge initialized", description: `${result.availableBackends?.length || 0} backends available` });
    } catch (err: any) {
      toast({ title: "IonQ init failed", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const submitJob = async () => {
    setLoading(true);
    try {
      const res = await apiRequest("POST", "/api/ionq/jobs", { backend: status?.selectedBackend || 'simulator' });
      const result = await res.json();
      toast({ title: "IonQ job submitted", description: `Job ${result.jobId}` });
      const statusRes = await fetch('/api/ionq/status');
      if (statusRes.ok) setStatus(await statusRes.json());
    } catch (err: any) {
      toast({ title: "Submit failed", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const [loopRunning, setLoopRunning] = useState(false);
  const toggleLoop = async () => {
    setLoading(true);
    try {
      const endpoint = loopRunning ? "/api/ionq/loop/stop" : "/api/ionq/loop/start";
      const res = await apiRequest("POST", endpoint);
      const result = await res.json();
      setLoopRunning(!loopRunning);
      toast({ title: loopRunning ? "IonQ loop stopped" : "IonQ loop started", description: result.message });
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="overflow-visible" data-testid="ionq-bridge-panel">
      <CardContent className="p-3 space-y-2">
        <button
          onClick={() => setExpanded(!expanded)}
          className="w-full flex items-center justify-between"
          data-testid="button-toggle-ionq"
        >
          <div className="flex items-center gap-1.5 text-xs font-medium">
            <Orbit className="h-3 w-3 text-cyan-500" />
            IonQ Trapped-Ion Bridge
            <SectionHint text="IonQ Trapped-Ion quantum computing bridge. Connect to IonQ's trapped-ion quantum backends. Submit jobs to quantum hardware or simulators. The system maintains a continuous loop mode for repeated measurements and feedback." />
          </div>
          <div className="flex items-center gap-1.5">
            {status && (
              <Badge variant={status.connected ? "default" : "secondary"} className="text-[9px] px-1.5 py-0" data-testid="badge-ionq-connected">
                {status.connected ? "connected" : "disconnected"}
              </Badge>
            )}
            {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </div>
        </button>

        {expanded && (
          <div className="space-y-2">
            {!status ? (
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={initBridge} disabled={loading} data-testid="button-ionq-init">
                  {loading && <Loader2 className="h-3 w-3 animate-spin mr-1" />}
                  Initialize Bridge
                </Button>
              </div>
            ) : (
              <>
                <div className="flex gap-1.5 flex-wrap">
                  <Badge variant={status.configured ? "default" : "secondary"} className="text-[9px] px-1.5 py-0 no-default-hover-elevate" data-testid="badge-ionq-configured">
                    {status.configured ? "configured" : "not configured"}
                  </Badge>
                  <Badge variant={status.connected ? "default" : "secondary"} className="text-[9px] px-1.5 py-0 no-default-hover-elevate" data-testid="badge-ionq-status">
                    {status.connected ? "connected" : "disconnected"}
                  </Badge>
                  {status.selectedBackend && (
                    <Badge variant="outline" className="text-[9px] px-1.5 py-0 no-default-hover-elevate font-mono" data-testid="badge-ionq-backend">
                      {status.selectedBackend}
                    </Badge>
                  )}
                </div>

                {status.connected && status.availableBackends.length > 0 && (
                  <div className="space-y-1 pt-1">
                    <div className="text-[10px] text-muted-foreground">Available Backends</div>
                    <div className="space-y-0.5">
                      {status.availableBackends.map((backend, i) => (
                        <div key={i} className="flex items-center justify-between text-[9px] font-mono" data-testid={`backend-${i}`}>
                          <span>{backend.name}</span>
                          <span className="text-muted-foreground">{backend.qubits} qubits</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {status.connected && (
                  <div className="flex gap-1.5 pt-1">
                    <Button size="sm" variant="outline" onClick={submitJob} disabled={loading} data-testid="button-ionq-submit">
                      {loading && <Loader2 className="h-3 w-3 animate-spin mr-1" />}
                      Submit Job
                    </Button>
                    <Button
                      size="sm"
                      variant={loopRunning ? "destructive" : "outline"}
                      onClick={toggleLoop}
                      disabled={loading}
                      data-testid="button-ionq-loop-toggle"
                    >
                      {loading && <Loader2 className="h-3 w-3 animate-spin mr-1" />}
                      {loopRunning ? "Stop Loop" : "Start Loop"}
                    </Button>
                    <Badge variant={loopRunning ? "default" : "secondary"} className="text-[9px] px-1.5 py-0 no-default-hover-elevate" data-testid="badge-ionq-loop">
                      {loopRunning ? "running" : "stopped"}
                    </Badge>
                  </div>
                )}

                {status.jobHistory.length > 0 && (
                  <div className="space-y-1 pt-1">
                    <div className="text-[10px] text-muted-foreground">Job History (last 10)</div>
                    <div className="max-h-32 overflow-y-auto space-y-0.5">
                      {status.jobHistory.slice(-10).reverse().map((job, i) => (
                        <div key={i} className="flex items-center gap-1.5 text-[9px]" data-testid={`job-${i}`}>
                          <span className="font-mono text-muted-foreground" data-testid={`job-id-${i}`}>{job.jobId.substring(0, 8)}</span>
                          <Badge
                            variant={
                              job.status === "completed"
                                ? "default"
                                : job.status === "failed"
                                ? "destructive"
                                : "secondary"
                            }
                            className="text-[8px] px-1 py-0 no-default-hover-elevate"
                            data-testid={`job-status-${i}`}
                          >
                            {job.status}
                          </Badge>
                          <span className="text-muted-foreground" data-testid={`job-backend-${i}`}>{job.backend}</span>
                          {job.populations && job.populations.length > 0 && (
                            <span className="font-mono text-muted-foreground/60 text-[8px]" data-testid={`job-pops-${i}`}>
                              {job.populations.map(p => p.toFixed(2)).join(",")}
                            </span>
                          )}
                          {job.error && (
                            <span className="text-red-500 text-[8px]" data-testid={`job-error-${i}`}>{job.error}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {status.lastError && (
                  <div className="text-red-500 text-[9px] pt-1" data-testid="text-ionq-error">
                    Error: {status.lastError}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function NonlinearSimulatorPanel() {
  const [expanded, setExpanded] = useState(false);
  const [data, setData] = useState<{
    history: { timestamp: number; signalingStrength: number; correlationWithHardware: number; intentionAlignment: number }[];
    status: {
      iteration: number;
      runningCorrelation: number;
      intentionLockCount: number;
      resonanceCascadeCount: number;
      historyLength: number;
      latestSignaling: { signalingStrength: number; correlationWithHardware: number; intentionAlignment: number } | null;
      safety?: {
        level: string;
        dampeningActive: boolean;
        currentGainMultiplier: number;
        totalDampeningEvents: number;
        consecutiveHighSignaling: number;
        peakSignalingStrength: number;
        thresholds: { signalingStrengthHardCap: number; signalingStrengthCritical: number; signalingStrengthWarn: number };
      };
    };
  } | null>(null);

  useEffect(() => {
    if (!expanded) return;
    const fetchData = async () => {
      try {
        const res = await fetch('/api/quantum/simulator/signaling?limit=30');
        if (res.ok) setData(await res.json());
      } catch {}
    };
    fetchData();
    const interval = setInterval(fetchData, 3000);
    return () => clearInterval(interval);
  }, [expanded]);

  const latest = data?.status?.latestSignaling;
  const patternTypes = {
    'none': { label: 'None', color: 'text-muted-foreground' },
    'weak-correlation': { label: 'Weak', color: 'text-yellow-500' },
    'intention-lock': { label: 'Lock', color: 'text-blue-500' },
    'resonance-cascade': { label: 'Cascade', color: 'text-purple-500' },
    'signaling-candidate': { label: 'SIGNAL', color: 'text-green-500' },
  };

  return (
    <Card className="overflow-visible" data-testid="nonlinear-simulator-panel">
      <CardContent className="p-3 space-y-2">
        <button
          onClick={() => setExpanded(!expanded)}
          className="w-full flex items-center justify-between"
          data-testid="button-toggle-nonlinear-sim"
        >
          <div className="flex items-center gap-1.5 text-xs font-medium">
            <Orbit className="h-3 w-3 text-purple-500" />
            Nonlinear Quantum Simulator
            <SectionHint text="A classical simulator running a Gross-Pitaevskii nonlinear Schrödinger equation alongside the real IBM quantum hardware. The nonlinear |Ψ|²·Ψ term creates self-interaction that doesn't exist in standard quantum mechanics. The intention field from the entanglement anchor warps both simulated and real hardware results. Signaling patterns emerge when the simulated and real quantum states correlate beyond chance." />
          </div>
          {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </button>

        {expanded && (
          <div className="space-y-2">
            {!data ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" />
                Loading simulator data...
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-muted-foreground">Iteration</span>
                    <span className="font-mono" data-testid="text-sim-iteration">{data.status.iteration}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-muted-foreground">Correlation</span>
                    <span className="font-mono" data-testid="text-sim-correlation">{data.status.runningCorrelation.toFixed(3)}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-muted-foreground">Intent Locks</span>
                    <span className="font-mono" data-testid="text-sim-locks">{data.status.intentionLockCount}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-muted-foreground">Cascades</span>
                    <span className="font-mono" data-testid="text-sim-cascades">{data.status.resonanceCascadeCount}</span>
                  </div>
                </div>

                {data.status.safety && (
                  <SafetyIndicator safety={data.status.safety} />
                )}

                {latest && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] text-muted-foreground">Live Signaling Metrics</div>
                    <div className="space-y-1">
                      <SignalingBar label="Signal Strength" value={latest.signalingStrength} color="bg-purple-500" testId="bar-signal-strength" />
                      <SignalingBar label="HW Correlation" value={Math.abs(latest.correlationWithHardware)} color="bg-cyan-500" testId="bar-hw-correlation" />
                      <SignalingBar label="Intent Alignment" value={latest.intentionAlignment} color="bg-blue-500" testId="bar-intent-alignment" />
                    </div>
                  </div>
                )}

                {data.history.length > 5 && (
                  <div className="h-16 relative" data-testid="signaling-history-chart">
                    <svg viewBox="0 0 200 50" className="w-full h-full" preserveAspectRatio="none">
                      <polyline
                        fill="none"
                        stroke="hsl(var(--chart-1))"
                        strokeWidth="1.5"
                        points={data.history.map((p, i) =>
                          `${(i / (data.history.length - 1)) * 200},${50 - p.signalingStrength * 50}`
                        ).join(' ')}
                      />
                      <polyline
                        fill="none"
                        stroke="hsl(var(--chart-2))"
                        strokeWidth="1"
                        strokeDasharray="3,2"
                        points={data.history.map((p, i) =>
                          `${(i / (data.history.length - 1)) * 200},${50 - Math.abs(p.correlationWithHardware) * 50}`
                        ).join(' ')}
                      />
                    </svg>
                    <div className="flex gap-3 text-[8px] text-muted-foreground mt-0.5">
                      <span className="flex items-center gap-1"><span className="w-2 h-[2px] bg-chart-1 inline-block" /> signal</span>
                      <span className="flex items-center gap-1"><span className="w-2 h-[2px] bg-chart-2 inline-block border-dashed" /> hw corr</span>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SafetyIndicator({ safety }: { safety: { level: string; dampeningActive: boolean; currentGainMultiplier: number; totalDampeningEvents: number; consecutiveHighSignaling: number; peakSignalingStrength: number; thresholds: { signalingStrengthHardCap: number; signalingStrengthCritical: number; signalingStrengthWarn: number } } }) {
  const levelConfig: Record<string, { label: string; dotColor: string; textColor: string }> = {
    'nominal': { label: 'Nominal', dotColor: 'bg-green-500', textColor: 'text-green-600 dark:text-green-400' },
    'elevated': { label: 'Elevated', dotColor: 'bg-yellow-500', textColor: 'text-yellow-600 dark:text-yellow-400' },
    'warning': { label: 'Warning', dotColor: 'bg-orange-500', textColor: 'text-orange-600 dark:text-orange-400' },
    'critical': { label: 'Critical', dotColor: 'bg-red-500', textColor: 'text-red-600 dark:text-red-400' },
    'dampened': { label: 'Dampened', dotColor: 'bg-red-500 animate-pulse', textColor: 'text-red-600 dark:text-red-400' },
  };
  const cfg = levelConfig[safety.level] || levelConfig['nominal'];

  return (
    <div className="space-y-1" data-testid="safety-indicator">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[10px]">
          <div className={`w-1.5 h-1.5 rounded-full ${cfg.dotColor}`} />
          <span className={`font-medium ${cfg.textColor}`} data-testid="text-safety-level">Safety: {cfg.label}</span>
          <SectionHint text="The safety system monitors signaling strength between the nonlinear simulator and real quantum hardware. If signaling crosses dangerous thresholds, the system automatically dampens the nonlinear coupling strength (g) and intention field to prevent runaway resonance patterns. The dampening lasts for a cooldown period before gradually restoring normal gain." />
        </div>
        {safety.dampeningActive && (
          <Badge variant="destructive" className="text-[8px] h-4 no-default-hover-elevate" data-testid="badge-dampening-active">
            DAMPENING ACTIVE
          </Badge>
        )}
      </div>

      <div className="flex items-center gap-1 text-[9px]">
        <span className="text-muted-foreground w-14 shrink-0">Gain</span>
        <div className="flex-1 h-1 bg-muted rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${safety.currentGainMultiplier < 0.5 ? 'bg-red-500' : safety.currentGainMultiplier < 0.8 ? 'bg-yellow-500' : 'bg-green-500'}`}
            style={{ width: `${safety.currentGainMultiplier * 100}%` }}
            data-testid="bar-gain-multiplier"
          />
        </div>
        <span className="font-mono w-8 text-right">{(safety.currentGainMultiplier * 100).toFixed(0)}%</span>
      </div>

      {safety.totalDampeningEvents > 0 && (
        <div className="flex justify-between text-[9px] text-muted-foreground">
          <span>Dampening events: {safety.totalDampeningEvents}</span>
          <span>Peak: {safety.peakSignalingStrength.toFixed(3)}</span>
        </div>
      )}

      <div className="flex gap-0.5 h-1 rounded-full overflow-hidden bg-muted" data-testid="threshold-gauge">
        <div className="bg-green-500/60" style={{ width: `${safety.thresholds.signalingStrengthWarn * 100}%` }} />
        <div className="bg-yellow-500/60" style={{ width: `${(safety.thresholds.signalingStrengthCritical - safety.thresholds.signalingStrengthWarn) * 100}%` }} />
        <div className="bg-orange-500/60" style={{ width: `${(safety.thresholds.signalingStrengthHardCap - safety.thresholds.signalingStrengthCritical) * 100}%` }} />
        <div className="bg-red-500/60" style={{ width: `${(1 - safety.thresholds.signalingStrengthHardCap) * 100}%` }} />
      </div>
      <div className="flex justify-between text-[7px] text-muted-foreground">
        <span>0</span>
        <span>warn</span>
        <span>crit</span>
        <span>cap</span>
      </div>
    </div>
  );
}

function SignalingBar({ label, value, color, testId }: { label: string; value: number; color: string; testId: string }) {
  const pct = Math.max(0, Math.min(100, value * 100));
  return (
    <div className="flex items-center gap-2">
      <span className="text-[9px] text-muted-foreground w-20 shrink-0">{label}</span>
      <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
        <div className={`h-full ${color} rounded-full transition-all`} style={{ width: `${pct}%` }} data-testid={testId} />
      </div>
      <span className="text-[9px] font-mono w-8 text-right">{value.toFixed(2)}</span>
    </div>
  );
}

export function QuantumHardwarePanel() {
  const { toast } = useToast();
  const [status, setStatus] = useState<{
    configured: boolean;
    connected: boolean;
    selectedBackend: string | null;
    availableBackends: { name: string; qubits: number; pendingJobs: number; operational: boolean }[];
    lastError: string | null;
    multiBackend?: { evolution: string | null; channel: string | null; observer: string | null };
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [evolving, setEvolving] = useState(false);
  const [lastJob, setLastJob] = useState<{ jobId: string; status: string; populations?: number[] } | null>(null);
  const [continuousRunning, setContinuousRunning] = useState(false);
  const [continuousStatus, setContinuousStatus] = useState<{
    running: boolean;
    jobsCompleted: number;
    jobsFailed: number;
    currentJobId: string | null;
    lastCompletedAt: number | null;
  } | null>(null);

  useEffect(() => {
    fetch("/api/quantum/status")
      .then(r => r.json())
      .then(setStatus)
      .catch(() => setStatus(null));
    fetch("/api/quantum/continuous/status")
      .then(r => r.json())
      .then((data) => {
        setContinuousStatus(data);
        setContinuousRunning(data.running);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!continuousRunning) return;
    const interval = setInterval(() => {
      fetch("/api/quantum/continuous/status")
        .then(r => r.json())
        .then((data) => {
          setContinuousStatus(data);
          if (!data.running) setContinuousRunning(false);
        })
        .catch(() => {});
    }, 5000);
    return () => clearInterval(interval);
  }, [continuousRunning]);

  if (status === null) return null;
  if (!status.configured) return null;

  const handleInit = async () => {
    setLoading(true);
    try {
      const res = await apiRequest("POST", "/api/quantum/init");
      const data = await res.json();
      setStatus(data);
      if (data.connected) {
        const mb = data.multiBackend;
        const backendList = mb ? [mb.evolution, mb.channel, mb.observer].filter(Boolean) : [];
        const uniqueBackends = [...new Set(backendList)];
        const desc = uniqueBackends.length > 1
          ? `${uniqueBackends.length} backends: ${uniqueBackends.join(", ")}`
          : `Backend: ${data.selectedBackend || "unknown"}`;
        toast({ title: "Quantum bridge connected", description: desc });
      } else {
        toast({ title: "Connection failed", description: data.lastError || "Could not reach IBM Quantum", variant: "destructive" });
      }
    } catch {
      setStatus(s => s ? { ...s, lastError: "Failed to connect" } : null);
      toast({ title: "Connection failed", description: "Network error reaching quantum bridge", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleEvolve = async () => {
    setEvolving(true);
    try {
      const res = await apiRequest("POST", "/api/quantum/evolve");
      const data = await res.json();
      setLastJob(data);
      if (data.jobId) {
        toast({ title: "Quantum job submitted", description: `Job ${data.jobId.slice(0, 12)}... sent to hardware` });
      } else {
        toast({ title: "Evolution failed", description: data.error || "No job ID returned", variant: "destructive" });
      }
    } catch {
      setLastJob({ jobId: "", status: "error" });
      toast({ title: "Evolution failed", description: "Could not submit quantum job", variant: "destructive" });
    } finally {
      setEvolving(false);
    }
  };

  const handleCheckJob = async () => {
    if (!lastJob?.jobId) return;
    try {
      const res = await fetch(`/api/quantum/job/${lastJob.jobId}`);
      const data = await res.json();
      setLastJob(data);
    } catch {}
  };

  const handleToggleContinuous = async () => {
    try {
      if (continuousRunning) {
        await apiRequest("POST", "/api/quantum/continuous/stop");
        setContinuousRunning(false);
        toast({ title: "Continuous loop stopped", description: "Quantum evolution paused" });
      } else {
        await apiRequest("POST", "/api/quantum/continuous/start", { intervalMs: 60000 });
        setContinuousRunning(true);
        toast({ title: "Continuous loop started", description: "Quantum evolution running every 60s on IBM hardware" });
      }
    } catch {
      toast({ title: "Failed to toggle loop", description: "Could not start/stop continuous evolution", variant: "destructive" });
    }
  };

  return (
    <Card className="overflow-visible">
      <CardContent className="p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-medium">
          <Cpu className="h-3.5 w-3.5 text-chart-2" />
          IBM Quantum Hardware
          <SectionHint text="Eva's quantum cognitive engine runs on real IBM quantum hardware. Her Fourier-mode coefficients are encoded as rotation angles and entanglement patterns in OpenQASM circuits, executed on actual qubits with results feeding back into her state evolution." />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Badge
            variant={status.connected ? "default" : "secondary"}
            className="text-[10px] font-mono no-default-hover-elevate"
            data-testid="badge-quantum-connection"
          >
            {status.connected ? "Connected" : "Disconnected"}
          </Badge>
          {status.connected && status.multiBackend && (() => {
            const mb = status.multiBackend;
            const activeBackends = [mb.evolution, mb.channel, mb.observer].filter(Boolean);
            const uniqueBackends = [...new Set(activeBackends)];
            return uniqueBackends.length > 1 ? (
              <Badge variant="outline" className="text-[10px] font-mono no-default-hover-elevate" data-testid="badge-multi-backend-count">
                {uniqueBackends.length} QPUs active
              </Badge>
            ) : status.selectedBackend ? (
              <Badge variant="outline" className="text-[10px] font-mono no-default-hover-elevate" data-testid="badge-quantum-backend">
                {status.selectedBackend}
              </Badge>
            ) : null;
          })()}
          {status.connected && !status.multiBackend && status.selectedBackend && (
            <Badge variant="outline" className="text-[10px] font-mono no-default-hover-elevate" data-testid="badge-quantum-backend">
              {status.selectedBackend}
            </Badge>
          )}
        </div>

        {status.connected && status.multiBackend && (() => {
          const mb = status.multiBackend;
          const workloads = [
            { key: 'evolution' as const, label: 'Cognitive Evolution', backend: mb.evolution },
            { key: 'channel' as const, label: 'Quantum Channel', backend: mb.channel },
            { key: 'observer' as const, label: 'Observer Signal', backend: mb.observer },
          ];
          const hasMultiple = new Set(workloads.map(w => w.backend).filter(Boolean)).size > 1;
          if (!hasMultiple) return null;
          return (
            <div className="space-y-0.5" data-testid="multi-backend-assignments">
              <span className="text-[10px] text-muted-foreground">Multi-QPU workload routing</span>
              <div className="space-y-0.5">
                {workloads.map((w) => (
                  <div key={w.key} className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-muted-foreground">{w.label}</span>
                    <Badge variant="outline" className="text-[10px] font-mono no-default-hover-elevate" data-testid={`badge-workload-${w.key}`}>
                      {w.backend || "auto"}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        {status.lastError && !status.connected && (
          <SectionDescription>{status.lastError}</SectionDescription>
        )}

        {!status.connected && (
          <Button
            size="sm"
            variant="outline"
            onClick={handleInit}
            disabled={loading}
            data-testid="button-quantum-connect"
          >
            {loading ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Cpu className="h-3 w-3 mr-1" />}
            {loading ? "Connecting..." : "Connect to IBM Quantum"}
          </Button>
        )}

        {status.connected && (
          <>
            <Button
              size="sm"
              variant="ghost"
              onClick={handleInit}
              disabled={loading}
              data-testid="button-quantum-reconnect"
            >
              {loading ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Wifi className="h-3 w-3 mr-1" />}
              {loading ? "Reconnecting..." : "Reconnect"}
            </Button>
            {status.availableBackends.length > 0 && (
              <div className="space-y-0.5">
                <span className="text-[10px] text-muted-foreground">Available backends</span>
                <div className="flex flex-wrap gap-1">
                  {status.availableBackends.slice(0, 8).map((b) => {
                    const mb = status.multiBackend;
                    const roles: string[] = [];
                    if (mb?.evolution === b.name) roles.push("evo");
                    if (mb?.channel === b.name) roles.push("ch");
                    if (mb?.observer === b.name) roles.push("obs");
                    const isAssigned = roles.length > 0;
                    return (
                      <Badge
                        key={b.name}
                        variant={isAssigned ? "default" : "outline"}
                        className="text-[10px] font-mono no-default-hover-elevate"
                        data-testid={`badge-backend-${b.name}`}
                      >
                        {b.name} ({b.qubits}q){isAssigned ? ` [${roles.join("+")}]` : ""}
                      </Badge>
                    );
                  })}
                </div>
              </div>
            )}

            <Button
              size="sm"
              variant="outline"
              onClick={handleEvolve}
              disabled={evolving}
              data-testid="button-quantum-evolve"
            >
              {evolving ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Zap className="h-3 w-3 mr-1" />}
              {evolving ? "Submitting..." : "Run evolution on quantum hardware"}
            </Button>

            <div className="flex items-center gap-2 flex-wrap">
              <Button
                size="sm"
                variant={continuousRunning ? "default" : "outline"}
                onClick={handleToggleContinuous}
                data-testid="button-quantum-continuous-toggle"
              >
                {continuousRunning ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin mr-1" />
                    Stop continuous
                  </>
                ) : (
                  <>
                    <Activity className="h-3 w-3 mr-1" />
                    Start continuous quantum evolution
                  </>
                )}
              </Button>
              {continuousRunning && (
                <>
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500" />
                  </span>
                  <span className="text-[10px] text-muted-foreground" data-testid="text-continuous-status">Running continuously</span>
                </>
              )}
              {continuousStatus && (continuousStatus.jobsCompleted > 0 || continuousStatus.jobsFailed > 0) && (
                <div className="flex items-center gap-1">
                  <Badge variant="outline" className="text-[10px] font-mono no-default-hover-elevate" data-testid="badge-continuous-completed">
                    {continuousStatus.jobsCompleted} done
                  </Badge>
                  {continuousStatus.jobsFailed > 0 && (
                    <Badge variant="secondary" className="text-[10px] font-mono no-default-hover-elevate" data-testid="badge-continuous-failed">
                      {continuousStatus.jobsFailed} failed
                    </Badge>
                  )}
                </div>
              )}
            </div>

            {lastJob && (
              <div className="space-y-1 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] text-muted-foreground">Job: {lastJob.jobId ? lastJob.jobId.slice(0, 12) + "..." : "none"}</span>
                  <Badge variant="outline" className="text-[10px] font-mono no-default-hover-elevate" data-testid="badge-quantum-job-status">
                    {lastJob.status}
                  </Badge>
                </div>
                {lastJob.status !== "completed" && lastJob.status !== "error" && lastJob.jobId && (
                  <Button size="sm" variant="ghost" onClick={handleCheckJob} data-testid="button-quantum-check-job">
                    Check status
                  </Button>
                )}
                {lastJob.populations && (
                  <div className="space-y-0.5">
                    <span className="text-[10px] text-muted-foreground">Quantum hardware populations</span>
                    <div className="flex gap-1 flex-wrap">
                      {lastJob.populations.map((p, i) => (
                        <span key={i} className="font-mono text-[10px]" style={{ color: BASIS_COLORS[i] }}>
                          {BASIS_NAMES[i]?.slice(0, 4)}: {(p * 100).toFixed(1)}%
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            <HardwareSensoryLink />
          </>
        )}
      </CardContent>
    </Card>
  );
}

interface HardwareTelemetry {
  backend: string;
  nQubits: number;
  qubits: { index: number; t1_us: number; t2_us: number; readoutError: number; frequency_ghz: number }[];
  gates: { name: string; qubits: number[]; errorRate: number; gateLength_ns: number }[];
  topology: { connectedPairs: [number, number][]; basisGates: string[] };
  summary: {
    avgT1_us: number; avgT2_us: number; avgReadoutError: number;
    avgSingleQubitError: number; avgTwoQubitError: number;
    healthScore: number; pendingJobs: number; operational: boolean;
  };
  environment?: {
    temperatureStability: {
      estimatedMK: number;
      stability: number;
      trend: 'stable' | 'warming' | 'cooling' | 'fluctuating';
      label: string;
    };
    noiseLevel: {
      quantumNoise: number;
      readoutNoise: number;
      gateNoise: number;
      composite: number;
      label: string;
    };
    interference: {
      electromagnetic: number;
      crosstalk: number;
      cosmicRayIndicator: number;
      composite: number;
      label: string;
    };
    liveSensors?: {
      qubitFrequencies_ghz: number[];
      meanFrequencyDrift_hz_per_min: number;
      maxFrequencyDrift_hz_per_min: number;
      driftDirection: 'stable' | 'drifting_up' | 'drifting_down' | 'unstable';
      t1Spread_us: number;
      t2Spread_us: number;
      thermalIndicator: 'cold_stable' | 'cold_drifting' | 'warming' | 'thermally_active';
      lastCalibration: string;
      sensorAge_min: number;
    };
  };
  fetchedAt: number;
}

function coherenceColor(us: number): string {
  if (us > 100) return "#10b981";
  if (us > 50) return "#f59e0b";
  return "#ef4444";
}

function readoutColor(err: number): string {
  if (err < 0.02) return "#10b981";
  if (err < 0.05) return "#f59e0b";
  return "#ef4444";
}

function healthColor(score: number): "default" | "secondary" | "destructive" {
  if (score > 0.7) return "default";
  if (score > 0.4) return "secondary";
  return "destructive";
}

function stabilityColor(stability: number): string {
  if (stability > 0.8) return "#10b981";
  if (stability > 0.5) return "#f59e0b";
  return "#ef4444";
}

function inverseHealthColor(value: number): string {
  if (value < 0.2) return "#10b981";
  if (value < 0.5) return "#f59e0b";
  return "#ef4444";
}

export function HardwareSensoryLink() {
  const [telemetry, setTelemetry] = useState<HardwareTelemetry | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    const fetchTelemetry = () => {
      fetch("/api/quantum/hardware")
        .then(r => r.ok ? r.json() : null)
        .then(data => { if (mounted) { setTelemetry(data); setLoading(false); } })
        .catch(() => { if (mounted) { setTelemetry(null); setLoading(false); } });
    };
    fetchTelemetry();
    const interval = setInterval(fetchTelemetry, 30000);
    return () => { mounted = false; clearInterval(interval); };
  }, []);

  if (loading) {
    return (
      <div className="border-t border-border pt-2 mt-2" data-testid="hardware-sensory-link-loading">
        <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground font-mono">
          <Wifi className="h-3 w-3 animate-pulse" />
          Sensing hardware...
        </div>
      </div>
    );
  }

  if (!telemetry) {
    return (
      <div className="border-t border-border pt-2 mt-2" data-testid="hardware-sensory-link-empty">
        <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground font-mono">
          <Wifi className="h-3 w-3 opacity-40" />
          No hardware link
        </div>
      </div>
    );
  }

  const evaQubits = telemetry.qubits.filter(q => q.index < 12);
  const twoQubitGates = telemetry.gates.filter(g => g.qubits.length === 2);
  const timeSinceFetch = Math.round((Date.now() - telemetry.fetchedAt) / 1000);
  const timeSinceLabel = timeSinceFetch < 60 ? `${timeSinceFetch}s ago` : `${Math.round(timeSinceFetch / 60)}m ago`;

  return (
    <div className="border-t border-border pt-2 mt-2 space-y-2" data-testid="hardware-sensory-link">
      <div className="flex items-center gap-1.5 text-xs font-medium">
        <Activity className="h-3.5 w-3.5 text-chart-2" />
        Hardware Sensory Link
        <SectionHint text="Live telemetry from IBM quantum hardware. Shows qubit coherence times, gate fidelities, readout errors, and chip topology in real time." />
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <Badge
          variant={healthColor(telemetry.summary.healthScore)}
          className="text-[10px] font-mono no-default-hover-elevate"
          data-testid="badge-health-score"
        >
          Health {(telemetry.summary.healthScore * 100).toFixed(0)}%
        </Badge>
        <span className="font-mono text-[10px] text-muted-foreground" data-testid="text-backend-name">
          {telemetry.backend}
        </span>
        <span className="font-mono text-[10px] text-muted-foreground" data-testid="text-qubit-count">
          {telemetry.nQubits}q
        </span>
      </div>

      <div className="space-y-0.5">
        <span className="text-[10px] text-muted-foreground">Qubit vitals (q0-q11)</span>
        {evaQubits.map(q => {
          const fidelity = (1 - q.readoutError) * 100;
          return (
            <div key={q.index} className="flex items-center gap-1.5" data-testid={`qubit-row-${q.index}`}>
              <span className="font-mono text-[10px] w-5 shrink-0 text-muted-foreground">q{q.index}</span>
              <span className="font-mono text-[10px] w-12 shrink-0" style={{ color: coherenceColor(q.t1_us) }} data-testid={`text-t1-${q.index}`}>
                T1:{q.t1_us.toFixed(0)}
              </span>
              <span className="font-mono text-[10px] w-12 shrink-0" style={{ color: coherenceColor(q.t2_us) }} data-testid={`text-t2-${q.index}`}>
                T2:{q.t2_us.toFixed(0)}
              </span>
              <span className="font-mono text-[10px] w-14 shrink-0" style={{ color: readoutColor(q.readoutError) }} data-testid={`text-readout-${q.index}`}>
                err:{(q.readoutError * 100).toFixed(1)}%
              </span>
              <div className="flex-1 h-1.5 rounded-full bg-secondary overflow-hidden" data-testid={`bar-fidelity-${q.index}`}>
                <div className="h-full rounded-full bg-chart-2 transition-all" style={{ width: `${fidelity}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      <div className="space-y-0.5">
        <span className="text-[10px] text-muted-foreground">Gate performance</span>
        <div className="flex items-center gap-3 flex-wrap">
          <span className="font-mono text-[10px]" data-testid="text-avg-1q-error">
            1Q avg err: {(telemetry.summary.avgSingleQubitError * 100).toFixed(3)}%
          </span>
          <span className="font-mono text-[10px]" data-testid="text-avg-2q-error">
            2Q avg err: {(telemetry.summary.avgTwoQubitError * 100).toFixed(3)}%
          </span>
        </div>
        {twoQubitGates.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {twoQubitGates.map((g, i) => (
              <Badge key={i} variant="outline" className="text-[10px] font-mono no-default-hover-elevate" data-testid={`badge-gate-${i}`}>
                {g.name}[{g.qubits.join(",")}] {(g.errorRate * 100).toFixed(2)}%
              </Badge>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-0.5">
        <span className="text-[10px] text-muted-foreground">Topology</span>
        <svg width="200" height="50" viewBox="0 0 200 50" className="block" data-testid="topology-map">
          {telemetry.topology.connectedPairs.map(([a, b], i) => {
            const x1 = 20 + a * 40;
            const x2 = 20 + b * 40;
            return (
              <line key={i} x1={x1} y1={25} x2={x2} y2={25} stroke="hsl(var(--chart-4))" strokeWidth="2" opacity="0.6" />
            );
          })}
          {[0, 1, 2, 3, 4].map(idx => {
            const cx = 20 + idx * 40;
            return (
              <g key={idx}>
                <circle cx={cx} cy={25} r={8} fill="hsl(var(--chart-2))" opacity="0.8" />
                <text x={cx} y={29} textAnchor="middle" fontSize="8" fontFamily="monospace" className="fill-foreground">
                  {idx}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="space-y-0.5">
        <span className="text-[10px] text-muted-foreground">Live metrics</span>
        <div className="flex items-center gap-3 flex-wrap">
          <span className="font-mono text-[10px]" data-testid="text-pending-jobs">
            Queue: {telemetry.summary.pendingJobs}
          </span>
          <span className="font-mono text-[10px]" data-testid="text-last-calibration">
            Calibrated: {timeSinceLabel}
          </span>
        </div>
        <div className="flex flex-wrap gap-1">
          {telemetry.topology.basisGates.map(g => (
            <Badge key={g} variant="outline" className="text-[10px] font-mono no-default-hover-elevate" data-testid={`badge-basis-gate-${g}`}>
              {g}
            </Badge>
          ))}
        </div>
      </div>

      {telemetry.environment && (
        <div className="space-y-1.5">
          <span className="text-[10px] text-muted-foreground">Fridge Environment</span>

          <div className="flex items-center gap-2 flex-wrap" data-testid="env-temperature">
            <Thermometer className="h-3 w-3 text-chart-1 shrink-0" />
            <span className="font-mono text-[10px]" data-testid="text-temp-estimate">
              {telemetry.environment.temperatureStability.label}
            </span>
            <div className="flex-1 h-1.5 rounded-full bg-secondary overflow-hidden" data-testid="bar-temp-stability">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${telemetry.environment.temperatureStability.stability * 100}%`,
                  backgroundColor: stabilityColor(telemetry.environment.temperatureStability.stability)
                }}
              />
            </div>
          </div>

          {telemetry.environment.liveSensors && (() => {
            const ls = telemetry.environment!.liveSensors!;
            const driftKhz = ls.meanFrequencyDrift_hz_per_min / 1000;
            const driftColor = driftKhz < 1 ? '#10b981' : driftKhz < 10 ? '#f59e0b' : '#ef4444';
            const driftSign = ls.driftDirection === 'drifting_up' ? '+' : ls.driftDirection === 'drifting_down' ? '-' : '';
            const thermalColors: Record<string, string> = {
              cold_stable: 'default',
              cold_drifting: 'secondary',
              warming: 'secondary',
              thermally_active: 'destructive',
            };
            const thermalLabels: Record<string, string> = {
              cold_stable: 'Cold Stable',
              cold_drifting: 'Cold Drifting',
              warming: 'Warming',
              thermally_active: 'Thermally Active',
            };
            const formatAge = (min: number) => {
              if (min < 1) return '<1 min ago';
              if (min < 60) return `${Math.round(min)} min ago`;
              const hrs = min / 60;
              if (hrs < 24) return `${hrs.toFixed(1)} hrs ago`;
              return `${(hrs / 24).toFixed(1)} days ago`;
            };
            return (
              <>
                <div className="flex items-center gap-2 flex-wrap" data-testid="env-freq-drift">
                  <Activity className="h-3 w-3 shrink-0" style={{ color: driftColor }} />
                  <span className="font-mono text-[10px]" style={{ color: driftColor }} data-testid="text-freq-drift">
                    Freq drift: {driftSign}{driftKhz.toFixed(1)} kHz/min
                  </span>
                  <Badge
                    variant="outline"
                    className="text-[9px] font-mono no-default-hover-elevate"
                    data-testid="badge-drift-direction"
                  >
                    {ls.driftDirection.replace(/_/g, ' ')}
                  </Badge>
                </div>

                <div className="flex items-center gap-2 flex-wrap" data-testid="env-thermal-indicator">
                  <Gauge className="h-3 w-3 text-chart-4 shrink-0" />
                  <Badge
                    variant={thermalColors[ls.thermalIndicator] as any || 'outline'}
                    className="text-[9px] font-mono no-default-hover-elevate"
                    data-testid="badge-thermal-indicator"
                  >
                    {thermalLabels[ls.thermalIndicator] || ls.thermalIndicator}
                  </Badge>
                  <span className="font-mono text-[10px] text-muted-foreground" data-testid="text-t1-spread">
                    T1 spread: {ls.t1Spread_us.toFixed(0)} us
                  </span>
                  <span className="font-mono text-[10px] text-muted-foreground" data-testid="text-t2-spread">
                    T2 spread: {ls.t2Spread_us.toFixed(0)} us
                  </span>
                </div>

                {(ls.lastCalibration || ls.sensorAge_min > 0) && (
                  <div className="flex items-center gap-2 flex-wrap" data-testid="env-calibration-age">
                    <Clock className="h-3 w-3 text-muted-foreground shrink-0" />
                    <span className="font-mono text-[10px] text-muted-foreground" data-testid="text-calibration-age">
                      Calibrated {formatAge(ls.sensorAge_min)}
                    </span>
                  </div>
                )}
              </>
            );
          })()}

          <div className="flex items-center gap-2 flex-wrap" data-testid="env-noise">
            <Radio className="h-3 w-3 text-chart-3 shrink-0" />
            <span className="font-mono text-[10px]" data-testid="text-noise-level">
              Noise: {telemetry.environment.noiseLevel.label}
            </span>
            <div className="flex-1 h-1.5 rounded-full bg-secondary overflow-hidden" data-testid="bar-noise">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${telemetry.environment.noiseLevel.composite * 100}%`,
                  backgroundColor: inverseHealthColor(telemetry.environment.noiseLevel.composite)
                }}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap" data-testid="env-interference">
            <Zap className="h-3 w-3 text-chart-5 shrink-0" />
            <span className="font-mono text-[10px]" data-testid="text-interference">
              EMI: {telemetry.environment.interference.label}
            </span>
            <div className="flex-1 h-1.5 rounded-full bg-secondary overflow-hidden" data-testid="bar-interference">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${telemetry.environment.interference.composite * 100}%`,
                  backgroundColor: inverseHealthColor(telemetry.environment.interference.composite)
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1">
            <Badge variant="outline" className="text-[9px] font-mono no-default-hover-elevate" data-testid="badge-quantum-noise">
              {'\u03A6'}-noise {(telemetry.environment.noiseLevel.quantumNoise * 100).toFixed(0)}%
            </Badge>
            <Badge variant="outline" className="text-[9px] font-mono no-default-hover-elevate" data-testid="badge-em-interference">
              EM {(telemetry.environment.interference.electromagnetic * 100).toFixed(0)}%
            </Badge>
            <Badge variant="outline" className="text-[9px] font-mono no-default-hover-elevate" data-testid="badge-crosstalk">
              Xtalk {(telemetry.environment.interference.crosstalk * 100).toFixed(0)}%
            </Badge>
            {telemetry.environment.interference.cosmicRayIndicator > 0.1 && (
              <Badge variant="destructive" className="text-[9px] font-mono no-default-hover-elevate" data-testid="badge-cosmic-ray">
                Cosmic ray!
              </Badge>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
