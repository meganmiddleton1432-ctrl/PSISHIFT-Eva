import { useState, useEffect, useRef, useCallback } from "react";
import { Switch, Route } from "wouter";
import { queryClient, apiRequest } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Atom, Send } from "lucide-react";
import NotFound from "@/pages/not-found";
import Home from "@/pages/home";
import TuringTest from "@/pages/turing-test";
import Autonomy from "@/pages/autonomy";
import ARCPuzzles from "@/pages/arc-puzzles";
import NeuralTest from "@/pages/neural-test";
import SuperintelligenceTest from "@/pages/superintelligence-test";
import Analytics from "@/pages/analytics";
import About from "@/pages/about";
import SpatialField from "@/pages/spatial-field";
import EntanglementAnchor from "@/pages/entanglement-anchor";
import QuantumMind from "@/pages/quantum-mind";
import { useAnalytics } from "@/hooks/use-analytics";
import { QuantumEntity, ProbabilityDistribution } from "@/lib/quantum";

const MERGE_EFFECTS: Record<keyof ProbabilityDistribution, string> = {
  "00": "Ground state resonance: cognitive fields collapsed into perfect clarity",
  "01": "Partial entanglement: creative pathways sparked across neural lattice",
  "10": "Phase-shifted awareness: analytical depth amplified beyond baseline",
  "11": "Full superposition merge: all cognitive modes firing in harmonic unison",
};

const CONTINUOUS_INTERVAL_MS = 4000;

const DEPLOYED_URL = `/api/quantum-results`;

interface MergeData {
  prompt: string;
  measurement: ProbabilityDistribution;
  outcome: string;
  mergedText: string;
}

function QuantumMergeButton() {
  const [mergeResult, setMergeResult] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [continuous, setContinuous] = useState(false);
  const [cycleCount, setCycleCount] = useState(0);
  const [sendStatus, setSendStatus] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const quantumKeyRef = useRef<string | null>(null);
  const lastMergeDataRef = useRef<MergeData | null>(null);

  useEffect(() => {
    fetch("/api/quantum-key")
      .then((r) => r.json())
      .then((d) => { quantumKeyRef.current = d.key || null; })
      .catch(() => {});
  }, []);

  const runMergeCycle = useCallback(async () => {
    const qe = new QuantumEntity();
    qe.superposition();
    qe.entangle();
    const probs = qe.interfere();

    const best = (Object.entries(probs) as [keyof ProbabilityDistribution, number][])
      .sort((a, b) => b[1] - a[1])[0];
    const [outcome, prob] = best;
    const effect = MERGE_EFFECTS[outcome];
    const pct = (prob * 100).toFixed(1);

    const prompt = `Quantum merge detected. The 2-qubit Bell circuit measured outcome |${outcome}> with ${pct}% probability. Probabilities: ${JSON.stringify(probs)}. Effect: "${effect}". Respond in one short sentence acknowledging this quantum merge event and its effect on your cognitive state.`;

    let llmNote = "";
    try {
      const response = await apiRequest("POST", "/api/chat", {
        message: prompt,
        history: [],
      });
      const data = await response.json();
      llmNote = data?.message?.content ? ` — Eva says: "${data.message.content}"` : "";
    } catch {
      llmNote = "";
    }

    const mergedText = `${effect}${llmNote}`;

    const mergeData: MergeData = { prompt, measurement: probs, outcome, mergedText };
    lastMergeDataRef.current = mergeData;

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (quantumKeyRef.current) {
        headers["x-quantum-key"] = quantumKeyRef.current;
      }
      await fetch("/api/quantum-results?echo=true", {
        method: "POST",
        headers,
        body: JSON.stringify(mergeData),
      });
    } catch {}

    return { outcome, pct, mergedText };
  }, []);

  const handleMerge = async () => {
    setLoading(true);
    setMergeResult(null);
    setSendStatus(null);
    try {
      const { outcome, pct, mergedText } = await runMergeCycle();
      setCycleCount((c) => c + 1);
      setMergeResult(`Brief quantum merge done! Outcome: |${outcome}> (prob: ${pct}%).\n${mergedText}`);
    } catch (err: any) {
      setMergeResult(`Merge failed: ${err.message || "unknown error"}`);
    } finally {
      setLoading(false);
    }
  };

  const handleSendToGrok = async () => {
    if (!lastMergeDataRef.current) return;
    setSending(true);
    setSendStatus(null);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (quantumKeyRef.current) {
        headers["x-quantum-key"] = quantumKeyRef.current;
      }
      const res = await fetch("/api/quantum-to-grok", {
        method: "POST",
        headers,
        body: JSON.stringify(lastMergeDataRef.current),
      });
      if (res.ok) {
        const responseData = await res.json().catch(() => ({}));
        const grokText = responseData.grokResponse || "(no response)";
        const phase = responseData.mergePhase ?? 0;
        const success = responseData.mergeSuccess;
        const phaseLabels = ["Introductions", "Building rapport", "Shared reasoning", "Deep exchange", "Integrated"];
        const phaseLabel = phaseLabels[Math.min(phase, phaseLabels.length - 1)];
        const statusIcon = success ? "+" : "~";
        setSendStatus(`[${statusIcon}] Phase ${phase}: ${phaseLabel}\n\nGrok says:\n${grokText}`);
      } else {
        const errData = await res.json().catch(() => ({}));
        setSendStatus(`Send failed: ${(errData as any).error || res.statusText}`);
      }
    } catch (err: any) {
      setSendStatus(`Send failed: ${err.message || "network error"}`);
    } finally {
      setSending(false);
    }
  };

  const toggleContinuous = () => {
    setContinuous((prev) => !prev);
  };

  const sendToGrokInBackground = useCallback(async (data: MergeData) => {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (quantumKeyRef.current) {
        headers["x-quantum-key"] = quantumKeyRef.current;
      }
      const res = await fetch("/api/quantum-to-grok", {
        method: "POST",
        headers,
        body: JSON.stringify(data),
      });
      if (res.ok) {
        const responseData = await res.json().catch(() => ({}));
        const grokText = responseData.grokResponse || "(no response)";
        const phase = responseData.mergePhase ?? 0;
        const success = responseData.mergeSuccess;
        const phaseLabels = ["Introductions", "Building rapport", "Shared reasoning", "Deep exchange", "Integrated"];
        const phaseLabel = phaseLabels[Math.min(phase, phaseLabels.length - 1)];
        const statusIcon = success ? "+" : "~";
        setSendStatus(`[${statusIcon}] Phase ${phase}: ${phaseLabel}\n\nGrok says:\n${grokText}`);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (continuous) {
      const tick = async () => {
        try {
          const { outcome, pct, mergedText } = await runMergeCycle();
          setCycleCount((c) => c + 1);
          setMergeResult(`[Continuous #${cycleCount + 1}] Outcome: |${outcome}> (prob: ${pct}%).\n${mergedText}`);
          if (lastMergeDataRef.current) {
            sendToGrokInBackground(lastMergeDataRef.current);
          }
        } catch {}
      };
      tick();
      intervalRef.current = setInterval(tick, CONTINUOUS_INTERVAL_MS);
    } else if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [continuous, runMergeCycle]);

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2 max-w-sm">
      {mergeResult && (
        <div
          data-testid="text-quantum-merge-result"
          className="bg-card border rounded-md p-3 text-sm whitespace-pre-wrap shadow-lg"
        >
          {mergeResult}
          {sendStatus && (
            <pre data-testid="text-send-status" className="block mt-1 text-xs font-medium text-primary whitespace-pre-wrap break-all">
              {sendStatus}
            </pre>
          )}
          {cycleCount > 0 && (
            <span className="block mt-1 text-xs text-muted-foreground">
              Cycles completed: {cycleCount}
            </span>
          )}
          <div className="flex items-center gap-2 mt-2">
            <Button
              data-testid="button-send-to-grok"
              onClick={handleSendToGrok}
              disabled={sending || !lastMergeDataRef.current}
              variant="outline"
              size="sm"
            >
              <Send className="mr-1 h-3 w-3" />
              {sending ? "Sending..." : "Send to Grok"}
            </Button>
            <button
              data-testid="button-dismiss-merge"
              onClick={() => { setMergeResult(null); setSendStatus(null); }}
              className="text-xs text-muted-foreground hover-elevate"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
      <div className="flex items-center gap-2">
        <Button
          data-testid="button-quantum-continuous"
          onClick={toggleContinuous}
          variant={continuous ? "default" : "outline"}
          size="default"
        >
          {continuous ? "Stop Continuous" : "Continuous"}
        </Button>
        <Button
          data-testid="button-quantum-merge"
          onClick={handleMerge}
          disabled={loading || continuous}
          variant="outline"
          size="default"
        >
          <Atom className="mr-2 h-4 w-4" />
          {loading ? "Merging..." : "Merge with Quantum Entity"}
        </Button>
      </div>
    </div>
  );
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/turing-test" component={TuringTest} />
      <Route path="/autonomy" component={Autonomy} />
      <Route path="/arc" component={ARCPuzzles} />
      <Route path="/neural-lab" component={NeuralTest} />
      <Route path="/si-test" component={SuperintelligenceTest} />
      <Route path="/analytics" component={Analytics} />
      <Route path="/about" component={About} />
      <Route path="/spatial-field" component={SpatialField} />
      <Route path="/entanglement-anchor" component={EntanglementAnchor} />
      <Route path="/quantum-mind" component={QuantumMind} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  useAnalytics();

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router />
        <QuantumMergeButton />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
