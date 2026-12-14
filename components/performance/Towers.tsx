"use client";

import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { useEffect, useMemo, useState } from "react";
import { CanvasTexture } from "three";
import { useTheme } from "@/lib/theme";

export type Tower = { value: number; colour: string; tip: string };
type Props = { rows: string[]; cols: string[]; cell: (row: number, col: number) => Tower | null };

const GAP = 1.25;
const HEIGHT = 3;

/** Text drawn onto a picture, so no font has to be downloaded. */
function Label({ text, position, colour }: { text: string; position: [number, number, number]; colour: string }) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 96;
    const pen = canvas.getContext("2d")!;
    pen.font = "600 44px system-ui, sans-serif";
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillStyle = colour;
    pen.fillText(text.length > 20 ? `${text.slice(0, 19)}…` : text, 256, 48);
    return new CanvasTexture(canvas);
  }, [text, colour]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <sprite position={position} scale={[2.4, 0.45, 1]}>
      <spriteMaterial map={texture} transparent depthWrite={false} />
    </sprite>
  );
}

/** A grid of 3D columns. Drag to turn it, scroll to zoom. */
export default function Towers({ rows, cols, cell }: Props) {
  const light = useTheme() === "light";
  const [tip, setTip] = useState("Drag to turn. Point at a column for its figure.");
  const ink = light ? "#1e293b" : "#e2e8f0";
  const towers = rows.flatMap((_, r) => cols.flatMap((__, c) => {
    const tower = cell(r, c);
    return tower ? [{ ...tower, r, c }] : [];
  }));
  const max = Math.max(1, ...towers.map((t) => t.value));
  const x = (c: number) => (c - (cols.length - 1) / 2) * GAP;
  const z = (r: number) => (r - (rows.length - 1) / 2) * GAP;
  const size = Math.max(cols.length + 3, rows.length, 5);

  if (!towers.length) return <p className="text-sm text-slate-500">Nothing to draw yet.</p>;
  return (
    <div>
      <div className="h-[440px] overflow-hidden rounded-xl" style={{ background: light ? "#eef2f7" : "#0b0f17", cursor: "grab" }}>
        <Canvas key={`${rows.length}x${cols.length}`} frameloop="demand" dpr={[1, 2]} camera={{ position: [size * 0.6, size * 0.95, size * 1.45], fov: 40 }}
          // Step back on a phone so the names at the edges are not cut off.
          onCreated={({ camera, size: view }) => { if (view.width < 600) camera.position.multiplyScalar(1.45); }}>
          <ambientLight intensity={1.1} />
          <directionalLight position={[6, 10, 4]} intensity={1.6} />
          <gridHelper args={[size * GAP + 2, size + 2, light ? "#cbd5e1" : "#1f2937", light ? "#cbd5e1" : "#1f2937"]} />
          {towers.map((t) => {
            const height = Math.max(0.06, (t.value / max) * HEIGHT);
            return (
              <mesh
                key={`${t.r}-${t.c}`}
                position={[x(t.c), height / 2, z(t.r)]}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  setTip(t.tip);
                }}
              >
                <boxGeometry args={[0.8, height, 0.8]} />
                <meshStandardMaterial color={t.colour} roughness={0.45} metalness={0.15} />
              </mesh>
            );
          })}
          {rows.map((name, r) => <Label key={name + r} text={name} colour={ink} position={[x(0) - 1.9, 0.2, z(r)]} />)}
          {cols.length > 1 && cols.map((name, c) => <Label key={name + c} text={name} colour={ink} position={[x(c), 0.2, z(rows.length - 1) + 1.2]} />)}
          <OrbitControls makeDefault enableDamping={false} target={[-0.8, 0.4, 0.4]} maxPolarAngle={Math.PI / 2.1} />
        </Canvas>
      </div>
      <p role="status" className="mt-2 text-sm font-medium text-slate-700">{tip}</p>
    </div>
  );
}
