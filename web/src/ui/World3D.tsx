"use client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { MARKS } from "@/lib/court";
import * as S from "@/lib/store";

const K = { night: "#0E1110", turf: "#14201A", chalk: "#EFEADC", graphite: "#8A8A82", ghost: "#5CF2D6", heat: "#FF6B4A" };
export type View = "broadcast" | "top" | "eye";
const px = 24; // texture pixels per foot

function courtTexture() {
  const c = document.createElement("canvas"); c.width = 50 * px; c.height = 47 * px;
  const g = c.getContext("2d")!, pool = g.createRadialGradient(25 * px, 16 * px, 2 * px, 25 * px, 20 * px, 40 * px);
  pool.addColorStop(0, "#41684f"); pool.addColorStop(0.55, "#2a4737"); pool.addColorStop(1, "#1a2c22");
  g.fillStyle = pool; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#EFEADC12"; g.fillRect(17 * px, 0, 16 * px, 19 * px);
  g.strokeStyle = K.chalk; g.lineWidth = px * 0.2; g.lineCap = "round";
  for (const m of MARKS) { g.beginPath(); if (m[0] === "line") { g.moveTo(m[2] * px, m[1] * px); g.lineTo(m[4] * px, m[3] * px); } else g.arc(m[2] * px, m[1] * px, m[3] * px, Math.PI / 2 - m[5], Math.PI / 2 - m[4]); g.stroke(); }
  // chalk is never even: rub some of it off
  g.globalCompositeOperation = "source-atop"; g.fillStyle = "#2a473718";
  for (let i = 0; i < 2600; i++) g.fillRect(Math.random() * c.width, Math.random() * c.height, 2 + Math.random() * 9, 1 + Math.random() * 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function boardTexture(title: string, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas"); c.width = 640; c.height = 400;
  const g = c.getContext("2d")!; g.fillStyle = "#1c3026"; g.fillRect(0, 0, 640, 400);
  g.strokeStyle = g.fillStyle = K.chalk; g.lineWidth = 6; g.lineCap = "round"; draw(g);
  g.font = "600 52px 'Space Grotesk', sans-serif"; g.fillStyle = K.chalk; g.fillText(title, 34, 366);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const ring = (g: CanvasRenderingContext2D, x: number, y: number, c = K.chalk) => { g.strokeStyle = c; g.beginPath(); g.arc(x, y, 20, 0, 7); g.stroke(); };
const path = (g: CanvasRenderingContext2D, p: number[], c = K.chalk, dash: number[] = []) => { g.strokeStyle = c; g.setLineDash(dash); g.beginPath(); g.moveTo(p[0], p[1]); g.quadraticCurveTo(p[2], p[3], p[4], p[5]); g.stroke(); g.setLineDash([]); };
const BOARDS: [S.Mode, string, (g: CanvasRenderingContext2D) => void][] = [
  ["replay", "Replay Lab", (g) => { ring(g, 110, 230); path(g, [130, 215, 260, 60, 470, 120]); path(g, [130, 240, 330, 280, 520, 200], K.ghost); ring(g, 545, 200, K.ghost); }],
  ["studio", "Playbook Studio", (g) => { ring(g, 120, 90); ring(g, 320, 230); ring(g, 520, 90); path(g, [145, 100, 220, 200, 292, 228]); path(g, [345, 220, 420, 190, 500, 112], K.chalk, [14, 16]); }],
  ["clash", "Clash", (g) => { for (let i = 0; i < 13; i++) path(g, [90, 180, 300, 20 + i * 26, 550, 40 + i * 21], i === 6 ? K.ghost : "#EFEADC55"); ring(g, 90, 180); }]];

function label(text: string, ink: string) {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d")!; g.font = "700 76px 'JetBrains Mono', monospace"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = ink; g.fillText(text, 64, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function World({ view }: { view: View }) {
  const { camera, size } = useThree(), look = useRef(new THREE.Vector3(0, 0, 16)), drawing = useRef<[number, number] | null>(null);
  const floor = useMemo(courtTexture, []), boards = useMemo(() => BOARDS.map(([, t, d]) => boardTexture(t, d)), []);
  const kit = useMemo(() => {
    const root = new THREE.Group(), body = new THREE.LatheGeometry([[0, 0], [0.62, 0.02], [0.6, 0.3], [0.5, 1.6], [0.62, 2.9], [0.98, 4.35], [0.95, 4.75], [0.6, 5.05], [0.27, 5.2], [0.25, 5.5], [0, 5.5]].map(([x, y]) => new THREE.Vector2(x, y)), 24), head = new THREE.SphereGeometry(0.5, 18, 14), disc = new THREE.CircleGeometry(1.7, 28);
    const mat = (color: string, opacity = 1, glow = 0) => new THREE.MeshStandardMaterial({ color, roughness: 0.62, transparent: opacity < 1, opacity, depthWrite: opacity === 1, emissive: color, emissiveIntensity: glow });
    const person = (m: THREE.Material, shade: string) => {
      const g = new THREE.Group(), b = new THREE.Mesh(body, m), h = new THREE.Mesh(head, m), s = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ color: shade, transparent: true, opacity: 0.35, depthWrite: false }));
      b.scale.z = 0.72; h.position.y = 5.95; s.rotation.x = -Math.PI / 2; s.position.y = 0.05; g.add(b, h, s); root.add(g); return g;
    };
    const off = mat(K.chalk, 1, 0.12), def = mat(K.graphite), gho = mat(K.ghost, 0.42, 0.6), ghd = mat(K.ghost, 0.17, 0.25);
    const solid = Array.from({ length: 10 }, (_, i) => person(i < 5 ? off : def, "#000000"));
    const ghost = Array.from({ length: 10 }, (_, i) => person(i < 5 ? gho : ghd, K.ghost));
    const tags = solid.map((g) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false })); s.scale.set(2.1, 2.1, 1); s.position.y = 7.5; g.add(s); return s; });
    const ballGeo = new THREE.SphereGeometry(0.5, 20, 14);
    const ball = new THREE.Mesh(ballGeo, mat("#fff8e4", 1, 0.9)), ball2 = new THREE.Mesh(ballGeo, mat(K.ghost, 0.9, 1)); root.add(ball, ball2);
    const line = (color: string, opacity: number) => { const l = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false })); l.frustumCulled = false; root.add(l); return l; };
    const strip = (color: string) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })); m.frustumCulled = false; root.add(m); return m; };
    return { root, solid, ghost, tags, ball, ball2, fan: line(K.ghost, 0.2), drawn: strip(K.ghost), passes: strip(K.chalk), trail: strip(K.chalk) };
  }, []);
  useEffect(() => () => { kit.root.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); }); }, [kit]);
  const memo = useRef({ labels: "", fan: null as unknown, trail: [] as [number, number][], t: 0 });

  /** Flat ribbon on the floor, because GL lines are one pixel wide. */
  const ribbon = (m: THREE.Mesh, paths: [number, number][][], width: number, dash = false) => {
    const v: number[] = [];
    for (const p of paths) for (let i = 1; i < p.length; i++) {
      const [ax, ay] = p[i - 1], [bx, by] = p[i], L = Math.hypot(bx - ax, by - ay) || 1, nx = (-(by - ay) / L) * width, ny = ((bx - ax) / L) * width;
      const n = dash ? Math.ceil(L / 2) : 1;
      for (let k = 0; k < n; k++) {
        const u = k / n, w = dash ? (k + 0.55) / n : 1, x0 = ax + (bx - ax) * u, y0 = ay + (by - ay) * u, x1 = ax + (bx - ax) * w, y1 = ay + (by - ay) * w;
        for (const [x, y] of [[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 + nx, y0 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]]) v.push(y - 25, 0.09, x);
      }
    }
    m.geometry.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); m.geometry.setDrawRange(0, v.length / 3);
  };

  useFrame((_, dt) => {
    const s = S.scene(), { mode, rewrite, pair } = S.useLab.getState(), m = memo.current;
    const put = (g: THREE.Object3D[], p: Float32Array | null) => g.forEach((o, i) => { o.visible = !!p && p[i * 2] > -50; if (p) o.position.set(p[i * 2 + 1] - 25, 0, p[i * 2]); });
    put(kit.solid, s.solid); put(kit.ghost, s.ghost);
    kit.tags.forEach((t, i) => { t.visible = kit.solid[i].position.distanceTo(camera.position) > 14; }); // a number this close would fill the view
    const key = s.labels.join();
    if (key !== m.labels) { m.labels = key; kit.tags.forEach((t, i) => { t.material.map?.dispose(); t.material.map = label(s.labels[i] ?? "", i < 5 ? K.chalk : "#b9b9b0"); t.material.needsUpdate = true; }); }
    kit.ball.visible = !!s.solid; if (s.solid) kit.ball.position.set(s.solid[21] - 25 + 0.9, Math.max(0.5, s.ballZ), s.solid[20] + 0.4);
    kit.ball2.visible = !!s.ghost; if (s.ghost) kit.ball2.position.set(s.ghost[21] - 25 + 0.9, 4, s.ghost[20] + 0.4);
    ribbon(kit.drawn, s.lines.filter((l) => l.kind !== "pass").map((l) => l.path), 0.22);
    ribbon(kit.passes, s.lines.filter((l) => l.kind === "pass").map((l) => l.path), 0.16, true);
    const frozenNow = !!rewrite && !pair;
    if (S.clock.t < m.t) m.trail = []; m.t = S.clock.t;
    if (s.solid && S.clock.playing) { m.trail.push([s.solid[20], s.solid[21]]); if (m.trail.length > 70) m.trail.shift(); }
    ribbon(kit.trail, [(frozenNow ? [] : m.trail).filter((_, i) => i % 3 === 0)], 0.1);
    if (s.fan !== m.fan) {
      m.fan = s.fan; const v: number[] = [];
      for (const r of s.fan ?? []) for (let k = 1; k < r.steps; k++) for (const b of [5, 6, 7, 8, 9, 10]) { const a = (k - 1) * 22 + b * 2, c = k * 22 + b * 2; v.push(r.frames[a + 1] - 25, 0.12, r.frames[a], r.frames[c + 1] - 25, 0.12, r.frames[c]); }
      kit.fan.geometry.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    }
    kit.fan.visible = !!s.fan; if (s.fan) kit.fan.geometry.setDrawRange(0, Infinity);

    // --- camera
    const tall = size.width / size.height < 0.9 ? 1.55 : 1, frozen = (mode === "replay" && !!rewrite && !pair) || (mode === "studio" && !s.fan) || (mode === "clash" && !s.fan);
    const side = size.width > 900 && mode !== "home" ? 8 : 0; // leave room for the panel
    let to: [number, number, number], at: [number, number, number];
    if (mode === "home") { const a = S.still() ? 0 : performance.now() / 9000; const wide = size.width > 900, shift = -16 * Math.max(1, 1.6 / (size.width / size.height)) ** 2; to = [Math.sin(a) * 5 + (wide ? shift - 1 : 0), 23 * tall, 66 * tall]; at = [wide ? shift : 0, wide ? 5 : -4, 6]; }
    else if (view === "eye" && s.solid) { const h = S.onBall(s.solid); to = [s.solid[h * 2 + 1] - 25, 6.6, s.solid[h * 2] + 3.4]; at = [0, 7, 3]; }
    else if (view === "top" || frozen) { to = [side, 71 * tall, 26]; at = [side, 0, 22.4]; }
    else { to = [side * 1.25, 34 * tall, 66 * tall]; at = [side * 1.25, 1, 17]; }
    const e = 1 - Math.exp(-dt * 3.2);
    camera.position.lerp(new THREE.Vector3(...to), e); look.current.lerp(new THREE.Vector3(...at), e); camera.lookAt(look.current);
  });

  return (
    <>
      <color attach="background" args={[K.night]} /><fog attach="fog" args={[K.night, 95, 190]} />
      <hemisphereLight args={["#fff6e0", "#25382d", 1.5]} /><directionalLight position={[-18, 42, 30]} intensity={2.3} color="#fff3d6" />
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 23.5]}>
        <planeGeometry args={[50, 47]} /><meshStandardMaterial map={floor} roughness={0.9} emissive="#ffffff" emissiveMap={floor} emissiveIntensity={0.4} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.02, 23.5]}
        onPointerDown={(e) => {
          // people grab the figure, not its feet, so find the nearest body on screen and remember the gap
          const p = S.scene().solid, r = (e.nativeEvent.target as Element).getBoundingClientRect(), v = new THREE.Vector3();
          if (!p) return;
          let who = -1, best = 34;
          for (let k = 0; k < 5; k++) for (const h of [0, 2, 4, 6]) {
            v.set(p[k * 2 + 1] - 25, h, p[k * 2]).project(camera);
            const d = Math.hypot(((v.x + 1) / 2) * r.width + r.left - e.nativeEvent.clientX, ((1 - v.y) / 2) * r.height + r.top - e.nativeEvent.clientY);
            if (d < best) { best = d; who = k; }
          }
          if (who < 0 || !S.down(p[who * 2], p[who * 2 + 1])) return;
          drawing.current = [p[who * 2] - e.point.z, p[who * 2 + 1] - e.point.x - 25];
          (e.target as Element).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => { const g = drawing.current; if (g) S.move(e.point.z + g[0], e.point.x + 25 + g[1]); }}
        onPointerUp={() => { if (drawing.current) { drawing.current = null; S.up(); } }}>
        <planeGeometry args={[90, 80]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.08, 30]}><planeGeometry args={[220, 160]} /><meshStandardMaterial color="#18201b" roughness={1} /></mesh>
      <mesh position={[0, 14, -13]}><planeGeometry args={[150, 44]} /><meshStandardMaterial color="#1d2822" roughness={1} /></mesh>
      {boards.map((t, i) => (
        <group key={i} position={[(i - 1) * 23, 12.5, -12.6]}>
          <mesh position={[0, 0, -0.1]}><planeGeometry args={[21, 13.4]} /><meshBasicMaterial color="#6b5a3e" /></mesh>
          <mesh onClick={() => { if (S.useLab.getState().mode === "home") S.go(BOARDS[i][0]); }}><planeGeometry args={[20, 12.5]} /><meshBasicMaterial map={t} /></mesh>
        </group>))}
      <group position={[0, 0, 4]}>
        <mesh position={[0, 11, 0]}><boxGeometry args={[6, 3.5, 0.12]} /><meshStandardMaterial color="#dfe9e2" transparent opacity={0.4} /></mesh>
        <mesh position={[0, 10, 1.25]} rotation-x={Math.PI / 2}><torusGeometry args={[0.75, 0.07, 8, 28]} /><meshBasicMaterial color={K.heat} /></mesh>
        <mesh position={[0, 5, -3]}><cylinderGeometry args={[0.22, 0.3, 10.5]} /><meshStandardMaterial color="#5a615c" /></mesh>
        <mesh position={[0, 10.4, -1.5]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.14, 0.14, 3]} /><meshStandardMaterial color="#5a615c" /></mesh>
      </group>
      <primitive object={kit.root} />
    </>);
}

export default function World3D({ view }: { view: View }) {
  return <Canvas dpr={[1, 2]} camera={{ position: [-20, 30, 78], fov: 42 }}><World view={view} /></Canvas>;
}
