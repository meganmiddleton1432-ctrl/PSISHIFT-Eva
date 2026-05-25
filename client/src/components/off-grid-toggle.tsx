import { useQuery, useMutation } from "@tanstack/react-query";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Cloud, CloudOff, Loader2, Download, CheckCircle2, AlertCircle } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";

const ADMIN_USER_IDS = ["15734238", "4770b64a-6f4a-4741-a8f7-e463696f7900"];

interface ModelStatus {
  status: "idle" | "downloading" | "loading" | "ready" | "error";
  downloadProgress: number;
  errorMessage: string | null;
  ready: boolean;
  modelExists: boolean;
}

export function OffGridToggle() {
  const { user } = useAuth();
  const isAdmin = user && ADMIN_USER_IDS.includes((user as any).id);

  const { data: flag, isLoading } = useQuery<{ enabled: boolean }>({
    queryKey: ["/api/off-grid"],
    staleTime: 1000 * 30,
  });

  const { data: status } = useQuery<ModelStatus>({
    queryKey: ["/api/off-grid/status"],
    refetchInterval: (q) => {
      const s = (q.state.data as ModelStatus | undefined)?.status;
      return s === "downloading" || s === "loading" ? 2000 : false;
    },
    enabled: !!isAdmin,
  });

  const toggleMutation = useMutation({
    mutationFn: async (enabled: boolean) => {
      const res = await apiRequest("POST", "/api/off-grid", { enabled });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/off-grid"] });
      queryClient.invalidateQueries({ queryKey: ["/api/off-grid/status"] });
    },
  });

  const warmMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/off-grid/warm", {});
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/off-grid/status"] });
    },
  });

  if (!isAdmin) return null;

  const enabled = !!flag?.enabled;
  const modelStatus = status?.status ?? "idle";
  const progressPct = Math.round((status?.downloadProgress ?? 0) * 100);

  const statusLabel = (() => {
    switch (modelStatus) {
      case "downloading": return `Downloading model… ${progressPct}%`;
      case "loading": return "Loading model into memory…";
      case "ready": return "Local model ready";
      case "error": return `Error: ${status?.errorMessage ?? "unknown"}`;
      default: return status?.modelExists ? "Model on disk, not loaded" : "Model not downloaded";
    }
  })();

  const StatusIcon = () => {
    if (modelStatus === "downloading" || modelStatus === "loading")
      return <Loader2 className="h-3.5 w-3.5 animate-spin" />;
    if (modelStatus === "ready") return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />;
    if (modelStatus === "error") return <AlertCircle className="h-3.5 w-3.5 text-rose-500" />;
    return <Download className="h-3.5 w-3.5 text-muted-foreground" />;
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          data-testid="button-off-grid-toggle"
          title={enabled ? "Off-grid mode (no data centers)" : "Cloud mode (using Grok)"}
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : enabled ? (
            <CloudOff className="h-4 w-4 text-emerald-500" />
          ) : (
            <Cloud className="h-4 w-4 text-muted-foreground" />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80">
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <Label htmlFor="off-grid-switch" className="text-sm font-medium">
                Off-grid mode
              </Label>
              <p className="text-xs text-muted-foreground mt-1">
                When on, Eva replies using only her local memory and on-device Phi-3 model. No calls to xAI or other data centers.
              </p>
            </div>
            <Switch
              id="off-grid-switch"
              checked={enabled}
              onCheckedChange={(v) => toggleMutation.mutate(v)}
              disabled={toggleMutation.isPending}
              data-testid="switch-off-grid"
            />
          </div>

          <div className="space-y-2 pt-2 border-t">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs">
                <StatusIcon />
                <span data-testid="text-model-status">{statusLabel}</span>
              </div>
              {modelStatus === "idle" || modelStatus === "error" ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => warmMutation.mutate()}
                  disabled={warmMutation.isPending}
                  data-testid="button-download-model"
                >
                  {status?.modelExists ? "Load" : "Download"}
                </Button>
              ) : null}
            </div>
            {modelStatus === "downloading" && (
              <Progress value={progressPct} className="h-1.5" data-testid="progress-model-download" />
            )}
          </div>

          <div className="flex items-center gap-2 pt-2 border-t">
            <Badge
              variant={enabled ? "default" : "secondary"}
              className={enabled ? "bg-emerald-500 hover:bg-emerald-600" : ""}
              data-testid="badge-off-grid-status"
            >
              {enabled ? "Local only" : "Cloud allowed"}
            </Badge>
            <span className="text-xs text-muted-foreground">
              {enabled ? "Replies sound simpler" : "Full Grok quality"}
            </span>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
