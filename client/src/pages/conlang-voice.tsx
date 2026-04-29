import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  ArrowLeft, Loader2, Mic, MicOff, Volume2, VolumeX, Square,
  AlertTriangle, Keyboard,
} from "lucide-react";
import {
  createRecognizer, isRecognitionSupported, listVoices, pickNaturalVoice,
  speakNatural, cancelSpeaking,
} from "@/lib/voice-chat";

interface ConlangStudioData {
  id: string;
  languageName: string;
  inspirations: string[];
  ttsLang: string;
  symbols: { id: string; romanization: string; meaning: string }[];
  dictionary: { id: string; word: string; english: string }[];
  status: string;
}

interface VoiceMessage {
  id: string;
  role: "user" | "eva";
  text: string;
  pending?: boolean;
}

const LS_AUTOSPEAK = "conlang-voice-autospeak";
const LS_VOICE_URI = "conlang-voice-output-voice";
const LS_RECO_LANG = "conlang-voice-reco-lang";

export default function ConlangVoice() {
  const { data, isLoading, isError } = useQuery<ConlangStudioData>({
    queryKey: ["/api/studio/conlang"],
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  const langName = data?.languageName?.trim() || "your language";
  const ttsLang = data?.ttsLang || "en-US";

  // ── Settings (persisted) ───────────────────────────────────────────────
  const [autoSpeak, setAutoSpeak] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    const v = localStorage.getItem(LS_AUTOSPEAK);
    return v === null ? true : v === "1";
  });
  useEffect(() => {
    localStorage.setItem(LS_AUTOSPEAK, autoSpeak ? "1" : "0");
  }, [autoSpeak]);

  const [voiceURI, setVoiceURI] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    return localStorage.getItem(LS_VOICE_URI) || "";
  });
  useEffect(() => {
    if (voiceURI) localStorage.setItem(LS_VOICE_URI, voiceURI);
  }, [voiceURI]);

  const [recoLang, setRecoLang] = useState<string>(() => {
    if (typeof window === "undefined") return "en-US";
    return localStorage.getItem(LS_RECO_LANG) || "en-US";
  });
  useEffect(() => {
    localStorage.setItem(LS_RECO_LANG, recoLang);
  }, [recoLang]);

  // Force a re-render once browser voices populate (they load async).
  const [, setVoiceTick] = useState(0);
  useEffect(() => {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    const handler = () => setVoiceTick((n) => n + 1);
    window.speechSynthesis.addEventListener?.("voiceschanged", handler);
    // Also tick a few times early in case voices were already loaded.
    const t1 = setTimeout(handler, 200);
    const t2 = setTimeout(handler, 1000);
    return () => {
      window.speechSynthesis.removeEventListener?.("voiceschanged", handler);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  const allVoices = useMemo(() => listVoices(), []);
  const englishVoices = useMemo(
    () => listVoices().filter((v) => v.lang.toLowerCase().startsWith("en")),
    [],
  );

  // ── Recognition state ─────────────────────────────────────────────────
  const supported = isRecognitionSupported();
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [recogError, setRecogError] = useState<string | null>(null);
  const [evaSpeaking, setEvaSpeaking] = useState(false);
  const finalBufferRef = useRef<string>(""); // accumulated final text for current utterance

  // ── Chat history ──────────────────────────────────────────────────────
  const [messages, setMessages] = useState<VoiceMessage[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scrollRef.current) {
      const sa = scrollRef.current.querySelector(
        "[data-radix-scroll-area-viewport]",
      ) as HTMLElement | null;
      if (sa) sa.scrollTop = sa.scrollHeight;
    }
  }, [messages, interim]);

  // ── Send to Eva ───────────────────────────────────────────────────────
  const sendMut = useMutation({
    mutationFn: async (vars: { transcript: string }) => {
      const augmented =
        `[The user is voice-chatting with you. They've built a constructed language called "${langName}" ` +
        `(inspirations: ${data?.inspirations?.join(", ") || "none"}; ` +
        `${data?.symbols.length ?? 0} alphabet symbols, ${data?.dictionary.length ?? 0} dictionary words). ` +
        `Their spoken message (transcribed from English): "${vars.transcript}"\n\n` +
        `Reply naturally and conversationally as Eva, in clear English. Keep it warm, curious and concise — ` +
        `1–3 short sentences is ideal since this will be read aloud. You may sprinkle a word or two from their ` +
        `language if it fits naturally, but don't force it. Avoid markdown, emojis, or stage directions — ` +
        `your reply will be spoken aloud verbatim.]`;
      const r = await apiRequest("POST", "/api/chat", { message: augmented, history: [] });
      return r.json() as Promise<any>;
    },
    onSuccess: (resp) => {
      const text = (resp?.message?.content ?? resp?.content ?? "").toString().trim()
        || "(no response)";
      setMessages((m) => {
        const next = [...m];
        const idx = next.findLastIndex((x) => x.pending);
        if (idx >= 0) next.splice(idx, 1);
        next.push({ id: `eva-${Date.now()}`, role: "eva", text, pending: false });
        return next;
      });
      if (autoSpeak) {
        speakReply(text);
      }
    },
    onError: (err: Error) => {
      setMessages((m) => {
        const next = [...m];
        const idx = next.findLastIndex((x) => x.pending);
        if (idx >= 0) next.splice(idx, 1);
        next.push({
          id: `err-${Date.now()}`,
          role: "eva",
          text: `(Eva couldn't respond: ${err.message})`,
          pending: false,
        });
        return next;
      });
    },
  });

  function speakReply(text: string) {
    setEvaSpeaking(true);
    speakNatural(text, {
      lang: "en-US",
      voiceURI: voiceURI || undefined,
      rate: 1.0,
      pitch: 1.0,
      onEnd: () => setEvaSpeaking(false),
      onError: () => setEvaSpeaking(false),
    });
  }

  function commitTranscript(transcript: string) {
    const t = transcript.trim();
    if (!t) return;
    setMessages((m) => [
      ...m,
      { id: `u-${Date.now()}`, role: "user", text: t },
      { id: `pending-${Date.now()}`, role: "eva", text: "", pending: true },
    ]);
    sendMut.mutate({ transcript: t });
  }

  // ── Recognizer (created once, callbacks refer to refs for current state) ──
  const recognizerRef = useRef<ReturnType<typeof createRecognizer> | null>(null);
  useEffect(() => {
    if (!supported) return;
    recognizerRef.current = createRecognizer({
      onStart: () => {
        setListening(true);
        setRecogError(null);
        setInterim("");
        finalBufferRef.current = "";
      },
      onEnd: () => {
        setListening(false);
        // If we have accumulated final text, send it.
        const buf = finalBufferRef.current.trim();
        if (buf) {
          commitTranscript(buf);
          finalBufferRef.current = "";
          setInterim("");
        }
      },
      onError: (err) => {
        setRecogError(err);
        setListening(false);
      },
      onInterim: (text) => setInterim(text),
      onFinal: (text) => {
        finalBufferRef.current = (finalBufferRef.current + " " + text).trim();
        setInterim("");
      },
    });
    return () => {
      try { recognizerRef.current?.abort(); } catch { /* noop */ }
      cancelSpeaking();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported]);

  function toggleMic() {
    if (!supported || !recognizerRef.current) return;
    if (listening) {
      recognizerRef.current.stop();
    } else {
      // Stop Eva speaking before listening so the mic doesn't pick her up.
      cancelSpeaking();
      setEvaSpeaking(false);
      recognizerRef.current.start(recoLang);
    }
  }

  function stopEvaSpeaking() {
    cancelSpeaking();
    setEvaSpeaking(false);
  }

  // ── Render ────────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-violet-500" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-8 text-center">
        <h1 className="text-2xl font-semibold">Couldn't load your conlang</h1>
        <p className="text-muted-foreground max-w-md">
          Open the studio first to create or load a language, then come back here to voice chat.
        </p>
        <Link href="/conlang-studio">
          <Button data-testid="link-studio-from-error">Open Conlang Studio</Button>
        </Link>
      </div>
    );
  }

  // Recognition options — common options + the language's BCP-47.
  const recoOptions = [
    { value: "en-US", label: "English (US)" },
    { value: "en-GB", label: "English (UK)" },
    { value: "en-AU", label: "English (Australia)" },
    { value: "en-IN", label: "English (India)" },
  ];
  if (ttsLang && !recoOptions.find((o) => o.value === ttsLang)) {
    recoOptions.push({ value: ttsLang, label: `Conlang locale (${ttsLang})` });
  }

  const naturalDefault = pickNaturalVoice("en-US");

  return (
    <div className="h-screen bg-background flex flex-col overflow-hidden">
      {/* Header */}
      <header className="border-b border-border/60 px-4 py-3 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <Link href="/conlang-studio">
            <Button variant="ghost" size="sm" data-testid="link-back-studio">
              <ArrowLeft className="h-4 w-4 mr-1" /> Studio
            </Button>
          </Link>
          <div>
            <h1 className="text-lg font-semibold leading-none" data-testid="text-page-title">
              Voice chat with Eva · {langName}
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Speak naturally. Eva will reply out loud in clear English.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/conlang-keyboard">
            <Button variant="outline" size="sm" data-testid="link-keyboard">
              <Keyboard className="h-4 w-4 mr-1" /> Keyboard
            </Button>
          </Link>
        </div>
      </header>

      {/* Settings strip */}
      <div className="border-b border-border/60 px-4 py-2 shrink-0 bg-card/30">
        <div className="max-w-3xl mx-auto flex flex-wrap items-center gap-x-6 gap-y-2">
          <div className="flex items-center gap-2">
            <Switch
              id="autospeak"
              checked={autoSpeak}
              onCheckedChange={setAutoSpeak}
              data-testid="switch-autospeak"
            />
            <Label htmlFor="autospeak" className="text-sm cursor-pointer">
              Auto-speak Eva's reply
            </Label>
          </div>

          <div className="flex items-center gap-2">
            <Label className="text-sm text-muted-foreground">Eva's voice:</Label>
            <Select
              value={voiceURI || "__default"}
              onValueChange={(v) => setVoiceURI(v === "__default" ? "" : v)}
            >
              <SelectTrigger className="h-8 w-[220px]" data-testid="select-eva-voice">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__default">
                  Best available{naturalDefault ? ` (${naturalDefault.name})` : ""}
                </SelectItem>
                {englishVoices.map((v) => (
                  <SelectItem key={v.voiceURI} value={v.voiceURI}>
                    {v.name} {v.localService ? "" : "· cloud"} ({v.lang})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <Label className="text-sm text-muted-foreground">Recognize as:</Label>
            <Select value={recoLang} onValueChange={setRecoLang}>
              <SelectTrigger className="h-8 w-[180px]" data-testid="select-reco-lang">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {recoOptions.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {allVoices.length === 0 && (
            <Badge variant="outline" className="gap-1 text-amber-600 border-amber-400/60">
              <AlertTriangle className="h-3 w-3" /> Voices loading…
            </Badge>
          )}
        </div>
      </div>

      {/* Chat history */}
      <ScrollArea ref={scrollRef} className="flex-1 min-h-0 px-4 py-4">
        <div className="max-w-3xl mx-auto flex flex-col gap-3">
          {messages.length === 0 && (
            <div className="text-center text-muted-foreground text-sm py-12" data-testid="text-empty-voice">
              Tap the microphone below and speak. Eva will hear you, reply in
              English, and read her response aloud.
            </div>
          )}
          {messages.map((m) => (
            <VoiceBubble key={m.id} message={m} onReplay={(t) => speakReply(t)} />
          ))}
          {(listening || interim) && (
            <div className="self-end max-w-[85%] rounded-lg bg-violet-500/10 border border-violet-400/40 px-3 py-2 text-sm" data-testid="container-interim">
              <div className="text-xs text-muted-foreground mb-1">Listening…</div>
              <div className="text-foreground">{interim || <span className="italic text-muted-foreground">(say something)</span>}</div>
            </div>
          )}
        </div>
      </ScrollArea>

      {/* Mic dock */}
      <div className="border-t border-border/60 bg-card/40 backdrop-blur-sm shrink-0">
        <div className="max-w-3xl mx-auto p-4 flex flex-col items-center gap-2">
          {!supported && (
            <div className="text-sm text-amber-600 flex items-center gap-2 mb-1" data-testid="text-not-supported">
              <AlertTriangle className="h-4 w-4" />
              Voice recognition isn't supported in this browser. Try Chrome,
              Edge, or Safari for the full experience — or use the typed
              keyboard instead.
            </div>
          )}
          {recogError && (
            <div className="text-xs text-red-500 mb-1" data-testid="text-recog-error">
              Mic error: {recogError}
              {recogError === "not-allowed" && " — please grant microphone permission."}
            </div>
          )}

          <div className="flex items-center gap-3">
            <Button
              size="lg"
              variant={listening ? "destructive" : "default"}
              className="h-16 w-16 rounded-full p-0"
              disabled={!supported || sendMut.isPending}
              onClick={toggleMic}
              data-testid="button-mic"
              title={listening ? "Stop listening and send" : "Tap and speak"}
            >
              {listening ? <MicOff className="h-7 w-7" /> : <Mic className="h-7 w-7" />}
            </Button>

            {evaSpeaking && (
              <Button
                variant="outline"
                size="sm"
                onClick={stopEvaSpeaking}
                data-testid="button-stop-speaking"
              >
                <Square className="h-4 w-4 mr-1" /> Stop Eva
              </Button>
            )}
            {sendMut.isPending && (
              <span className="text-sm text-muted-foreground flex items-center gap-1.5" data-testid="text-thinking">
                <Loader2 className="h-4 w-4 animate-spin" /> Eva is thinking…
              </span>
            )}
          </div>

          <div className="text-xs text-muted-foreground text-center" data-testid="text-mic-hint">
            {listening
              ? "Tap again when you're done speaking — Eva will reply right away."
              : evaSpeaking
                ? <><Volume2 className="inline h-3 w-3 mr-1" /> Eva is speaking…</>
                : "Tap the mic to start. Your speech is transcribed in your browser."}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Bubble ────────────────────────────────────────────────────────────────

function VoiceBubble({
  message,
  onReplay,
}: {
  message: VoiceMessage;
  onReplay: (text: string) => void;
}) {
  const isUser = message.role === "user";
  return (
    <div
      className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${
        isUser
          ? "self-end bg-violet-500/15 border border-violet-400/30"
          : "self-start bg-muted/60 border border-border/60"
      }`}
      data-testid={`bubble-${message.role}-${message.id}`}
    >
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">
        {isUser ? "You" : "Eva"}
      </div>
      {message.pending ? (
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" /> thinking…
        </div>
      ) : (
        <div className="whitespace-pre-wrap leading-relaxed">{message.text}</div>
      )}
      {!isUser && !message.pending && message.text && (
        <div className="mt-1.5 flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-xs"
            onClick={() => onReplay(message.text)}
            data-testid={`button-replay-${message.id}`}
            title="Speak this reply again"
          >
            <Volume2 className="h-3 w-3 mr-1" /> Replay
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-xs"
            onClick={() => cancelSpeaking()}
            data-testid={`button-mute-${message.id}`}
            title="Stop speaking"
          >
            <VolumeX className="h-3 w-3" />
          </Button>
        </div>
      )}
    </div>
  );
}
