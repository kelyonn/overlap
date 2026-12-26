"use client";
import { useEffect, useRef } from "react";
import { BASKETBALL, FOOTBALL, gameOf, list, sizeOf, type Game } from "@/engine/game";
import { HZ, type Drawn } from "@/engine/plays";
import type { Run, XY } from "@/engine/types";
import { loopWhen, MARKS, useFrames } from "@/lib/court";
import * as S from "@/lib/store";

// Two inks on paper. Orange is the real play, blue is yours. Where they agree they overprint to dark.
const OR = "#ff5b2e", BL = "#1746c9", DK = "#1b1140", PAPER = "#f4f5f1";
/** Space left around the court or pitch, so nobody on a sideline is cut off. Both sports come out the same shape. */
const frame = (G: Game) => { const pad = G === FOOTBALL ? 3 : 2.5; return { pad, w: G.width + pad * 2, h: G.depth + pad * 2 }; };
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
  const t = Math.atan2(b[0] - a[0], b[1] - a[1]);
  line(g, [2.5, 0, -2.5].map((s): XY => (s ? [b[0] + Math.sin(t + s) * 1.9, b[1] + Math.cos(t + s) * 1.9] : b)), color, w);
}
const disc = (g: G, x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(y, x, r, 0, 7); g.fill(); };
function cross(g: G, x: number, y: number, c: string) {
  g.strokeStyle = c; g.lineWidth = 0.62; g.lineCap = "butt"; g.beginPath();
  g.moveTo(y - 1.05, x - 1.05); g.lineTo(y + 1.05, x + 1.05); g.moveTo(y + 1.05, x - 1.05); g.lineTo(y - 1.05, x + 1.05); g.stroke();
}

/** Where each attacker has just been: the last `secs` seconds, in whole steps so old ink stays still. */
function recent(f: ArrayLike<number>, A: number, row: number, hz: number, t: number, secs: number): XY[][] {
  const end = Math.max(0, Math.min(f.length / row - 1, t * hz)), step = Math.max(1, Math.round(hz / 5)), from = Math.max(0, Math.ceil((end - secs * hz) / step) * step);
  return list(A).map((k) => {
    const p: XY[] = [];
    for (let i = from; i < end; i += step) p.push([f[i * row + k * 2], f[i * row + k * 2 + 1]]);
    // the last point sits between two frames, exactly under the player
    const i = Math.floor(end), j = Math.min(f.length / row - 1, i + 1), u = end - i;
    p.push([f[i * row + k * 2] * (1 - u) + f[j * row + k * 2] * u, f[i * row + k * 2 + 1] * (1 - u) + f[j * row + k * 2 + 1] * u]);
    return p;
  });
}

const STEP = 1.35;
const grid = (G: Game) => ({ COLS: G === BASKETBALL ? 37 : 51, ROWS: G === BASKETBALL ? 40 : 55 });
const dot = (i: number, COLS: number) => { const r = Math.floor(i / COLS); return [0.6 + r * STEP * 0.87, 0.6 + (i % COLS) * STEP + (r % 2 ? STEP / 2 : 0)]; };
const tones = new WeakMap<Run[], Float32Array>();
/** Halftone of every defender in every try: the bigger the dot, the more often one was there. */
function tone(runs: Run[], G: Game) {
  const hit = tones.get(runs);
  if (hit) return hit;
  const { COLS, ROWS } = grid(G), N = sizeOf(G), d = new Float32Array(COLS * ROWS);
  for (const r of runs) for (let s = 0; s < r.steps; s++) for (let k = G.A; k < G.A + G.D; k++) {
    const x = r.frames[s * N + k * 2], y = r.frames[s * N + k * 2 + 1], row = Math.round((x - 0.6) / (STEP * 0.87));
    for (let a = Math.max(0, row - 3); a <= Math.min(ROWS - 1, row + 3); a++) for (let b = Math.max(0, Math.floor(y / STEP) - 3); b <= Math.min(COLS - 1, Math.floor(y / STEP) + 3); b++) {
      const [p, q] = dot(a * COLS + b, COLS); d[a * COLS + b] += Math.exp(-((p - x) ** 2 + (q - y) ** 2) / 3.4);
    }
  }
  const top = [...d].sort((a, b) => b - a)[20] || 1;
  tones.set(runs, d.map((v) => { const r = 0.72 * Math.sqrt(Math.min(1, v / top)); return r > 0.16 ? r : 0; }));
  return tones.get(runs)!;
}
function halftone(g: G, G: Game, radius: (i: number, x: number, y: number) => number, c: string) {
  const { COLS, ROWS } = grid(G);
  g.fillStyle = c; g.beginPath();
  for (let i = 0; i < COLS * ROWS; i++) { const [x, y] = dot(i, COLS), r = x < G.depth && y < G.width ? radius(i, x, y) : 0; if (r > 0.1) { g.moveTo(y + r, x); g.arc(y, x, r, 0, 7); } }
  g.fill();
}

type Hop = [XY, XY];
const between = (a: XY, b: XY, u: number): XY => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];

const THINKING = ["Asking the defence", "Running it 60 times", "Playing it 100 times"];
export const thinking = (busy: string) => THINKING.includes(busy);

export function Court() {
  const sport = S.useLab((s) => s.sport);
  const cv = useRef<HTMLCanvasElement>(null), base = useRef<{ key: string; c: HTMLCanvasElement } | null>(null), plate = useRef<HTMLCanvasElement | null>(null), drawing = useRef(false);
  useEffect(() => { loopWhen(() => S.useLab.getState().mode === "home" || !!S.useLab.getState().pair); void S.start(); }, []);
  useFrames(() => {
    const c = cv.current;
    if (!c || !c.clientWidth) return;
    const G = S.game(), { pad: PAD, w: W, h: H } = frame(G), foot = G === FOOTBALL, A = G.A, N = sizeOf(G), B = N - 2;
    const w = Math.round(c.clientWidth * Math.min(2, devicePixelRatio || 1)), h = Math.round((w * H) / W), u = w / W;
    if (c.width !== w) { c.width = w; c.height = h; }
    const st = S.useLab.getState(), { mode, pair, rewrite } = st, g = c.getContext("2d")!, feet = (q: G) => q.setTransform(u, 0, 0, u, PAD * u, PAD * u);
    const flood = mode === "home" ? "orange" : mode === "studio" ? "blue" : "paper", key = w + flood + G.id;
    if (base.current?.key !== key) {
      const b = document.createElement("canvas"), q = b.getContext("2d")!, [bg, ln, paint, lw] = FLOOD[flood];
      b.width = w; b.height = h; q.fillStyle = bg; q.fillRect(0, 0, w, h); feet(q);
      q.fillStyle = paint; if (foot) q.fillRect(13.84, 0, 40.32, 16.5); else q.fillRect(17, 0, 16, 19); q.strokeStyle = ln; q.lineWidth = lw; q.lineCap = "square";
      for (const m of MARKS[G.id]) {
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
    const s = S.scene(), t = S.clock.t, p = s.solid, R = c.clientWidth < 480 ? 2.6 : foot ? 2 : 2.15, simHz = 1 / S.SIM_DT;
    if (!p) return;
    const each = (n: number, f: (k: number, x: number, y: number) => void, a = p, from = 0) => { for (let k = from; k < n; k++) if (a[k * 2] > -50) f(k, a[k * 2], a[k * 2 + 1]); };
    const defenders = (q: G, col: string, a = p) => each(A + G.D, (_, x, y) => cross(q, x, y, col), a, A);
    const team = (q: G, col: string, a = p) => each(A, (_, x, y) => disc(q, x, y, R, col), a);
    const label = (text: string, x: number, y: number, col: string, size = R) => {
      g.save(); g.fillStyle = col; g.textAlign = "center"; g.textBaseline = "middle"; g.translate(y, x + 0.12); g.scale(0.1, 0.1);
      g.font = `700 ${size * 10}px ${getComputedStyle(c).fontFamily}`; g.fillText(text, 0, 0); g.restore();
    };
    const number = (k: number, x: number, y: number, col: string) => label(s.labels[k] ?? "", x, y, col);
    const numbers = (col: string, a = p) => each(A, (k, x, y) => number(k, x, y, col), a);
    const ball = (col: string, a = p) => {
      const k = S.onBall(a), x = a[k * 2], y = a[k * 2 + 1];
      if (Math.hypot(x - a[B], y - a[B + 1]) < (foot ? 1.5 : 2.5)) { g.strokeStyle = col; g.lineWidth = 0.5; g.beginPath(); g.arc(y, x, R + 0.65, 0, 7); g.stroke(); } else disc(g, a[B], a[B + 1], 0.9, col);
    };
    /** Passes stop short of the players and keep to their own right, so one and its return run side by side. */
    const lane = ([a, b]: Hop): Hop | null => {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), gap = R + 1.3, dx = (0.75 * (b[1] - a[1])) / L, dy = (-0.75 * (b[0] - a[0])) / L;
      return L > gap * 2 ? [between(a, b, gap / L), between(a, b, 1 - gap / L)].map(([x, y]) => [x + dx, y + dy]) as Hop : null;
    };
    const passes = (q: G, col: string, hops: Hop[]) => { for (const h of hops) { const l = lane(h); if (l) arrow(q, l, col, 0.7, true); } };
    /** Which pass comes first. */
    const order = (hops: Hop[]) => { if (hops.length > 1) hops.map(lane).forEach((l, i) => { if (!l) return; const [a, b] = l; const [x, y] = between(a, b, 0.36); disc(g, x, y, R * 0.62, DK); label(String(i + 1), x, y, "#fff", R * 0.85); }); };
    const trails = (q: G, col: string, f: ArrayLike<number>, row: number, hz: number, time: number, secs: number, lw = 1.35) => recent(f, A, row, hz, time, secs).forEach((l) => line(q, l, col, lw));
    const ofRun = (r: Run) => r.frames.subarray(0, r.steps * N);
    const ripple = () => { const now = S.still() ? 0 : performance.now() / 260; halftone(g, G, (_, x, y) => 0.42 * Math.max(0, Math.sin(Math.hypot(x - G.goal[0], y - G.goal[1]) * 0.42 - now)), OR); };

    if (mode === "home") {
      defenders(g, PAPER);
      if (st.real) trails(g, BL, st.real.frames, st.real.row, HZ, t, 3.4);
      team(g, BL); numbers("#fff"); ball(PAPER);
    } else if (mode === "studio") {
      if (thinking(st.busy)) ripple();
      const run = st.runs && st.sum ? st.runs[st.sum.best] : null, thrown = s.lines.filter((l) => l.kind === "pass").map((l): Hop => [l.path[0], l.path.at(-1)!]);
      if (run) { const d = tone(st.runs!, G); halftone(g, G, (i) => d[i], OR); trails(g, PAPER, ofRun(run), N, simHz, t, 9, 0.7); defenders(g, DK); }
      else { for (const l of s.lines) if (l.kind !== "pass") arrow(g, l.path, PAPER, 1.25); passes(g, PAPER, thrown); }
      team(g, PAPER); numbers(BL); ball(run ? DK : OR);
      if (!run) order(thrown);
    } else if (mode === "clash" && st.clash) {
      const run = st.clash.runs[st.clash.sum.best], d = tone(st.clash.runs, G);
      print((q) => halftone(q, G, (i) => d[i], OR));
      print((q) => { trails(q, BL, ofRun(run), N, simHz, t, 9, 1); team(q, BL); });
      defenders(g, DK); numbers("#fff"); ball(DK);
    } else if (mode === "clash") {
      if (thinking(st.busy)) ripple();
      print((q) => { team(q, OR); defenders(q, OR); });
      print((q) => { team(q, BL); for (const l of s.lines) arrow(q, l.path, BL, 1.15); });
      numbers("#fff"); ball(DK);
    } else if (pair && rewrite && s.ghost) {
      const mine = s.ghost;
      print((q) => { trails(q, OR, st.real!.frames, st.real!.row, HZ, t, 1.8); team(q, OR); defenders(q, OR); });
      print((q) => { trails(q, BL, ofRun(pair.mine), N, simHz, t - rewrite.from / HZ, 1.8); team(q, BL, mine); defenders(q, BL, mine); });
      each(A, (k, x, y) => { if (Math.hypot(x - mine[k * 2], y - mine[k * 2 + 1]) > 3) number(k, x, y, DK); });
      numbers("#fff", mine); ball(DK, mine);
    } else if (rewrite && !pair) {
      if (thinking(st.busy)) ripple();
      const lines = s.lines.filter((l, i) => !s.lines.some((m, j) => j > i && m.who === l.who)), moved = new Set(lines.map((l) => l.who)), endOf = (k: number): XY => lines.find((l) => l.who === k)?.path.at(-1) ?? [p[k * 2], p[k * 2 + 1]];
      const chain = rewrite.ball?.type === "pass" ? [S.onBall(p), ...rewrite.ball.to] : [], hops = chain.slice(1).map((k, i): Hop => [endOf(chain[i]), endOf(k)]);
      print((q) => { team(q, OR); defenders(q, OR); });
      print((q) => {
        for (const l of lines) { line(q, l.path, BL, 1.5); const [x, y] = l.path.at(-1)!; disc(q, x, y, R, BL); }
        passes(q, BL, hops);
      });
      each(A, (k, x, y) => { if (moved.has(k)) number(k, ...endOf(k), "#fff"); else number(k, x, y, DK); }); ball(DK); order(hops);
    } else if (st.real) {
      // until the freeze both versions are the same play, so it prints dark
      for (const col of pair ? [OR, BL] : [OR]) print((q) => { trails(q, col, st.real!.frames, st.real!.row, HZ, t, 3); team(q, col); defenders(q, col); });
      numbers(pair ? "#fff" : DK); ball(DK);
    }
  });
  const at = (e: React.PointerEvent<HTMLElement>): XY => { const r = e.currentTarget.getBoundingClientRect(), { pad: PAD, w: W, h: H } = frame(S.game()); return [((e.clientY - r.top) / r.height) * H - PAD, ((e.clientX - r.left) / r.width) * W - PAD]; };
  const finish = () => {
    if (!drawing.current) return;
    drawing.current = false;
    const { drag, mode } = S.useLab.getState();
    // a tap, not a drag, on a player in the Replay Lab sends the ball there next
    if (drag && drag.path.length < 2 && mode === "replay") S.passTo(drag.who);
    S.up();
  };
  return <canvas ref={cv} role="img" aria-label={sport === "football" ? "Football pitch with the play printed on it" : "Half court with the play printed on it"}
    onPointerDown={(e) => { if (S.down(...at(e))) { drawing.current = true; e.currentTarget.setPointerCapture(e.pointerId); } }}
    onPointerMove={(e) => { if (drawing.current) S.move(...at(e)); }} onPointerUp={finish} onPointerCancel={finish} />;
}

/* ---------- small drawings for lists and posters ---------- */

const LINES = "M17 0V19H33V0M0 47V0H50V47ZM19 19A6 6 0 0 0 31 19M21 4V5.25A4 4 0 0 0 29 5.25V4M3 0V14.2A23.75 23.75 0 0 0 47 14.2V0M19 47A6 6 0 0 1 31 47";
const PITCH = "M0 0H68V60H0ZM13.8 0V16.5H54.2V0M24.8 0V5.5H43.2V0M26.7 16.5A9.15 9.15 0 0 0 41.3 16.5M0 52.5H68";
const Small = ({ foot, children }: { foot: boolean; children: React.ReactNode }) => <svg className="thumb" data-foot={foot || undefined} viewBox={foot ? "-3 -2 74 66" : "-3 -1 56 50"} aria-hidden="true"><path className="lines" d={foot ? PITCH : LINES} />{children}</svg>;
const d2 = (p: XY[]) => "M" + p.map(([x, y]) => `${y.toFixed(1)} ${x.toFixed(1)}`).join("L");

export function RealThumb({ paths, shooter }: { paths?: string[]; shooter: number }) {
  return <Small foot={(paths?.length ?? S.game().A) > 5}>{paths?.map((d, k) => { const [x, y] = d.slice(d.lastIndexOf("L") + 1).split(" "); return <g key={k} className={k === shooter ? "hot" : ""}><path d={d} /><circle cx={x} cy={y} r={k === shooter ? 2.9 : 1.9} /></g>; })}</Small>;
}
export function DrawnThumb({ d }: { d: Drawn }) {
  return <Small foot={gameOf(d.start.length) === FOOTBALL}>{d.moves.map((m, i) => <path key={i} d={d2(m.path)} />)}
    {d.passes.map((p, i) => { const a = S.holderBefore(d, p.t); return <path key={i} className="pass" d={d2([S.spotAt(d, a, p.t), S.spotAt(d, p.to, p.t + 0.4)])} />; })}
    {d.start.map(([x, y], k) => <circle key={k} cx={y} cy={x} r="2.7" />)}</Small>;
}
