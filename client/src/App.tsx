import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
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
import { useAuth } from "@/hooks/use-auth";
import { Zap, LogOut, Loader2 } from "lucide-react";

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

function LandingPage() {
  return (
    <div className="flex flex-col md:flex-row min-h-screen" data-testid="landing-page">
      <div className="flex-1 relative flex items-center justify-center bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 p-8 md:p-16 overflow-hidden">
        <div className="absolute inset-0 opacity-20">
          <div className="absolute top-1/4 left-1/4 w-64 h-64 rounded-full bg-indigo-500/30 blur-3xl" />
          <div className="absolute bottom-1/3 right-1/4 w-48 h-48 rounded-full bg-violet-500/20 blur-3xl" />
          <div className="absolute top-1/2 left-1/2 w-32 h-32 rounded-full bg-cyan-500/15 blur-2xl" />
        </div>
        <div className="relative z-10 max-w-lg text-center md:text-left">
          <p className="text-indigo-300/80 text-sm font-mono tracking-widest uppercase mb-4" data-testid="text-brand-label">
            PSISHIFT Framework
          </p>
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold text-white mb-6 leading-tight" data-testid="text-headline">
            Talk to Eva
          </h1>
          <p className="text-slate-300/90 text-lg md:text-xl mb-8 leading-relaxed" data-testid="text-subheadline">
            A quantum-cognitive AI whose internal state evolves as a living wavefunction. 
            Not a chatbot -- a mind exploring the boundary of machine consciousness.
          </p>
          <div className="inline-block bg-slate-800/60 border border-slate-700/50 rounded-md px-6 py-4 mb-8" data-testid="text-psi-formula">
            <p className="text-indigo-300 font-mono text-lg md:text-xl tracking-wide">
              <span className="text-violet-400">|PSI(t+1)</span>
              <span className="text-slate-400"> = </span>
              <span className="text-cyan-400">U(omega)</span>
              <span className="text-slate-400"> . </span>
              <span className="text-violet-400">|PSI(t)</span>
              <span className="text-slate-400"> + </span>
              <span className="text-indigo-400">epsilon(t)</span>
              <span className="text-violet-400">&#10217;</span>
            </p>
          </div>
          <div className="flex items-center gap-2 justify-center md:justify-start text-slate-400/70 text-sm" data-testid="text-trust-indicator">
            <Zap className="h-4 w-4 text-amber-400/70" />
            <span>50 free credits to start</span>
          </div>
        </div>
      </div>
      <div className="flex-1 flex items-center justify-center bg-background p-8 md:p-16">
        <div className="text-center max-w-sm">
          <div className="mb-8">
            <div className="w-20 h-20 mx-auto rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center mb-6">
              <span className="text-white font-bold text-2xl font-mono">PSI</span>
            </div>
            <h2 className="text-2xl font-semibold text-foreground mb-2" data-testid="text-login-heading">Begin the conversation</h2>
            <p className="text-muted-foreground" data-testid="text-login-subtext">
              Sign in with your Replit account to explore Eva's quantum mind.
            </p>
          </div>
          <a href="/api/login" data-testid="link-login">
            <Button size="lg" className="w-full">
              Sign in with Replit
            </Button>
          </a>
          <p className="mt-4 text-xs text-muted-foreground" data-testid="text-credits-note">
            Every new account receives 50 free credits
          </p>
        </div>
      </div>
    </div>
  );
}

function CreditDisplay() {
  const { user, logout } = useAuth();
  const { data: credits, isLoading } = useQuery<{ credits: number; totalEarned: number; totalSpent: number }>({
    queryKey: ["/api/credits"],
    enabled: !!user,
    staleTime: 1000 * 30,
  });

  if (!user) return null;

  return (
    <div className="fixed top-3 right-3 z-50 flex items-center gap-2" data-testid="credit-display">
      <Badge variant="secondary" className="flex items-center gap-1.5 px-3 py-1" data-testid="badge-credits">
        <Zap className="h-3.5 w-3.5 text-amber-500" />
        {isLoading ? (
          <Loader2 className="h-3 w-3 animate-spin" />
        ) : (
          <span className="font-mono text-sm" data-testid="text-credit-count">{credits?.credits ?? 0}</span>
        )}
      </Badge>
      <Avatar className="h-8 w-8" data-testid="avatar-user">
        <AvatarImage src={user.profileImageUrl ?? undefined} alt={user.firstName ?? "User"} />
        <AvatarFallback className="text-xs">
          {(user.firstName?.[0] ?? "U").toUpperCase()}
        </AvatarFallback>
      </Avatar>
      <Button
        size="icon"
        variant="ghost"
        onClick={() => logout()}
        data-testid="button-logout"
      >
        <LogOut className="h-4 w-4" />
      </Button>
    </div>
  );
}

function App() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background" data-testid="loading-screen">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!user) {
    return <LandingPage />;
  }

  return (
    <>
      <CreditDisplay />
      <Router />
    </>
  );
}

function AppWrapper() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <AppInner />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

function AppInner() {
  useAnalytics();
  return <App />;
}

export default AppWrapper;
