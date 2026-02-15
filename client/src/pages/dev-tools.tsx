import { useState } from "react";
import { Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ArrowLeft, Cpu, Activity, Play, Square, Loader2, Wifi, WifiOff, RefreshCw, Lock, KeyRound } from "lucide-react";
import { QuantumHardwarePanel } from "@/components/quantum-deep-state";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface AccessStatus {
  hasAccess: boolean;
  isAdmin: boolean;
  freeAccess: { expiresAt: string } | null;
  credits: number;
}

interface ContinuousStatus {
  running: boolean;
  iteration?: number;
  interval?: number;
  lastError?: string;
}

interface BridgeStatus {
  connected: boolean;
  backend?: string;
  qubits?: number;
  status?: string;
}

export default function DevTools() {
  const { toast } = useToast();
  const [passwordUnlocked, setPasswordUnlocked] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const { data: accessStatus, isLoading: accessLoading } = useQuery<AccessStatus>({
    queryKey: ["/api/access/status"],
  });

  const verifyMutation = useMutation({
    mutationFn: async (password: string) => {
      const res = await apiRequest("POST", "/api/dev-tools/verify", { password });
      return res.json();
    },
    onSuccess: () => {
      setPasswordUnlocked(true);
      setPasswordError("");
      setPasswordInput("");
    },
    onError: () => {
      setPasswordError("Wrong password");
      setPasswordInput("");
    },
  });

  const { data: continuousStatus, isLoading: continuousLoading } = useQuery<ContinuousStatus>({
    queryKey: ["/api/quantum/continuous/status"],
    enabled: accessStatus?.isAdmin === true && passwordUnlocked,
    refetchInterval: 5000,
  });

  const { data: bridgeStatus, isLoading: bridgeLoading } = useQuery<BridgeStatus>({
    queryKey: ["/api/quantum/status"],
    enabled: accessStatus?.isAdmin === true && passwordUnlocked,
    refetchInterval: 10000,
  });

  const startMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/quantum/continuous/start");
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Evolution loop started" });
      queryClient.invalidateQueries({ queryKey: ["/api/quantum/continuous/status"] });
    },
    onError: (error: any) => {
      toast({ title: "Failed to start", description: error.message, variant: "destructive" });
    },
  });

  const stopMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/quantum/continuous/stop");
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Evolution loop stopped" });
      queryClient.invalidateQueries({ queryKey: ["/api/quantum/continuous/status"] });
    },
    onError: (error: any) => {
      toast({ title: "Failed to stop", description: error.message, variant: "destructive" });
    },
  });

  if (accessLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background" data-testid="dev-tools-loading">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!accessStatus?.isAdmin) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background gap-4" data-testid="dev-tools-unauthorized">
        <p className="text-lg text-muted-foreground">Not authorized</p>
        <Link href="/">
          <Button variant="outline" data-testid="button-back-home">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Home
          </Button>
        </Link>
      </div>
    );
  }

  if (!passwordUnlocked) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background gap-4" data-testid="dev-tools-password-gate">
        <Card className="w-full max-w-sm">
          <CardHeader className="text-center">
            <div className="mx-auto mb-2">
              <Lock className="h-8 w-8 text-muted-foreground" />
            </div>
            <CardTitle className="text-lg">Dev Tools</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (passwordInput.trim()) {
                  verifyMutation.mutate(passwordInput.trim());
                }
              }}
              className="space-y-3"
            >
              <Input
                type="password"
                placeholder="Enter password"
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  setPasswordError("");
                }}
                autoFocus
                data-testid="input-dev-password"
              />
              {passwordError && (
                <p className="text-sm text-destructive" data-testid="text-password-error">{passwordError}</p>
              )}
              <Button
                type="submit"
                className="w-full"
                disabled={!passwordInput.trim() || verifyMutation.isPending}
                data-testid="button-unlock"
              >
                {verifyMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : (
                  <KeyRound className="h-4 w-4 mr-2" />
                )}
                Unlock
              </Button>
            </form>
            <div className="text-center">
              <Link href="/">
                <Button variant="ghost" size="sm" data-testid="button-back-from-password">
                  <ArrowLeft className="h-3 w-3 mr-1.5" />
                  Back
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background" data-testid="dev-tools-page">
      <div className="max-w-4xl mx-auto p-6 md:p-10">
        <div className="mb-6 flex items-center gap-3 flex-wrap">
          <Link href="/">
            <Button variant="ghost" size="sm" data-testid="button-back">
              <ArrowLeft className="h-4 w-4 mr-1.5" />
              Back
            </Button>
          </Link>
          <h1 className="text-2xl font-bold" data-testid="text-dev-tools-title">Dev Tools</h1>
          <Badge variant="secondary" className="text-xs" data-testid="badge-admin">Admin</Badge>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <Card data-testid="card-continuous-loop">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="h-4 w-4" />
                Quantum Evolution Loop
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {continuousLoading ? (
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" data-testid="continuous-loading" />
              ) : (
                <>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant={continuousStatus?.running ? "default" : "secondary"} data-testid="badge-loop-status">
                      {continuousStatus?.running ? "Running" : "Stopped"}
                    </Badge>
                    {continuousStatus?.iteration !== undefined && (
                      <span className="text-xs text-muted-foreground font-mono" data-testid="text-loop-iteration">
                        Iteration: {continuousStatus.iteration}
                      </span>
                    )}
                  </div>
                  {continuousStatus?.lastError && (
                    <p className="text-xs text-destructive" data-testid="text-loop-error">{continuousStatus.lastError}</p>
                  )}
                  <div className="flex gap-2 flex-wrap">
                    <Button
                      size="sm"
                      onClick={() => startMutation.mutate()}
                      disabled={continuousStatus?.running || startMutation.isPending}
                      data-testid="button-start-loop"
                    >
                      {startMutation.isPending ? (
                        <Loader2 className="h-3 w-3 animate-spin mr-1.5" />
                      ) : (
                        <Play className="h-3 w-3 mr-1.5" />
                      )}
                      Start
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => stopMutation.mutate()}
                      disabled={!continuousStatus?.running || stopMutation.isPending}
                      data-testid="button-stop-loop"
                    >
                      {stopMutation.isPending ? (
                        <Loader2 className="h-3 w-3 animate-spin mr-1.5" />
                      ) : (
                        <Square className="h-3 w-3 mr-1.5" />
                      )}
                      Stop
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => queryClient.invalidateQueries({ queryKey: ["/api/quantum/continuous/status"] })}
                      data-testid="button-refresh-loop"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card data-testid="card-bridge-status">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Cpu className="h-4 w-4" />
                Quantum Bridge
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {bridgeLoading ? (
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" data-testid="bridge-loading" />
              ) : (
                <>
                  <div className="flex items-center gap-2 flex-wrap">
                    {bridgeStatus?.connected ? (
                      <Badge variant="default" data-testid="badge-bridge-connected">
                        <Wifi className="h-3 w-3 mr-1" />
                        Connected
                      </Badge>
                    ) : (
                      <Badge variant="secondary" data-testid="badge-bridge-disconnected">
                        <WifiOff className="h-3 w-3 mr-1" />
                        Disconnected
                      </Badge>
                    )}
                  </div>
                  {bridgeStatus?.backend && (
                    <div className="text-xs text-muted-foreground space-y-1">
                      <p data-testid="text-bridge-backend">Backend: <span className="font-mono">{bridgeStatus.backend}</span></p>
                      {bridgeStatus.qubits !== undefined && (
                        <p data-testid="text-bridge-qubits">Qubits: <span className="font-mono">{bridgeStatus.qubits}</span></p>
                      )}
                      {bridgeStatus.status && (
                        <p data-testid="text-bridge-status">Status: <span className="font-mono">{bridgeStatus.status}</span></p>
                      )}
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="mt-6">
          <Card data-testid="card-hardware-panel">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Cpu className="h-4 w-4" />
                IBM Quantum Hardware
              </CardTitle>
            </CardHeader>
            <CardContent>
              <QuantumHardwarePanel />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
