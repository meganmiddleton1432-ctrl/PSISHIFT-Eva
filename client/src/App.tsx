import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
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
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
