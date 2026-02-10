import { useState, useRef, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Mic, MicOff } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";

export interface AcousticMetrics {
  amplitude: number;
  dominantFrequency: number;
  spectralCentroid: number;
  spectralFlux: number;
  zeroCrossingRate: number;
  lowEnergy: number;
  midEnergy: number;
  highEnergy: number;
  onset: boolean;
  rmsLevel: number;
  silenceRatio: number;
  noiseFloor: number;
  dynamicRange: number;
}

export function computeMetrics(
  analyser: AnalyserNode,
  sampleRate: number,
  prevSpectrum: Float32Array | null
): { metrics: AcousticMetrics; spectrum: Float32Array } {
  const fftSize = analyser.fftSize;
  const freqBinCount = analyser.frequencyBinCount;
  const timeDomain = new Float32Array(fftSize);
  const freqData = new Float32Array(freqBinCount);

  analyser.getFloatTimeDomainData(timeDomain);
  analyser.getFloatFrequencyData(freqData);

  let sumSq = 0;
  let zeroCrossings = 0;
  for (let i = 0; i < timeDomain.length; i++) {
    sumSq += timeDomain[i] * timeDomain[i];
    if (i > 0 && ((timeDomain[i] >= 0 && timeDomain[i - 1] < 0) || (timeDomain[i] < 0 && timeDomain[i - 1] >= 0))) {
      zeroCrossings++;
    }
  }
  const rmsLevel = Math.sqrt(sumSq / timeDomain.length);
  const amplitude = Math.min(1, rmsLevel * 3);
  const zeroCrossingRate = zeroCrossings / timeDomain.length;

  const linearSpectrum = new Float32Array(freqBinCount);
  let maxPower = -Infinity;
  let maxBin = 0;
  let totalPower = 0;
  let weightedFreqSum = 0;

  for (let i = 0; i < freqBinCount; i++) {
    const power = Math.pow(10, freqData[i] / 10);
    linearSpectrum[i] = power;
    totalPower += power;
    const freq = (i * sampleRate) / fftSize;
    weightedFreqSum += freq * power;
    if (freqData[i] > maxPower) {
      maxPower = freqData[i];
      maxBin = i;
    }
  }

  const dominantFrequency = (maxBin * sampleRate) / fftSize;
  const spectralCentroid = totalPower > 0 ? Math.min(1, (weightedFreqSum / totalPower) / (sampleRate / 2)) : 0;

  let spectralFlux = 0;
  if (prevSpectrum) {
    for (let i = 0; i < freqBinCount; i++) {
      const diff = linearSpectrum[i] - prevSpectrum[i];
      spectralFlux += diff * diff;
    }
    spectralFlux = Math.min(1, Math.sqrt(spectralFlux) / freqBinCount * 100);
  }

  const binFor250 = Math.floor((250 * fftSize) / sampleRate);
  const binFor2000 = Math.floor((2000 * fftSize) / sampleRate);

  let lowPower = 0, midPower = 0, highPower = 0;
  for (let i = 0; i < freqBinCount; i++) {
    if (i < binFor250) lowPower += linearSpectrum[i];
    else if (i < binFor2000) midPower += linearSpectrum[i];
    else highPower += linearSpectrum[i];
  }
  const maxBandPower = Math.max(lowPower, midPower, highPower, 1e-10);
  const lowEnergy = Math.min(1, lowPower / maxBandPower);
  const midEnergy = Math.min(1, midPower / maxBandPower);
  const highEnergy = Math.min(1, highPower / maxBandPower);

  const silenceThreshold = 0.01;
  let silentSamples = 0;
  for (let i = 0; i < timeDomain.length; i++) {
    if (Math.abs(timeDomain[i]) < silenceThreshold) silentSamples++;
  }
  const silenceRatio = silentSamples / timeDomain.length;

  const onset = amplitude > 0.3 && spectralFlux > 0.2;
  const noiseFloor = Math.min(1, rmsLevel * 0.5);
  const dynamicRange = Math.min(1, amplitude - noiseFloor + 0.1);

  return {
    metrics: {
      amplitude,
      dominantFrequency,
      spectralCentroid,
      spectralFlux,
      zeroCrossingRate,
      lowEnergy,
      midEnergy,
      highEnergy,
      onset,
      rmsLevel: Math.min(1, rmsLevel),
      silenceRatio,
      noiseFloor,
      dynamicRange
    },
    spectrum: linearSpectrum
  };
}

export function drawWaveform(canvas: HTMLCanvasElement, analyser: AnalyserNode) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const width = canvas.width;
  const height = canvas.height;
  const timeDomain = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(timeDomain);

  ctx.fillStyle = "rgba(10, 10, 20, 1)";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "rgba(80, 80, 120, 0.3)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, height / 2);
  ctx.lineTo(width, height / 2);
  ctx.stroke();

  const gradient = ctx.createLinearGradient(0, 0, width, 0);
  gradient.addColorStop(0, "rgba(59, 130, 246, 0.9)");
  gradient.addColorStop(0.5, "rgba(139, 92, 246, 0.9)");
  gradient.addColorStop(1, "rgba(6, 182, 212, 0.9)");

  ctx.strokeStyle = gradient;
  ctx.lineWidth = 2;
  ctx.beginPath();

  const step = timeDomain.length / width;
  for (let x = 0; x < width; x++) {
    const idx = Math.floor(x * step);
    const val = timeDomain[idx] || 0;
    const y = height / 2 + val * height * 0.45;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

export function drawSpectrum(canvas: HTMLCanvasElement, analyser: AnalyserNode) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const width = canvas.width;
  const height = canvas.height;
  const freqData = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(freqData);

  ctx.fillStyle = "rgba(10, 10, 20, 1)";
  ctx.fillRect(0, 0, width, height);

  const barCount = Math.min(64, freqData.length);
  const barWidth = width / barCount;

  for (let i = 0; i < barCount; i++) {
    const val = freqData[i] / 255;
    const barHeight = val * height;
    const hue = 220 + (i / barCount) * 80;
    ctx.fillStyle = `hsla(${hue}, 70%, 55%, 0.8)`;
    ctx.fillRect(i * barWidth, height - barHeight, barWidth - 1, barHeight);
  }
}

export function AcousticSensorPanel() {
  const [isActive, setIsActive] = useState(false);
  const [metrics, setMetrics] = useState<AcousticMetrics | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number>(0);
  const sendIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const prevSpectrumRef = useRef<Float32Array | null>(null);

  const waveformCanvasRef = useRef<HTMLCanvasElement>(null);
  const spectrumCanvasRef = useRef<HTMLCanvasElement>(null);

  const stopSensor = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = 0;
    }
    if (sendIntervalRef.current) {
      clearInterval(sendIntervalRef.current);
      sendIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }
    analyserRef.current = null;
    prevSpectrumRef.current = null;
    setIsActive(false);
    setMetrics(null);
  }, []);

  const startSensor = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const audioCtx = new AudioContext();
      audioContextRef.current = audioCtx;

      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.8;
      source.connect(analyser);
      analyserRef.current = analyser;

      setIsActive(true);

      const draw = () => {
        if (!analyserRef.current) return;
        if (waveformCanvasRef.current) drawWaveform(waveformCanvasRef.current, analyserRef.current);
        if (spectrumCanvasRef.current) drawSpectrum(spectrumCanvasRef.current, analyserRef.current);
        animFrameRef.current = requestAnimationFrame(draw);
      };
      draw();

      sendIntervalRef.current = setInterval(() => {
        if (!analyserRef.current || !audioContextRef.current) return;
        const { metrics: m, spectrum } = computeMetrics(
          analyserRef.current,
          audioContextRef.current.sampleRate,
          prevSpectrumRef.current
        );
        prevSpectrumRef.current = spectrum;
        setMetrics(m);
        apiRequest("POST", "/api/acoustic-sensor", m).catch(() => {});
      }, 200);
    } catch {
      setError("Microphone access denied. Please allow microphone permissions.");
      stopSensor();
    }
  }, [stopSensor]);

  useEffect(() => {
    return () => {
      stopSensor();
    };
  }, [stopSensor]);

  const toggleSensor = () => {
    if (isActive) stopSensor();
    else startSensor();
  };

  return (
    <Card className="border border-border" data-testid="panel-acoustic-sensor">
      <CardHeader
        className="flex flex-row items-center justify-between gap-2 space-y-0 p-3 cursor-pointer"
        onClick={() => setCollapsed(!collapsed)}
        data-testid="acoustic-sensor-header"
      >
        <CardTitle className="text-xs font-medium flex items-center gap-1.5">
          {isActive ? <Mic className="h-3 w-3 text-chart-1" /> : <MicOff className="h-3 w-3 text-muted-foreground" />}
          Air Vibration Sensor
        </CardTitle>
        <Badge variant={isActive ? "default" : "secondary"} className="text-[10px]" data-testid="badge-acoustic-status">
          {isActive ? "Active" : "Inactive"}
        </Badge>
      </CardHeader>

      {!collapsed && (
        <CardContent className="p-3 pt-0 space-y-3">
          <Button
            size="sm"
            variant={isActive ? "destructive" : "default"}
            onClick={(e) => { e.stopPropagation(); toggleSensor(); }}
            className="w-full"
            data-testid="button-toggle-acoustic"
          >
            {isActive ? <><MicOff className="h-3.5 w-3.5 mr-1.5" /> Deactivate</> : <><Mic className="h-3.5 w-3.5 mr-1.5" /> Activate Sensor</>}
          </Button>

          {error && (
            <p className="text-sm text-destructive" data-testid="text-acoustic-error">
              {error}
            </p>
          )}

          {isActive && (
            <>
              <div data-testid="acoustic-waveform-container">
                <p className="text-[10px] text-muted-foreground mb-1 font-medium">Waveform</p>
                <canvas
                  ref={waveformCanvasRef}
                  width={300}
                  height={100}
                  className="w-full rounded-sm"
                  data-testid="canvas-waveform"
                />
              </div>

              <div data-testid="acoustic-spectrum-container">
                <p className="text-[10px] text-muted-foreground mb-1 font-medium">Frequency Spectrum</p>
                <canvas
                  ref={spectrumCanvasRef}
                  width={300}
                  height={60}
                  className="w-full rounded-sm"
                  data-testid="canvas-spectrum"
                />
              </div>

              {metrics && (
                <div className="grid grid-cols-3 gap-1.5" data-testid="acoustic-metrics-grid">
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">Amplitude</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-amplitude">{metrics.amplitude.toFixed(3)}</p>
                  </div>
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">Dom. Freq</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-dominant-freq">{metrics.dominantFrequency.toFixed(0)} Hz</p>
                  </div>
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">Centroid</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-spectral-centroid">{metrics.spectralCentroid.toFixed(3)}</p>
                  </div>
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">Low</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-low-energy">{metrics.lowEnergy.toFixed(2)}</p>
                  </div>
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">Mid</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-mid-energy">{metrics.midEnergy.toFixed(2)}</p>
                  </div>
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">High</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-high-energy">{metrics.highEnergy.toFixed(2)}</p>
                  </div>
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">RMS</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-rms">{metrics.rmsLevel.toFixed(3)}</p>
                  </div>
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">Flux</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-flux">{metrics.spectralFlux.toFixed(3)}</p>
                  </div>
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">Silence</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-silence">{metrics.silenceRatio.toFixed(2)}</p>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      )}
    </Card>
  );
}
