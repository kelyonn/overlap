"use client";
import { useEffect, useRef } from "react";
import { feet, fit, loopWhen, MARKS, useFrames } from "@/lib/court";
import * as S from "@/lib/store";
import { Hero, Nav, Panel, Timeline } from "./panels";

const INK = { blue: "#1746c7", red: "#d8262c", green: "#07894a", line: "#3c4a57" };

/** A marker line: two passes that wander a little, the same way every frame. */
function marker(g: CanvasRenderingContext2D, p: [number, number][], u: number, color: string, w: number, seed = 1, dash = false) {
  if (p.length < 2) return;
  g.strokeStyle = color; g.lineCap = g.lineJoin = "round"; g.setLineDash(dash ? [u * 1.1, u * 1.2] : []);
  for (let k = 0; k < 2; k++) {
    g.lineWidth = u * w * (k ? 0.55 : 1); g.globalAlpha = k ? 0.5 : 0.92; g.beginPath();
    p.forEach(([x, y], i) => { const j = Math.sin(i * 12.9 + seed * 78.2 + k * 4) * 0.1; const X = (y + j) * u, Y = (x - j) * u; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); });
    g.stroke();
  }
  g.globalAlpha = 1; g.setLineDash([]);
}
function head(g: CanvasRenderingContext2D, p: [number, number][], u: number, color: string) {
  const b = p.at(-1)!, a = p.findLast((q) => Math.hypot(q[0] - b[0], q[1] - b[1]) > 1.2) ?? p[0], t = Math.atan2(b[0] - a[0], b[1] - a[1]);
  for (const s of [2.55, -2.55]) marker(g, [b, [b[0] + Math.sin(t + s) * 1.7, b[1] + Math.cos(t + s) * 1.7]], u, color, 0.32);
}
const circle = (x: number, y: number, r: number, seed: number) => Array.from({ length: 22 }, (_, i): [number, number] => { const a = (i / 20) * Math.PI * 2 + seed; return [x + Math.sin(a) * (r + i * 0.008), y + Math.cos(a) * r]; });

export default function Clipboard() {
  const cv = useRef<HTMLCanvasElement>(null), base = useRef<{ c: HTMLCanvasElement; w: number } | null>(null), mode = S.useLab((s) => s.mode);
  useEffect(() => { loopWhen(() => S.useLab.getState().mode === "home" || !!S.useLab.getState().pair); void S.start(); }, []);
  useFrames(() => {
    const c = cv.current;
    if (!c) return;
    const u = fit(c), g = c.getContext("2d")!;
    if (!c.width) return;
    if (base.current?.w !== c.width) {
      const b = document.createElement("canvas"); b.width = c.width; b.height = c.height; const q = b.getContext("2d")!;
      q.fillStyle = "#e8eef6"; q.fillRect(17 * u, 0, 16 * u, 19 * u);
      MARKS.forEach((m, n) => marker(q, m[0] === "line" ? [[m[1], m[2]], [(m[1] + m[3]) / 2, (m[2] + m[4]) / 2], [m[3], m[4]]]
        : Array.from({ length: 41 }, (_, i): [number, number] => { const a = m[4] + ((m[5] - m[4]) * i) / 40; return [m[1] + Math.cos(a) * m[3], m[2] + Math.sin(a) * m[3]]; }), u, INK.line, 0.17, n));
      base.current = { c: b, w: c.width };
    }
    g.clearRect(0, 0, c.width, c.height); g.drawImage(base.current.c, 0, 0);
    const s = S.scene();
    if (!s.solid) return;
    if (s.fan) {
      g.globalAlpha = 0.09; g.lineWidth = u * 0.16;
      for (const r of s.fan) for (const b of [5, 6, 7, 8, 9]) { g.strokeStyle = INK.red; g.beginPath(); for (let k = 0; k < r.steps; k++) g.lineTo(r.frames[k * 22 + b * 2 + 1] * u, r.frames[k * 22 + b * 2] * u); g.stroke(); }
      g.globalAlpha = 1;
    }
    s.lines.forEach((l, i) => { const col = l.kind === "new" ? INK.green : INK.blue; marker(g, l.path, u, col, 0.36, i + 3, l.kind === "pass"); if (l.path.length > 1) head(g, l.path, u, col); });
    const side = (p: Float32Array, o: string, d: string, labels: string[]) => {
      g.textAlign = "center"; g.textBaseline = "middle";
      for (let k = 0; k < 10; k++) {
        const x = p[k * 2], y = p[k * 2 + 1];
        if (x < -50) continue;
        if (k < 5) {
          g.fillStyle = "#ffffffd9"; g.beginPath(); g.arc(y * u, x * u, 1.5 * u, 0, 7); g.fill(); marker(g, circle(x, y, 1.45, k), u, o, 0.34, k);
          g.fillStyle = o; g.font = `700 ${1.75 * u}px "Shantell Sans", sans-serif`; g.fillText(labels[k] ?? "", y * u, x * u + u * 0.08);
        } else { marker(g, [[x - 1.05, y - 1.05], [x + 1.05, y + 1.05]], u, d, 0.42, k); marker(g, [[x - 1.05, y + 1.05], [x + 1.05, y - 1.05]], u, d, 0.42, k + 9); }
      }
      g.fillStyle = "#e8792b"; g.strokeStyle = "#8a3a08"; g.lineWidth = u * 0.12; g.beginPath(); g.arc((p[21] + 1.5) * u, (p[20] + 1) * u, 0.72 * u, 0, 7); g.fill(); g.stroke();
    };
    if (s.ghost) g.globalAlpha = 1;
    side(s.solid, INK.blue, INK.red, s.labels);
    if (s.ghost) side(s.ghost, INK.green, "#6fb892", s.labels);
  });
  const drawing = useRef(false);
  return (
    <main className="clip" data-mode={mode} data-draw={S.useDrawing()}>
      <Nav look="Clipboard" />
      <div className="desk">
        <div className="board"><div className="clamp" aria-hidden="true"><i /></div>
          <div className="sheet"><canvas ref={cv} aria-label="Basketball court drawn in marker"
            onPointerDown={(e) => { const [x, y] = feet(e); if (S.down(x, y)) { drawing.current = true; e.currentTarget.setPointerCapture(e.pointerId); } }}
            onPointerMove={(e) => { if (drawing.current) S.move(...feet(e)); }}
            onPointerUp={() => { if (drawing.current) { drawing.current = false; S.up(); } }} onPointerCancel={() => { drawing.current = false; S.up(); }} />
            <Timeline /></div></div>
        {mode === "home" ? <Hero><p className="key"><span className="o">O</span> attacks, <span className="x">X</span> defends, <span className="g">green</span> is yours.</p></Hero> : <Panel />}
      </div>
    </main>);
}
