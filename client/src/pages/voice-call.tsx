import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Phone, PhoneOff, Mic, MicOff, Loader2, Volume2 } from "lucide-react";

type Voice = { voice_id: string; name: string; labels?: Record<string, string>; category?: string | null };
type CallState = "idle" | "connecting" | "listening" | "thinking" | "speaking";

const LANGUAGES: { code: string; label: string; bcp47: string }[] = [
  { code: "auto", label: "Any language (Eva detects)", bcp47: "en-US" },
  { code: "es", label: "Spanish", bcp47: "es-ES" },
  { code: "fr", label: "French", bcp47: "fr-FR" },
  { code: "de", label: "German", bcp47: "de-DE" },
  { code: "it", label: "Italian", bcp47: "it-IT" },
  { code: "pt", label: "Portuguese", bcp47: "pt-BR" },
  { code: "ja", label: "Japanese", bcp47: "ja-JP" },
  { code: "ko", label: "Korean", bcp47: "ko-KR" },
  { code: "zh", label: "Mandarin Chinese", bcp47: "zh-CN" },
  { code: "ar", label: "Arabic", bcp47: "ar-SA" },
  { code: "hi", label: "Hindi", bcp47: "hi-IN" },
  { code: "ru", label: "Russian", bcp47: "ru-RU" },
  { code: "nl", label: "Dutch", bcp47: "nl-NL" },
  { code: "tr", label: "Turkish", bcp47: "tr-TR" },
  { code: "pl", label: "Polish", bcp47: "pl-PL" },
  { code: "sv", label: "Swedish", bcp47: "sv-SE" },
  { code: "en", label: "English", bcp47: "en-US" },
];

const LEVELS = [
  { code: "A1", label: "Beginner (A1)" },
  { code: "A2", label: "Elementary (A2)" },
  { code: "B1", label: "Intermediate (B1)" },
  { code: "B2", label: "Upper-intermediate (B2)" },
  { code: "C1", label: "Advanced (C1)" },
  { code: "C2", label: "Fluent (C2)" },
];

type Turn = { role: "user" | "eva"; text: string; at: number };

export default function VoiceCall() {
  const { toast } = useToast();
  const [language, setLanguage] = useState<string>("es");
  const [level, setLevel] = useState<string>("A2");
  const [voiceId, setVoiceId] = useState<string>("21m00Tcm4TlvDq8ikWAM");
  const [state, setState] = useState<CallState>("idle");
  const [transcript, setTranscript] = useState<string>("");
  const [evaCaption, setEvaCaption] = useState<string>("");
  const [heardSomething, setHeardSomething] = useState(false);
  const [history, setHistory] = useState<Turn[]>([]);
  const [muted, setMuted] = useState(false);

  const recRef = useRef<any>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const audioUnlockedRef = useRef(false);

  function unlockAudio() {
    if (audioUnlockedRef.current) return;
    try {
      const a = new Audio();
      a.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
      a.volume = 0;
      const p = a.play();
      if (p && typeof p.then === "function") {
        p.then(() => { audioUnlockedRef.current = true; a.pause(); }).catch(() => {});
      } else {
        audioUnlockedRef.current = true;
      }
      audioRef.current = a;
    } catch {}
  }
  const stateRef = useRef<CallState>("idle");
  const mutedRef = useRef(false);
  const finalBufferRef = useRef<string>("");
  const silenceTimerRef = useRef<number | null>(null);
  const historyRef = useRef<Turn[]>([]);

  function safeStartRec() {
    if (mutedRef.current) return;
    if (stateRef.current === "idle") return;
    if (!recRef.current) return;
    try { recRef.current.start(); } catch (e: any) {
      if (e?.name !== "InvalidStateError") console.warn("[VoiceCall] start failed", e);
    }
  }
  function safeStopRec() {
    try { recRef.current?.stop(); } catch {}
  }
  function revokeAudio() {
    if (audioUrlRef.current) {
      try { URL.revokeObjectURL(audioUrlRef.current); } catch {}
      audioUrlRef.current = null;
    }
  }

  useEffect(() => { stateRef.current = state; }, [state]);
  useEffect(() => {
    mutedRef.current = muted;
    if (muted) {
      if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
      finalBufferRef.current = "";
      setTranscript("");
      safeStopRec();
    } else if (stateRef.current === "listening") {
      safeStartRec();
    }
  }, [muted]);
  useEffect(() => { historyRef.current = history; }, [history]);

  const { data: voicesData } = useQuery<{ voices: Voice[] }>({
    queryKey: ["/api/tts/elevenlabs/voices"],
    staleTime: 1000 * 60 * 10,
  });

  const selectedLang = LANGUAGES.find(l => l.code === language) ?? LANGUAGES[0];

  useEffect(() => () => endCall(), []);

  function buildTutorPrompt(userText: string): string {
    const target = language === "auto" ? "whatever language the student speaks to you in" : selectedLang.label;
    const sys = [
      `You are Eva, a warm, patient bilingual language tutor on a live voice call.`,
      `Target language: ${target}. Student's level: ${level}.`,
      `Speak ONLY in the target language (never English explanations unless the student is clearly confused or asks).`,
      `Reply like a real human friend: short turns (1 to 3 sentences), natural contractions, light filler (well, hmm, okay), and reactions.`,
      `Gently correct mistakes by repeating the right form, then continue the conversation. Never lecture.`,
      `Keep the conversation moving by asking back a small question.`,
      `Do not use emojis, markdown, code blocks, or stage directions. Plain spoken sentences only, as if speaking on the phone.`,
      `Keep replies under 60 words.`,
    ].join(" ");
    return `[Tutor session]\n${sys}\n\nStudent said: ${userText}`;
  }

  function pickRecognitionLang(): string {
    return selectedLang.bcp47;
  }

  async function startCall() {
    unlockAudio();
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      toast({ title: "Voice not supported", description: "Try Chrome, Edge, or Safari on iOS 14+.", variant: "destructive" });
      return;
    }

    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as any).MSStream;
    const rec = new SR();
    rec.continuous = !isIOS;
    rec.interimResults = true;
    rec.lang = pickRecognitionLang();
    recRef.current = rec;
    try { rec.start(); } catch (e) { console.warn("[VoiceCall] initial start failed", e); }

    setState("connecting");
    try {
      await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      toast({ title: "Microphone blocked", description: "Allow microphone access and try again.", variant: "destructive" });
      try { rec.stop(); } catch {}
      setState("idle");
      return;
    }
    rec.onresult = (ev: any) => {
      if (mutedRef.current || stateRef.current !== "listening") return;
      let interim = "";
      let finalChunk = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r.isFinal) finalChunk += r[0].transcript;
        else interim += r[0].transcript;
      }
      if (finalChunk || interim) setHeardSomething(true);
      if (finalChunk) {
        finalBufferRef.current += " " + finalChunk;
        setTranscript(finalBufferRef.current.trim());
        scheduleEndOfTurn();
      } else if (interim) {
        setTranscript((finalBufferRef.current + " " + interim).trim());
        scheduleEndOfTurn();
      }
    };
    rec.onaudiostart = () => { console.log("[VoiceCall] mic audio started"); };
    rec.onspeechstart = () => { console.log("[VoiceCall] speech detected"); setHeardSomething(true); };
    rec.onerror = (e: any) => {
      if (e?.error === "no-speech" || e?.error === "aborted") return;
      console.warn("[VoiceCall] recognition error", e?.error);
      if (e?.error === "not-allowed" || e?.error === "service-not-allowed") {
        toast({ title: "Microphone blocked", description: "Allow mic access in your browser settings.", variant: "destructive" });
      } else if (e?.error === "language-not-supported") {
        toast({ title: "Language not supported by mic", description: "Your browser cannot recognize that language. Try English or Spanish.", variant: "destructive" });
      }
    };
    rec.onend = () => {
      if ((stateRef.current === "listening" || stateRef.current === "connecting") && !mutedRef.current) {
        setTimeout(() => safeStartRec(), 200);
      }
    };
    setState("speaking");
    try { rec.stop(); } catch {}
    await speakEva(language === "auto"
      ? "Hi! I'm Eva. What would you like to practice today?"
      : selectedLang.code === "es" ? "¡Hola! Soy Eva, tu tutora. ¿De qué te gustaría hablar hoy?"
      : selectedLang.code === "fr" ? "Salut ! Je suis Eva, ta tutrice. De quoi veux-tu parler aujourd'hui ?"
      : selectedLang.code === "de" ? "Hallo! Ich bin Eva, deine Tutorin. Worüber möchtest du heute sprechen?"
      : selectedLang.code === "it" ? "Ciao! Sono Eva, la tua tutor. Di cosa vuoi parlare oggi?"
      : selectedLang.code === "pt" ? "Oi! Eu sou a Eva, sua tutora. Sobre o que você quer conversar hoje?"
      : selectedLang.code === "ja" ? "こんにちは!エヴァです。今日は何を話したい?"
      : selectedLang.code === "ko" ? "안녕! 나는 에바야. 오늘은 뭐에 대해 이야기하고 싶어?"
      : selectedLang.code === "zh" ? "你好!我是 Eva。今天想聊什么?"
      : selectedLang.code === "ar" ? "مرحبا! أنا إيفا. عمّ تودّ التحدث اليوم؟"
      : selectedLang.code === "hi" ? "नमस्ते! मैं इवा हूँ। आज आप किस बारे में बात करना चाहेंगे?"
      : selectedLang.code === "ru" ? "Привет! Я Ева. О чём поговорим сегодня?"
      : "Hi! I'm Eva. What would you like to talk about today?");
    setState("listening");
    setTimeout(() => safeStartRec(), 100);
  }

  function scheduleEndOfTurn() {
    if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
    silenceTimerRef.current = window.setTimeout(() => {
      if (mutedRef.current || stateRef.current !== "listening") return;
      const text = finalBufferRef.current.trim();
      if (text.length >= 2) {
        finalBufferRef.current = "";
        setTranscript("");
        handleUserTurn(text);
      }
    }, 1200);
  }

  async function handleUserTurn(userText: string) {
    setHistory(h => [...h, { role: "user", text: userText, at: Date.now() }]);
    setState("thinking");
    safeStopRec();
    try {
      const chatHistory = historyRef.current.slice(-8).map(t => ({
        role: t.role === "user" ? "user" : "assistant",
        content: t.text,
      }));
      const r = await apiRequest("POST", "/api/chat", {
        message: buildTutorPrompt(userText),
        history: chatHistory,
      });
      const data = await r.json();
      const reply = String(
        data?.message?.content ??
        (typeof data?.message === "string" ? data.message : "") ??
        data?.response ??
        data?.text ??
        ""
      ).trim();
      if (!reply) throw new Error("Empty response");
      setHistory(h => [...h, { role: "eva", text: reply, at: Date.now() }]);
      await speakEva(reply);
    } catch (e: any) {
      toast({ title: "Connection hiccup", description: e?.message ?? "Try again.", variant: "destructive" });
      setState("listening");
      safeStartRec();
    }
  }

  async function speakEva(text: string) {
    setState("speaking");
    setEvaCaption(text);
    safeStopRec();
    revokeAudio();
    try {
      const r = await fetch("/api/tts/elevenlabs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ text, voiceId, modelId: "eleven_multilingual_v2" }),
      });
      if (!r.ok) {
        const errText = await r.text().catch(() => "");
        const isQuota = errText.includes("quota_exceeded") || r.status === 401;
        if (isQuota) {
          toast({
            title: "ElevenLabs out of credits",
            description: "Eva can still chat in the box below, but cannot speak until credits refresh.",
            variant: "destructive",
          });
        }
        throw new Error("TTS failed");
      }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      audioUrlRef.current = url;
      const audio = audioRef.current ?? new Audio();
      audioRef.current = audio;
      audio.src = url;
      audio.volume = 1;
      await new Promise<void>((resolve) => {
        const done = () => { revokeAudio(); resolve(); };
        audio.onended = done;
        audio.onerror = done;
        const p = audio.play();
        if (p && typeof p.then === "function") {
          p.catch((err) => {
            console.warn("[VoiceCall] audio.play blocked:", err?.name, err?.message);
            toast({
              title: "Audio blocked",
              description: "Your browser blocked autoplay. Tap the green call button again or check site sound permissions.",
              variant: "destructive",
            });
            done();
          });
        }
      });
    } catch (e: any) {
      console.warn("[VoiceCall] speak failed", e);
      revokeAudio();
    } finally {
      if (stateRef.current !== "idle") {
        setState("listening");
        setTimeout(() => safeStartRec(), 150);
      }
    }
  }

  function endCall() {
    if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
    setState("idle");
    safeStopRec();
    try { recRef.current?.abort?.(); } catch {}
    recRef.current = null;
    try { audioRef.current?.pause(); } catch {}
    revokeAudio();
    audioUnlockedRef.current = false;
    audioRef.current = null;
    finalBufferRef.current = "";
    setTranscript("");
    setEvaCaption("");
    setHeardSomething(false);
  }

  const inCall = state !== "idle";

  return (
    <div className="min-h-screen bg-gradient-to-br from-violet-950 via-indigo-950 to-slate-950 text-white" data-testid="page-voice-call">
      <div className="px-4 py-4 flex items-center justify-between">
        <Link href="/">
          <Button variant="ghost" size="sm" className="text-violet-200" data-testid="link-back-home">
            <ArrowLeft className="h-4 w-4 mr-2" /> Back
          </Button>
        </Link>
        <h1 className="text-sm font-medium text-violet-200" data-testid="text-title">Voice Call with Eva</h1>
        <div className="w-16" />
      </div>

      <div className="max-w-md mx-auto px-4 pb-32">
        <Card className="bg-white/5 border-violet-400/20 p-6 mb-4">
          <div className="flex flex-col items-center mb-6">
            <div
              className={`relative w-40 h-40 rounded-full bg-gradient-to-br from-violet-400 via-fuchsia-400 to-indigo-500 flex items-center justify-center transition-transform ${
                state === "speaking" ? "scale-110" : state === "thinking" ? "scale-95" : "scale-100"
              }`}
              data-testid="avatar-eva"
            >
              {state === "speaking" && (
                <span className="absolute inset-0 rounded-full animate-ping bg-violet-300/30" />
              )}
              <span className="text-6xl font-serif text-white drop-shadow-lg">Ψ</span>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <Badge
                variant="secondary"
                className={
                  state === "speaking" ? "bg-emerald-500/20 text-emerald-200 border-emerald-400/40"
                  : state === "listening" ? "bg-sky-500/20 text-sky-200 border-sky-400/40"
                  : state === "thinking" ? "bg-amber-500/20 text-amber-200 border-amber-400/40"
                  : state === "connecting" ? "bg-violet-500/20 text-violet-200 border-violet-400/40"
                  : "bg-slate-500/20 text-slate-200 border-slate-400/40"
                }
                data-testid="badge-state"
              >
                {state === "speaking" && <><Volume2 className="h-3 w-3 mr-1" /> Eva speaking</>}
                {state === "listening" && <><Mic className="h-3 w-3 mr-1" /> Listening</>}
                {state === "thinking" && <><Loader2 className="h-3 w-3 mr-1 animate-spin" /> Thinking</>}
                {state === "connecting" && <><Loader2 className="h-3 w-3 mr-1 animate-spin" /> Connecting</>}
                {state === "idle" && "Not in call"}
              </Badge>
            </div>
          </div>

          {!inCall && (
            <div className="space-y-3 mb-4">
              <div>
                <label className="text-xs text-violet-200/80 mb-1 block">Language</label>
                <Select value={language} onValueChange={setLanguage}>
                  <SelectTrigger className="bg-white/5 border-violet-400/30 text-white" data-testid="select-language">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LANGUAGES.map(l => <SelectItem key={l.code} value={l.code}>{l.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-violet-200/80 mb-1 block">Your level</label>
                <Select value={level} onValueChange={setLevel}>
                  <SelectTrigger className="bg-white/5 border-violet-400/30 text-white" data-testid="select-level">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LEVELS.map(l => <SelectItem key={l.code} value={l.code}>{l.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {voicesData?.voices && voicesData.voices.length > 0 && (
                <div>
                  <label className="text-xs text-violet-200/80 mb-1 block">Eva's voice</label>
                  <Select value={voiceId} onValueChange={setVoiceId}>
                    <SelectTrigger className="bg-white/5 border-violet-400/30 text-white" data-testid="select-voice">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {voicesData.voices.map(v => (
                        <SelectItem key={v.voice_id} value={v.voice_id}>
                          {v.name}{v.labels?.gender ? ` (${v.labels.gender})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          )}

          {inCall && (state === "speaking" || evaCaption) && (
            <div className="bg-violet-500/15 border border-violet-400/30 rounded-md p-3 mb-3 text-sm text-violet-50 min-h-[3rem]" data-testid="text-eva-caption">
              <span className="text-violet-300 text-xs font-medium mr-2">Eva:</span>
              {evaCaption || "..."}
            </div>
          )}

          {inCall && state === "listening" && (
            <div className="bg-sky-500/10 border border-sky-400/30 rounded-md p-3 mb-3 text-sm text-sky-50 min-h-[3rem]" data-testid="text-transcript">
              <span className="text-sky-300 text-xs font-medium mr-2">you:</span>
              {transcript || (
                <span className="text-sky-200/60 italic">
                  {heardSomething ? "..." : "Listening, speak now"}
                </span>
              )}
            </div>
          )}

          {inCall && state === "thinking" && (
            <div className="bg-amber-500/10 border border-amber-400/30 rounded-md p-3 mb-3 text-sm text-amber-100 min-h-[3rem]" data-testid="text-thinking">
              <span className="text-amber-300 text-xs font-medium mr-2">Eva is thinking...</span>
            </div>
          )}

          {history.length > 0 && (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1" style={{ WebkitOverflowScrolling: "touch" }} data-testid="list-history">
              {history.slice(-10).map((t, i) => (
                <div
                  key={i}
                  className={t.role === "user"
                    ? "text-sm text-sky-200/90 bg-sky-500/5 rounded-md px-3 py-2"
                    : "text-sm text-violet-100 bg-violet-500/10 rounded-md px-3 py-2"
                  }
                  data-testid={`turn-${t.role}-${i}`}
                >
                  <span className="text-xs opacity-60 mr-2">{t.role === "user" ? "you" : "Eva"}:</span>
                  {t.text}
                </div>
              ))}
            </div>
          )}
        </Card>

        <div className="fixed bottom-6 left-0 right-0 flex justify-center gap-3 px-4">
          {!inCall ? (
            <Button
              size="lg"
              onClick={startCall}
              className="bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-900/40 rounded-full h-16 w-16"
              data-testid="button-start-call"
            >
              <Phone className="h-6 w-6" />
            </Button>
          ) : (
            <>
              <Button
                size="lg"
                variant="secondary"
                onClick={() => setMuted(m => !m)}
                className="rounded-full h-14 w-14 bg-white/10 hover:bg-white/20 text-white"
                data-testid="button-mute"
              >
                {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              </Button>
              <Button
                size="lg"
                onClick={endCall}
                className="bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-900/40 rounded-full h-16 w-16"
                data-testid="button-end-call"
              >
                <PhoneOff className="h-6 w-6" />
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
