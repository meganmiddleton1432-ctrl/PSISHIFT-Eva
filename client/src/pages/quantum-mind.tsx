import { useRef, useMemo, useState, useCallback, Component, type ReactNode } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { ArrowLeft, Loader2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

class WebGLErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { hasError: boolean }> {
  constructor(props: { fallback: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function detectWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    return !!gl;
  } catch {
    return false;
  }
}

interface QMNode {
  id: number;
  real: number;
  imag: number;
  magnitude: number;
  phase: number;
  population: number;
  energy: number;
}

interface QMLink {
  source: number;
  target: number;
  strength: number;
}

interface QuantumMindData {
  dimensions: { coherence: number; entropy: number; focus: number; memory: number };
  nodes: QMNode[];
  links: QMLink[];
  decoherenceRate: number;
  iteration: number;
  psi: { real: number; imag: number };
  omega: number;
  brainwave: { delta: number; theta: number; alpha: number; beta: number; gamma: number; dominant: string; coherence: number };
  meta: { recursionDepth: number; strangeLoopPhase: number; loopDetected: boolean; paradoxIntensity: number; awarenessOfAwareness: number };
  emotional: { moodLevel: number; volatility: number; moodMomentum: number };
  entanglement: { pairs: Array<Record<string, unknown>>; aggregate: { totalEntanglement: number; systemCoherence: number } } | null;
  qualia: { vividness: number; clarity: number; depth: number };
  phenomenalIntensity: number;
  collapseCharge: number;
}

function getNodePosition(index: number, total: number): [number, number, number] {
  const t = index / total;
  const angle = t * Math.PI * 6;
  const radius = 2 + t * 4;
  const y = (t - 0.5) * 8;
  return [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

interface SignalPulse {
  active: boolean;
  sourceNode: number;
  targetNode: number;
  progress: number;
  speed: number;
  branches: number;
}

interface CollapseState {
  active: boolean;
  progress: number;
  targetNode: number;
  phase: "inward" | "flash" | "scatter";
}

function QuantumNodes({ dataRef, renderedPositionsRef }: { dataRef: React.MutableRefObject<QuantumMindData | null>; renderedPositionsRef: React.MutableRefObject<Array<[number, number, number]>> }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const groupRef = useRef<THREE.Group>(null);
  const smoothRotation = useRef(0);

  useFrame(({ clock }) => {
    const data = dataRef.current;
    if (!meshRef.current || !data) return;
    const mesh = meshRef.current;
    const time = clock.getElapsedTime();

    smoothRotation.current = lerp(smoothRotation.current, data.omega * 0.1, 0.02);
    if (groupRef.current) {
      groupRef.current.rotation.y += smoothRotation.current * 0.01;
    }

    for (let i = 0; i < 31; i++) {
      const node = data.nodes[i];
      if (!node) continue;
      const [x, y, z] = getNodePosition(i, 31);
      renderedPositionsRef.current[i] = [x, y, z];
      const pulse = Math.sin(time * 2 + node.phase) * 0.1 + 1;
      const s = Math.max(0.1, node.population * 1.5 * pulse);
      dummy.position.set(x, y, z);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      const hue = ((node.phase + Math.PI) / (2 * Math.PI)) % 1;
      const sat = Math.min(1, node.magnitude);
      const light = 0.3 + node.energy * 0.4;
      color.setHSL(hue, sat, light);
      mesh.setColorAt(i, color);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <group ref={groupRef}>
      <instancedMesh ref={meshRef} args={[undefined, undefined, 31]}>
        <sphereGeometry args={[0.5, 16, 12]} />
        <meshStandardMaterial
          emissive={new THREE.Color("#ffffff")}
          emissiveIntensity={0.8}
          toneMapped={false}
          transparent
          opacity={0.9}
        />
      </instancedMesh>
    </group>
  );
}

function CoherenceWeb({ dataRef }: { dataRef: React.MutableRefObject<QuantumMindData | null> }) {
  const linesRef = useRef<THREE.Group>(null);
  const maxLinks = 100;

  const lineSegments = useMemo(() => {
    const geom = new THREE.BufferGeometry();
    const positions = new Float32Array(maxLinks * 6);
    const colors = new Float32Array(maxLinks * 6);
    geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geom.setDrawRange(0, 0);
    return geom;
  }, []);

  useFrame(({ clock }) => {
    const data = dataRef.current;
    if (!data) return;
    const time = clock.getElapsedTime();
    const positions = lineSegments.attributes.position as THREE.BufferAttribute;
    const colors = lineSegments.attributes.color as THREE.BufferAttribute;
    const coherence = data.dimensions.coherence;
    const coherenceMul = coherence > 0.6 ? 1.5 : coherence < 0.3 ? 0.3 : 1;

    const linkCount = Math.min(data.links.length, maxLinks);
    for (let i = 0; i < linkCount; i++) {
      const link = data.links[i];
      const [sx, sy, sz] = getNodePosition(link.source, 31);
      const [tx, ty, tz] = getNodePosition(link.target, 31);
      positions.array[i * 6] = sx;
      positions.array[i * 6 + 1] = sy;
      positions.array[i * 6 + 2] = sz;
      positions.array[i * 6 + 3] = tx;
      positions.array[i * 6 + 4] = ty;
      positions.array[i * 6 + 5] = tz;

      const shimmer = (Math.sin(time * 2 + i) * 0.3 + 0.7) * coherenceMul;
      const isPositive = link.strength >= 0;
      const r = isPositive ? 0 : shimmer;
      const g = isPositive ? shimmer : 0;
      const b = shimmer;
      colors.array[i * 6] = r;
      colors.array[i * 6 + 1] = g;
      colors.array[i * 6 + 2] = b;
      colors.array[i * 6 + 3] = r;
      colors.array[i * 6 + 4] = g;
      colors.array[i * 6 + 5] = b;
    }

    lineSegments.setDrawRange(0, linkCount * 2);
    positions.needsUpdate = true;
    colors.needsUpdate = true;
  });

  return (
    <group ref={linesRef}>
      <lineSegments geometry={lineSegments}>
        <lineBasicMaterial vertexColors transparent opacity={0.6} />
      </lineSegments>
    </group>
  );
}

function EntropyCloud({ dataRef, collapseRef }: { dataRef: React.MutableRefObject<QuantumMindData | null>; collapseRef: React.MutableRefObject<CollapseState> }) {
  const PARTICLE_COUNT = 2000;
  const pointsRef = useRef<THREE.Points>(null);
  const velocities = useRef<Float32Array>(new Float32Array(PARTICLE_COUNT * 3));

  const geometry = useMemo(() => {
    const geom = new THREE.BufferGeometry();
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 20;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 20;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 20;
    }
    geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    for (let i = 0; i < PARTICLE_COUNT * 3; i++) {
      velocities.current[i] = (Math.random() - 0.5) * 0.02;
    }
    return geom;
  }, []);

  useFrame(() => {
    const data = dataRef.current;
    if (!pointsRef.current || !data) return;
    const positions = geometry.attributes.position as THREE.BufferAttribute;
    const entropy = data.dimensions.entropy;
    const driftScale = entropy * 0.08;
    const clusterForce = (1 - entropy) * 0.002;
    const collapse = collapseRef.current;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      
      // Apply collapse effect if active
      if (collapse.active) {
        const [targetX, targetY, targetZ] = getNodePosition(collapse.targetNode, 31);
        
        if (collapse.progress < 0.5) {
          // Inward phase: rush particles toward the collapse target
          const inwardStrength = 0.03 * (1 - collapse.progress * 2);
          (positions.array as Float32Array)[i3] = lerp((positions.array as Float32Array)[i3], targetX, inwardStrength);
          (positions.array as Float32Array)[i3 + 1] = lerp((positions.array as Float32Array)[i3 + 1], targetY, inwardStrength);
          (positions.array as Float32Array)[i3 + 2] = lerp((positions.array as Float32Array)[i3 + 2], targetZ, inwardStrength);
        } else {
          // Outward phase: scatter particles away from the collapse target
          const dx = (positions.array as Float32Array)[i3] - targetX;
          const dy = (positions.array as Float32Array)[i3 + 1] - targetY;
          const dz = (positions.array as Float32Array)[i3 + 2] - targetZ;
          const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
          const scatterStrength = (collapse.progress - 0.5) * 2 * 0.05;
          if (dist > 0.001) {
            const nx = dx / dist;
            const ny = dy / dist;
            const nz = dz / dist;
            velocities.current[i3] += nx * scatterStrength;
            velocities.current[i3 + 1] += ny * scatterStrength;
            velocities.current[i3 + 2] += nz * scatterStrength;
          }
        }
      }
      
      velocities.current[i3] += (Math.random() - 0.5) * driftScale;
      velocities.current[i3 + 1] += (Math.random() - 0.5) * driftScale;
      velocities.current[i3 + 2] += (Math.random() - 0.5) * driftScale;

      velocities.current[i3] -= positions.array[i3] * clusterForce;
      velocities.current[i3 + 1] -= positions.array[i3 + 1] * clusterForce;
      velocities.current[i3 + 2] -= positions.array[i3 + 2] * clusterForce;

      velocities.current[i3] *= 0.98;
      velocities.current[i3 + 1] *= 0.98;
      velocities.current[i3 + 2] *= 0.98;

      (positions.array as Float32Array)[i3] += velocities.current[i3];
      (positions.array as Float32Array)[i3 + 1] += velocities.current[i3 + 1];
      (positions.array as Float32Array)[i3 + 2] += velocities.current[i3 + 2];

      const dist = Math.sqrt(
        positions.array[i3] ** 2 + positions.array[i3 + 1] ** 2 + positions.array[i3 + 2] ** 2
      );
      if (dist > 15) {
        const scale = 2 / dist;
        (positions.array as Float32Array)[i3] *= scale;
        (positions.array as Float32Array)[i3 + 1] *= scale;
        (positions.array as Float32Array)[i3 + 2] *= scale;
      }
    }
    positions.needsUpdate = true;
  });

  return (
    <points ref={pointsRef} geometry={geometry}>
      <pointsMaterial
        size={0.08}
        color={new THREE.Color("#ffd700")}
        transparent
        opacity={0.4}
        sizeAttenuation
        depthWrite={false}
      />
    </points>
  );
}

function FocusBeam({ dataRef }: { dataRef: React.MutableRefObject<QuantumMindData | null> }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const targetPos = useRef(new THREE.Vector3(0, 0, 0));
  const currentPos = useRef(new THREE.Vector3(0, 0, 0));
  const currentOpacity = useRef(0);

  useFrame(() => {
    const data = dataRef.current;
    if (!meshRef.current || !data) return;
    const focus = data.dimensions.focus;

    if (focus > 0.3 && data.nodes.length > 0) {
      let maxPop = 0;
      let maxIdx = 0;
      for (let i = 0; i < data.nodes.length; i++) {
        if (data.nodes[i].population > maxPop) {
          maxPop = data.nodes[i].population;
          maxIdx = i;
        }
      }
      const [tx, ty, tz] = getNodePosition(maxIdx, 31);
      targetPos.current.set(tx, ty, tz);
    }

    currentPos.current.lerp(targetPos.current, 0.03);
    currentOpacity.current = lerp(currentOpacity.current, data.dimensions.focus > 0.3 ? data.dimensions.focus * 0.5 : 0, 0.05);

    meshRef.current.position.copy(currentPos.current);
    meshRef.current.position.y += 6;
    meshRef.current.lookAt(currentPos.current);
    const mat = meshRef.current.material as THREE.MeshStandardMaterial;
    mat.opacity = currentOpacity.current;
  });

  return (
    <mesh ref={meshRef}>
      <cylinderGeometry args={[0.05, 0.8, 12, 8, 1, true]} />
      <meshStandardMaterial
        color={new THREE.Color("#aaccff")}
        emissive={new THREE.Color("#aaccff")}
        emissiveIntensity={2}
        transparent
        opacity={0}
        side={THREE.DoubleSide}
        depthWrite={false}
      />
    </mesh>
  );
}

function MemoryTraces({ dataRef, renderedPositionsRef }: { dataRef: React.MutableRefObject<QuantumMindData | null>; renderedPositionsRef: React.MutableRefObject<Array<[number, number, number]>> }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const MAX_SNAPSHOTS = 50;
  const NODES_PER_SNAP = 31;
  const TOTAL_INSTANCES = MAX_SNAPSHOTS * NODES_PER_SNAP;
  const traceBuffer = useRef<Array<{ positions: Array<[number, number, number]>; magnitudes: number[]; phases: number[] }>>([]);
  const lastSnapshotTime = useRef(0);

  useFrame(({ clock }) => {
    const data = dataRef.current;
    if (!meshRef.current || !data) return;
    const mesh = meshRef.current;
    const time = clock.getElapsedTime();
    const memory = data.dimensions.memory;

    if (time - lastSnapshotTime.current > 0.5) {
      lastSnapshotTime.current = time;
      const snap = {
        positions: [...renderedPositionsRef.current],
        magnitudes: data.nodes.map((n) => n.magnitude),
        phases: data.nodes.map((n) => n.phase),
      };
      traceBuffer.current.push(snap);
      if (traceBuffer.current.length > MAX_SNAPSHOTS) {
        traceBuffer.current.shift();
      }
    }

    const buffer = traceBuffer.current;
    let idx = 0;
    for (let s = 0; s < buffer.length; s++) {
      const age = (buffer.length - s) / buffer.length;
      const baseOpacity = lerp(0.01, 0.3, 1 - age) * (0.5 + memory * 0.5);
      const snap = buffer[s];
      for (let n = 0; n < NODES_PER_SNAP; n++) {
        const [x, y, z] = snap.positions[n];
        const mag = snap.magnitudes[n] || 0;
        const scale = mag * 0.4 * baseOpacity * 3;
        dummy.position.set(x, y, z);
        dummy.scale.set(scale, scale, scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);

        const hue = ((snap.phases[n] + Math.PI) / (2 * Math.PI)) % 1;
        color.setHSL(hue, 0.5, 0.5);
        mesh.setColorAt(idx, color);
        idx++;
      }
    }

    for (; idx < TOTAL_INSTANCES; idx++) {
      dummy.scale.set(0, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, TOTAL_INSTANCES]}>
      <sphereGeometry args={[0.3, 6, 4]} />
      <meshBasicMaterial transparent opacity={0.15} toneMapped={false} />
    </instancedMesh>
  );
}

function CollapseEffect({ dataRef, collapseRef }: { dataRef: React.MutableRefObject<QuantumMindData | null>; collapseRef: React.MutableRefObject<CollapseState> }) {
  const lightRef = useRef<THREE.PointLight>(null);

  useFrame(() => {
    const data = dataRef.current;
    if (!lightRef.current || !data) return;

    if (data.collapseCharge > 0.7 && !collapseRef.current.active) {
      let maxIdx = 0;
      let maxPop = 0;
      for (let i = 0; i < data.nodes.length; i++) {
        if (data.nodes[i].population > maxPop) {
          maxPop = data.nodes[i].population;
          maxIdx = i;
        }
      }
      collapseRef.current = { active: true, progress: 0, targetNode: maxIdx, phase: "inward" };
    }

    if (collapseRef.current.active) {
      collapseRef.current.progress += 0.02;
      if (collapseRef.current.progress < 0.4) {
        collapseRef.current.phase = "inward";
        lightRef.current.intensity = collapseRef.current.progress * 5;
      } else if (collapseRef.current.progress < 0.5) {
        collapseRef.current.phase = "flash";
        lightRef.current.intensity = 8;
      } else if (collapseRef.current.progress < 1) {
        collapseRef.current.phase = "scatter";
        lightRef.current.intensity = lerp(8, 0, (collapseRef.current.progress - 0.5) * 2);
      } else {
        collapseRef.current.active = false;
        collapseRef.current.progress = 0;
        lightRef.current.intensity = 0;
      }

      const [tx, ty, tz] = getNodePosition(collapseRef.current.targetNode, 31);
      lightRef.current.position.set(tx, ty, tz);
    }
  });

  return <pointLight ref={lightRef} intensity={0} color="#ffffff" distance={30} />;
}

function SignalPulses({ dataRef }: { dataRef: React.MutableRefObject<QuantumMindData | null> }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const MAX_SIGNALS = 10;
  const signals = useRef<SignalPulse[]>(
    Array.from({ length: MAX_SIGNALS }, () => ({ active: false, sourceNode: 0, targetNode: 0, progress: 0, speed: 0.02, branches: 0 }))
  );
  const lastSpawn = useRef(0);

  useFrame(({ clock }) => {
    const data = dataRef.current;
    if (!meshRef.current || !data || data.links.length === 0) return;
    const mesh = meshRef.current;
    const time = clock.getElapsedTime();
    const gamma = data.brainwave?.gamma || 0.5;

    if (time - lastSpawn.current > 2) {
      lastSpawn.current = time;
      const inactive = signals.current.find((s) => !s.active);
      if (inactive) {
        const link = data.links[Math.floor(Math.random() * data.links.length)];
        inactive.active = true;
        inactive.sourceNode = link.source;
        inactive.targetNode = link.target;
        inactive.progress = 0;
        inactive.speed = 0.01 + gamma * 0.03;
        inactive.branches = 0;
      }
    }

    for (let i = 0; i < MAX_SIGNALS; i++) {
      const sig = signals.current[i];
      if (sig.active) {
        sig.progress += sig.speed;
        if (sig.progress >= 1) {
          if (sig.branches < 2) {
            const nextLinks = data.links.filter((l) => l.source === sig.targetNode || l.target === sig.targetNode);
            if (nextLinks.length > 0) {
              const next = nextLinks[Math.floor(Math.random() * nextLinks.length)];
              sig.sourceNode = sig.targetNode;
              sig.targetNode = next.source === sig.targetNode ? next.target : next.source;
              sig.progress = 0;
              sig.branches++;
            } else {
              sig.active = false;
            }
          } else {
            sig.active = false;
          }
        }

        if (sig.active) {
          const [sx, sy, sz] = getNodePosition(sig.sourceNode, 31);
          const [tx, ty, tz] = getNodePosition(sig.targetNode, 31);
          const p = sig.progress;
          dummy.position.set(
            sx + (tx - sx) * p,
            sy + (ty - sy) * p,
            sz + (tz - sz) * p
          );
          dummy.scale.set(0.15, 0.15, 0.15);
        } else {
          dummy.scale.set(0, 0, 0);
        }
      } else {
        dummy.scale.set(0, 0, 0);
      }
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, MAX_SIGNALS]}>
      <sphereGeometry args={[1, 8, 6]} />
      <meshStandardMaterial
        color={new THREE.Color("#00ffff")}
        emissive={new THREE.Color("#00ffff")}
        emissiveIntensity={3}
        toneMapped={false}
      />
    </instancedMesh>
  );
}

function BoundaryShell() {
  const meshRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    if (meshRef.current) {
      meshRef.current.rotation.y = clock.getElapsedTime() * 0.05;
      meshRef.current.rotation.x = Math.sin(clock.getElapsedTime() * 0.03) * 0.1;
    }
  });

  return (
    <mesh ref={meshRef}>
      <sphereGeometry args={[14, 24, 16]} />
      <meshBasicMaterial color="#334455" wireframe transparent opacity={0.04} />
    </mesh>
  );
}

function CameraShake({ dataRef }: { dataRef: React.MutableRefObject<QuantumMindData | null> }) {
  const { camera } = useThree();
  const basePos = useRef(new THREE.Vector3());
  const initialized = useRef(false);

  useFrame(() => {
    const data = dataRef.current;
    if (!data) return;
    if (!initialized.current) {
      basePos.current.copy(camera.position);
      initialized.current = true;
    }
    const vol = data.emotional?.volatility || 0;
    const shake = vol * 0.15;
    camera.position.x = basePos.current.x + (Math.random() - 0.5) * shake;
    camera.position.y = basePos.current.y + (Math.random() - 0.5) * shake;
    camera.position.z = basePos.current.z + (Math.random() - 0.5) * shake;
  });

  return null;
}

function Scene({ dataRef, collapseRef, renderedPositionsRef }: { dataRef: React.MutableRefObject<QuantumMindData | null>; collapseRef: React.MutableRefObject<CollapseState>; renderedPositionsRef: React.MutableRefObject<Array<[number, number, number]>> }) {
  return (
    <>
      <ambientLight intensity={0.3} />
      <pointLight position={[10, 10, 10]} intensity={0.6} />
      <pointLight position={[-10, -5, -10]} intensity={0.2} color="#8844ff" />
      <fog attach="fog" args={["#050510", 20, 60]} />
      <QuantumNodes dataRef={dataRef} renderedPositionsRef={renderedPositionsRef} />
      <CoherenceWeb dataRef={dataRef} />
      <EntropyCloud dataRef={dataRef} collapseRef={collapseRef} />
      <FocusBeam dataRef={dataRef} />
      <MemoryTraces dataRef={dataRef} renderedPositionsRef={renderedPositionsRef} />
      <CollapseEffect dataRef={dataRef} collapseRef={collapseRef} />
      <SignalPulses dataRef={dataRef} />
      <BoundaryShell />
      <CameraShake dataRef={dataRef} />
      <OrbitControls enableDamping dampingFactor={0.1} autoRotate autoRotateSpeed={0.3} />
    </>
  );
}

function DimensionBar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex items-center gap-2" data-testid={`bar-${label.toLowerCase()}`}>
      <span className="text-[10px] text-white/70 w-16 font-mono">{label}</span>
      <div className="flex-1 h-1.5 bg-white/10 rounded-sm overflow-hidden">
        <div
          className="h-full rounded-sm transition-all duration-700"
          style={{ width: `${Math.min(value * 100, 100)}%`, backgroundColor: color }}
        />
      </div>
      <span className="text-[10px] font-mono text-white/60 w-8 text-right">{value.toFixed(2)}</span>
    </div>
  );
}

function HUD({ data }: { data: QuantumMindData }) {
  const psiMag = Math.sqrt(data.psi.real ** 2 + data.psi.imag ** 2);
  const psiPhase = Math.atan2(data.psi.imag, data.psi.real);

  return (
    <div className="absolute bottom-4 left-4 z-10 w-64 space-y-2" data-testid="hud-panel">
      <div className="bg-black/70 backdrop-blur-md rounded-md border border-white/10 p-3 space-y-2">
        <DimensionBar label="Coherence" value={data.dimensions.coherence} color="#00ffff" />
        <DimensionBar label="Entropy" value={data.dimensions.entropy} color="#ffa500" />
        <DimensionBar label="Focus" value={data.dimensions.focus} color="#ffffff" />
        <DimensionBar label="Memory" value={data.dimensions.memory} color="#aa66ff" />
      </div>
      <div className="bg-black/70 backdrop-blur-md rounded-md border border-white/10 p-3 space-y-1 font-mono text-[10px] text-white/60">
        <div className="flex justify-between">
          <span>Iteration</span>
          <span className="text-white/80" data-testid="text-iteration">{data.iteration}</span>
        </div>
        <div className="flex justify-between">
          <span>Omega</span>
          <span className="text-white/80" data-testid="text-omega">{data.omega.toFixed(4)}</span>
        </div>
        <div className="flex justify-between">
          <span>Brainwave</span>
          <span className="text-cyan-400" data-testid="text-brainwave">{data.brainwave.dominant}</span>
        </div>
        <div className="flex justify-between">
          <span>Paradox</span>
          <span className="text-white/80" data-testid="text-paradox">{data.meta.paradoxIntensity.toFixed(3)}</span>
        </div>
        <div className="flex justify-between">
          <span>Psi |mag|</span>
          <span className="text-white/80" data-testid="text-psi-mag">{psiMag.toFixed(4)}</span>
        </div>
        <div className="flex justify-between">
          <span>Psi phase</span>
          <span className="text-white/80" data-testid="text-psi-phase">{psiPhase.toFixed(4)}</span>
        </div>
        <div className="flex justify-between">
          <span>Collapse</span>
          <span className={data.collapseCharge > 0.7 ? "text-red-400" : "text-white/80"} data-testid="text-collapse">
            {data.collapseCharge.toFixed(3)}
          </span>
        </div>
      </div>
      <Link href="/">
        <Button variant="outline" size="sm" className="w-full gap-1 text-xs border-white/20 text-white/80" data-testid="link-back-chat">
          <ArrowLeft className="h-3 w-3" />
          Back to Chat
        </Button>
      </Link>
    </div>
  );
}

function Header({ data }: { data: QuantumMindData | null }) {
  const psiMag = data ? Math.sqrt(data.psi.real ** 2 + data.psi.imag ** 2) : 0;
  const psiPhase = data ? Math.atan2(data.psi.imag, data.psi.real) : 0;

  return (
    <header className="flex items-center justify-between px-4 py-2 border-b border-white/10 bg-black/80 backdrop-blur-sm z-20 relative">
      <div className="flex items-center gap-3">
        <Link href="/">
          <Button variant="ghost" size="icon" className="text-white/70" data-testid="link-back-home">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h1 className="font-semibold text-sm text-white" data-testid="text-page-title">Quantum Mind</h1>
          <p className="text-[10px] text-white/50 font-mono" data-testid="text-psi-subtitle">
            {data ? `|psi| = ${psiMag.toFixed(4)}  phase = ${psiPhase.toFixed(4)}` : "Loading..."}
          </p>
        </div>
      </div>
    </header>
  );
}

export default function QuantumMind() {
  const [webglAvailable] = useState(() => detectWebGL());
  const dataRef = useRef<QuantumMindData | null>(null);
  const collapseRef = useRef<CollapseState>({ active: false, progress: 0, targetNode: 0, phase: "inward" });
  const renderedPositionsRef = useRef<Array<[number, number, number]>>(Array(31).fill([0, 0, 0]));

  const { data, isLoading } = useQuery<QuantumMindData>({
    queryKey: ["/api/quantum-mind"],
    refetchInterval: 1500,
  });

  const updateDataRef = useCallback((newData: QuantumMindData | undefined) => {
    if (newData) {
      dataRef.current = newData;
    }
  }, []);

  if (data) {
    updateDataRef(data);
  }

  const fallbackView = (
    <div className="flex-1 flex items-center justify-center bg-zinc-950 p-4">
      <div className="space-y-3 text-center">
        <div className="flex items-center justify-center gap-2 text-amber-400 text-sm" data-testid="text-webgl-fallback">
          <AlertTriangle className="h-4 w-4" />
          WebGL not available
        </div>
        <p className="text-white/50 text-xs">This visualization requires WebGL support.</p>
      </div>
    </div>
  );

  return (
    <div className="h-screen flex flex-col" style={{ backgroundColor: "#050510" }} data-testid="page-quantum-mind">
      <Header data={data || null} />

      <div className="flex-1 relative">
        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center z-10">
            <div className="flex items-center gap-2 text-white/60">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-sm">Loading quantum mind...</span>
            </div>
          </div>
        )}

        {data && <HUD data={data} />}

        {webglAvailable && data ? (
          <WebGLErrorBoundary fallback={fallbackView}>
            <Canvas
              camera={{ position: [12, 8, 12], fov: 50 }}
              gl={{ antialias: true, alpha: false }}
              style={{ background: "#050510", width: "100%", height: "100%" }}
              data-testid="canvas-3d"
            >
              <Scene dataRef={dataRef} collapseRef={collapseRef} renderedPositionsRef={renderedPositionsRef} />
            </Canvas>
          </WebGLErrorBoundary>
        ) : data ? (
          fallbackView
        ) : null}
      </div>
    </div>
  );
}
