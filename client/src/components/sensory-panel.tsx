import { useState, useRef, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Mic, MicOff, Camera, CameraOff, Radio } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { computeMetrics, drawWaveform, drawSpectrum } from "@/components/acoustic-sensor-panel";
import { computeVisualMetrics } from "@/components/camera-sensor-panel";
import type { AcousticMetrics } from "@/components/acoustic-sensor-panel";
import type { VisualMetrics } from "@/components/camera-sensor-panel";

function drawMotionHeatmap(
  canvas: HTMLCanvasElement,
  currentData: Uint8ClampedArray,
  prevData: Uint8ClampedArray | null,
  videoWidth: number,
  videoHeight: number
) {
  const ctx = canvas.getContext("2d");
  if (!ctx || !prevData) {
    if (ctx) {
      ctx.fillStyle = "rgba(10, 10, 20, 1)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    return;
  }
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = "rgba(10, 10, 20, 1)";
  ctx.fillRect(0, 0, w, h);
  const cellsX = Math.min(w, 60);
  const cellsY = Math.min(h, 12);
  const cellW = w / cellsX;
  const cellH = h / cellsY;
  const srcCellW = videoWidth / cellsX;
  const srcCellH = videoHeight / cellsY;
  for (let cy = 0; cy < cellsY; cy++) {
    for (let cx = 0; cx < cellsX; cx++) {
      let diff = 0;
      let count = 0;
      const startY = Math.floor(cy * srcCellH);
      const endY = Math.min(Math.floor((cy + 1) * srcCellH), videoHeight);
      const startX = Math.floor(cx * srcCellW);
      const endX = Math.min(Math.floor((cx + 1) * srcCellW), videoWidth);
      for (let py = startY; py < endY; py += 2) {
        for (let px = startX; px < endX; px += 2) {
          const idx = (py * videoWidth + px) * 4;
          diff += Math.abs(currentData[idx] - prevData[idx]) +
            Math.abs(currentData[idx + 1] - prevData[idx + 1]) +
            Math.abs(currentData[idx + 2] - prevData[idx + 2]);
          count++;
        }
      }
      const avgDiff = count > 0 ? Math.min(1, (diff / count) / 200) : 0;
      if (avgDiff > 0.02) {
        const hue = 220 - avgDiff * 180;
        const alpha = Math.min(0.9, avgDiff * 2);
        ctx.fillStyle = `hsla(${hue}, 80%, 55%, ${alpha})`;
        ctx.fillRect(cx * cellW, cy * cellH, cellW, cellH);
      }
    }
  }
}

export function SensoryPanel() {
  const [collapsed, setCollapsed] = useState(false);

  const [micActive, setMicActive] = useState(false);
  const [micMetrics, setMicMetrics] = useState<AcousticMetrics | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micAnimFrameRef = useRef<number>(0);
  const micSendRef = useRef<NodeJS.Timeout | null>(null);
  const micPrevSpecRef = useRef<Float32Array | null>(null);
  const waveformCanvasRef = useRef<HTMLCanvasElement>(null);
  const spectrumCanvasRef = useRef<HTMLCanvasElement>(null);

  const [camActive, setCamActive] = useState(false);
  const [camMetrics, setCamMetrics] = useState<VisualMetrics | null>(null);
  const [camError, setCamError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const analysisCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const heatmapCanvasRef = useRef<HTMLCanvasElement>(null);
  const camCaptureRef = useRef<NodeJS.Timeout | null>(null);
  const camSendRef = useRef<NodeJS.Timeout | null>(null);
  const prevFrameRef = useRef<Uint8ClampedArray | null>(null);
  const latestVisualRef = useRef<VisualMetrics | null>(null);

  const stopMic = useCallback(() => {
    if (micAnimFrameRef.current) { cancelAnimationFrame(micAnimFrameRef.current); micAnimFrameRef.current = 0; }
    if (micSendRef.current) { clearInterval(micSendRef.current); micSendRef.current = null; }
    if (micStreamRef.current) { micStreamRef.current.getTracks().forEach(t => t.stop()); micStreamRef.current = null; }
    if (audioContextRef.current) { audioContextRef.current.close(); audioContextRef.current = null; }
    analyserRef.current = null;
    micPrevSpecRef.current = null;
    setMicActive(false);
    setMicMetrics(null);
  }, []);

  const startMic = useCallback(async () => {
    setMicError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const audioCtx = new AudioContext();
      audioContextRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.8;
      source.connect(analyser);
      analyserRef.current = analyser;
      setMicActive(true);
      const draw = () => {
        if (!analyserRef.current) return;
        if (waveformCanvasRef.current) drawWaveform(waveformCanvasRef.current, analyserRef.current);
        if (spectrumCanvasRef.current) drawSpectrum(spectrumCanvasRef.current, analyserRef.current);
        micAnimFrameRef.current = requestAnimationFrame(draw);
      };
      draw();
      micSendRef.current = setInterval(() => {
        if (!analyserRef.current || !audioContextRef.current) return;
        const { metrics: m, spectrum } = computeMetrics(analyserRef.current, audioContextRef.current.sampleRate, micPrevSpecRef.current);
        micPrevSpecRef.current = spectrum;
        setMicMetrics(m);
        apiRequest("POST", "/api/acoustic-sensor", m).catch(() => {});
      }, 200);
    } catch {
      setMicError("Microphone access denied.");
      stopMic();
    }
  }, [stopMic]);

  const stopCam = useCallback(() => {
    if (camCaptureRef.current) { clearInterval(camCaptureRef.current); camCaptureRef.current = null; }
    if (camSendRef.current) { clearInterval(camSendRef.current); camSendRef.current = null; }
    if (camStreamRef.current) { camStreamRef.current.getTracks().forEach(t => t.stop()); camStreamRef.current = null; }
    if (videoRef.current) { videoRef.current.srcObject = null; }
    prevFrameRef.current = null;
    latestVisualRef.current = null;
    setCamActive(false);
    setCamMetrics(null);
  }, []);

  const startCam = useCallback(async () => {
    setCamError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      camStreamRef.current = stream;
      if (!analysisCanvasRef.current) analysisCanvasRef.current = document.createElement("canvas");
      setCamActive(true);
    } catch {
      setCamError("Camera access denied.");
      stopCam();
    }
  }, [stopCam]);

  useEffect(() => {
    if (camActive && camStreamRef.current && videoRef.current && !videoRef.current.srcObject) {
      const video = videoRef.current;
      video.srcObject = camStreamRef.current;
      video.play().then(() => {
        camCaptureRef.current = setInterval(() => {
          if (!videoRef.current || !analysisCanvasRef.current || videoRef.current.readyState < 2) return;
          const { metrics: m, frameData } = computeVisualMetrics(analysisCanvasRef.current, videoRef.current, prevFrameRef.current);
          if (heatmapCanvasRef.current) {
            drawMotionHeatmap(heatmapCanvasRef.current, frameData, prevFrameRef.current, videoRef.current.videoWidth || 320, videoRef.current.videoHeight || 240);
          }
          prevFrameRef.current = frameData;
          latestVisualRef.current = m;
          setCamMetrics(m);
        }, 200);
        camSendRef.current = setInterval(() => {
          if (latestVisualRef.current) apiRequest("POST", "/api/visual-sensor", latestVisualRef.current).catch(() => {});
        }, 500);
      }).catch(() => {
        setCamError("Failed to start video playback.");
        stopCam();
      });
    }
  }, [camActive, stopCam]);

  useEffect(() => {
    return () => { stopMic(); stopCam(); };
  }, [stopMic, stopCam]);

  const eitherActive = micActive || camActive;

  return (
    <Card className="border border-border" data-testid="panel-sensory">
      <CardHeader
        className="flex flex-row items-center justify-between gap-2 space-y-0 p-3 cursor-pointer"
        onClick={() => setCollapsed(!collapsed)}
        data-testid="sensory-header"
      >
        <CardTitle className="text-xs font-medium flex items-center gap-1.5">
          <Radio className={`h-3 w-3 ${eitherActive ? 'text-chart-1' : 'text-muted-foreground'}`} />
          Sensory Input
        </CardTitle>
        <div className="flex items-center gap-1">
          {micActive && <Badge variant="default" className="text-[10px]" data-testid="badge-mic-active">Mic</Badge>}
          {camActive && <Badge variant="default" className="text-[10px]" data-testid="badge-cam-active">Cam</Badge>}
          {!eitherActive && <Badge variant="secondary" className="text-[10px]">Inactive</Badge>}
        </div>
      </CardHeader>

      {!collapsed && (
        <CardContent className="p-3 pt-0 space-y-3">
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={micActive ? "destructive" : "default"}
              onClick={(e) => { e.stopPropagation(); if (micActive) stopMic(); else startMic(); }}
              className="flex-1"
              data-testid="button-toggle-mic-sensor"
            >
              {micActive ? <><MicOff className="h-3.5 w-3.5 mr-1.5" /> Mic Off</> : <><Mic className="h-3.5 w-3.5 mr-1.5" /> Mic On</>}
            </Button>
            <Button
              size="sm"
              variant={camActive ? "destructive" : "default"}
              onClick={(e) => { e.stopPropagation(); if (camActive) stopCam(); else startCam(); }}
              className="flex-1"
              data-testid="button-toggle-cam-sensor"
            >
              {camActive ? <><CameraOff className="h-3.5 w-3.5 mr-1.5" /> Cam Off</> : <><Camera className="h-3.5 w-3.5 mr-1.5" /> Cam On</>}
            </Button>
          </div>

          {micError && <p className="text-xs text-destructive" data-testid="text-mic-error">{micError}</p>}
          {camError && <p className="text-xs text-destructive" data-testid="text-cam-error">{camError}</p>}

          {(micActive || camActive) && (
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-2">
                <p className="text-[10px] text-muted-foreground font-medium flex items-center gap-1">
                  {micActive ? <Mic className="h-2.5 w-2.5 text-chart-1" /> : <MicOff className="h-2.5 w-2.5" />}
                  Audio
                </p>
                {micActive ? (
                  <>
                    <canvas ref={waveformCanvasRef} width={200} height={60} className="w-full rounded-sm" data-testid="canvas-waveform" />
                    <canvas ref={spectrumCanvasRef} width={200} height={40} className="w-full rounded-sm" data-testid="canvas-spectrum" />
                    {micMetrics && (
                      <div className="grid grid-cols-2 gap-1" data-testid="acoustic-metrics-grid">
                        <div className="p-1 rounded bg-muted/40 text-center">
                          <p className="text-[8px] text-muted-foreground">Amp</p>
                          <p className="text-[10px] font-mono font-medium" data-testid="metric-amplitude">{micMetrics.amplitude.toFixed(3)}</p>
                        </div>
                        <div className="p-1 rounded bg-muted/40 text-center">
                          <p className="text-[8px] text-muted-foreground">Freq</p>
                          <p className="text-[10px] font-mono font-medium" data-testid="metric-dominant-freq">{micMetrics.dominantFrequency.toFixed(0)}</p>
                        </div>
                        <div className="p-1 rounded bg-muted/40 text-center">
                          <p className="text-[8px] text-muted-foreground">RMS</p>
                          <p className="text-[10px] font-mono font-medium" data-testid="metric-rms">{micMetrics.rmsLevel.toFixed(3)}</p>
                        </div>
                        <div className="p-1 rounded bg-muted/40 text-center">
                          <p className="text-[8px] text-muted-foreground">Flux</p>
                          <p className="text-[10px] font-mono font-medium" data-testid="metric-flux">{micMetrics.spectralFlux.toFixed(3)}</p>
                        </div>
                        <div className="p-1 rounded bg-muted/40 text-center">
                          <p className="text-[8px] text-muted-foreground">Low</p>
                          <p className="text-[10px] font-mono font-medium" data-testid="metric-low-energy">{micMetrics.lowEnergy.toFixed(2)}</p>
                        </div>
                        <div className="p-1 rounded bg-muted/40 text-center">
                          <p className="text-[8px] text-muted-foreground">High</p>
                          <p className="text-[10px] font-mono font-medium" data-testid="metric-high-energy">{micMetrics.highEnergy.toFixed(2)}</p>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-sm bg-muted/20 h-[100px] flex items-center justify-center">
                    <p className="text-[9px] text-muted-foreground">Mic inactive</p>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-[10px] text-muted-foreground font-medium flex items-center gap-1">
                  {camActive ? <Camera className="h-2.5 w-2.5 text-chart-1" /> : <CameraOff className="h-2.5 w-2.5" />}
                  Visual
                </p>
                {camActive ? (
                  <>
                    <video
                      ref={videoRef}
                      muted
                      playsInline
                      className="w-full rounded-sm bg-black"
                      style={{ maxHeight: "100px", objectFit: "contain" }}
                      data-testid="video-feed"
                    />
                    <canvas ref={heatmapCanvasRef} width={200} height={40} className="w-full rounded-sm" data-testid="canvas-motion-heatmap" />
                    {camMetrics && (
                      <div className="grid grid-cols-2 gap-1" data-testid="visual-metrics-grid">
                        <div className="p-1 rounded bg-muted/40 text-center">
                          <p className="text-[8px] text-muted-foreground">Bright</p>
                          <p className="text-[10px] font-mono font-medium" data-testid="metric-brightness">{camMetrics.brightness.toFixed(3)}</p>
                        </div>
                        <div className="p-1 rounded bg-muted/40 text-center">
                          <p className="text-[8px] text-muted-foreground">Motion</p>
                          <p className="text-[10px] font-mono font-medium" data-testid="metric-motion">{camMetrics.motionLevel.toFixed(3)}</p>
                        </div>
                        <div className="p-1 rounded bg-muted/40 text-center">
                          <p className="text-[8px] text-muted-foreground">Edges</p>
                          <p className="text-[10px] font-mono font-medium" data-testid="metric-edge-density">{camMetrics.edgeDensity.toFixed(3)}</p>
                        </div>
                        <div className="p-1 rounded bg-muted/40 text-center">
                          <p className="text-[8px] text-muted-foreground">Entropy</p>
                          <p className="text-[10px] font-mono font-medium" data-testid="metric-entropy">{camMetrics.entropy.toFixed(3)}</p>
                        </div>
                        <div className="p-1 rounded bg-muted/40 text-center">
                          <p className="text-[8px] text-muted-foreground">Satur.</p>
                          <p className="text-[10px] font-mono font-medium" data-testid="metric-saturation">{camMetrics.saturation.toFixed(3)}</p>
                        </div>
                        <div className="p-1 rounded bg-muted/40 text-center">
                          <p className="text-[8px] text-muted-foreground">Warmth</p>
                          <p className="text-[10px] font-mono font-medium" data-testid="metric-warmth">{camMetrics.warmth.toFixed(3)}</p>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-sm bg-muted/20 h-[100px] flex items-center justify-center">
                    <p className="text-[9px] text-muted-foreground">Cam inactive</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}
