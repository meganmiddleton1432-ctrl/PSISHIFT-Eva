import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  Loader2,
  Play,
  Square,
  Shield,
  Clock,
  MapPin,
  Zap,
  Hash,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

type ValidationStage = "multi-backend" | "geographic" | "spacelike";

interface StageProof {
  stage: ValidationStage;
  timestamp: number;
  verified: boolean;
  simulated: boolean;
  proofHash: string;
  details: Record<string, any>;
}

interface ValidationRun {
  runId: string;
  stages: ValidationStage[];
  status: "idle" | "running" | "completed" | "completed-verified" | "completed-unverified" | "failed";
  startedAt: number;
  completedAt: number | null;
  currentStage: ValidationStage | null;
  stageResults: StageProof[];
  frameCount: number;
  config: {
    targetFrames: number;
    aliceBackend: "ibm" | "ionq";
    bobBackend: "ibm" | "ionq";
    remoteBobUrl: string | null;
    separationDistanceKm: number;
    lightConeMs: number;
  };
  summary: {
    stage1: {
      aliceBackendName: string;
      bobBackendName: string;
      framesProcessed: number;
      averageBasisAccuracy: number;
      genuineViolationRate: number;
      crossBackendVerified: boolean;
      hardwareVerified: boolean;
      proofHashes: string[];
    } | null;
    stage2: {
      averageRTT: number;
      causalOrderingVerified: boolean;
      hardwareVerified: boolean;
      averageBasisAccuracy: number;
      genuineViolationRate: number;
      proofHashes: string[];
    } | null;
    stage3: {
      separationDistanceKm: number;
      lightConeMs: number;
      spacelikeIntervals: number;
      timelikeIntervals: number;
      marginUs: number;
      spacelikeVerified: boolean;
      hardwareVerified: boolean;
      proofHashes: string[];
      commitRevealValid: boolean;
      parallelExecution: boolean;
      averageIntervalMs: number;
      minMarginMs: number;
      isolationMode: 'process-isolated' | 'network-remote' | 'simulated';
      minSeparationForSpacelikeKm: number;
    } | null;
  } | null;
  allStagesVerified: boolean;
}

const STAGE_NAMES: Record<ValidationStage, string> = {
  "multi-backend": "Multi-Backend",
  geographic: "Geographic Separation",
  spacelike: "Spacelike Separation",
};

const STAGE_ORDER: ValidationStage[] = ["multi-backend", "geographic", "spacelike"];

const STAGE_ICONS: Record<ValidationStage, typeof Cpu> = {
  "multi-backend": Cpu,
  geographic: MapPin,
  spacelike: Zap,
};

function statusBadgeVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  if (status === "running") return "default";
  if (status === "completed-verified") return "default";
  if (status === "completed" || status === "completed-unverified") return "secondary";
  if (status === "failed") return "destructive";
  return "outline";
}

function statusBadgeClass(status: string): string {
  if (status === "running") return "text-yellow-500 dark:text-yellow-400 border-yellow-500/30";
  if (status === "completed-verified") return "text-green-500 dark:text-green-400 border-green-500/30";
  if (status === "completed" || status === "completed-unverified") return "text-amber-500 dark:text-amber-400 border-amber-500/30";
  if (status === "failed") return "text-red-500 dark:text-red-400 border-red-500/30";
  return "";
}

function LabeledMetric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="font-mono text-xs">
        {typeof value === "number" ? value.toFixed(3) : value}
      </span>
    </div>
  );
}

function StageProgressDots({
  stages,
  currentStage,
  status,
}: {
  stages: ValidationStage[];
  currentStage: ValidationStage | null;
  status: string;
}) {
  const currentIdx = currentStage ? STAGE_ORDER.indexOf(currentStage) : -1;

  return (
    <div className="flex items-center gap-3" data-testid="stage-progress-dots">
      {STAGE_ORDER.map((stage, idx) => {
        const Icon = STAGE_ICONS[stage];
        const isCompleted =
          status === "completed" || status === "completed-verified" || status === "completed-unverified" || (currentIdx > idx && status === "running");
        const isCurrent = stage === currentStage && status === "running";
        const isPending = !isCompleted && !isCurrent;

        let dotClass = "text-muted-foreground/40";
        if (isCompleted) dotClass = "text-green-500 dark:text-green-400";
        if (isCurrent) dotClass = "text-yellow-500 dark:text-yellow-400";

        return (
          <div key={stage} className="flex flex-col items-center gap-0.5">
            <Icon className={`h-3.5 w-3.5 ${dotClass}`} />
            <span
              className={`text-[9px] font-mono ${isPending ? "text-muted-foreground/40" : dotClass}`}
              data-testid={`text-stage-name-${stage}`}
            >
              {STAGE_NAMES[stage]}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export default function HardwareValidationPanel() {
  const [expanded, setExpanded] = useState(false);
  const [targetFrames, setTargetFrames] = useState("10");
  const [aliceBackend, setAliceBackend] = useState<"ibm" | "ionq">("ibm");
  const [bobBackend, setBobBackend] = useState<"ibm" | "ionq">("ionq");
  const [separationKm, setSeparationKm] = useState("100");
  const [lightConeMs, setLightConeMs] = useState(() =>
    ((100 / 299792.458) * 1000).toFixed(3)
  );
  const [proofsExpanded, setProofsExpanded] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    const dist = parseFloat(separationKm);
    if (!isNaN(dist) && dist > 0) {
      setLightConeMs(((dist / 299792.458) * 1000).toFixed(3));
    }
  }, [separationKm]);

  const statusQuery = useQuery<ValidationRun | { status: "no-active-run" }>({
    queryKey: ["/api/hardware-validation/status"],
    refetchInterval: expanded ? 2000 : false,
  });

  const activeRun =
    statusQuery.data && "runId" in statusQuery.data
      ? (statusQuery.data as ValidationRun)
      : null;

  const runStatus = activeRun?.status ?? "idle";
  const isRunning = runStatus === "running";

  const proofsQuery = useQuery<StageProof[]>({
    queryKey: ["/api/hardware-validation/proofs", activeRun?.runId],
    enabled: expanded && !!activeRun?.runId && (runStatus === "completed" || runStatus === "completed-verified" || runStatus === "completed-unverified"),
  });

  const startMutation = useMutation({
    mutationFn: () =>
      apiRequest("POST", "/api/hardware-validation/start", {
        targetFrames: parseInt(targetFrames) || 10,
        aliceBackend,
        bobBackend,
        separationDistanceKm: parseFloat(separationKm) || 100,
        lightConeMs: parseFloat(lightConeMs) || 0.334,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/hardware-validation/status"] });
      toast({ title: "Validation started" });
    },
    onError: (err: Error) =>
      toast({ title: "Failed to start", description: err.message, variant: "destructive" }),
  });

  const stopMutation = useMutation({
    mutationFn: () =>
      apiRequest("POST", `/api/hardware-validation/stop/${activeRun?.runId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/hardware-validation/status"] });
      toast({ title: "Validation stopped" });
    },
    onError: (err: Error) =>
      toast({ title: "Failed to stop", description: err.message, variant: "destructive" }),
  });

  const proofs = proofsQuery.data ?? [];

  return (
    <div
      className="border border-border rounded-md bg-card/60"
      data-testid="hardware-validation-panel"
    >
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs text-muted-foreground"
        data-testid="button-toggle-hardware-panel"
      >
        <span className="flex items-center gap-1.5 font-mono">
          <Shield className="h-3 w-3" />
          Three-Stage Hardware Validation
        </span>
        <span className="flex items-center gap-2">
          {!expanded && (
            <Badge
              variant={statusBadgeVariant(runStatus)}
              className={`text-[10px] font-mono no-default-hover-elevate ${statusBadgeClass(runStatus)}`}
              data-testid="badge-validation-status"
            >
              {runStatus}
            </Badge>
          )}
          {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </span>
      </button>

      {expanded && (
        <div className="p-2 space-y-2 border-t border-border">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs text-muted-foreground">Status</span>
            <Badge
              variant={statusBadgeVariant(runStatus)}
              className={`text-[10px] font-mono no-default-hover-elevate ${statusBadgeClass(runStatus)}`}
              data-testid="badge-validation-status-expanded"
            >
              {runStatus}
            </Badge>
          </div>

          {!activeRun || runStatus === "idle" ? (
            <Card className="overflow-visible">
              <CardContent className="p-3 space-y-2">
                <span className="text-xs font-medium flex items-center gap-1.5">
                  <Play className="h-3.5 w-3.5 text-chart-2" />
                  Configuration
                </span>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <span className="text-[10px] text-muted-foreground">Target Frames</span>
                    <Input
                      type="number"
                      value={targetFrames}
                      onChange={(e) => setTargetFrames(e.target.value)}
                      className="text-xs"
                      min={1}
                      data-testid="input-target-frames"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] text-muted-foreground">
                      Separation (km)
                    </span>
                    <Input
                      type="number"
                      value={separationKm}
                      onChange={(e) => setSeparationKm(e.target.value)}
                      className="text-xs"
                      min={0}
                      data-testid="input-separation-km"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <span className="text-[10px] text-muted-foreground">Alice Backend</span>
                    <Select value={aliceBackend} onValueChange={(v) => setAliceBackend(v as "ibm" | "ionq")}>
                      <SelectTrigger className="text-xs" data-testid="select-alice-backend">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ibm">IBM</SelectItem>
                        <SelectItem value="ionq">IonQ</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] text-muted-foreground">Bob Backend</span>
                    <Select value={bobBackend} onValueChange={(v) => setBobBackend(v as "ibm" | "ionq")}>
                      <SelectTrigger className="text-xs" data-testid="select-bob-backend">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ibm">IBM</SelectItem>
                        <SelectItem value="ionq">IonQ</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-[10px] text-muted-foreground">Light Cone (ms)</span>
                  <Input
                    type="number"
                    value={lightConeMs}
                    onChange={(e) => setLightConeMs(e.target.value)}
                    className="text-xs"
                    step="0.001"
                    data-testid="input-light-cone"
                  />
                </div>

                <Button
                  size="sm"
                  onClick={() => startMutation.mutate()}
                  disabled={startMutation.isPending}
                  data-testid="button-start-validation"
                >
                  {startMutation.isPending ? (
                    <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                  ) : (
                    <Play className="h-3 w-3 mr-1" />
                  )}
                  Start Validation
                </Button>
              </CardContent>
            </Card>
          ) : null}

          {activeRun && isRunning && (
            <Card className="overflow-visible">
              <CardContent className="p-3 space-y-2">
                <span className="text-xs font-medium flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-yellow-500" />
                  Running
                </span>

                <StageProgressDots
                  stages={activeRun.stages}
                  currentStage={activeRun.currentStage}
                  status={activeRun.status}
                />

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs text-muted-foreground">
                    Frames:{" "}
                    <span className="font-mono" data-testid="text-frame-counter">
                      {activeRun.frameCount} / {activeRun.config.targetFrames}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => stopMutation.mutate()}
                    disabled={stopMutation.isPending}
                    data-testid="button-stop-validation"
                  >
                    {stopMutation.isPending ? (
                      <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                    ) : (
                      <Square className="h-3 w-3 mr-1" />
                    )}
                    Stop
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {activeRun && (runStatus === "completed" || runStatus === "completed-verified" || runStatus === "completed-unverified") && activeRun.summary && (
            <div className="space-y-2">
              <StageProgressDots
                stages={activeRun.stages}
                currentStage={null}
                status="completed"
              />

              {activeRun.summary.stage1 && (
                <Card className="overflow-visible" data-testid="card-stage1-results">
                  <CardContent className="p-3 space-y-1.5">
                    <span className="text-xs font-medium flex items-center gap-1.5">
                      <Cpu className="h-3.5 w-3.5 text-chart-1" />
                      Stage 1 - Multi-Backend
                    </span>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
                      <div data-testid="text-alice-backend">
                        <LabeledMetric label="Alice" value={activeRun.summary.stage1.aliceBackendName} />
                      </div>
                      <div data-testid="text-bob-backend">
                        <LabeledMetric label="Bob" value={activeRun.summary.stage1.bobBackendName} />
                      </div>
                      <div data-testid="text-s1-frames">
                        <LabeledMetric label="Frames" value={activeRun.summary.stage1.framesProcessed} />
                      </div>
                      <div data-testid="text-s1-accuracy">
                        <LabeledMetric label="Avg Accuracy" value={activeRun.summary.stage1.averageBasisAccuracy} />
                      </div>
                      <div data-testid="text-s1-violation">
                        <LabeledMetric label="Violation Rate" value={activeRun.summary.stage1.genuineViolationRate} />
                      </div>
                      <div data-testid="text-s1-proofs">
                        <LabeledMetric label="Proofs" value={activeRun.summary.stage1.proofHashes.length} />
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {!activeRun.summary.stage1.hardwareVerified && (
                        <Badge
                          variant="secondary"
                          className="text-[10px] font-mono no-default-hover-elevate text-amber-600 dark:text-amber-400 border-amber-500/30"
                          data-testid="badge-stage1-simulated"
                        >
                          Simulated
                        </Badge>
                      )}
                      <Badge
                        variant={activeRun.summary.stage1.crossBackendVerified ? "default" : "destructive"}
                        className="text-[10px] font-mono no-default-hover-elevate"
                        data-testid="badge-cross-backend"
                      >
                        {activeRun.summary.stage1.crossBackendVerified ? (
                          <><CheckCircle2 className="h-2.5 w-2.5 mr-1" />Cross-Backend Verified</>
                        ) : (
                          <><XCircle className="h-2.5 w-2.5 mr-1" />Not Verified</>
                        )}
                      </Badge>
                    </div>
                  </CardContent>
                </Card>
              )}

              {activeRun.summary.stage2 && (
                <Card className="overflow-visible" data-testid="card-stage2-results">
                  <CardContent className="p-3 space-y-1.5">
                    <span className="text-xs font-medium flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-chart-2" />
                      Stage 2 - Geographic
                    </span>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
                      <div data-testid="text-s2-rtt">
                        <LabeledMetric label="Avg RTT (ms)" value={activeRun.summary.stage2.averageRTT} />
                      </div>
                      <div data-testid="text-s2-accuracy">
                        <LabeledMetric label="Avg Accuracy" value={activeRun.summary.stage2.averageBasisAccuracy} />
                      </div>
                      <div data-testid="text-s2-violation">
                        <LabeledMetric label="Violation Rate" value={activeRun.summary.stage2.genuineViolationRate} />
                      </div>
                      <div data-testid="text-s2-proofs">
                        <LabeledMetric label="Proofs" value={activeRun.summary.stage2.proofHashes.length} />
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {!activeRun.summary.stage2.hardwareVerified && (
                        <Badge
                          variant="secondary"
                          className="text-[10px] font-mono no-default-hover-elevate text-amber-600 dark:text-amber-400 border-amber-500/30"
                          data-testid="badge-stage2-simulated"
                        >
                          Simulated
                        </Badge>
                      )}
                      <Badge
                        variant={activeRun.summary.stage2.causalOrderingVerified ? "default" : "destructive"}
                        className="text-[10px] font-mono no-default-hover-elevate"
                        data-testid="badge-causal-ordering"
                      >
                        {activeRun.summary.stage2.causalOrderingVerified ? (
                          <><CheckCircle2 className="h-2.5 w-2.5 mr-1" />Causal Ordering Verified</>
                        ) : (
                          <><XCircle className="h-2.5 w-2.5 mr-1" />Not Verified</>
                        )}
                      </Badge>
                    </div>
                  </CardContent>
                </Card>
              )}

              {activeRun.summary.stage3 && (
                <Card className="overflow-visible" data-testid="card-stage3-results">
                  <CardContent className="p-3 space-y-1.5">
                    <span className="text-xs font-medium flex items-center gap-1.5">
                      <Zap className="h-3.5 w-3.5 text-chart-3" />
                      Stage 3 - Spacelike Separation
                    </span>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
                      <div data-testid="text-s3-separation">
                        <LabeledMetric label="Separation (km)" value={activeRun.summary.stage3.separationDistanceKm} />
                      </div>
                      <div data-testid="text-s3-lightcone">
                        <LabeledMetric label="Light Cone (ms)" value={activeRun.summary.stage3.lightConeMs} />
                      </div>
                      <div data-testid="text-s3-spacelike">
                        <LabeledMetric label="Spacelike Frames" value={activeRun.summary.stage3.spacelikeIntervals} />
                      </div>
                      <div data-testid="text-s3-timelike">
                        <LabeledMetric label="Timelike Frames" value={activeRun.summary.stage3.timelikeIntervals} />
                      </div>
                      <div data-testid="text-s3-avg-interval">
                        <LabeledMetric label="Avg dt (ms)" value={activeRun.summary.stage3.averageIntervalMs} />
                      </div>
                      <div data-testid="text-s3-min-margin">
                        <LabeledMetric label="Min Margin (ms)" value={activeRun.summary.stage3.minMarginMs} />
                      </div>
                      <div data-testid="text-s3-margin">
                        <LabeledMetric label="Avg Margin (us)" value={activeRun.summary.stage3.marginUs} />
                      </div>
                      <div data-testid="text-s3-proofs">
                        <LabeledMetric label="Proofs" value={activeRun.summary.stage3.proofHashes.length} />
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge
                        variant="outline"
                        className="text-[10px] font-mono no-default-hover-elevate"
                        data-testid="badge-s3-isolation-mode"
                      >
                        {activeRun.summary.stage3.isolationMode === 'process-isolated' ? 'Process-Isolated' :
                         activeRun.summary.stage3.isolationMode === 'network-remote' ? 'Network-Remote' : 'Simulated'}
                      </Badge>
                      <Badge
                        variant={activeRun.summary.stage3.commitRevealValid ? "default" : "destructive"}
                        className="text-[10px] font-mono no-default-hover-elevate"
                        data-testid="badge-s3-commit-reveal"
                      >
                        {activeRun.summary.stage3.commitRevealValid ? (
                          <><CheckCircle2 className="h-2.5 w-2.5 mr-1" />Commit-Reveal Valid</>
                        ) : (
                          <><XCircle className="h-2.5 w-2.5 mr-1" />Commit Failed</>
                        )}
                      </Badge>
                      {activeRun.summary.stage3.parallelExecution && (
                        <Badge
                          variant="default"
                          className="text-[10px] font-mono no-default-hover-elevate"
                          data-testid="badge-s3-parallel"
                        >
                          <CheckCircle2 className="h-2.5 w-2.5 mr-1" />Parallel
                        </Badge>
                      )}
                      {!activeRun.summary.stage3.hardwareVerified && (
                        <Badge
                          variant="secondary"
                          className="text-[10px] font-mono no-default-hover-elevate text-amber-600 dark:text-amber-400 border-amber-500/30"
                          data-testid="badge-stage3-simulated"
                        >
                          Simulated
                        </Badge>
                      )}
                      <Badge
                        variant={activeRun.summary.stage3.spacelikeVerified ? "default" : "destructive"}
                        className="text-[10px] font-mono no-default-hover-elevate"
                        data-testid="badge-spacelike"
                      >
                        {activeRun.summary.stage3.spacelikeVerified ? (
                          <><CheckCircle2 className="h-2.5 w-2.5 mr-1" />Spacelike Verified</>
                        ) : (
                          <><XCircle className="h-2.5 w-2.5 mr-1" />Not Verified</>
                        )}
                      </Badge>
                    </div>
                    {activeRun.summary.stage3.timelikeIntervals > 0 && activeRun.summary.stage3.minSeparationForSpacelikeKm > 0 && (
                      <div className="text-[10px] text-muted-foreground bg-muted/50 rounded px-2 py-1" data-testid="text-s3-separation-hint">
                        Min separation for spacelike: {activeRun.summary.stage3.minSeparationForSpacelikeKm.toFixed(1)} km
                        {activeRun.summary.stage3.isolationMode === 'process-isolated' && (
                          <span className="block mt-0.5">IPC latency limits local process isolation. Use a remote Bob endpoint or increase separation distance.</span>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              <Card className="overflow-visible">
                <CardContent className="p-3 space-y-2">
                  <button
                    onClick={() => setProofsExpanded(!proofsExpanded)}
                    className="w-full flex items-center justify-between gap-2 text-xs font-medium"
                    data-testid="button-toggle-proofs"
                  >
                    <span className="flex items-center gap-1.5">
                      <Hash className="h-3.5 w-3.5 text-muted-foreground" />
                      Proof Records ({proofs.length})
                    </span>
                    {proofsExpanded ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    )}
                  </button>
                  {proofsExpanded && (
                    <div className="space-y-1.5">
                      {proofs.length === 0 && (
                        <span className="text-[10px] text-muted-foreground">No proofs recorded</span>
                      )}
                      {proofs.map((proof, idx) => (
                        <div
                          key={`${proof.proofHash}-${idx}`}
                          className="flex items-center justify-between gap-2 p-1.5 rounded border border-border/50 flex-wrap"
                          data-testid={`proof-record-${idx}`}
                        >
                          <div className="flex flex-col gap-0.5 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Badge
                                variant="outline"
                                className="text-[10px] font-mono no-default-hover-elevate"
                                data-testid={`badge-proof-stage-${idx}`}
                              >
                                {STAGE_NAMES[proof.stage]}
                              </Badge>
                              <span className="text-[10px] text-muted-foreground flex items-center gap-0.5">
                                <Clock className="h-2.5 w-2.5" />
                                {new Date(proof.timestamp).toLocaleTimeString()}
                              </span>
                              <Badge
                                variant={proof.verified ? "default" : "destructive"}
                                className="text-[10px] font-mono no-default-hover-elevate"
                                data-testid={`badge-proof-verified-${idx}`}
                              >
                                {proof.verified ? "verified" : "unverified"}
                              </Badge>
                            </div>
                            <span
                              className="font-mono text-[10px] text-muted-foreground truncate max-w-[220px]"
                              data-testid={`text-proof-hash-${idx}`}
                            >
                              {proof.proofHash.substring(0, 16)}...
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {activeRun && runStatus === "failed" && (
            <Card className="overflow-visible">
              <CardContent className="p-3 space-y-1.5">
                <span className="text-xs font-medium flex items-center gap-1.5 text-red-500 dark:text-red-400">
                  <XCircle className="h-3.5 w-3.5" />
                  Validation Failed
                </span>
                <span className="text-[10px] text-muted-foreground">
                  Run {activeRun.runId} failed at stage{" "}
                  {activeRun.currentStage ? STAGE_NAMES[activeRun.currentStage] : "unknown"}.
                </span>
              </CardContent>
            </Card>
          )}

          {statusQuery.isLoading && (
            <div className="flex items-center justify-center py-4">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
