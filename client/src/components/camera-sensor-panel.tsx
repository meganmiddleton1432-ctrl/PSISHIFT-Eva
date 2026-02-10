import { useState, useRef, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Camera, CameraOff } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";

export interface VisualMetrics {
  brightness: number;
  contrast: number;
  motionLevel: number;
  colorDominance: { red: number; green: number; blue: number };
  edgeDensity: number;
  entropy: number;
  facePresence: boolean;
  opticalFlowMagnitude: number;
  saturation: number;
  warmth: number;
}

export function computeVisualMetrics(
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  prevFrameData: Uint8ClampedArray | null
): { metrics: VisualMetrics; frameData: Uint8ClampedArray } {
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  canvas.width = video.videoWidth || 320;
  canvas.height = video.videoHeight || 240;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;
  const pixelCount = canvas.width * canvas.height;

  let totalLum = 0;
  let totalR = 0;
  let totalG = 0;
  let totalB = 0;
  let totalSat = 0;
  let motionSum = 0;
  const lumValues = new Float32Array(pixelCount);

  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];

    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    lumValues[i] = lum;
    totalLum += lum;
    totalR += r;
    totalG += g;
    totalB += b;

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    totalSat += sat;

    if (prevFrameData) {
      const diff = Math.abs(r - prevFrameData[idx]) +
        Math.abs(g - prevFrameData[idx + 1]) +
        Math.abs(b - prevFrameData[idx + 2]);
      motionSum += diff / 765;
    }
  }

  const brightness = totalLum / pixelCount;

  let varianceSum = 0;
  for (let i = 0; i < pixelCount; i++) {
    const d = lumValues[i] - brightness;
    varianceSum += d * d;
  }
  const contrast = Math.min(1, Math.sqrt(varianceSum / pixelCount) * 4);

  const motionLevel = prevFrameData ? Math.min(1, (motionSum / pixelCount) * 3) : 0;

  const totalColor = totalR + totalG + totalB || 1;
  const colorDominance = {
    red: totalR / totalColor,
    green: totalG / totalColor,
    blue: totalB / totalColor,
  };

  const w = canvas.width;
  const h = canvas.height;
  let edgeSum = 0;
  let edgeCount = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const gx = lumValues[idx + 1] - lumValues[idx - 1];
      const gy = lumValues[idx + w] - lumValues[idx - w];
      edgeSum += Math.sqrt(gx * gx + gy * gy);
      edgeCount++;
    }
  }
  const edgeDensity = edgeCount > 0 ? Math.min(1, (edgeSum / edgeCount) * 5) : 0;

  const histBins = 32;
  const histogram = new Float32Array(histBins);
  for (let i = 0; i < pixelCount; i++) {
    const bin = Math.min(histBins - 1, Math.floor(lumValues[i] * histBins));
    histogram[bin]++;
  }
  let entropy = 0;
  for (let i = 0; i < histBins; i++) {
    const p = histogram[i] / pixelCount;
    if (p > 0) entropy -= p * Math.log2(p);
  }
  const maxEntropy = Math.log2(histBins);
  entropy = maxEntropy > 0 ? entropy / maxEntropy : 0;

  const saturation = totalSat / pixelCount;

  const warmth = Math.min(1, (totalR + totalG) / (totalB * 2 + 1));

  const frameDataCopy = new Uint8ClampedArray(data);

  return {
    metrics: {
      brightness,
      contrast,
      motionLevel,
      colorDominance,
      edgeDensity,
      entropy,
      facePresence: false,
      opticalFlowMagnitude: motionLevel,
      saturation,
      warmth,
    },
    frameData: frameDataCopy,
  };
}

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

export function CameraSensorPanel() {
  const [isActive, setIsActive] = useState(false);
  const [metrics, setMetrics] = useState<VisualMetrics | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analysisCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const heatmapCanvasRef = useRef<HTMLCanvasElement>(null);
  const captureIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const sendIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const prevFrameRef = useRef<Uint8ClampedArray | null>(null);
  const latestMetricsRef = useRef<VisualMetrics | null>(null);
  const currentFrameRef = useRef<Uint8ClampedArray | null>(null);

  const stopSensor = useCallback(() => {
    if (captureIntervalRef.current) {
      clearInterval(captureIntervalRef.current);
      captureIntervalRef.current = null;
    }
    if (sendIntervalRef.current) {
      clearInterval(sendIntervalRef.current);
      sendIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    prevFrameRef.current = null;
    latestMetricsRef.current = null;
    currentFrameRef.current = null;
    setIsActive(false);
    setMetrics(null);
  }, []);

  const startSensor = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      if (!analysisCanvasRef.current) {
        analysisCanvasRef.current = document.createElement("canvas");
      }

      setIsActive(true);

      captureIntervalRef.current = setInterval(() => {
        if (!videoRef.current || !analysisCanvasRef.current) return;
        if (videoRef.current.readyState < 2) return;

        const { metrics: m, frameData } = computeVisualMetrics(
          analysisCanvasRef.current,
          videoRef.current,
          prevFrameRef.current
        );

        if (heatmapCanvasRef.current) {
          drawMotionHeatmap(
            heatmapCanvasRef.current,
            frameData,
            prevFrameRef.current,
            videoRef.current.videoWidth || 320,
            videoRef.current.videoHeight || 240
          );
        }

        prevFrameRef.current = frameData;
        currentFrameRef.current = frameData;
        latestMetricsRef.current = m;
        setMetrics(m);
      }, 200);

      sendIntervalRef.current = setInterval(() => {
        if (latestMetricsRef.current) {
          apiRequest("POST", "/api/visual-sensor", latestMetricsRef.current).catch(() => {});
        }
      }, 500);
    } catch {
      setError("Camera access denied. Please allow camera permissions.");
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
    <Card className="border border-border" data-testid="panel-visual-sensor">
      <CardHeader
        className="flex flex-row items-center justify-between gap-2 space-y-0 p-3 cursor-pointer"
        onClick={() => setCollapsed(!collapsed)}
        data-testid="visual-sensor-header"
      >
        <CardTitle className="text-xs font-medium flex items-center gap-1.5">
          {isActive ? <Camera className="h-3 w-3 text-chart-1" /> : <CameraOff className="h-3 w-3 text-muted-foreground" />}
          Visual Cortex Sensor
        </CardTitle>
        <Badge variant={isActive ? "default" : "secondary"} className="text-[10px]" data-testid="badge-visual-status">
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
            data-testid="button-toggle-visual"
          >
            {isActive ? <><CameraOff className="h-3.5 w-3.5 mr-1.5" /> Deactivate</> : <><Camera className="h-3.5 w-3.5 mr-1.5" /> Activate Sensor</>}
          </Button>

          {error && (
            <p className="text-sm text-destructive" data-testid="text-visual-error">
              {error}
            </p>
          )}

          {isActive && (
            <>
              <div data-testid="visual-feed-container">
                <p className="text-[10px] text-muted-foreground mb-1 font-medium">Live Feed</p>
                <video
                  ref={videoRef}
                  muted
                  playsInline
                  className="w-full rounded-sm bg-black"
                  style={{ maxHeight: "160px", objectFit: "contain" }}
                  data-testid="video-feed"
                />
              </div>

              <div data-testid="visual-heatmap-container">
                <p className="text-[10px] text-muted-foreground mb-1 font-medium">Motion Heatmap</p>
                <canvas
                  ref={heatmapCanvasRef}
                  width={300}
                  height={60}
                  className="w-full rounded-sm"
                  data-testid="canvas-motion-heatmap"
                />
              </div>

              {metrics && (
                <div className="grid grid-cols-3 gap-1.5" data-testid="visual-metrics-grid">
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">Brightness</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-brightness">{metrics.brightness.toFixed(3)}</p>
                  </div>
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">Contrast</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-contrast">{metrics.contrast.toFixed(3)}</p>
                  </div>
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">Motion</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-motion">{metrics.motionLevel.toFixed(3)}</p>
                  </div>
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">Edge Density</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-edge-density">{metrics.edgeDensity.toFixed(3)}</p>
                  </div>
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">Entropy</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-entropy">{metrics.entropy.toFixed(3)}</p>
                  </div>
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">Saturation</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-saturation">{metrics.saturation.toFixed(3)}</p>
                  </div>
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">Warmth</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-warmth">{metrics.warmth.toFixed(3)}</p>
                  </div>
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">Red</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-red">{metrics.colorDominance.red.toFixed(3)}</p>
                  </div>
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">Green</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-green">{metrics.colorDominance.green.toFixed(3)}</p>
                  </div>
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">Blue</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-blue">{metrics.colorDominance.blue.toFixed(3)}</p>
                  </div>
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">Optical Flow</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-optical-flow">{metrics.opticalFlowMagnitude.toFixed(3)}</p>
                  </div>
                  <div className="p-1.5 rounded bg-muted/40 text-center">
                    <p className="text-[9px] text-muted-foreground">Face</p>
                    <p className="text-xs font-mono font-medium" data-testid="metric-face">{metrics.facePresence ? "Yes" : "No"}</p>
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
