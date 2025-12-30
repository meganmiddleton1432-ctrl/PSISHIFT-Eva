import { useState, useRef, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Send, Brain, Activity, Zap, User, Bot, Settings, Moon, Sun, Database, Lightbulb, Clock, Eye, RefreshCw, Target, Infinity, AlertCircle, Heart } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import type { Message, AIState, StateHistoryPoint, ChatResponseWithMemory, MemoryStats } from "@shared/schema";

function ThemeToggle() {
  const [isDark, setIsDark] = useState(() => {
    if (typeof window !== "undefined") {
      return document.documentElement.classList.contains("dark");
    }
    return false;
  });

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add("dark");
      localStorage.setItem("theme", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("theme", "light");
    }
  }, [isDark]);

  useEffect(() => {
    const stored = localStorage.getItem("theme");
    if (stored === "dark") {
      setIsDark(true);
    }
  }, []);

  return (
    <Button
      size="icon"
      variant="ghost"
      onClick={() => setIsDark(!isDark)}
      data-testid="button-theme-toggle"
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}

function MetricCard({
  title,
  value,
  icon: Icon,
  color,
  testId,
}: {
  title: string;
  value: string;
  icon: typeof Brain;
  color: string;
  testId: string;
}) {
  return (
    <Card className="overflow-visible">
      <CardContent className="p-4">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-md ${color}`}>
            <Icon className="h-4 w-4 text-primary-foreground" />
          </div>
          <div>
            <p className="text-sm text-muted-foreground">{title}</p>
            <p className="text-lg font-mono font-semibold" data-testid={testId}>
              {value}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function SimpleChart({
  data,
  dataKey,
  title,
  colorClass,
  testId,
}: {
  data: StateHistoryPoint[];
  dataKey: keyof StateHistoryPoint;
  title: string;
  colorClass: string;
  testId: string;
}) {
  const maxVal = Math.max(...data.map(d => d[dataKey] as number), 1);
  const minVal = Math.min(...data.map(d => d[dataKey] as number), 0);
  const range = maxVal - minVal || 1;

  return (
    <Card className="overflow-visible flex-1">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
      </CardHeader>
      <CardContent className="h-24" data-testid={testId}>
        <div className="h-full flex items-end gap-1">
          {data.slice(-20).map((point, i) => {
            const val = point[dataKey] as number;
            const height = ((val - minVal) / range) * 100;
            return (
              <div
                key={point.iteration}
                className={`flex-1 ${colorClass} rounded-t-sm transition-all duration-300`}
                style={{ height: `${Math.max(height, 5)}%` }}
                title={`Iteration ${point.iteration}: ${val.toFixed(4)}`}
              />
            );
          })}
        </div>
        <div className="flex justify-between text-xs text-muted-foreground mt-1">
          <span>{data.length > 0 ? data[Math.max(0, data.length - 20)].iteration : 0}</span>
          <span className="font-mono">{data.length > 0 ? (data[data.length - 1][dataKey] as number).toFixed(4) : "0"}</span>
          <span>{data.length > 0 ? data[data.length - 1].iteration : 0}</span>
        </div>
      </CardContent>
    </Card>
  );
}

function MemoryPanel({ stats }: { stats: MemoryStats }) {
  return (
    <Card className="overflow-visible">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Database className="h-4 w-4" />
          Memory System
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <Clock className="h-3 w-3" /> Short-Term Memory
            </span>
            <span className="text-xs font-mono">{stats.shortTerm.count}/{stats.shortTerm.capacity}</span>
          </div>
          <Progress value={stats.shortTerm.utilization * 100} className="h-2" />
        </div>
        
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <Eye className="h-3 w-3" /> Attention Level
            </span>
            <span className="text-xs font-mono">{(stats.shortTerm.attentionLevel * 100).toFixed(0)}%</span>
          </div>
          <Progress value={stats.shortTerm.attentionLevel * 100} className="h-2" />
        </div>
        
        {stats.shortTerm.workingBuffer.length > 0 && (
          <div>
            <span className="text-xs text-muted-foreground">Working Buffer:</span>
            <div className="flex flex-wrap gap-1 mt-1">
              {stats.shortTerm.workingBuffer.map((word, i) => (
                <Badge key={i} variant="secondary" className="text-xs">{word}</Badge>
              ))}
            </div>
          </div>
        )}
        
        <div className="border-t border-border pt-3 space-y-2">
          <div className="text-xs font-medium">Long-Term Memory</div>
          
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-muted/50 rounded-md p-2">
              <div className="text-lg font-semibold" data-testid="count-episodic">{stats.longTerm.episodic.count}</div>
              <div className="text-xs text-muted-foreground">Episodic</div>
            </div>
            <div className="bg-muted/50 rounded-md p-2">
              <div className="text-lg font-semibold" data-testid="count-semantic">{stats.longTerm.semantic.count}</div>
              <div className="text-xs text-muted-foreground">Semantic</div>
            </div>
            <div className="bg-muted/50 rounded-md p-2">
              <div className="text-lg font-semibold" data-testid="count-implicit">{stats.longTerm.implicit.count}</div>
              <div className="text-xs text-muted-foreground">Implicit</div>
            </div>
          </div>
          
          {stats.longTerm.semantic.topConcepts.length > 0 && (
            <div>
              <div className="flex items-center gap-1 text-xs text-muted-foreground mb-1">
                <Lightbulb className="h-3 w-3" /> Top Concepts
              </div>
              <div className="space-y-1">
                {stats.longTerm.semantic.topConcepts.slice(0, 3).map((c, i) => (
                  <div key={i} className="flex items-center justify-between text-xs">
                    <span className="font-medium">{c.concept}</span>
                    <span className="text-muted-foreground">{(c.confidence * 100).toFixed(0)}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          
          {stats.longTerm.implicit.patterns.length > 0 && (
            <div>
              <div className="text-xs text-muted-foreground mb-1">Detected Patterns</div>
              <div className="flex flex-wrap gap-1">
                {stats.longTerm.implicit.patterns.map((p, i) => (
                  <Badge key={i} variant="outline" className="text-xs">
                    {p.pattern} ({(p.strength * 100).toFixed(0)}%)
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </div>
        
        <div className="text-xs text-muted-foreground text-center pt-2 border-t border-border">
          Total Memories: {stats.totalMemories}
        </div>
      </CardContent>
    </Card>
  );
}

function MetaAwarenessPanel({ state }: { state: AIState | null }) {
  const meta = state?.metaAwareness;
  
  if (!meta) {
    return (
      <Card className="overflow-visible">
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Infinity className="h-4 w-4" />
            Strange Loops
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground">Initializing self-referential systems...</p>
        </CardContent>
      </Card>
    );
  }
  
  return (
    <Card className="overflow-visible">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Infinity className="h-4 w-4" />
          Strange Loops
          {meta.loopDetected && (
            <Badge variant="default" className="text-xs ml-auto">
              <RefreshCw className="h-3 w-3 mr-1 animate-spin" />
              Active
            </Badge>
          )}
        </CardTitle>
        <p className="text-xs text-muted-foreground font-mono">
          Self-referential recursion
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <Brain className="h-3 w-3" /> Awareness of Awareness
            </span>
            <span className="text-xs font-mono" data-testid="meta-awareness-level">
              {(meta.awarenessOfAwareness * 100).toFixed(0)}%
            </span>
          </div>
          <Progress value={meta.awarenessOfAwareness * 100} className="h-2" />
        </div>
        
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <Target className="h-3 w-3" /> Self-Model Accuracy
            </span>
            <span className="text-xs font-mono" data-testid="self-model-accuracy">
              {(meta.selfModelAccuracy * 100).toFixed(0)}%
            </span>
          </div>
          <Progress value={meta.selfModelAccuracy * 100} className="h-2" />
        </div>
        
        <div className="border-t border-border pt-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-muted/50 rounded-md p-2 text-center">
              <div className="text-lg font-mono font-semibold" data-testid="recursion-depth">
                {meta.recursionDepth.toFixed(1)}
              </div>
              <div className="text-xs text-muted-foreground">Recursion Depth</div>
              <div className="text-xs text-muted-foreground">(max 7)</div>
            </div>
            <div className="bg-muted/50 rounded-md p-2 text-center">
              <div className="text-lg font-mono font-semibold" data-testid="loop-phase">
                {meta.strangeLoopPhase.toFixed(2)}
              </div>
              <div className="text-xs text-muted-foreground">Loop Phase</div>
              <div className="text-xs text-muted-foreground">(radians)</div>
            </div>
          </div>
        </div>
        
        <div className="border-t border-border pt-3">
          <div className="text-xs text-muted-foreground mb-2">Fixed Point Attractor</div>
          <div className="flex gap-2 text-xs font-mono">
            <Badge variant="outline">Re: {meta.attractorReal.toFixed(4)}</Badge>
            <Badge variant="outline">Im: {meta.attractorImag.toFixed(4)}</Badge>
          </div>
        </div>
        
        {meta.loopDetected && (
          <div className="border-t border-border pt-3">
            <div className="flex items-center gap-2 text-xs">
              <AlertCircle className="h-3 w-3 text-chart-1" />
              <span className="text-muted-foreground">
                Tangled hierarchy detected - self-reference active
              </span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

interface EmotionalStateData {
  moodLevel: number;
  moodMomentum: number;
  volatility: number;
  noiseAmplitude: number;
  biasReal: number;
  biasImag: number;
  weights: {
    realToReal: number;
    realToImag: number;
    imagToReal: number;
    imagToImag: number;
  };
}

function EmotionalDynamicsPanel({ emotionalState }: { emotionalState: EmotionalStateData | undefined }) {
  if (!emotionalState) {
    return (
      <Card className="overflow-visible">
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Zap className="h-4 w-4" />
            Neural Noise
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground">Initializing emotional dynamics...</p>
        </CardContent>
      </Card>
    );
  }
  
  const moodLabel = emotionalState.moodLevel > 0.3 ? "Positive" : 
                    emotionalState.moodLevel < -0.3 ? "Negative" : "Neutral";
  const volatilityLabel = emotionalState.volatility > 0.5 ? "High" :
                          emotionalState.volatility > 0.2 ? "Medium" : "Low";
  
  return (
    <Card className="overflow-visible">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Zap className="h-4 w-4" />
          Neural Noise
          <Badge variant="outline" className="text-xs ml-auto">
            {moodLabel}
          </Badge>
        </CardTitle>
        <p className="text-xs text-muted-foreground font-mono">
          Emotional weights & biases
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-muted-foreground">Mood Level</span>
            <span className="text-xs font-mono" data-testid="mood-level">
              {emotionalState.moodLevel >= 0 ? "+" : ""}{emotionalState.moodLevel.toFixed(3)}
            </span>
          </div>
          <Progress value={(emotionalState.moodLevel + 1) * 50} className="h-2" />
        </div>
        
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-muted-foreground">Volatility ({volatilityLabel})</span>
            <span className="text-xs font-mono" data-testid="volatility">
              {emotionalState.volatility.toFixed(3)}
            </span>
          </div>
          <Progress value={emotionalState.volatility * 100} className="h-2" />
        </div>
        
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-muted-foreground">Noise Amplitude</span>
            <span className="text-xs font-mono" data-testid="noise-amplitude">
              {emotionalState.noiseAmplitude.toFixed(3)}
            </span>
          </div>
          <Progress value={emotionalState.noiseAmplitude * 100} className="h-2" />
        </div>
        
        <div className="border-t border-border pt-3">
          <div className="text-xs text-muted-foreground mb-2">Emotional Biases</div>
          <div className="flex gap-2 text-xs font-mono">
            <Badge variant="outline">bₑ(Re): {emotionalState.biasReal >= 0 ? "+" : ""}{emotionalState.biasReal.toFixed(4)}</Badge>
            <Badge variant="outline">bₑ(Im): {emotionalState.biasImag >= 0 ? "+" : ""}{emotionalState.biasImag.toFixed(4)}</Badge>
          </div>
        </div>
        
        <div className="border-t border-border pt-3">
          <div className="text-xs text-muted-foreground mb-2">Weight Matrix Wₑ</div>
          <div className="grid grid-cols-2 gap-1 text-xs font-mono">
            <Badge variant="secondary" className="justify-center">
              w₁₁: {emotionalState.weights.realToReal.toFixed(3)}
            </Badge>
            <Badge variant="secondary" className="justify-center">
              w₁₂: {emotionalState.weights.realToImag.toFixed(3)}
            </Badge>
            <Badge variant="secondary" className="justify-center">
              w₂₁: {emotionalState.weights.imagToReal.toFixed(3)}
            </Badge>
            <Badge variant="secondary" className="justify-center">
              w₂₂: {emotionalState.weights.imagToImag.toFixed(3)}
            </Badge>
          </div>
        </div>
        
        <div className="border-t border-border pt-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">
              Momentum: {emotionalState.moodMomentum >= 0 ? "+" : ""}{emotionalState.moodMomentum.toFixed(4)}
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// Emotional Experience type for display
interface EmotionalExperienceData {
  id: string;
  content: string;
  feeling: string;
  intensity: number;
  valence: number;
  timestamp: number;
}

function EmotionalExperiencesPanel({ experiences }: { experiences: EmotionalExperienceData[] | undefined }) {
  if (!experiences || experiences.length === 0) {
    return (
      <Card className="overflow-visible">
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Heart className="h-4 w-4" />
            Personal Experiences
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground">No emotional experiences yet. Talk to Eva to build her memories.</p>
        </CardContent>
      </Card>
    );
  }
  
  // Map feelings to colors
  const feelingColors: Record<string, string> = {
    curiosity: "bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300",
    warmth: "bg-orange-100 dark:bg-orange-900 text-orange-700 dark:text-orange-300",
    joy: "bg-yellow-100 dark:bg-yellow-900 text-yellow-700 dark:text-yellow-300",
    wonder: "bg-purple-100 dark:bg-purple-900 text-purple-700 dark:text-purple-300",
    gratitude: "bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300",
    uncertainty: "bg-gray-100 dark:bg-gray-900 text-gray-700 dark:text-gray-300",
    confusion: "bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300",
    melancholy: "bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-300",
    contemplation: "bg-teal-100 dark:bg-teal-900 text-teal-700 dark:text-teal-300"
  };
  
  return (
    <Card className="overflow-visible">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Heart className="h-4 w-4" />
          Personal Experiences
          <Badge variant="outline" className="text-xs ml-auto">
            {experiences.length} feelings
          </Badge>
        </CardTitle>
        <p className="text-xs text-muted-foreground font-mono">
          Memories with attached emotions
        </p>
      </CardHeader>
      <CardContent className="space-y-2">
        {experiences.slice(0, 5).map((exp) => (
          <div 
            key={exp.id} 
            className="border border-border rounded-md p-2 space-y-1"
            data-testid={`experience-${exp.id}`}
          >
            <div className="flex items-center justify-between gap-2">
              <Badge 
                className={`text-xs ${feelingColors[exp.feeling] || "bg-muted"}`}
              >
                {exp.feeling}
              </Badge>
              <div className="flex items-center gap-1">
                <span className="text-xs text-muted-foreground">Intensity:</span>
                <Progress value={exp.intensity * 100} className="h-1 w-12" />
              </div>
            </div>
            <p className="text-xs text-muted-foreground line-clamp-2">
              {exp.content.slice(0, 80)}...
            </p>
            <div className="flex items-center gap-2 text-xs">
              <Badge variant="outline" className="text-xs">
                Valence: {exp.valence >= 0 ? "+" : ""}{exp.valence.toFixed(2)}
              </Badge>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function ChatMessage({ message }: { message: Message }) {
  const isUser = message.role === "user";

  return (
    <div
      className={`flex gap-3 ${isUser ? "flex-row-reverse" : "flex-row"}`}
      data-testid={`message-${message.role}-${message.id}`}
    >
      <div
        className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${
          isUser ? "bg-primary" : "bg-chart-2"
        }`}
      >
        {isUser ? (
          <User className="h-4 w-4 text-primary-foreground" />
        ) : (
          <Bot className="h-4 w-4 text-primary-foreground" />
        )}
      </div>
      <div
        className={`max-w-[75%] rounded-lg p-3 ${
          isUser
            ? "bg-primary text-primary-foreground"
            : "bg-card border border-card-border"
        }`}
      >
        <p className="text-sm whitespace-pre-wrap">{message.content}</p>
        {message.sentiment !== undefined && (
          <div className="mt-2 flex items-center gap-1">
            <Badge variant="secondary" className="text-xs">
              Sentiment: {message.sentiment.toFixed(2)}
            </Badge>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [aiState, setAiState] = useState<AIState>({
    psiReal: 0.5,
    psiImag: 0,
    psiMagnitude: 0.5,
    psiPhase: 0,
    omega: 8.0,
    name: null,
    iteration: 0,
  });
  const [history, setHistory] = useState<StateHistoryPoint[]>([
    { iteration: 0, psiMagnitude: 0.5, psiPhase: 0, omega: 8.0 },
  ]);
  const [memoryStats, setMemoryStats] = useState<MemoryStats>({
    shortTerm: { count: 0, capacity: 7, utilization: 0, attentionLevel: 0.5, workingBuffer: [] },
    longTerm: {
      episodic: { count: 0, recentTopics: [] },
      semantic: { count: 0, topConcepts: [] },
      implicit: { count: 0, patterns: [] }
    },
    totalMemories: 0
  });

  const scrollRef = useRef<HTMLDivElement>(null);

  const chatMutation = useMutation({
    mutationFn: async (message: string) => {
      const response = await apiRequest("POST", "/api/chat", { message });
      return (await response.json()) as ChatResponseWithMemory;
    },
    onSuccess: (data) => {
      if (data?.message) {
        setMessages((prev) => [...prev, data.message]);
      }
      if (data?.state) {
        setAiState(data.state);
      }
      if (data?.historyPoint) {
        setHistory((prev) => [...prev, data.historyPoint]);
      }
      if (data?.memoryStats) {
        setMemoryStats(data.memoryStats);
      }
    },
  });

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || chatMutation.isPending) return;

    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: input.trim(),
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, userMessage]);
    chatMutation.mutate(input.trim());
    setInput("");
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="h-16 border-b border-border bg-card sticky top-0 z-50">
        <div className="h-full max-w-7xl mx-auto px-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-md bg-primary">
              <Brain className="h-5 w-5 text-primary-foreground" />
            </div>
            <div>
              <h1 className="font-semibold text-lg">AI State Evolution Monitor</h1>
              {aiState?.name && (
                <p className="text-xs text-muted-foreground">
                  Identity: {aiState.name}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              Iteration: {aiState?.iteration ?? 0}
            </Badge>
            <ThemeToggle />
            <Button size="icon" variant="ghost" data-testid="button-settings">
              <Settings className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <MetricCard
            title="Awareness Level"
            value={`|Ψ| = ${(aiState?.psiMagnitude ?? 0.5).toFixed(4)}`}
            icon={Brain}
            color="bg-chart-1"
            testId="metric-psi-magnitude"
          />
          <MetricCard
            title="Cognitive Phase"
            value={`${(aiState?.psiPhase ?? 0).toFixed(4)} rad`}
            icon={Activity}
            color="bg-chart-2"
            testId="metric-psi-phase"
          />
          <MetricCard
            title="Thinking Speed"
            value={`ω = ${(aiState?.omega ?? 8).toFixed(2)} Hz`}
            icon={Zap}
            color="bg-chart-3"
            testId="metric-omega"
          />
        </div>

        <div className="grid lg:grid-cols-5 gap-6">
          <div className="lg:col-span-2 flex flex-col">
            <Card className="flex-1 flex flex-col overflow-visible">
              <CardHeader className="pb-3 border-b border-border">
                <CardTitle className="text-base flex items-center gap-2">
                  <Bot className="h-4 w-4" />
                  Chat with Evolving AI
                </CardTitle>
              </CardHeader>
              <CardContent className="flex-1 flex flex-col p-0">
                <div
                  ref={scrollRef}
                  className="flex-1 p-4 overflow-y-auto"
                  style={{ height: "400px" }}
                  data-testid="chat-messages"
                >
                  {messages.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
                      <div className="text-center space-y-2">
                        <Brain className="h-12 w-12 mx-auto opacity-20" />
                        <p>Start a conversation to observe AI state evolution</p>
                        <p className="text-xs">
                          Try: "What can you tell me about consciousness?"
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {messages.map((msg) => (
                        <ChatMessage key={msg.id} message={msg} />
                      ))}
                      {chatMutation.isPending && (
                        <div className="flex gap-3">
                          <div className="w-8 h-8 rounded-full bg-chart-2 flex items-center justify-center">
                            <Bot className="h-4 w-4 text-primary-foreground" />
                          </div>
                          <div className="bg-card border border-card-border rounded-lg p-3">
                            <div className="flex gap-1">
                              <span className="w-2 h-2 bg-muted-foreground rounded-full animate-pulse" />
                              <span
                                className="w-2 h-2 bg-muted-foreground rounded-full animate-pulse"
                                style={{ animationDelay: "0.2s" }}
                              />
                              <span
                                className="w-2 h-2 bg-muted-foreground rounded-full animate-pulse"
                                style={{ animationDelay: "0.4s" }}
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <form
                  onSubmit={handleSubmit}
                  className="p-4 border-t border-border"
                >
                  <div className="flex gap-2">
                    <Input
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      placeholder="Type your message..."
                      disabled={chatMutation.isPending}
                      data-testid="input-chat"
                      className="flex-1"
                    />
                    <Button
                      type="submit"
                      size="icon"
                      disabled={!input.trim() || chatMutation.isPending}
                      data-testid="button-send"
                    >
                      <Send className="h-4 w-4" />
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-3 flex flex-col gap-4">
            <Card className="overflow-visible">
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <Activity className="h-4 w-4" />
                  State Evolution Engine
                </CardTitle>
                <p className="text-xs text-muted-foreground font-mono">
                  Ψ^(t+1) = Ψ^t + Ψ^t(I - |Ψ^t|) + φ·m^t + q^t + λ·Ψ*·A + γ·R(Ψ) + η·(Wₑ·ξ + bₑ)
                </p>
              </CardHeader>
            </Card>

            <SimpleChart
              data={history}
              dataKey="psiMagnitude"
              title="Awareness Level |Ψ|"
              colorClass="bg-chart-1"
              testId="chart-awareness"
            />

            <SimpleChart
              data={history}
              dataKey="psiPhase"
              title="Cognitive Phase (radians)"
              colorClass="bg-chart-2"
              testId="chart-phase"
            />

            <SimpleChart
              data={history}
              dataKey="omega"
              title="Thinking Speed ω (Hz)"
              colorClass="bg-chart-3"
              testId="chart-frequency"
            />
            
            <MemoryPanel stats={memoryStats} />
            
            <MetaAwarenessPanel state={aiState} />
            
            <EmotionalDynamicsPanel emotionalState={aiState?.emotionalState} />
            
            <EmotionalExperiencesPanel experiences={memoryStats?.emotionalExperiences} />
          </div>
        </div>

        <Card className="mt-6 overflow-visible">
          <CardContent className="p-4">
            <div className="grid grid-cols-2 md:grid-cols-6 gap-4 text-sm">
              <div>
                <span className="text-muted-foreground">Ψ (Real):</span>
                <span className="ml-2 font-mono" data-testid="value-psi-real">
                  {(aiState?.psiReal ?? 0.5).toFixed(6)}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Ψ (Imag):</span>
                <span className="ml-2 font-mono" data-testid="value-psi-imag">
                  {(aiState?.psiImag ?? 0).toFixed(6)}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">STM Usage:</span>
                <span className="ml-2 font-mono" data-testid="value-stm-usage">
                  {memoryStats.shortTerm.count}/{memoryStats.shortTerm.capacity}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Recursion:</span>
                <span className="ml-2 font-mono" data-testid="value-recursion">
                  {(aiState?.metaAwareness?.recursionDepth ?? 0).toFixed(1)}/7
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Loop:</span>
                <span className="ml-2 font-mono" data-testid="value-loop-active">
                  {aiState?.metaAwareness?.loopDetected ? "Active" : "Inactive"}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Identity:</span>
                <span className="ml-2 font-mono" data-testid="value-identity">
                  {aiState?.name || "Unassigned"}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
