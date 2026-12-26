import C from "./constants.json";
import { dist, HOOP } from "./odds";
import type { Action, Script, XY } from "./types";

export const HZ = 10, STEP = C.dt * HZ, BODIES = 23; // ints per stored frame: 10 players x 2, ball x 3
export const RUN_SPEED = 15; // ft/s along a drawn line

/** One card in the library index. */
export interface Card {
  id: string; off: string; def: string; home: string; date: string; quarter: number; clock: number;
  score: string; result: "made" | "missed"; three: boolean; shooter: number; tags: string[]; seconds: number; title: string;
}
/** A stored play. `d` holds tenths of a foot, each frame minus the one before. */
export interface Play extends Card {
  players: [string, string, string][]; release: number; end: number; holder: number;
  passes: [number, number, number, number][]; d: number[];
}
export interface Loaded { play: Play; frames: Float32Array; count: number }

export function unpack(play: Play): Loaded {
  const count = play.d.length / BODIES, frames = new Float32Array(play.d.length), acc = new Int32Array(BODIES);
  for (let i = 0; i < play.d.length; i++) frames[i] = (acc[i % BODIES] += play.d[i]) / 10;
  return { play, frames, count };
}

export const at = (l: Loaded, f: number, who: number): XY => {
  const o = Math.max(0, Math.min(l.count - 1, f)) * BODIES + who * 2;
  return [l.frames[o], l.frames[o + 1]];
};

/** Who has the ball at frame f (the catcher, while a pass is in the air). */
export function holderAt(play: Play, f: number) {
  let h = play.holder;
  for (const [leaves, , , to] of play.passes) if (leaves <= f) h = to;
  return h;
}

export interface Rewrite {
  /** Frame the play was frozen at. */
  from: number;
  /** New lines, by attacker 0-4. Each starts where the player stood. */
  trails: Record<number, XY[]>;
  /** What the ball handler does instead. Left out, the real passes and shot still happen. */
  ball?: { type: "shoot" } | { type: "pass"; to: number };
}

export const lengthOf = (p: XY[]) => p.reduce((s, q, i) => (i ? s + dist(q[0], q[1], p[i - 1][0], p[i - 1][1]) : 0), 0);

/** Point `d` feet along a line; stays at the end once there. */
export function along(p: XY[], d: number): XY {
  for (let i = 1; i < p.length; i++) {
    const L = dist(p[i][0], p[i][1], p[i - 1][0], p[i - 1][1]);
    if (d <= L && L > 0) return [p[i - 1][0] + ((p[i][0] - p[i - 1][0]) * d) / L, p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * d) / L];
    d -= L;
  }
  return p[p.length - 1];
}

function pastOf(l: Loaded, from: number): Script["past"] {
  return Array.from({ length: C.history }, (_, h) => {
    const f = from - (C.history - 1 - h) * STEP;
    return { off: [0, 1, 2, 3, 4].map((k) => at(l, f, k)), def: [5, 6, 7, 8, 9].map((k) => at(l, f, k)), ball: at(l, f, 10) };
  });
}

/** Turn a real play, plus any rewrite, into something the engine can run. */
export function scriptOf(l: Loaded, rw: Rewrite): Script {
  const { play } = l, from = rw.from, sec = (f: number) => (f - from) / HZ;
  let actions: Action[] = play.passes.filter((p) => p[0] >= from).map((p) => ({ t: sec(p[0]), type: "pass" as const, to: p[3] }));
  let shotT = Math.max(C.dt, sec(play.release));
  const holder = holderAt(play, from), run = (k: number) => (rw.trails[k] ? lengthOf(rw.trails[k]) / RUN_SPEED : 0);
  if (rw.ball?.type === "shoot") { actions = []; shotT = Math.max(0.4, run(holder) + 0.2); }
  if (rw.ball?.type === "pass") {
    const { to } = rw.ball, a = at(l, from, holder), end = rw.trails[to]?.at(-1) ?? at(l, from, to);
    const leaves = Math.max(0.2, run(to) - 0.4);
    actions = [{ t: leaves, type: "pass", to }];
    shotT = Math.max(run(to), leaves + dist(a[0], a[1], end[0], end[1]) / C.passSpeed) + 0.6;
  }
  actions.push({ t: shotT, type: "shot" });
  const steps = Math.round(shotT / C.dt) + 1;
  const paths = [0, 1, 2, 3, 4].map((k) => Array.from({ length: steps }, (_, s): XY =>
    rw.trails[k] ? along(rw.trails[k], s * C.dt * RUN_SPEED) : at(l, from + s * STEP, k)));
  return { paths, past: pastOf(l, from), holder, actions };
}

/* ---------- plays you draw ---------- */

export interface Move { who: number; t: number; path: XY[] }
export interface Drawn {
  id: string; name: string; start: XY[]; holder: number; moves: Move[];
  passes: { t: number; to: number }[]; shotAt: number;
}

export const SETS: Record<string, XY[]> = {
  "Five out": [[31, 25], [24, 43], [24, 7], [7, 47.5], [7, 2.5]],
  "Horns": [[31, 25], [19, 32], [19, 18], [7, 47.5], [7, 2.5]],
  "Four out, one in": [[31, 25], [24, 43], [24, 7], [7, 47.5], [8, 18]],
  "Box": [[31, 25], [19, 32], [19, 18], [8, 33], [8, 17]],
};

/** Plays offered in Clash before the user has saved any. */
export const READY: Drawn[] = [
  { id: "s1", name: "Drive and kick", start: SETS["Five out"], holder: 0, moves: [{ who: 0, t: 0, path: [[31, 25], [20, 30], [11, 28]] }], passes: [{ t: 1.6, to: 3 }], shotAt: 2.6 },
  { id: "s2", name: "Give and go", start: SETS["Five out"], holder: 0, moves: [{ who: 0, t: 0.8, path: [[31, 25], [20, 24], [8, 25]] }], passes: [{ t: 0.4, to: 1 }, { t: 1.9, to: 0 }], shotAt: 2.6 },
  { id: "s3", name: "Horns flare", start: SETS["Horns"], holder: 0, moves: [{ who: 0, t: 0, path: [[31, 25], [27, 35]] }, { who: 2, t: 0.4, path: [[19, 18], [26, 8]] }], passes: [{ t: 1.6, to: 2 }], shotAt: 2.6 }];

export const blank = (set = "Five out"): Drawn => ({ id: "", name: "", start: SETS[set].map((p) => [...p] as XY), holder: 0, moves: [], passes: [], shotAt: 3 });

/** Where attacker `who` is, `t` seconds into a drawn play. */
export function spot(d: Drawn, who: number, t: number): XY {
  let p = d.start[who];
  for (const m of d.moves.filter((m) => m.who === who).sort((a, b) => a.t - b.t)) {
    if (t < m.t) break;
    p = along(m.path, (t - m.t) * RUN_SPEED);
  }
  return p;
}

export function drawnHolder(d: Drawn, t: number) {
  let h = d.holder;
  for (const p of [...d.passes].sort((a, b) => a.t - b.t)) if (p.t <= t) h = p.to;
  return h;
}

const actionsOf = (d: Drawn, late = 0): Action[] => [
  ...d.passes.filter((p) => p.t < d.shotAt).map((p) => ({ t: p.t + late, type: "pass" as const, to: p.to })),
  { t: d.shotAt + late, type: "shot" }];

/** A drawn play against defenders who start between their man and the hoop. */
export function compile(d: Drawn): Script {
  const def = d.start.map(([x, y], k): XY => {
    const L = dist(x, y, HOOP[0], HOOP[1]) || 1, gap = Math.min(k === d.holder ? 4 : 7, L * 0.6);
    return [x + ((HOOP[0] - x) / L) * gap, y + ((HOOP[1] - y) / L) * gap];
  });
  const steps = Math.round(d.shotAt / C.dt) + 1;
  return {
    paths: [0, 1, 2, 3, 4].map((k) => Array.from({ length: steps }, (_, s) => spot(d, k, s * C.dt))),
    past: Array(C.history).fill({ off: d.start, def, ball: d.start[d.holder] }), holder: d.holder, actions: actionsOf(d),
  };
}

/** Drop a drawn play into a real moment. The five attackers first run to their marks. */
export function dropIn(d: Drawn, l: Loaded, from: number): { script: Script; cast: number[]; setup: number } {
  const real = holderAt(l.play, from), here = [0, 1, 2, 3, 4].map((k) => at(l, from, k));
  // whoever really has the ball plays the ball handler; the rest take the nearest mark
  const cast = Array(5).fill(-1);
  cast[d.holder] = real;
  const pairs = [0, 1, 2, 3, 4].flatMap((m) => here.map((h, k) => [dist(h[0], h[1], d.start[m][0], d.start[m][1]), m, k])).sort((a, b) => a[0] - b[0]);
  for (const [, m, k] of pairs) if (cast[m] < 0 && !cast.includes(k)) cast[m] = k;
  const far = Math.max(...cast.map((k, m) => dist(here[k][0], here[k][1], d.start[m][0], d.start[m][1])));
  const setup = Math.ceil(far / RUN_SPEED / C.dt) * C.dt, steps = Math.round((setup + d.shotAt) / C.dt) + 1;
  const paths: XY[][] = Array(5);
  cast.forEach((k, m) => {
    paths[k] = Array.from({ length: steps }, (_, s) => {
      const t = s * C.dt;
      if (t >= setup) return spot(d, m, t - setup);
      const u = t / setup, e = u * u * (3 - 2 * u);
      return [here[k][0] + (d.start[m][0] - here[k][0]) * e, here[k][1] + (d.start[m][1] - here[k][1]) * e];
    });
  });
  const actions = actionsOf(d, setup).map((a) => (a.type === "pass" ? { ...a, to: cast[a.to] } : a));
  return { script: { paths, past: pastOf(l, from), holder: real, actions }, cast, setup };
}

/** Save the attack from a real play as one you can edit. */
export function borrow(l: Loaded): Drawn {
  const { play } = l, from = Math.max(0, play.release - 60);
  // real players step over the lines; a drawn play cannot, or its link would be refused
  const inside = (f: number, k: number): XY => { const [x, y] = at(l, f, k); return [Math.min(47, Math.max(0, x)), Math.min(50, Math.max(0, y))]; };
  const line = (k: number) => {
    const p: XY[] = [];
    for (let f = from; f <= play.release; f += 5) p.push(inside(f, k));
    return p;
  };
  // drawn players run at one speed, so split each route into short timed pieces
  const moves = [0, 1, 2, 3, 4].flatMap((who) => {
    const p = line(who), out: Move[] = [];
    for (let i = 0; i + 1 < p.length; i += 2) {
      const piece = p.slice(i, i + 3);
      if (lengthOf(piece) > 1.5) out.push({ who, t: (i * 5) / HZ, path: piece });
    }
    return out;
  });
  return { id: "", name: play.title, start: [0, 1, 2, 3, 4].map((k) => inside(from, k)), holder: holderAt(play, from), moves,
    passes: play.passes.filter((p) => p[0] >= from).map((p) => ({ t: (p[0] - from) / HZ, to: p[3] })), shotAt: (play.release - from) / HZ };
}

/* ---------- share links: the whole play travels in the address ---------- */

const r1 = (n: number) => Math.round(n * 10) / 10;
export function toLink(d: Drawn) {
  const s = JSON.stringify([d.name.slice(0, 60), d.start.map((p) => p.map(r1)), d.holder, d.moves.map((m) => [m.who, r1(m.t), m.path.map((p) => p.map(r1))]), d.passes.map((p) => [r1(p.t), p.to]), r1(d.shotAt)]);
  return btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Links come from strangers, so every value is checked and nothing is trusted. Returns null if anything is off. */
export function fromLink(code: string): Drawn | null {
  try {
    if (code.length > 20000) return null;
    const v = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(code.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
    const num = (n: unknown, lo: number, hi: number) => { if (typeof n !== "number" || !(n >= lo && n <= hi)) throw 0; return n; };
    const who = (n: unknown) => { if (!Number.isInteger(n)) throw 0; return num(n, 0, 4); };
    const xy = (p: unknown): XY => { if (!Array.isArray(p) || p.length !== 2) throw 0; return [num(p[0], 0, 47), num(p[1], 0, 50)]; };
    const list = (a: unknown, max: number, min = 0) => { if (!Array.isArray(a) || a.length > max || a.length < min) throw 0; return a; };
    if (typeof v[0] !== "string") return null;
    return { id: "", name: v[0].slice(0, 60), start: list(v[1], 5, 5).map(xy), holder: who(v[2]),
      moves: list(v[3], 100).map((m) => ({ who: who(m[0]), t: num(m[1], 0, 24), path: list(m[2], 200, 2).map(xy) })),
      passes: list(v[4], 30).map((p) => ({ t: num(p[0], 0, 24), to: who(p[1]) })), shotAt: num(v[5], 0.4, 24) };
  } catch { return null; }
}
