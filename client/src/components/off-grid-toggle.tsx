import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Cloud, CloudOff, Loader2 } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";

const ADMIN_USER_IDS = ["15734238", "4770b64a-6f4a-4741-a8f7-e463696f7900"];

export function OffGridToggle() {
  const { user } = useAuth();
  const isAdmin = user && ADMIN_USER_IDS.includes((user as any).id);

  const { data, isLoading } = useQuery<{ enabled: boolean }>({
    queryKey: ["/api/off-grid"],
    staleTime: 1000 * 30,
  });

  const mutation = useMutation({
    mutationFn: async (enabled: boolean) => {
      const res = await apiRequest("POST", "/api/off-grid", { enabled });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/off-grid"] });
    },
  });

  if (!isAdmin) return null;

  const enabled = !!data?.enabled;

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
      <PopoverContent align="end" className="w-72">
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <Label htmlFor="off-grid-switch" className="text-sm font-medium">
                Off-grid mode
              </Label>
              <p className="text-xs text-muted-foreground mt-1">
                When on, Eva replies using only her local memory and on-device model. No calls to xAI or other data centers.
              </p>
            </div>
            <Switch
              id="off-grid-switch"
              checked={enabled}
              onCheckedChange={(v) => mutation.mutate(v)}
              disabled={mutation.isPending}
              data-testid="switch-off-grid"
            />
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
