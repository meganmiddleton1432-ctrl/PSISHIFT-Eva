import { useRef, useEffect, useMemo } from "react";
import { Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, Html } from "@react-three/drei";
import * as THREE from "three";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Zap, RotateCcw, Activity, Loader2 } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";

interface SpatialFieldFrontendData {
  dimensions: [number, number, number];
  amplitudes: number[];
  phases: number[];
  regionCenters: Record<string, [number, number, number]>;
  regionRadii: Record<string, number>;
  observables: {
    regionProbabilities: Record<string, number>;
    totalEnergy: number;
    kineticEnergy: number;
    potentialEnergy: number;
    interRegionCoherence: number;
    spatialEntropy: number;
    peakLocation: [number, number, number];
    peakAmplitude: number;
    probabilityCurrent: [number, number, number];
    interferenceIndex: number;
    propagationSpeed: number;
    regionPhases: Record<string, number>;
  };
  iteration: number;
}

const REGION_COLORS: Record<string, string> = {
  focused: "#00ffff",
  diffuse: "#4488ff",
  creative: "#ff00ff",
  analytical: "#00ff88",
  emotional: "#ff4444",
  reflective: "#ffd700",
};

const REGION_THREE_COLORS: Record<string, THREE.Color> = {
  focused: new THREE.Color("#00ffff"),
  diffuse: new THREE.Color("#4488ff"),
  creative: new THREE.Color("#ff00ff"),
  analytical: new THREE.Color("#00ff88"),
  emotional: new THREE.Color("#ff4444"),
  reflective: new THREE.Color("#ffd700"),
};

function VoxelCloud({ amplitudes, phases, dimensions }: { amplitudes: number[]; phases: number[]; dimensions: [number, number, number] }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const [nx, ny, nz] = dimensions;
  const offsetX = (nx - 1) / 2;
  const offsetY = (ny - 1) / 2;
  const offsetZ = (nz - 1) / 2;

  const visibleIndices = useMemo(() => {
    const indices: number[] = [];
    for (let i = 0; i < amplitudes.length; i++) {
      if (amplitudes[i] > 0.001) indices.push(i);
    }
    return indices;
  }, [amplitudes]);

  useEffect(() => {
    if (!meshRef.current) return;
    const mesh = meshRef.current;
    const color = new THREE.Color();

    for (let idx = 0; idx < visibleIndices.length; idx++) {
      const i = visibleIndices[idx];
      const amp = amplitudes[i];
      const phase = phases[i];

      const iz = Math.floor(i / (nx * ny));
      const iy = Math.floor((i % (nx * ny)) / nx);
      const ix = i % nx;

      const scale = Math.min(Math.max(Math.sqrt(amp) * 1.5, 0.02), 0.3);

      dummy.position.set(ix - offsetX, iy - offsetY, iz - offsetZ);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);

      const hue = ((phase + Math.PI) / (2 * Math.PI));
      const saturation = Math.min(amp * 5, 1);
      color.setHSL(hue, saturation, 0.5 + amp * 0.3);
      mesh.setColorAt(idx, color);
    }

    for (let idx = visibleIndices.length; idx < amplitudes.length; idx++) {
      dummy.position.set(0, 0, 0);
      dummy.scale.setScalar(0);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [amplitudes, phases, dimensions, visibleIndices, dummy, nx, ny, nz, offsetX, offsetY, offsetZ]);

  useFrame(() => {
    if (meshRef.current) {
      meshRef.current.rotation.y += 0.001;
    }
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, amplitudes.length]}>
      <sphereGeometry args={[0.5, 8, 6]} />
      <meshStandardMaterial transparent opacity={0.85} toneMapped={false} />
    </instancedMesh>
  );
}

function RegionWireframes({ regionCenters, regionRadii }: { regionCenters: Record<string, [number, number, number]>; regionRadii: Record<string, number> }) {
  const offsetX = 3.5;
  const offsetY = 3.5;
  const offsetZ = 3.5;

  return (
    <>
      {Object.entries(regionCenters).map(([name, center]) => {
        const radius = regionRadii[name] || 1;
        const color = REGION_THREE_COLORS[name] || new THREE.Color("#ffffff");
        return (
          <group key={name} position={[center[0] - offsetX, center[1] - offsetY, center[2] - offsetZ]}>
            <mesh>
              <sphereGeometry args={[radius, 16, 12]} />
              <meshBasicMaterial color={color} wireframe transparent opacity={0.15} />
            </mesh>
            <Html center distanceFactor={15} style={{ pointerEvents: "none" }}>
              <div className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/70 text-white whitespace-nowrap border border-white/20">
                {name}
              </div>
            </Html>
          </group>
        );
      })}
    </>
  );
}

function Scene({ data }: { data: SpatialFieldFrontendData }) {
  return (
    <>
      <ambientLight intensity={0.4} />
      <pointLight position={[10, 10, 10]} intensity={0.8} />
      <pointLight position={[-10, -5, -10]} intensity={0.3} color="#8844ff" />
      <VoxelCloud amplitudes={data.amplitudes} phases={data.phases} dimensions={data.dimensions} />
      <RegionWireframes regionCenters={data.regionCenters} regionRadii={data.regionRadii} />
      <OrbitControls enableDamping dampingFactor={0.1} />
      <gridHelper args={[8, 8, "#333333", "#222222"]} position={[0, -4, 0]} />
    </>
  );
}

function ObservablesPanel({ data }: { data: SpatialFieldFrontendData }) {
  const obs = data.observables;

  return (
    <div className="absolute top-16 right-4 w-72 max-h-[calc(100vh-5rem)] overflow-y-auto space-y-3 z-10">
      <Card className="bg-black/70 backdrop-blur-md border-white/10">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm text-white flex items-center gap-2">
            <Activity className="h-4 w-4" />
            Observables
          </CardTitle>
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="outline" className="text-[10px] font-mono border-white/20 text-white/80">
              Iteration {data.iteration}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <p className="text-[11px] text-white/60 mb-2 font-medium">Region Probabilities</p>
            <div className="space-y-1.5">
              {Object.entries(obs.regionProbabilities).map(([name, prob]) => (
                <div key={name} className="flex items-center gap-2">
                  <span className="text-[10px] text-white/70 w-16 truncate capitalize">{name}</span>
                  <div className="flex-1 h-2 bg-white/10 rounded-sm overflow-hidden">
                    <div
                      className="h-full rounded-sm transition-all duration-500"
                      style={{
                        width: `${Math.min(prob * 100, 100)}%`,
                        backgroundColor: REGION_COLORS[name] || "#888",
                      }}
                    />
                  </div>
                  <span className="text-[10px] font-mono text-white/60 w-10 text-right">
                    {(prob * 100).toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-white/10 pt-3">
            <p className="text-[11px] text-white/60 mb-2 font-medium">Energy</p>
            <div className="grid grid-cols-3 gap-2">
              <div className="text-center">
                <p className="text-[9px] text-white/50">Total</p>
                <p className="text-xs font-mono text-white">{obs.totalEnergy.toFixed(3)}</p>
              </div>
              <div className="text-center">
                <p className="text-[9px] text-white/50">Kinetic</p>
                <p className="text-xs font-mono text-white">{obs.kineticEnergy.toFixed(3)}</p>
              </div>
              <div className="text-center">
                <p className="text-[9px] text-white/50">Potential</p>
                <p className="text-xs font-mono text-white">{obs.potentialEnergy.toFixed(3)}</p>
              </div>
            </div>
          </div>

          <div className="border-t border-white/10 pt-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-white/60">Spatial Entropy</span>
              <span className="text-[10px] font-mono text-white">{obs.spatialEntropy.toFixed(4)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-white/60">Coherence</span>
              <span className="text-[10px] font-mono text-white">{obs.interRegionCoherence.toFixed(4)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-white/60">Interference</span>
              <span className="text-[10px] font-mono text-white">{obs.interferenceIndex.toFixed(4)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-white/60">Peak Amplitude</span>
              <span className="text-[10px] font-mono text-white">{obs.peakAmplitude.toFixed(4)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-white/60">Peak Location</span>
              <span className="text-[10px] font-mono text-white">
                [{obs.peakLocation.map(v => v.toFixed(0)).join(", ")}]
              </span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function SpatialField() {
  const { data, isLoading } = useQuery<SpatialFieldFrontendData>({
    queryKey: ["/api/spatial-field"],
    refetchInterval: 2000,
  });

  const evolveMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/spatial-field/evolve"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/spatial-field"] }),
  });

  const resetMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/spatial-field/reset"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/spatial-field"] }),
  });

  return (
    <div className="h-screen flex flex-col bg-zinc-950">
      <header className="flex items-center justify-between px-4 py-2 border-b border-white/10 bg-black/80 backdrop-blur-sm z-20 relative">
        <div className="flex items-center gap-3">
          <Link href="/">
            <Button variant="ghost" size="icon" className="text-white/70 hover-elevate" data-testid="link-back-home">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h1 className="font-semibold text-sm text-white">Spatial Cognitive Field</h1>
            <p className="text-[10px] text-white/50">8x8x8 Quantum Probability Density</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-1 text-xs border-white/20 text-white/80"
            onClick={() => evolveMutation.mutate()}
            disabled={evolveMutation.isPending}
            data-testid="button-pulse"
          >
            {evolveMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Zap className="h-3 w-3" />}
            Pulse
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1 text-xs border-white/20 text-white/80"
            onClick={() => resetMutation.mutate()}
            disabled={resetMutation.isPending}
            data-testid="button-reset"
          >
            {resetMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <RotateCcw className="h-3 w-3" />}
            Reset
          </Button>
        </div>
      </header>

      <div className="flex-1 relative">
        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center z-10">
            <div className="flex items-center gap-2 text-white/60">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-sm">Loading spatial field...</span>
            </div>
          </div>
        )}

        {data && <ObservablesPanel data={data} />}

        <Canvas
          camera={{ position: [8, 6, 8], fov: 50 }}
          gl={{ antialias: true, alpha: false }}
          style={{ background: "#09090b" }}
          data-testid="canvas-3d"
        >
          {data && <Scene data={data} />}
        </Canvas>
      </div>
    </div>
  );
}
