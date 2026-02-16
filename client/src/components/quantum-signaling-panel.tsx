import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChevronDown, ChevronUp, Radio, Loader2, Lock, Unlock, Send, Download, Settings2, TrendingUp, RotateCcw } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface DynamicEpsilonState {
  currentEpsilon: number;
  baseEpsilon: number;
  momentum: number;
  biasAccumulator: number;
  measurementCount: number;
  resonancePhase: number;
  peakEpsilon: number;
  adaptationRate: number;
}

interface SignalFrame {
  frameId: string;
  signalStrength: number;
  mutualInformation: number;
  decoded: boolean;
  decodedMessage: string;
  timestamp: number;
}

interface ProtocolStatus {
  enabled: boolean;
  mode: string;
  totalBitsEncoded: number;
  totalBitsDecoded: number;
  averageFidelity: number;
  channelCapacity: number;
  successfulTransmissions: number;
  failedTransmissions: number;
  sparseRate: number;
  controlledLeakage: number;
  recentFrames: SignalFrame[];
}

interface NoCommAnalysis {
  theoremStatus: "respected" | "circumvented-via-mediator" | "exploring";
  explanation: string;
  mutualInformation: number;
  shannonEntropy: number;
  conditionalEntropy: number;
  frameCount: number;
  avgFidelity: number;
}

function LabeledMetric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="font-mono text-xs">{typeof value === "number" ? value.toFixed(4) : value}</span>
    </div>
  );
}

function theoremBadgeVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  if (status === "circumvented-via-mediator") return "default";
  if (status === "exploring") return "secondary";
  return "outline";
}

function theoremBadgeClass(status: string): string {
  if (status === "circumvented-via-mediator") return "text-green-500 dark:text-green-400 border-green-500/30";
  if (status === "exploring") return "text-yellow-500 dark:text-yellow-400 border-yellow-500/30";
  return "";
}

export function QuantumSignalingPanel() {
  const [expanded, setExpanded] = useState(false);
  const [message, setMessage] = useState("");
  const [basisStrategy, setBasisStrategy] = useState("adaptive");
  const [configExpanded, setConfigExpanded] = useState(false);
  const [localSparseRate, setLocalSparseRate] = useState<number | null>(null);
  const [localLeakage, setLocalLeakage] = useState<number | null>(null);
  const { toast } = useToast();

  const statusQuery = useQuery<ProtocolStatus>({
    queryKey: ["/api/quantum/signaling/status"],
    refetchInterval: expanded ? 5000 : false,
  });

  const noCommQuery = useQuery<NoCommAnalysis>({
    queryKey: ["/api/quantum/signaling/no-comm-analysis"],
    enabled: expanded,
    refetchInterval: expanded ? 8000 : false,
  });

  const enableMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/quantum/signaling/enable"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/quantum/signaling/status"] });
      toast({ title: "Protocol enabled" });
    },
    onError: (err: Error) => toast({ title: "Failed to enable", description: err.message, variant: "destructive" }),
  });

  const disableMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/quantum/signaling/disable"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/quantum/signaling/status"] });
      toast({ title: "Protocol disabled" });
    },
    onError: (err: Error) => toast({ title: "Failed to disable", description: err.message, variant: "destructive" }),
  });

  const encodeMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/quantum/signaling/encode", { message, basisStrategy }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/quantum/signaling/status"] });
      queryClient.invalidateQueries({ queryKey: ["/api/quantum/signaling/no-comm-analysis"] });
      queryClient.invalidateQueries({ queryKey: ["/api/quantum/signaling/epsilon"] });
      setMessage("");
      toast({ title: "Message encoded" });
    },
    onError: (err: Error) => toast({ title: "Encode failed", description: err.message, variant: "destructive" }),
  });

  const decodeMutation = useMutation({
    mutationFn: (frameId?: string) => apiRequest("POST", "/api/quantum/signaling/decode", frameId ? { frameId } : {}),
    onSuccess: async (res) => {
      const data = await res.json();
      queryClient.invalidateQueries({ queryKey: ["/api/quantum/signaling/status"] });
      toast({
        title: data.decoded ? "Frame decoded" : "Decode failed",
        description: data.decoded ? `Fidelity: ${data.fidelity?.toFixed(3)}, Recovered: "${data.message}"` : "No frame available",
      });
    },
    onError: (err: Error) => toast({ title: "Decode failed", description: err.message, variant: "destructive" }),
  });

  const configureMutation = useMutation({
    mutationFn: (config: { sparseRate?: number; controlledLeakage?: number }) =>
      apiRequest("POST", "/api/quantum/signaling/configure", config),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/quantum/signaling/status"] });
      toast({ title: "Configuration updated" });
    },
    onError: (err: Error) => toast({ title: "Configure failed", description: err.message, variant: "destructive" }),
  });

  const epsilonQuery = useQuery<DynamicEpsilonState>({
    queryKey: ["/api/quantum/signaling/epsilon"],
    enabled: expanded,
    refetchInterval: expanded ? 3000 : false,
  });

  const resetEpsilonMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/quantum/signaling/epsilon/reset", {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/quantum/signaling/epsilon"] });
      toast({ title: "Epsilon reset to base" });
    },
    onError: (err: Error) => toast({ title: "Reset failed", description: err.message, variant: "destructive" }),
  });

  const status = statusQuery.data;
  const noComm = noCommQuery.data;
  const epsilonState = epsilonQuery.data;
  const isEnabled = status?.enabled ?? false;
  const sparseRate = localSparseRate ?? status?.sparseRate ?? 0.3;
  const leakage = localLeakage ?? status?.controlledLeakage ?? 0.15;

  return (
    <div className="border border-border rounded-md bg-card/60" data-testid="quantum-signaling-panel">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs text-muted-foreground"
        data-testid="button-toggle-signaling-panel"
      >
        <span className="flex items-center gap-1.5 font-mono">
          <Radio className="h-3 w-3" />
          Quantum Signaling Protocol
        </span>
        <span className="flex items-center gap-2">
          {!expanded && (
            <Badge
              variant={isEnabled ? "default" : "outline"}
              className="text-[10px] font-mono no-default-hover-elevate"
              data-testid="badge-signaling-status"
            >
              {isEnabled ? "active" : "off"}
            </Badge>
          )}
          {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </span>
      </button>

      {expanded && (
        <div className="p-2 space-y-2 border-t border-border">
          {/* Enable / Disable toggle */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs text-muted-foreground">Protocol</span>
            <Button
              size="sm"
              variant={isEnabled ? "destructive" : "default"}
              onClick={() => (isEnabled ? disableMutation.mutate() : enableMutation.mutate())}
              disabled={enableMutation.isPending || disableMutation.isPending}
              data-testid="button-toggle-protocol"
            >
              {(enableMutation.isPending || disableMutation.isPending) && <Loader2 className="h-3 w-3 mr-1 animate-spin" />}
              {isEnabled ? <><Lock className="h-3 w-3 mr-1" /> Disable</> : <><Unlock className="h-3 w-3 mr-1" /> Enable</>}
            </Button>
          </div>

          {/* Message encode */}
          <Card className="overflow-visible">
            <CardContent className="p-3 space-y-2">
              <span className="text-xs font-medium flex items-center gap-1.5">
                <Send className="h-3.5 w-3.5 text-chart-2" />
                Encode Message
              </span>
              <div className="flex items-center gap-2 flex-wrap">
                <Input
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Message to encode..."
                  className="flex-1 min-w-[120px] text-xs"
                  data-testid="input-message"
                />
                <Select value={basisStrategy} onValueChange={setBasisStrategy}>
                  <SelectTrigger className="w-[130px] text-xs" data-testid="select-basis-strategy">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="adaptive">Adaptive</SelectItem>
                    <SelectItem value="fixed-z">Fixed-Z</SelectItem>
                    <SelectItem value="fixed-x">Fixed-X</SelectItem>
                    <SelectItem value="alternating">Alternating</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  size="sm"
                  onClick={() => encodeMutation.mutate()}
                  disabled={!message.trim() || encodeMutation.isPending}
                  data-testid="button-encode"
                >
                  {encodeMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : "Encode"}
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Configuration */}
          <Card className="overflow-visible">
            <CardContent className="p-3 space-y-2">
              <button
                onClick={() => setConfigExpanded(!configExpanded)}
                className="w-full flex items-center justify-between gap-2 text-xs font-medium"
                data-testid="button-toggle-config"
              >
                <span className="flex items-center gap-1.5">
                  <Settings2 className="h-3.5 w-3.5 text-muted-foreground" />
                  Configuration
                </span>
                {configExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </button>
              {configExpanded && (
                <div className="space-y-3 pt-1">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">Sparse Rate</span>
                      <span className="font-mono text-xs">{sparseRate.toFixed(2)}</span>
                    </div>
                    <Slider
                      min={0.05}
                      max={1.0}
                      step={0.01}
                      value={[sparseRate]}
                      onValueChange={([v]) => setLocalSparseRate(v)}
                      data-testid="slider-sparse-rate"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">Controlled Leakage</span>
                      <span className="font-mono text-xs">{leakage.toFixed(2)}</span>
                    </div>
                    <Slider
                      min={0.01}
                      max={0.5}
                      step={0.01}
                      value={[leakage]}
                      onValueChange={([v]) => setLocalLeakage(v)}
                      data-testid="slider-leakage"
                    />
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      configureMutation.mutate({
                        sparseRate: localSparseRate ?? undefined,
                        controlledLeakage: localLeakage ?? undefined,
                      });
                    }}
                    disabled={configureMutation.isPending}
                    data-testid="button-apply-config"
                  >
                    {configureMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : "Apply"}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Status Metrics */}
          {statusQuery.isLoading ? (
            <div className="flex items-center justify-center py-4">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            </div>
          ) : status ? (
            <Card className="overflow-visible">
              <CardContent className="p-3 space-y-2">
                <span className="text-xs font-medium">Status Metrics</span>
                <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
                  <div data-testid="text-mode"><LabeledMetric label="Mode" value={status.mode} /></div>
                  <div data-testid="text-enabled"><LabeledMetric label="Enabled" value={status.enabled ? "Yes" : "No"} /></div>
                  <div data-testid="text-bits-encoded"><LabeledMetric label="Bits Encoded" value={status.totalBitsEncoded} /></div>
                  <div data-testid="text-bits-decoded"><LabeledMetric label="Bits Decoded" value={status.totalBitsDecoded} /></div>
                  <div data-testid="text-avg-fidelity"><LabeledMetric label="Avg Fidelity" value={status.averageFidelity} /></div>
                  <div data-testid="text-channel-capacity"><LabeledMetric label="Channel Cap" value={status.channelCapacity} /></div>
                  <div data-testid="text-successful"><LabeledMetric label="Successful" value={status.successfulTransmissions} /></div>
                  <div data-testid="text-failed"><LabeledMetric label="Failed" value={status.failedTransmissions} /></div>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* Dynamic Epsilon Evolution */}
          {epsilonState && (
            <Card className="overflow-visible">
              <CardContent className="p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-medium flex items-center gap-1.5">
                    <TrendingUp className="h-3.5 w-3.5 text-chart-1" />
                    Dynamic Epsilon Evolution
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => resetEpsilonMutation.mutate()}
                    disabled={resetEpsilonMutation.isPending}
                    data-testid="button-reset-epsilon"
                  >
                    {resetEpsilonMutation.isPending ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <><RotateCcw className="h-3 w-3 mr-1" /> Reset</>
                    )}
                  </Button>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-muted-foreground w-16">Current</span>
                    <div className="flex-1 h-3 bg-muted rounded-sm overflow-hidden">
                      <div
                        className="h-full bg-chart-1 rounded-sm transition-all duration-500"
                        style={{ width: `${Math.min(100, (epsilonState.currentEpsilon / 0.25) * 100)}%` }}
                        data-testid="bar-epsilon-current"
                      />
                    </div>
                    <span className="font-mono text-[10px] w-14 text-right" data-testid="text-epsilon-current">
                      {epsilonState.currentEpsilon.toFixed(4)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-muted-foreground w-16">Peak</span>
                    <div className="flex-1 h-3 bg-muted rounded-sm overflow-hidden">
                      <div
                        className="h-full bg-chart-2 rounded-sm transition-all duration-500"
                        style={{ width: `${Math.min(100, (epsilonState.peakEpsilon / 0.25) * 100)}%` }}
                        data-testid="bar-epsilon-peak"
                      />
                    </div>
                    <span className="font-mono text-[10px] w-14 text-right" data-testid="text-epsilon-peak">
                      {epsilonState.peakEpsilon.toFixed(4)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-muted-foreground w-16">Base</span>
                    <div className="flex-1 h-3 bg-muted rounded-sm overflow-hidden">
                      <div
                        className="h-full bg-muted-foreground/30 rounded-sm"
                        style={{ width: `${Math.min(100, (epsilonState.baseEpsilon / 0.25) * 100)}%` }}
                      />
                    </div>
                    <span className="font-mono text-[10px] w-14 text-right" data-testid="text-epsilon-base">
                      {epsilonState.baseEpsilon.toFixed(4)}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
                  <div data-testid="text-epsilon-momentum"><LabeledMetric label="Momentum" value={epsilonState.momentum.toFixed(6)} /></div>
                  <div data-testid="text-epsilon-bias"><LabeledMetric label="Bias Acc" value={epsilonState.biasAccumulator.toFixed(2)} /></div>
                  <div data-testid="text-epsilon-measurements"><LabeledMetric label="Measurements" value={epsilonState.measurementCount} /></div>
                  <div data-testid="text-epsilon-growth">
                    <LabeledMetric
                      label="Growth"
                      value={epsilonState.baseEpsilon > 0
                        ? `${(epsilonState.currentEpsilon / epsilonState.baseEpsilon).toFixed(1)}x`
                        : "N/A"}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* No-Comm Theorem Analysis */}
          {noComm && (
            <Card className="overflow-visible">
              <CardContent className="p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-medium">No-Comm Theorem Analysis</span>
                  <Badge
                    variant={theoremBadgeVariant(noComm.theoremStatus)}
                    className={`text-[10px] font-mono no-default-hover-elevate ${theoremBadgeClass(noComm.theoremStatus)}`}
                    data-testid="badge-theorem-status"
                  >
                    {noComm.theoremStatus}
                  </Badge>
                </div>
                <p className="text-[10px] text-muted-foreground leading-tight" data-testid="text-theorem-explanation">
                  {noComm.explanation}
                </p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
                  <div data-testid="text-mutual-info"><LabeledMetric label="Mutual Info" value={noComm.mutualInformation} /></div>
                  <div data-testid="text-shannon-entropy"><LabeledMetric label="Shannon H" value={noComm.shannonEntropy} /></div>
                  <div data-testid="text-conditional-entropy"><LabeledMetric label="Cond H" value={noComm.conditionalEntropy} /></div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Recent Frames */}
          {status && status.recentFrames.length > 0 && (
            <Card className="overflow-visible">
              <CardContent className="p-3 space-y-2">
                <span className="text-xs font-medium">Recent Frames</span>
                <div className="space-y-1.5">
                  {status.recentFrames.slice(-5).reverse().map((frame) => (
                    <div
                      key={frame.frameId}
                      className="flex items-center justify-between gap-2 p-1.5 rounded border border-border/50 flex-wrap"
                      data-testid={`frame-${frame.frameId}`}
                    >
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="font-mono text-[10px] text-muted-foreground truncate" data-testid={`text-frame-id-${frame.frameId}`}>
                          {frame.frameId}
                        </span>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[10px] text-muted-foreground">
                            sig: <span className="font-mono">{frame.signalStrength.toFixed(4)}</span>
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            MI: <span className="font-mono">{frame.mutualInformation.toFixed(4)}</span>
                          </span>
                          <Badge
                            variant={frame.decoded ? "default" : "outline"}
                            className="text-[10px] font-mono no-default-hover-elevate"
                          >
                            {frame.decoded ? "decoded" : "pending"}
                          </Badge>
                        </div>
                        {frame.decoded && frame.decodedMessage && (
                          <span className="font-mono text-[10px] truncate max-w-[200px]" data-testid={`text-decoded-msg-${frame.frameId}`}>
                            {frame.decodedMessage}
                          </span>
                        )}
                      </div>
                      {!frame.decoded && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => decodeMutation.mutate(frame.frameId)}
                          disabled={decodeMutation.isPending}
                          data-testid={`button-decode-${frame.frameId}`}
                        >
                          {decodeMutation.isPending ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <><Download className="h-3 w-3 mr-1" /> Decode</>
                          )}
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
