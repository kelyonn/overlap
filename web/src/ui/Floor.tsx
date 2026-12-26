"use client";
import { useEffect, useRef } from "react";
import { feet, loopWhen, MARKS, useFrames } from "@/lib/court";
import { dist, HOOP, isThree, shotChance } from "@/engine/odds";
import * as S from "@/lib/store";
import { Hero, Nav, Panel, Timeline } from "./panels";

const W = 150, H = 141, Q = 3; // LED tiles: three to a foot
const STOPS = [[24, 30, 130], [36, 86, 255], [10, 190, 205], [255, 214, 64], [255, 246, 205]];
const ramp = (v: number) => { const f = Math.max(0, Math.min(0.999, v)) * 4, i = Math.floor(f), u = f - i; return STOPS[i].map((a, k) => a + (STOPS[i + 1][k] - a) * u); };
/** 3 x 5 digits, one row of bits per line. */
const DIGIT = ["757", "", "", "", "", "", "", "", "", ""].map(() => [] as number[]);
["75557", "26227", "71747", "71717", "55711", "74717", "74757", "71111", "75757", "75717"].forEach((s, n) => { DIGIT[n] = [...s].map(Number); });

export default function Floor() {
  const cv = useRef<HTMLCanvasElement>(null), chance = useRef<HTMLElement>(null), worth = useRef<HTMLElement>(null), timer = useRef<HTMLElement>(null);
  const { mode, real, moment } = S.useLab(), p = (mode === "clash" ? moment : mode === "studio" ? null : real)?.play;
  const heat = useRef(new Float32Array(50 * 47)), court = useRef<Uint8Array | null>(null), drawing = useRef(false), last = useRef(0);
  useEffect(() => { loopWhen(() => S.useLab.getState().mode === "home" || !!S.useLab.getState().pair); void S.start(); }, []);
  useFrames((dt) => {
    const c = cv.current;
    if (!c) return;
    if (!court.current) {
      const m = (court.current = new Uint8Array(W * H)), dot = (x: number, y: number) => { const i = Math.min(H - 1, Math.max(0, Math.floor(x * Q))) * W + Math.min(W - 1, Math.max(0, Math.floor(y * Q))); m[i] = 1; };
      for (const k of MARKS) if (k[0] === "line") { const n = Math.hypot(k[3] - k[1], k[4] - k[2]) * Q * 2; for (let i = 0; i <= n; i++) dot(k[1] + ((k[3] - k[1]) * i) / n, k[2] + ((k[4] - k[2]) * i) / n); }
        else for (let i = 0; i <= 500; i++) { const a = k[4] + ((k[5] - k[4]) * i) / 500; dot(k[1] + Math.cos(a) * k[3], k[2] + Math.sin(a) * k[3]); }
    }
    const g = c.getContext("2d")!, img = g.createImageData(W, H), s = S.scene(), who = s.ghost ?? s.solid;
    // every tile asks: what is a shot from here worth, with the defence standing where it is?
    for (let x = 0; x < 47; x++) for (let y = 0; y < 50; y++) {
      const X = x + 0.5, Y = y + 0.5; let a = 30, b = 30;
      if (who) for (let d = 5; d < 10; d++) { const e = dist(who[d * 2], who[d * 2 + 1], X, Y); if (e < a) { b = a; a = e; } else if (e < b) b = e; }
      const far = dist(X, Y, HOOP[0], HOOP[1]), v = far > 32 ? 0 : (shotChance(X, Y, a, b, 3) * (isThree(X, Y) ? 3 : 2) - 0.55) / 0.95, i = x * 50 + y;
      heat.current[i] += (v - heat.current[i]) * Math.min(1, dt * 9);
    }
    for (let r = 0; r < H; r++) for (let q = 0; q < W; q++) {
      const v = heat.current[Math.floor(r / Q) * 50 + Math.floor(q / Q)], col = court.current[r * W + q] ? (v > 0.7 ? [36, 40, 130] : [255, 255, 255]) : ramp(v), i = (r * W + q) * 4;
      img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = 255;
    }
    const led = (q: number, r: number, col: number[], mix = 1) => { q = Math.round(q); r = Math.round(r); if (q < 0 || r < 0 || q >= W || r >= H) return; const i = (r * W + q) * 4; for (let k = 0; k < 3; k++) img.data[i + k] += (col[k] - img.data[i + k]) * mix; };
    const trace = (path: [number, number][], col: number[], fat: boolean, dash: boolean, mix = 1) => { let n = 0; for (let i = 1; i < path.length; i++) { const L = Math.max(1, Math.ceil(dist(...path[i - 1], ...path[i]) * Q)); for (let k = 0; k <= L; k++, n++) { if (dash && n % 8 > 4) continue; const x = (path[i - 1][0] + ((path[i][0] - path[i - 1][0]) * k) / L) * Q, y = (path[i - 1][1] + ((path[i][1] - path[i - 1][1]) * k) / L) * Q; led(y, x, col, mix); if (fat) { led(y + 1, x, col, mix); led(y, x + 1, col, mix); } } } };
    if (s.fan) for (const r of s.fan) { const k = Math.min(r.steps - 1, Math.round(s.fanStep)); for (let b = 5; b < 10; b++) led(r.frames[k * 22 + b * 2 + 1] * Q, r.frames[k * 22 + b * 2] * Q, [230, 24, 60], 0.75); }
    for (const l of s.lines) trace(l.path, l.kind === "new" ? [255, 46, 136] : [16, 14, 40], true, l.kind === "pass");
    const man = (pp: Float32Array, k: number, fill: number[], ink: number[], text: string) => {
      const x = pp[k * 2] * Q, y = pp[k * 2 + 1] * Q, R = 5.4;
      for (let r = -7; r <= 7; r++) for (let q = -7; q <= 7; q++) { const d = Math.hypot(q, r); if (d <= R + 1.1) led(y + q, x + r, d > R ? [12, 14, 48] : fill); }
      const w = text.length * 4 - 1; [...text].forEach((ch, n) => DIGIT[+ch]?.forEach((row, r) => { for (let b = 0; b < 3; b++) if (row & (4 >> b)) led(Math.round(y - w / 2) + n * 4 + b, Math.round(x) - 2 + r, ink); }));
    };
    const all = (pp: Float32Array, a: number[], d: number[]) => { for (let k = 9; k >= 0; k--) if (pp[k * 2] > -50) man(pp, k, k < 5 ? a : d, k < 5 ? [12, 14, 48] : [255, 255, 255], s.labels[k] ?? ""); const bx = (pp[20] + 1.7) * Q, by = (pp[21] + 1.7) * Q; for (let r = -3; r <= 3; r++) for (let q = -3; q <= 3; q++) { const e = Math.hypot(q, r); if (e < 3.2) led(by + q, bx + r, e > 2.2 ? [12, 14, 48] : [255, 122, 26]); } };
    if (s.solid) all(s.solid, [255, 255, 255], [214, 22, 58]);
    if (s.ghost) all(s.ghost, [255, 46, 136], [120, 20, 80]);
    g.putImageData(img, 0, 0);
    last.current += dt;
    if (last.current > 0.1) {
      last.current = 0; const m = s.ghostMeter ?? s.meter;
      let now = m;
      if (now === null && who && who[10] > -50) { const h = S.onBall(who), x = who[h * 2], y = who[h * 2 + 1], e = [5, 6, 7, 8, 9].map((d) => dist(who[d * 2], who[d * 2 + 1], x, y)).sort((i, j) => i - j); now = shotChance(x, y, e[0], e[1], 3); }
      if (chance.current) chance.current.textContent = now === null ? "--" : `${Math.round(now * 100)}`;
      if (timer.current) timer.current.textContent = S.clock.t.toFixed(1).padStart(4, "0");
      if (worth.current) { const h = who ? S.onBall(who) : 0; worth.current.textContent = now === null || !who ? "--" : (now * (isThree(who[h * 2], who[h * 2 + 1]) ? 3 : 2)).toFixed(2); }
    }
  });
  return (
    <main className="glass" data-mode={mode} data-draw={S.useDrawing()}>
      <Nav look="Glass floor" />
      <div className="score"><div><span>{p ? S.NAMES[p.off] : "Your play"}</span><b>{p ? p.score.split(" - ")[p.home === p.off ? 1 : 0] : "5"}</b></div>
        <div><span>Play clock</span><b ref={timer}>00.0</b></div><div><span>Shot from here, %</span><b ref={chance}>--</b></div><div><span>Worth, points</span><b ref={worth}>--</b></div>
        <div><span>{p ? S.NAMES[p.def] : "Defenders"}</span><b>{p ? p.score.split(" - ")[p.home === p.off ? 0 : 1] : "5"}</b></div></div>
      <div className="arena">
        {mode === "home" ? <Hero /> : <Panel />}
        <div className="led"><canvas ref={cv} width={W} height={H} aria-label="Basketball court of lights. Brighter tiles are better places to shoot"
          onPointerDown={(e) => { if (S.down(...feet(e))) { drawing.current = true; e.currentTarget.setPointerCapture(e.pointerId); } }}
          onPointerMove={(e) => { if (drawing.current) S.move(...feet(e)); }} onPointerUp={() => { if (drawing.current) { drawing.current = false; S.up(); } }} onPointerCancel={() => { drawing.current = false; S.up(); }} />
          <p className="scale"><span>Poor shot</span><i /><span>Great shot</span></p><Timeline /></div>
      </div>
    </main>);
}
