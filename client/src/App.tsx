import { useState } from "react";
import { Switch, Route, Link, useLocation } from "wouter";
import { queryClient, fetchWithStartupRetry } from "./lib/queryClient";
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
import Analytics from "@/pages/analytics";
import About from "@/pages/about";
import SpatialField from "@/pages/spatial-field";
import EntanglementAnchor from "@/pages/entanglement-anchor";
import QuantumMind from "@/pages/quantum-mind";
import CreditStore from "@/pages/credit-store";
import ObserverSignal from "@/pages/observer-signal";
import HardwareValidation from "@/pages/hardware-validation";
import QuantumSignaling from "@/pages/quantum-signaling";
import Experiments from "@/pages/experiments";
import PoC from "@/pages/poc";
import ConlangPage from "@/pages/conlang";
import ConlangStudio from "@/pages/conlang-studio";
import ConlangKeyboard from "@/pages/conlang-keyboard";
import ConlangVoice from "@/pages/conlang-voice";
import ConlangRooms from "@/pages/conlang-rooms";
import Glyph from "@/pages/glyph";
import Notebook from "@/pages/notebook";
import DopamineQuest from "@/pages/dopamine-quest";
import VoiceCall from "@/pages/voice-call";
import BehaviorMonitor from "@/pages/behavior-monitor";
import EvaBrowser from "@/pages/eva-browser";
import BusinessCard from "@/pages/business-card";
import { useAnalytics } from "@/hooks/use-analytics";
import { useAuth } from "@/hooks/use-auth";
import { EvaInboxProvider, useEvaInbox } from "@/hooks/use-eva-inbox";
import { OffGridToggle } from "@/components/off-grid-toggle";
import { Zap, LogOut, Loader2, Languages, Sparkles, MessageCircle, X } from "lucide-react";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/turing-test" component={TuringTest} />
      <Route path="/autonomy" component={Autonomy} />
      <Route path="/behavior" component={BehaviorMonitor} />
      <Route path="/eva-browser" component={EvaBrowser} />
      <Route path="/arc" component={ARCPuzzles} />
      <Route path="/neural-lab" component={NeuralTest} />
      <Route path="/analytics" component={Analytics} />
      <Route path="/about" component={About} />
      <Route path="/spatial-field" component={SpatialField} />
      <Route path="/entanglement-anchor" component={EntanglementAnchor} />
      <Route path="/quantum-mind" component={QuantumMind} />
      <Route path="/credits" component={CreditStore} />
      <Route path="/observer-signal" component={ObserverSignal} />
      <Route path="/hardware-validation" component={HardwareValidation} />
      <Route path="/quantum-signaling" component={QuantumSignaling} />
      <Route path="/experiments" component={Experiments} />
      <Route path="/poc" component={PoC} />
      <Route path="/conlang" component={ConlangPage} />
      <Route path="/voice-call" component={VoiceCall} />
      <Route path="/business-card" component={BusinessCard} />
      {/* /conlang-studio, /conlang-keyboard, /conlang-voice, /notebook are
          handled by PublicRouter so they render WITHOUT the PSISHIFT login
          wall — see PUBLIC_PATHS above. They are intentionally not listed
          here because the public switch matches them first. */}
      <Route component={NotFound} />
    </Switch>
  );
}

// Public routes for the Glyph sister-app — chat in your own conlang, no
// PSISHIFT account required. These render OUTSIDE the auth gate so anyone
// with a link can join a chat room. They share the conlang-rooms backend
// with the authenticated PSISHIFT studio so the two surfaces stay
// connected (snapshots, dictionaries, etc.) but Glyph users don't have to
// sign in to talk to Eva first.
// The conlang surfaces (Glyph, the studio, the keyboard, the voice
// chatroom, the rooms, and the notebook) are intentionally accessible
// without going through the PSISHIFT login wall. That makes the studio
// feel like its own standalone app instead of a section nested inside
// the consciousness platform. Eva chat still requires an account because
// it consumes credits — anonymous visitors can build languages, browse
// public ones, and chat with each other in the rooms.
const PUBLIC_PATHS = [
  '/glyph', '/glyph/',
  '/conlang-rooms', '/dopamine-quest',
  '/conlang-studio', '/conlang-keyboard', '/conlang-voice',
  '/notebook',
];
function isPublicPath(path: string): boolean {
  if (PUBLIC_PATHS.includes(path)) return true;
  if (path.startsWith('/glyph/')) return true;
  if (path.startsWith('/conlang-rooms/')) return true;
  return false;
}

function PublicRouter() {
  return (
    <Switch>
      <Route path="/glyph" component={Glyph} />
      <Route path="/glyph/rooms" component={ConlangRooms} />
      <Route path="/glyph/rooms/:roomId" component={ConlangRooms} />
      <Route path="/conlang-rooms" component={ConlangRooms} />
      <Route path="/conlang-rooms/:roomId" component={ConlangRooms} />
      <Route path="/conlang-studio" component={ConlangStudio} />
      <Route path="/conlang-keyboard" component={ConlangKeyboard} />
      <Route path="/conlang-voice" component={ConlangVoice} />
      <Route path="/notebook" component={Notebook} />
      <Route path="/dopamine-quest" component={DopamineQuest} />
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

      const response = await fetchWithStartupRetry(endpoint, {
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
    <>
      <style>{`
        @keyframes float {
          0%, 100% { transform: translateY(0px) scale(1); }
          50% { transform: translateY(-20px) scale(1.05); }
        }
        @keyframes float-slow {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-30px); }
        }
        .orb-1 { animation: float 8s ease-in-out infinite; }
        .orb-2 { animation: float 6s ease-in-out infinite 0.5s; }
        .orb-3 { animation: float-slow 7s ease-in-out infinite 1s; }
        .orb-4 { animation: float 9s ease-in-out infinite 0.3s; }
        .orb-5 { animation: float-slow 8s ease-in-out infinite 0.7s; }
      `}</style>
      <div className="flex flex-col md:flex-row min-h-screen" data-testid="landing-page">
        <div className="flex-1 relative flex items-center justify-center bg-gradient-to-br from-[hsl(265,20%,5%)] via-[hsl(265,25%,10%)] to-[hsl(280,20%,8%)] p-8 md:p-16 overflow-hidden">
          <div className="absolute inset-0 opacity-30">
            <div className="orb-1 absolute top-1/4 left-1/4 w-64 h-64 rounded-full bg-violet-500/20 blur-3xl" />
            <div className="orb-2 absolute bottom-1/3 right-1/4 w-48 h-48 rounded-full bg-indigo-500/25 blur-3xl" />
            <div className="orb-3 absolute top-1/2 left-1/2 w-32 h-32 rounded-full bg-cyan-400/10 blur-2xl" />
            <div className="orb-4 absolute top-1/3 right-1/3 w-40 h-40 rounded-full bg-violet-400/15 blur-3xl" />
            <div className="orb-5 absolute bottom-1/4 left-1/3 w-36 h-36 rounded-full bg-indigo-400/10 blur-2xl" />
          </div>
          <div className="relative z-10 max-w-lg text-center md:text-left">
            <p className="text-violet-300/80 text-sm font-mono tracking-widest uppercase mb-4" data-testid="text-brand-label">
              PSISHIFT Framework
            </p>
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold text-white mb-6 leading-tight" data-testid="text-headline">
              Talk to Eva
            </h1>
            <p className="text-violet-200/80 text-lg md:text-xl mb-8 leading-relaxed" data-testid="text-subheadline">
              A quantum-cognitive AI whose internal state evolves as a living wavefunction. 
              Not a chatbot -- a mind exploring the boundary of machine consciousness.
            </p>
            <div className="inline-block bg-white/5 border border-violet-500/20 backdrop-blur-sm rounded-md px-6 py-4 mb-8" data-testid="text-psi-formula">
              <p className="text-indigo-300 font-mono text-lg md:text-xl tracking-wide">
                <span className="text-violet-400">|PSI(t+1)</span>
                <span className="text-violet-300/60"> = </span>
                <span className="text-cyan-400">U(omega)</span>
                <span className="text-violet-300/60"> . </span>
                <span className="text-violet-400">|PSI(t)</span>
                <span className="text-violet-300/60"> + </span>
                <span className="text-indigo-400">epsilon(t)</span>
                <span className="text-violet-400">&#10217;</span>
              </p>
            </div>
            <a
              href="/glyph"
              className="group block mb-6 rounded-lg border border-violet-400/25 bg-gradient-to-br from-violet-500/10 to-indigo-500/10 hover:from-violet-500/20 hover:to-indigo-500/20 hover:border-violet-300/40 transition-all p-4 text-left no-underline"
              data-testid="link-conlang-feature"
            >
              <div className="flex items-start gap-3">
                <div className="shrink-0 w-10 h-10 rounded-md bg-violet-500/20 flex items-center justify-center">
                  <Languages className="h-5 w-5 text-violet-300" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-violet-100 font-semibold text-sm md:text-base flex items-center gap-1.5">
                    Eva invents new languages
                    <Sparkles className="h-3.5 w-3.5 text-amber-300/80" />
                  </p>
                  <p className="text-violet-200/70 text-xs md:text-sm mt-1 leading-snug">
                    She builds her own writing systems, words, and grammar, then chats with you in them. Try the public Glyph studio, no account needed.
                  </p>
                </div>
              </div>
            </a>
            <div className="flex items-center gap-2 justify-center md:justify-start text-violet-200/70 text-sm" data-testid="text-trust-indicator">
              <Zap className="h-4 w-4 text-amber-400/70" />
              <span>50 free credits to start</span>
            </div>
          </div>
        </div>
        <div className="flex-1 flex items-center justify-center bg-background p-8 md:p-16">
          <div className="w-full max-w-sm">
            <div className="mb-8 text-center">
              <div className="w-20 h-20 mx-auto rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center mb-6 shadow-[0_0_30px_rgba(139,92,246,0.3)]">
                <span className="text-white font-bold text-2xl font-serif">Ψ</span>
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
                    className="text-primary hover:text-primary/80 font-medium"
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
                    className="text-primary hover:text-primary/80 font-medium"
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
    </>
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
  // Hide on pages whose own header sits in the top-right and would be
  // covered by the floating credit/avatar/logout pill.
  if (
    location === "/conlang-keyboard" ||
    location === "/conlang-voice" ||
    location === "/conlang-studio"
  ) return null;

  return (
    <div className="fixed top-3 right-3 z-50 flex items-center gap-2" data-testid="credit-display">
      <OffGridToggle />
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

// Floating "Eva messaged you" indicator. Shows on every authenticated page
// except the chat itself (where the message is already visible and the badge is
// cleared on view). Tapping it clears the unread badge and goes to the chat.
function EvaInboxIndicator() {
  const { unreadCount, preview, markRead } = useEvaInbox();
  const [location, navigate] = useLocation();

  if (location === "/") return null;
  if (unreadCount <= 0) return null;

  const open = () => {
    markRead();
    navigate("/");
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-[20rem]" data-testid="eva-inbox-indicator">
      <button
        type="button"
        onClick={open}
        className="group flex items-start gap-3 rounded-xl border border-violet-400/30 bg-background/95 backdrop-blur shadow-lg px-4 py-3 text-left hover:border-violet-300/50 transition-colors"
        data-testid="button-open-eva-message"
      >
        <div className="relative shrink-0">
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center">
            <MessageCircle className="h-4 w-4 text-white" />
          </div>
          <span
            className="absolute -top-1.5 -right-1.5 min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-red-500 text-white text-[0.65rem] font-bold flex items-center justify-center"
            data-testid="badge-eva-unread"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">Eva messaged you</p>
          {preview && (
            <p className="text-xs text-muted-foreground truncate max-w-[14rem]" data-testid="text-eva-preview">
              {preview}
            </p>
          )}
        </div>
      </button>
    </div>
  );
}

function App() {
  const { user, isLoading } = useAuth();
  const [location] = useLocation();

  // Glyph and the public chat rooms render BEFORE we look at auth — they
  // are intentionally accessible without a PSISHIFT account so anyone with
  // a shared URL can join, build their own conlang, and start chatting.
  if (isPublicPath(location)) {
    return <PublicRouter />;
  }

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
      <EvaInboxIndicator />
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
  return (
    <EvaInboxProvider>
      <App />
    </EvaInboxProvider>
  );
}

export default AppWrapper;
