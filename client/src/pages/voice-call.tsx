import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Phone, PhoneOff, Mic, Loader2, Volume2 } from "lucide-react";

type Voice = { voice_id: string; name: string; labels?: Record<string, string>; category?: string | null };
type CallState = "idle" | "connecting" | "listening" | "recording" | "thinking" | "speaking";

const LANGUAGES: { code: string; label: string; whisper: string }[] = [
  { code: "auto", label: "Any language (Eva detects)", whisper: "auto" },
  { code: "es", label: "Spanish", whisper: "es" },
  { code: "fr", label: "French", whisper: "fr" },
  { code: "de", label: "German", whisper: "de" },
  { code: "it", label: "Italian", whisper: "it" },
  { code: "pt", label: "Portuguese", whisper: "pt" },
  { code: "ja", label: "Japanese", whisper: "ja" },
  { code: "ko", label: "Korean", whisper: "ko" },
  { code: "zh", label: "Mandarin Chinese", whisper: "zh" },
  { code: "ar", label: "Arabic", whisper: "ar" },
  { code: "hi", label: "Hindi", whisper: "hi" },
  { code: "ru", label: "Russian", whisper: "ru" },
  { code: "nl", label: "Dutch", whisper: "nl" },
  { code: "tr", label: "Turkish", whisper: "tr" },
  { code: "pl", label: "Polish", whisper: "pl" },
  { code: "sv", label: "Swedish", whisper: "sv" },
  { code: "en", label: "English", whisper: "en" },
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
  const [evaCaption, setEvaCaption] = useState<string>("");
  const [history, setHistory] = useState<Turn[]>([]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const audioUnlockedRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const stateRef = useRef<CallState>("idle");
  const historyRef = useRef<Turn[]>([]);

  useEffect(() => { stateRef.current = state; }, [state]);
  useEffect(() => { historyRef.current = history; }, [history]);
  useEffect(() => () => endCall(), []);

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

  function revokeAudio() {
    if (audioUrlRef.current) {
      try { URL.revokeObjectURL(audioUrlRef.current); } catch {}
      audioUrlRef.current = null;
    }
  }

  const { data: voicesData } = useQuery<{ voices: Voice[] }>({
    queryKey: ["/api/tts/elevenlabs/voices"],
    staleTime: 1000 * 60 * 10,
  });

  const selectedLang = LANGUAGES.find(l => l.code === language) ?? LANGUAGES[0];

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

  async function startCall() {
    unlockAudio();
    setState("connecting");
    try {
      const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
      probe.getTracks().forEach(t => t.stop());
    } catch (e) {
      toast({ title: "Microphone blocked", description: "Allow microphone access in Safari settings and try again.", variant: "destructive" });
      setState("idle");
      return;
    }
    setState("speaking");
    await speakEva(language === "auto"
      ? "Hi! I'm Eva. Tap the mic button to speak. What would you like to practice today?"
      : selectedLang.code === "es" ? "¡Hola! Soy Eva. Toca el botón del micrófono para hablar. ¿De qué te gustaría hablar hoy?"
      : selectedLang.code === "fr" ? "Salut ! Je suis Eva. Touche le bouton micro pour parler. De quoi veux-tu parler aujourd'hui ?"
      : selectedLang.code === "de" ? "Hallo! Ich bin Eva. Tippe auf den Mikrofon-Knopf, um zu sprechen. Worüber möchtest du heute sprechen?"
      : selectedLang.code === "it" ? "Ciao! Sono Eva. Tocca il pulsante del microfono per parlare. Di cosa vuoi parlare oggi?"
      : selectedLang.code === "pt" ? "Oi! Eu sou a Eva. Toque no botão do microfone para falar. Sobre o que você quer conversar hoje?"
      : selectedLang.code === "ja" ? "こんにちは!エヴァです。マイクボタンを押して話してください。今日は何を話したい?"
      : selectedLang.code === "ko" ? "안녕! 나는 에바야. 마이크 버튼을 눌러서 말해줘. 오늘은 뭐에 대해 이야기하고 싶어?"
      : selectedLang.code === "zh" ? "你好!我是 Eva。点击麦克风按钮说话。今天想聊什么?"
      : selectedLang.code === "ar" ? "مرحبا! أنا إيفا. اضغط زر الميكروفون للحديث. عمّ تودّ التحدث اليوم؟"
      : selectedLang.code === "hi" ? "नमस्ते! मैं इवा हूँ। बोलने के लिए माइक बटन दबाएँ। आज आप किस बारे में बात करना चाहेंगे?"
      : selectedLang.code === "ru" ? "Привет! Я Ева. Нажми кнопку микрофона, чтобы говорить. О чём поговорим сегодня?"
      : "Hi! I'm Eva. Tap the mic button to speak. What would you like to talk about today?");
    setState("listening");
  }

  function pickMimeType(): string {
    const candidates = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/mp4",
      "audio/mpeg",
      "audio/ogg;codecs=opus",
    ];
    for (const t of candidates) {
      if ((window as any).MediaRecorder && MediaRecorder.isTypeSupported(t)) return t;
    }
    return "";
  }

  async function startRecording() {
    if (state !== "listening") return;
    chunksRef.current = [];
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e: any) {
      console.warn("[VoiceCall] getUserMedia failed", e);
      toast({ title: "Microphone blocked", description: e?.message ?? "Allow mic access in Safari settings.", variant: "destructive" });
      return;
    }
    streamRef.current = stream;
    const mime = pickMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    } catch (e: any) {
      console.warn("[VoiceCall] new MediaRecorder failed", e);
      toast({ title: "Recording not supported", description: e?.message ?? "Your browser cannot record audio.", variant: "destructive" });
      stream.getTracks().forEach(t => t.stop());
      streamRef.current = null;
      return;
    }
    recorderRef.current = recorder;
    recorder.ondataavailable = (ev) => {
      console.log("[VoiceCall] chunk", ev.data?.size, ev.data?.type);
      if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
    };
    recorder.onstop = async () => {
      const firstChunk = chunksRef.current[0] as Blob | undefined;
      const type = mime || firstChunk?.type || "audio/webm";
      const blob = new Blob(chunksRef.current, { type });
      console.log("[VoiceCall] recording stopped, blob size:", blob.size, "type:", type, "chunks:", chunksRef.current.length);
      chunksRef.current = [];
      try { streamRef.current?.getTracks().forEach(t => t.stop()); } catch {}
      streamRef.current = null;
      if (blob.size < 100) {
        toast({ title: "Empty recording", description: "Speak right after tapping mic, and tap stop only when finished.", variant: "destructive" });
        setState("listening");
        return;
      }
      await handleAudioBlob(blob, type);
    };
    recorder.onerror = (ev: any) => {
      console.warn("[VoiceCall] recorder error", ev?.error);
      toast({ title: "Recording error", description: String(ev?.error?.message || ev?.error || "unknown"), variant: "destructive" });
      try { streamRef.current?.getTracks().forEach(t => t.stop()); } catch {}
      streamRef.current = null;
      setState("listening");
    };
    try {
      recorder.start();
    } catch (e: any) {
      console.warn("[VoiceCall] recorder.start failed", e);
      toast({ title: "Cannot start recording", description: e?.message ?? "Try again.", variant: "destructive" });
      stream.getTracks().forEach(t => t.stop());
      streamRef.current = null;
      return;
    }
    console.log("[VoiceCall] recorder started, mime:", mime, "state:", recorder.state);
    setState("recording");
  }

  function stopRecording() {
    const rec = recorderRef.current;
    if (!rec) return;
    try { rec.requestData?.(); } catch {}
    if (rec.state !== "inactive") {
      try { rec.stop(); } catch {}
    }
  }

  async function handleAudioBlob(blob: Blob, type: string) {
    setState("thinking");
    try {
      const ext = type.includes("mp4") ? "m4a" : type.includes("mpeg") ? "mp3" : type.includes("ogg") ? "ogg" : type.includes("wav") ? "wav" : "webm";
      const form = new FormData();
      form.append("audio", blob, `clip.${ext}`);
      if (language !== "auto") form.append("language", selectedLang.whisper);
      console.log("[VoiceCall] uploading", blob.size, "bytes as", ext);
      const r = await fetch("/api/stt", { method: "POST", credentials: "include", body: form });
      if (!r.ok) {
        const errBody = await r.text().catch(() => "");
        console.warn("[VoiceCall] stt error", r.status, errBody);
        throw new Error(`Transcription failed (${r.status})`);
      }
      const data = await r.json();
      const userText = String(data?.text || "").trim();
      if (!userText) {
        toast({ title: "Did not catch that", description: "Try speaking again, a little louder." });
        setState("listening");
        return;
      }
      setHistory(h => [...h, { role: "user", text: userText, at: Date.now() }]);
      const chatHistory = historyRef.current.slice(-8).map(t => ({
        role: t.role === "user" ? "user" : "assistant",
        content: t.text,
      }));
      const cr = await apiRequest("POST", "/api/chat", {
        message: buildTutorPrompt(userText),
        history: chatHistory,
      });
      const cdata = await cr.json();
      const reply = String(
        cdata?.message?.content ??
        (typeof cdata?.message === "string" ? cdata.message : "") ??
        cdata?.response ??
        cdata?.text ??
        ""
      ).trim();
      if (!reply) throw new Error("Empty response");
      setHistory(h => [...h, { role: "eva", text: reply, at: Date.now() }]);
      await speakEva(reply);
      setState("listening");
    } catch (e: any) {
      toast({ title: "Connection hiccup", description: e?.message ?? "Try again.", variant: "destructive" });
      setState("listening");
    }
  }

  async function speakEva(text: string) {
    setState("speaking");
    setEvaCaption(text);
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
            done();
          });
        }
      });
    } catch (e: any) {
      console.warn("[VoiceCall] speak failed", e);
      revokeAudio();
    }
  }

  function endCall() {
    setState("idle");
    try { recorderRef.current?.stop(); } catch {}
    recorderRef.current = null;
    chunksRef.current = [];
    try { streamRef.current?.getTracks().forEach(t => t.stop()); } catch {}
    streamRef.current = null;
    try { audioRef.current?.pause(); } catch {}
    revokeAudio();
    audioUnlockedRef.current = false;
    audioRef.current = null;
    setEvaCaption("");
  }

  const inCall = state !== "idle";
  const canRecord = state === "listening";
  const isRecording = state === "recording";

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

      <div className="max-w-md mx-auto px-4 pb-40">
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
              {state === "recording" && (
                <span className="absolute inset-0 rounded-full animate-pulse bg-red-400/30" />
              )}
              <span className="text-6xl font-serif text-white drop-shadow-lg">Ψ</span>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <Badge
                variant="secondary"
                className={
                  state === "speaking" ? "bg-emerald-500/20 text-emerald-200 border-emerald-400/40"
                  : state === "recording" ? "bg-red-500/20 text-red-200 border-red-400/40"
                  : state === "listening" ? "bg-sky-500/20 text-sky-200 border-sky-400/40"
                  : state === "thinking" ? "bg-amber-500/20 text-amber-200 border-amber-400/40"
                  : state === "connecting" ? "bg-violet-500/20 text-violet-200 border-violet-400/40"
                  : "bg-slate-500/20 text-slate-200 border-slate-400/40"
                }
                data-testid="badge-state"
              >
                {state === "speaking" && <><Volume2 className="h-3 w-3 mr-1" /> Eva speaking</>}
                {state === "recording" && <><Mic className="h-3 w-3 mr-1" /> Recording (tap stop)</>}
                {state === "listening" && <><Mic className="h-3 w-3 mr-1" /> Tap mic to speak</>}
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
            <div className="bg-violet-500/15 border border-violet-400/30 rounded-md p-3 mb-3 text-sm text-violet-50" data-testid="text-eva-caption">
              <span className="text-violet-300 text-xs font-medium mr-2">Eva:</span>
              {evaCaption || "..."}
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

        <div className="fixed bottom-6 left-0 right-0 flex justify-center items-center gap-4 px-4">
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
                onClick={isRecording ? stopRecording : startRecording}
                disabled={!canRecord && !isRecording}
                className={
                  isRecording
                    ? "bg-red-600 hover:bg-red-500 text-white rounded-full h-20 w-20 shadow-lg shadow-red-900/40 animate-pulse"
                    : "bg-sky-600 hover:bg-sky-500 text-white rounded-full h-20 w-20 shadow-lg shadow-sky-900/40 disabled:opacity-50"
                }
                data-testid="button-record"
              >
                <Mic className="h-7 w-7" />
              </Button>
              <Button
                size="lg"
                onClick={endCall}
                className="bg-red-700 hover:bg-red-600 text-white shadow-lg shadow-red-900/40 rounded-full h-14 w-14"
                data-testid="button-end-call"
              >
                <PhoneOff className="h-5 w-5" />
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
