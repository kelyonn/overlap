"use client";
import { useEffect, useRef } from "react";
import { HZ, type Drawn } from "@/engine/plays";
import type { Run, XY } from "@/engine/types";
import { loopWhen, MARKS, useFrames } from "@/lib/court";
import * as S from "@/lib/store";

// Two inks on paper. Orange is the real play, blue is yours. Where they agree they overprint to dark.
const OR = "#ff5b2e", BL = "#1746c9", DK = "#1b1140", PAPER = "#f4f5f1";
/** Space left around the court, in feet, so nobody on a sideline is cut off. */
const PAD = 2.5, W = 50 + PAD * 2, H = 47 + PAD * 2;
type G = CanvasRenderingContext2D;

const FLOOD = { orange: [OR, PAPER, "#ff7d59", 0.32], blue: [BL, "#7f9bea", "#2a58d6", 0.26], paper: [PAPER, "#b4b8b1", "#e6e8e2", 0.25] } as const;

function line(g: G, p: ArrayLike<XY>, color: string, w: number, dash = false) {
  if (p.length < 2) return;
  g.strokeStyle = color; g.lineWidth = w; g.lineCap = "round"; g.lineJoin = "round"; g.setLineDash(dash ? [1.1, 1.7] : []);
  g.beginPath(); g.moveTo(p[0][1], p[0][0]);
  for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(p[i][1], p[i][0], (p[i][1] + p[i + 1][1]) / 2, (p[i][0] + p[i + 1][0]) / 2);
  const e = p[p.length - 1]; g.lineTo(e[1], e[0]); g.stroke(); g.setLineDash([]);
}
function arrow(g: G, p: XY[], color: string, w: number, dash = false) {
  const b = p.at(-1)!, a = p.findLast((q) => Math.hypot(q[0] - b[0], q[1] - b[1]) > 1.2);
  if (!a) return;
  line(g, p, color, w, dash);
  if (dash) return;
  const t = Math.atan2(b[0] - a[0], b[1] - a[1]);
  line(g, [2.5, 0, -2.5].map((s): XY => (s ? [b[0] + Math.sin(t + s) * 1.9, b[1] + Math.cos(t + s) * 1.9] : b)), color, w);
}
const disc = (g: G, x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(y, x, r, 0, 7); g.fill(); };
function cross(g: G, x: number, y: number, c: string) {
  g.strokeStyle = c; g.lineWidth = 0.62; g.lineCap = "butt"; g.beginPath();
  g.moveTo(y - 1.05, x - 1.05); g.lineTo(y + 1.05, x + 1.05); g.moveTo(y + 1.05, x - 1.05); g.lineTo(y - 1.05, x + 1.05); g.stroke();
}

/** Where each attacker has just been: the last `secs` seconds, in whole steps so old ink stays still. */
function recent(f: ArrayLike<number>, row: number, hz: number, t: number, secs: number): XY[][] {
  const end = Math.max(0, Math.min(f.length / row - 1, t * hz)), step = Math.max(1, Math.round(hz / 5)), from = Math.max(0, Math.ceil((end - secs * hz) / step) * step);
  return [0, 1, 2, 3, 4].map((k) => {
    const p: XY[] = [];
    for (let i = from; i < end; i += step) p.push([f[i * row + k * 2], f[i * row + k * 2 + 1]]);
    // the last point sits between two frames, exactly under the player
    const i = Math.floor(end), j = Math.min(f.length / row - 1, i + 1), u = end - i;
    p.push([f[i * row + k * 2] * (1 - u) + f[j * row + k * 2] * u, f[i * row + k * 2 + 1] * (1 - u) + f[j * row + k * 2 + 1] * u]);
    return p;
  });
}

const STEP = 1.35, COLS = 37, ROWS = 40;
const dot = (i: number) => { const r = Math.floor(i / COLS); return [0.6 + r * STEP * 0.87, 0.6 + (i % COLS) * STEP + (r % 2 ? STEP / 2 : 0)]; };
const tones = new WeakMap<Run[], Float32Array>();
/** Halftone of every defender in every try: the bigger the dot, the more often one was there. */
function tone(runs: Run[]) {
  const hit = tones.get(runs);
  if (hit) return hit;
  const d = new Float32Array(COLS * ROWS);
  for (const r of runs) for (let s = 0; s < r.steps; s++) for (let k = 5; k < 10; k++) {
    const x = r.frames[s * 22 + k * 2], y = r.frames[s * 22 + k * 2 + 1], row = Math.round((x - 0.6) / (STEP * 0.87));
    for (let a = Math.max(0, row - 3); a <= Math.min(ROWS - 1, row + 3); a++) for (let b = Math.max(0, Math.floor(y / STEP) - 3); b <= Math.min(COLS - 1, Math.floor(y / STEP) + 3); b++) {
      const [p, q] = dot(a * COLS + b); d[a * COLS + b] += Math.exp(-((p - x) ** 2 + (q - y) ** 2) / 3.4);
    }
  }
  const top = [...d].sort((a, b) => b - a)[20] || 1;
  tones.set(runs, d.map((v) => { const r = 0.72 * Math.sqrt(Math.min(1, v / top)); return r > 0.16 ? r : 0; }));
  return tones.get(runs)!;
}
function halftone(g: G, radius: (i: number, x: number, y: number) => number, c: string) {
  g.fillStyle = c; g.beginPath();
  for (let i = 0; i < COLS * ROWS; i++) { const [x, y] = dot(i), r = x < 47 && y < 50 ? radius(i, x, y) : 0; if (r > 0.1) { g.moveTo(y + r, x); g.arc(y, x, r, 0, 7); } }
  g.fill();
}

const THINKING = ["Asking the defence", "Running it 60 times", "Playing it 100 times"];
export const thinking = (busy: string) => THINKING.includes(busy);

export function Court() {
  const cv = useRef<HTMLCanvasElement>(null), base = useRef<{ key: string; c: HTMLCanvasElement } | null>(null), plate = useRef<HTMLCanvasElement | null>(null), drawing = useRef(false);
  useEffect(() => { loopWhen(() => S.useLab.getState().mode === "home" || !!S.useLab.getState().pair); void S.start(); }, []);
  useFrames(() => {
    const c = cv.current;
    if (!c || !c.clientWidth) return;
    const w = Math.round(c.clientWidth * Math.min(2, devicePixelRatio || 1)), h = Math.round((w * H) / W), u = w / W;
    if (c.width !== w) { c.width = w; c.height = h; }
    const st = S.useLab.getState(), { mode, pair, rewrite } = st, g = c.getContext("2d")!, feet = (q: G) => q.setTransform(u, 0, 0, u, PAD * u, PAD * u);
    const flood = mode === "home" ? "orange" : mode === "studio" ? "blue" : "paper", key = w + flood;
    if (base.current?.key !== key) {
      const b = document.createElement("canvas"), q = b.getContext("2d")!, [bg, ln, paint, lw] = FLOOD[flood];
      b.width = w; b.height = h; q.fillStyle = bg; q.fillRect(0, 0, w, h); feet(q);
      q.fillStyle = paint; q.fillRect(17, 0, 16, 19); q.strokeStyle = ln; q.lineWidth = lw; q.lineCap = "square";
      for (const m of MARKS) {
        q.beginPath();
        if (m[0] === "line") { q.moveTo(m[2], m[1]); q.lineTo(m[4], m[3]); }
        else for (let i = 0; i <= 60; i++) { const a = m[4] + ((m[5] - m[4]) * i) / 60; q.lineTo(m[2] + Math.sin(a) * m[3], m[1] + Math.cos(a) * m[3]); }
        q.stroke();
      }
      base.current = { key, c: b };
    }
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(base.current.c, 0, 0); feet(g);
    /** One pass through the press: everything in it is a single ink, laid over what is already printed. */
    const print = (draw: (q: G) => void) => {
      const p = (plate.current ??= document.createElement("canvas"));
      if (p.width !== w || p.height !== h) { p.width = w; p.height = h; }
      const q = p.getContext("2d")!; q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, w, h); feet(q); draw(q);
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "multiply"; g.drawImage(p, 0, 0); g.restore();
    };
    const s = S.scene(), t = S.clock.t, p = s.solid, R = c.clientWidth < 480 ? 2.6 : 2.15, simHz = 1 / S.SIM_DT;
    if (!p) return;
    const each = (n: number, f: (k: number, x: number, y: number) => void, a = p, from = 0) => { for (let k = from; k < n; k++) if (a[k * 2] > -50) f(k, a[k * 2], a[k * 2 + 1]); };
    const defenders = (q: G, col: string, a = p) => each(10, (_, x, y) => cross(q, x, y, col), a, 5);
    const team = (q: G, col: string, a = p) => each(5, (_, x, y) => disc(q, x, y, R, col), a);
    const number = (k: number, x: number, y: number, col: string) => {
      g.save(); g.fillStyle = col; g.textAlign = "center"; g.textBaseline = "middle"; g.translate(y, x + 0.12); g.scale(0.1, 0.1);
      g.font = `700 ${R * 10}px ${getComputedStyle(c).fontFamily}`; g.fillText(s.labels[k] ?? "", 0, 0); g.restore();
    };
    const numbers = (col: string, a = p) => each(5, (k, x, y) => number(k, x, y, col), a);
    const ball = (col: string, a = p) => {
      const k = S.onBall(a), x = a[k * 2], y = a[k * 2 + 1];
      if (Math.hypot(x - a[20], y - a[21]) < 2.5) { g.strokeStyle = col; g.lineWidth = 0.5; g.beginPath(); g.arc(y, x, R + 0.65, 0, 7); g.stroke(); } else disc(g, a[20], a[21], 0.9, col);
    };
    const trails = (q: G, col: string, f: ArrayLike<number>, row: number, hz: number, time: number, secs: number, lw = 1.35) => recent(f, row, hz, time, secs).forEach((l) => line(q, l, col, lw));
    const ofRun = (r: Run) => r.frames.subarray(0, r.steps * 22);
    const ripple = () => { const now = S.still() ? 0 : performance.now() / 260; halftone(g, (_, x, y) => 0.42 * Math.max(0, Math.sin(Math.hypot(x - 5, y - 25) * 0.42 - now)), OR); };

    if (mode === "home") {
      defenders(g, PAPER);
      if (st.real) trails(g, BL, st.real.frames, 23, HZ, t, 3.4);
      team(g, BL); numbers("#fff"); ball(PAPER);
    } else if (mode === "studio") {
      if (thinking(st.busy)) ripple();
      const run = st.runs && st.sum ? st.runs[st.sum.best] : null;
      if (run) { const d = tone(st.runs!); halftone(g, (i) => d[i], OR); trails(g, PAPER, ofRun(run), 22, simHz, t, 9, 0.7); defenders(g, DK); }
      else for (const l of s.lines) arrow(g, l.path, PAPER, l.kind === "pass" ? 0.7 : 1.25, l.kind === "pass");
      team(g, PAPER); numbers(BL); ball(run ? DK : OR);
    } else if (mode === "clash" && st.clash) {
      const run = st.clash.runs[st.clash.sum.best], d = tone(st.clash.runs);
      print((q) => halftone(q, (i) => d[i], OR));
      print((q) => { trails(q, BL, ofRun(run), 22, simHz, t, 9, 1); team(q, BL); });
      defenders(g, DK); numbers("#fff"); ball(DK);
    } else if (mode === "clash") {
      if (thinking(st.busy)) ripple();
      print((q) => { team(q, OR); defenders(q, OR); });
      print((q) => { team(q, BL); for (const l of s.lines) arrow(q, l.path, BL, 1.15); });
      numbers("#fff"); ball(DK);
    } else if (pair && rewrite && s.ghost) {
      const mine = s.ghost;
      print((q) => { trails(q, OR, st.real!.frames, 23, HZ, t, 1.8); team(q, OR); defenders(q, OR); });
      print((q) => { trails(q, BL, ofRun(pair.mine), 22, simHz, t - rewrite.from / HZ, 1.8); team(q, BL, mine); defenders(q, BL, mine); });
      each(5, (k, x, y) => { if (Math.hypot(x - mine[k * 2], y - mine[k * 2 + 1]) > 3) number(k, x, y, DK); });
      numbers("#fff", mine); ball(DK, mine);
    } else if (rewrite && !pair) {
      if (thinking(st.busy)) ripple();
      const lines = s.lines.filter((l, i) => !s.lines.some((m, j) => j > i && m.who === l.who)), moved = new Set(lines.map((l) => l.who)), endOf = (k: number): XY => lines.find((l) => l.who === k)?.path.at(-1) ?? [p[k * 2], p[k * 2 + 1]];
      print((q) => { team(q, OR); defenders(q, OR); });
      print((q) => {
        for (const l of lines) { line(q, l.path, BL, 1.5); const [x, y] = l.path.at(-1)!; disc(q, x, y, R, BL); }
        if (rewrite.ball?.type === "pass") {
          const a = endOf(S.onBall(p)), b = endOf(rewrite.ball.to), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, gap = R + 1.3, on = (d: number): XY => [a[0] + ((b[0] - a[0]) * d) / L, a[1] + ((b[1] - a[1]) * d) / L];
          if (L > gap * 2) line(q, [on(gap), on(L - gap)], BL, 0.7, true);
        }
      });
      each(5, (k, x, y) => { if (moved.has(k)) number(k, ...endOf(k), "#fff"); else number(k, x, y, DK); }); ball(DK);
    } else if (st.real) {
      // until the freeze both versions are the same play, so it prints dark
      for (const col of pair ? [OR, BL] : [OR]) print((q) => { trails(q, col, st.real!.frames, 23, HZ, t, 3); team(q, col); defenders(q, col); });
      numbers(pair ? "#fff" : DK); ball(DK);
    }
  });
  const at = (e: React.PointerEvent<HTMLElement>): XY => { const r = e.currentTarget.getBoundingClientRect(); return [((e.clientY - r.top) / r.height) * H - PAD, ((e.clientX - r.left) / r.width) * W - PAD]; };
  const finish = () => {
    if (!drawing.current) return;
    drawing.current = false;
    const { drag, mode, real } = S.useLab.getState(), p = S.scene().solid;
    // a tap, not a drag, on a teammate in the Replay Lab sends the ball there
    if (drag && drag.path.length < 2 && mode === "replay" && real && p && drag.who !== S.onBall(p)) S.setBall({ type: "pass", to: drag.who });
    S.up();
  };
  return <canvas ref={cv} role="img" aria-label="Half court with the play printed on it"
    onPointerDown={(e) => { if (S.down(...at(e))) { drawing.current = true; e.currentTarget.setPointerCapture(e.pointerId); } }}
    onPointerMove={(e) => { if (drawing.current) S.move(...at(e)); }} onPointerUp={finish} onPointerCancel={finish} />;
}

/* ---------- small drawings for lists and posters ---------- */

const LINES = "M17 0V19H33V0M0 47V0H50V47ZM19 19A6 6 0 0 0 31 19M21 4V5.25A4 4 0 0 0 29 5.25V4M3 0V14.2A23.75 23.75 0 0 0 47 14.2V0M19 47A6 6 0 0 1 31 47";
const Small = ({ children }: { children: React.ReactNode }) => <svg className="thumb" viewBox="-3 -1 56 50" aria-hidden="true"><path className="lines" d={LINES} />{children}</svg>;
const d2 = (p: XY[]) => "M" + p.map(([x, y]) => `${y.toFixed(1)} ${x.toFixed(1)}`).join("L");

export function RealThumb({ paths, shooter }: { paths?: string[]; shooter: number }) {
  return <Small>{paths?.map((d, k) => { const [x, y] = d.slice(d.lastIndexOf("L") + 1).split(" "); return <g key={k} className={k === shooter ? "hot" : ""}><path d={d} /><circle cx={x} cy={y} r={k === shooter ? 2.9 : 1.9} /></g>; })}</Small>;
}
export function DrawnThumb({ d }: { d: Drawn }) {
  return <Small>{d.moves.map((m, i) => <path key={i} d={d2(m.path)} />)}
    {d.passes.map((p, i) => { const a = S.holderBefore(d, p.t); return <path key={i} className="pass" d={d2([S.spotAt(d, a, p.t), S.spotAt(d, p.to, p.t + 0.4)])} />; })}
    {d.start.map(([x, y], k) => <circle key={k} cx={y} cy={x} r="2.7" />)}</Small>;
}
