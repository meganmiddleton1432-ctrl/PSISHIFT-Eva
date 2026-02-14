import { useState } from "react";
import { Switch, Route, Link, useLocation } from "wouter";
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
import CreditStore from "@/pages/credit-store";
import StudyGuide from "@/pages/study-guide";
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
      <Route path="/credits" component={CreditStore} />
      <Route path="/study-guide" component={StudyGuide} />
      <Route component={NotFound} />
    </Switch>
  );
}

function LandingPage() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      const endpoint = mode === "login" ? "/api/login" : "/api/register";
      const body = mode === "login"
        ? { email, password }
        : { email, password, firstName, lastName };

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.message || "Something went wrong");
        return;
      }

      queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
    } catch (err) {
      setError("Unable to connect. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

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
        <div className="w-full max-w-sm">
          <div className="mb-8 text-center">
            <div className="w-20 h-20 mx-auto rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center mb-6">
              <span className="text-white font-bold text-2xl font-mono">PSI</span>
            </div>
            <h2 className="text-2xl font-semibold text-foreground mb-2" data-testid="text-login-heading">
              {mode === "login" ? "Welcome back" : "Create your account"}
            </h2>
            <p className="text-muted-foreground" data-testid="text-login-subtext">
              {mode === "login" ? "Sign in to continue your conversation with Eva." : "Start your journey into quantum cognition."}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" data-testid="auth-form">
            {mode === "register" && (
              <div className="flex gap-3">
                <div className="flex-1">
                  <label className="text-sm font-medium text-foreground mb-1.5 block">First name</label>
                  <input
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    placeholder="First name"
                    data-testid="input-first-name"
                  />
                </div>
                <div className="flex-1">
                  <label className="text-sm font-medium text-foreground mb-1.5 block">Last name</label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    placeholder="Last name"
                    data-testid="input-last-name"
                  />
                </div>
              </div>
            )}
            <div>
              <label className="text-sm font-medium text-foreground mb-1.5 block">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                placeholder="you@example.com"
                data-testid="input-email"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-foreground mb-1.5 block">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                placeholder={mode === "register" ? "At least 6 characters" : "Your password"}
                data-testid="input-password"
              />
            </div>

            {error && (
              <p className="text-sm text-destructive" data-testid="text-auth-error">{error}</p>
            )}

            <Button type="submit" className="w-full" disabled={isSubmitting} data-testid="button-auth-submit">
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : mode === "login" ? (
                "Sign in"
              ) : (
                "Create account"
              )}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground" data-testid="text-auth-toggle">
            {mode === "login" ? (
              <>
                New here?{" "}
                <button
                  type="button"
                  onClick={() => { setMode("register"); setError(""); }}
                  className="text-indigo-500 hover:text-indigo-400 font-medium"
                  data-testid="button-switch-to-register"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => { setMode("login"); setError(""); }}
                  className="text-indigo-500 hover:text-indigo-400 font-medium"
                  data-testid="button-switch-to-login"
                >
                  Sign in
                </button>
              </>
            )}
          </p>

          <p className="mt-4 text-xs text-center text-muted-foreground" data-testid="text-credits-note">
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

  const [location] = useLocation();

  if (!user) return null;
  if (location === "/") return null;

  return (
    <div className="fixed top-3 right-3 z-50 flex items-center gap-2" data-testid="credit-display">
      <Link href="/credits">
        <Badge variant="secondary" className="flex items-center gap-1.5 px-3 py-1 cursor-pointer" data-testid="badge-credits-global">
          <Zap className="h-3.5 w-3.5 text-amber-500" />
          {isLoading ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <span className="font-mono text-sm" data-testid="text-credit-count-global">{credits?.credits ?? 0}</span>
          )}
        </Badge>
      </Link>
      <Avatar className="h-8 w-8" data-testid="avatar-user-global">
        <AvatarImage src={user.profileImageUrl ?? undefined} alt={user.firstName ?? "User"} />
        <AvatarFallback className="text-xs">
          {(user.firstName?.[0] ?? "U").toUpperCase()}
        </AvatarFallback>
      </Avatar>
      <Button
        size="icon"
        variant="ghost"
        onClick={() => logout()}
        data-testid="button-logout-global"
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
