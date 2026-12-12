"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Instance, Instances, OrbitControls } from "@react-three/drei";
import { MathUtils, type Group } from "three";
import type { YardProject } from "@/components/overview/yardModel";
import { useTheme } from "@/lib/theme";

// One stack is two containers wide and two deep.
const BOX = { length: 1.5, height: 0.5, width: 0.66 };
const GAP = 0.07;
const PER_LEVEL = 4;
const MAX_BOXES = 40;
const CELL = { x: 4.1, z: 2.5 };
const SCENES = {
  dark: { bg: "#050505", ground: "#0d0d0d", grid: ["#2a2a2a", "#1c1c1c"], sky: ["#ffffff", "#222222"], pad: "#2e2e2e", activePad: "#fde047", faded: "#1c1c1c", done: "#7c7c7c", open: "#facc15", overdue: "#cf432c" },
  light: { bg: "#e7eef2", ground: "#e2eaef", grid: ["#c9d6de", "#d5e0e6"], sky: ["#ffffff", "#8ea3b4"], pad: "#c3d0da", activePad: "#1f6f8b", faded: "#dbe3e9", done: "#8ba2b5", open: "#e8a317", overdue: "#cf432c" },
} as const;
type Scene = (typeof SCENES)[keyof typeof SCENES];

type Props = {
  projects: YardProject[];
  activeId: string | null;
  onHover: (id: string | null) => void;
  onOpen: (id: string) => void;
  zoom: number;
};

/** How many tasks one container stands for, so the tallest stack stays readable. */
export function tasksPerBox(projects: YardProject[]) {
  return Math.max(1, Math.ceil(Math.max(0, ...projects.map((p) => p.done + p.open + p.overdue)) / MAX_BOXES));
}

function colorsFor(project: YardProject, per: number, scene: Scene) {
  const count = (n: number) => (n > 0 ? Math.max(1, Math.round(n / per)) : 0);
  // Bottom to top, so late work is always on show.
  return [
    ...Array<string>(count(project.done)).fill(scene.done),
    ...Array<string>(count(project.open)).fill(scene.open),
    ...Array<string>(count(project.overdue)).fill(scene.overdue),
  ];
}

function Stack({
  project,
  colors,
  scene,
  position,
  delay,
  active,
  still,
  onHover,
  onOpen,
}: {
  project: YardProject;
  colors: string[];
  scene: Scene;
  position: [number, number, number];
  delay: number;
  active: boolean;
  still: boolean;
  onHover: Props["onHover"];
  onOpen: Props["onOpen"];
}) {
  const group = useRef<Group>(null);
  const clock = useRef(0);
  const invalidate = useThree((state) => state.invalidate);

  // Stacks are lowered into place once, then lift slightly while pointed at.
  useFrame((_, delta) => {
    const node = group.current;
    if (!node) return;
    clock.current += Math.min(delta, 0.05);
    const target = clock.current < delay ? 7 : active ? 0.45 : 0;
    const next = still ? (active ? 0.45 : 0) : MathUtils.damp(node.position.y, target, 7, Math.min(delta, 0.05));
    if (Math.abs(next - node.position.y) > 0.002 || clock.current < delay) invalidate();
    node.position.y = next;
  });

  const height = Math.max(1, Math.ceil(colors.length / PER_LEVEL)) * (BOX.height + GAP);

  return (
    <group position={position}>
      <mesh position={[0, -0.04, 0]} receiveShadow>
        <boxGeometry args={[BOX.length * 2 + 0.42, 0.08, BOX.width * 2 + 0.42]} />
        <meshStandardMaterial color={active ? scene.activePad : scene.pad} />
      </mesh>
      <group ref={group} position={[0, still ? 0 : 7, 0]}>
        {colors.map((color, index) => (
          <Instance
            key={index}
            color={project.faded ? scene.faded : color}
            position={[
              (index % 2 ? 1 : -1) * ((BOX.length + GAP) / 2),
              BOX.height / 2 + Math.floor(index / PER_LEVEL) * (BOX.height + GAP),
              (Math.floor(index / 2) % 2 ? 1 : -1) * ((BOX.width + GAP) / 2),
            ]}
          />
        ))}
      </group>
      {/* One invisible box per project takes the pointer, so hovering never flickers between containers. */}
      <mesh
        position={[0, height / 2, 0]}
        onPointerOver={(event) => {
          event.stopPropagation();
          onHover(project.id);
        }}
        onPointerOut={() => onHover(null)}
        onClick={(event) => {
          event.stopPropagation();
          if (event.delta < 6) onOpen(project.id);
        }}
      >
        <boxGeometry args={[BOX.length * 2 + 0.3, height, BOX.width * 2 + 0.3]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** Keeps the whole yard in frame whatever the panel size. */
function Framing({ radius, zoom }: { radius: number; zoom: number }) {
  const { camera, size, invalidate } = useThree();
  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    const distance = (radius * 2.6) / Math.min(1.2, Math.max(0.6, aspect)) / zoom;
    camera.position.setLength(Math.max(9, distance));
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size, radius, zoom, invalidate]);
  return null;
}

export default function Yard({ projects, activeId, onHover, onOpen, zoom }: Props) {
  const [still, setStill] = useState(false);
  useEffect(() => {
    setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  const theme = useTheme();
  const scene = SCENES[theme];
  const per = tasksPerBox(projects);
  const cols = Math.max(1, Math.ceil(Math.sqrt(projects.length * 0.9)));
  const rows = Math.max(1, Math.ceil(projects.length / cols));
  const stacks = useMemo(() => projects.map((project) => ({ project, colors: colorsFor(project, per, scene) })), [projects, per, scene]);
  const radius = Math.hypot(cols * CELL.x, rows * CELL.z) / 2 + 1;
  const total = stacks.reduce((sum, stack) => sum + stack.colors.length, 0);

  return (
    <Canvas
      key={theme}
      shadows="percentage"
      dpr={[1, 1.75]}
      frameloop="demand"
      flat
      camera={{ position: [14, 12, 17], fov: 32, near: 0.5, far: 600 }}
      style={{ cursor: activeId ? "pointer" : "grab", touchAction: "pan-y" }}
      onPointerMissed={() => onHover(null)}
      aria-hidden="true"
    >
      <color attach="background" args={[scene.bg]} />
      <hemisphereLight args={[scene.sky[0], scene.sky[1], 1.8]} />
      <directionalLight
        position={[12, 22, 8]}
        intensity={1.5}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-radius}
        shadow-camera-right={radius}
        shadow-camera-top={radius}
        shadow-camera-bottom={-radius}
        shadow-camera-far={80}
      />
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.09, 0]} receiveShadow>
        <planeGeometry args={[radius * 8, radius * 8]} />
        <meshStandardMaterial color={scene.ground} />
      </mesh>
      <gridHelper args={[radius * 8, Math.round(radius * 3), scene.grid[0], scene.grid[1]]} position={[0, -0.085, 0]} />

      <Instances key={total} limit={Math.max(1, total)} castShadow receiveShadow>
        <boxGeometry args={[BOX.length, BOX.height, BOX.width]} />
        <meshStandardMaterial roughness={0.65} />
        {stacks.map(({ project, colors }, index) => (
          <Stack
            key={project.id}
            project={project}
            colors={colors}
            scene={scene}
            position={[((index % cols) - (cols - 1) / 2) * CELL.x, 0, (Math.floor(index / cols) - (rows - 1) / 2) * CELL.z]}
            delay={still ? 0 : index * 0.045}
            active={project.id === activeId}
            still={still}
            onHover={onHover}
            onOpen={onOpen}
          />
        ))}
      </Instances>

      <OrbitControls makeDefault enableZoom={false} enablePan={false} minPolarAngle={0.35} maxPolarAngle={1.25} target={[0, 1.2, 0]} />
      <Framing radius={radius} zoom={zoom} />
    </Canvas>
  );
}
