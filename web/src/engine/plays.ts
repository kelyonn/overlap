import C from "./constants.json";
import { block } from "./defence";
import { BASKETBALL, FOOTBALL, gameOf, list, sizeOf, type Game } from "./game";
import { dist, HOOP } from "./odds";
import type { Action, Script, XY } from "./types";

export const HZ = 10, STEP = C.dt * HZ;

/** One card in the library index. */
export interface Card {
  id: string; off: string; def: string; home: string; date: string; quarter: number; clock: number;
  score: string; result: "made" | "missed"; three: boolean; shooter: number; tags: string[]; seconds: number; title: string;
}
/** A stored play. `d` holds tenths of a foot or metre: x, y for each player then x, y, z for the ball, each frame minus the one before. */
export interface Play extends Card {
  players: [string, string, string][]; release: number; end: number; holder: number;
  passes: [number, number, number, number][]; d: number[];
}
export interface Loaded { play: Play; frames: Float32Array; count: number; g: Game; /** Numbers per stored frame. */ row: number }

export function unpack(play: Play): Loaded {
  const g = play.players.length > 10 ? FOOTBALL : BASKETBALL, row = sizeOf(g) + 1, count = play.d.length / row, frames = new Float32Array(play.d.length), acc = new Int32Array(row);
  for (let i = 0; i < play.d.length; i++) frames[i] = (acc[i % row] += play.d[i]) / 10;
  return { play, frames, count, g, row };
}

export const at = (l: Loaded, f: number, who: number): XY => {
  const o = Math.max(0, Math.min(l.count - 1, f)) * l.row + who * 2;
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
  /** New lines, by attacker. Each starts where the player stood. */
  trails: Record<number, XY[]>;
  /** What the ball handler does instead. Left out, the real passes and shot still happen. */
  ball?: { type: "shoot" } | { type: "pass"; to: number[] }; // passes in order; the last to catch it shoots
}

export const lengthOf = (p: XY[]) => p.reduce((s, q, i) => (i ? s + dist(q[0], q[1], p[i - 1][0], p[i - 1][1]) : 0), 0);

/** Seconds a pass spends in the air. */
export const flight = (a: XY, b: XY, g: Game) => Math.max(C.minPassTime, dist(a[0], a[1], b[0], b[1]) / g.passSpeed);

/** Point `d` along a line; stays at the end once there. */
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
    const { A, D } = l.g;
    return { off: list(A).map((k) => at(l, f, k)), def: list(D).map((k) => at(l, f, A + k)), ball: at(l, f, A + D) };
  });
}

/** Turn a real play, plus any rewrite, into something the engine can run. */
export function scriptOf(l: Loaded, rw: Rewrite): Script {
  const { play, g } = l, from = rw.from, sec = (f: number) => (f - from) / HZ;
  let actions: Action[] = play.passes.filter((p) => p[0] >= from).map((p) => ({ t: sec(p[0]), type: "pass" as const, to: p[3] }));
  let shotT = Math.max(C.dt, sec(play.release));
  const holder = holderAt(play, from), run = (k: number) => (rw.trails[k] ? lengthOf(rw.trails[k]) / g.runSpeed : 0);
  if (rw.ball?.type === "shoot") { actions = []; shotT = Math.max(0.4, run(holder) + 0.2); }
  if (rw.ball?.type === "pass") {
    const spotOf = (k: number, t: number) => (rw.trails[k] ? along(rw.trails[k], t * g.runSpeed) : at(l, from + Math.round(t * HZ), k));
    let has = holder, caught = -0.2;
    actions = rw.ball.to.map((to) => {
      // each pass waits for the catch before it, and for the next man to be nearly there
      const t = Math.max(caught + 0.4, run(to) - 0.4);
      caught = t + flight(spotOf(has, t), spotOf(to, t + 0.4), g); has = to;
      return { t, type: "pass" as const, to };
    });
    shotT = Math.max(run(has), caught) + 0.6;
  }
  actions.push({ t: shotT, type: "shot" });
  const steps = Math.round(shotT / C.dt) + 1;
  const paths = list(g.A).map((k) => Array.from({ length: steps }, (_, s): XY =>
    rw.trails[k] ? along(rw.trails[k], s * C.dt * g.runSpeed) : at(l, from + s * STEP, k)));
  return { paths, past: pastOf(l, from), holder, actions };
}

/* ---------- plays you draw ---------- */

export interface Move { who: number; t: number; path: XY[] }
export interface Drawn {
  id: string; name: string; start: XY[]; holder: number; moves: Move[];
  passes: { t: number; to: number }[]; shotAt: number;
}

export const SETS: Record<Game["id"], Record<string, XY[]>> = { basketball: {
  "Five out": [[31, 25], [24, 43], [24, 7], [7, 47.5], [7, 2.5]],
  "Horns": [[31, 25], [19, 32], [19, 18], [7, 47.5], [7, 2.5]],
  "Four out, one in": [[31, 25], [24, 43], [24, 7], [7, 47.5], [8, 18]],
  "Box": [[31, 25], [19, 32], [19, 18], [8, 33], [8, 17]],
}, football: { // player 1 has the ball; the back line stays out so the front men start onside
  "4-3-3": [[36, 34], [31, 22], [31, 46], [27, 7], [27, 61], [25, 34], [42, 12], [50, 27], [50, 41], [42, 56]],
  "4-4-2": [[37, 28], [37, 40], [30, 8], [30, 60], [26, 28], [26, 40], [44, 11], [51, 27], [51, 41], [44, 57]],
  "3-5-2": [[37, 34], [32, 23], [32, 45], [29, 6], [29, 62], [26, 29], [26, 39], [51, 20], [53, 34], [51, 48]],
  "Wide overload": [[34, 14], [28, 6], [27, 18], [25, 29], [26, 42], [29, 58], [40, 24], [48, 12], [50, 34], [46, 48]],
} };

const bb = SETS.basketball, fb = SETS.football;
/** Plays offered in Clash before the user has saved any. */
export const READY: Drawn[] = [
  { id: "s1", name: "Drive and kick", start: bb["Five out"], holder: 0, moves: [{ who: 0, t: 0, path: [[31, 25], [20, 30], [11, 28]] }], passes: [{ t: 1.6, to: 3 }], shotAt: 2.6 },
  { id: "s2", name: "Give and go", start: bb["Five out"], holder: 0, moves: [{ who: 0, t: 0.8, path: [[31, 25], [20, 24], [8, 25]] }], passes: [{ t: 0.4, to: 1 }, { t: 1.9, to: 0 }], shotAt: 2.6 },
  { id: "s3", name: "Horns flare", start: bb["Horns"], holder: 0, moves: [{ who: 0, t: 0, path: [[31, 25], [27, 35]] }, { who: 2, t: 0.4, path: [[19, 18], [26, 8]] }], passes: [{ t: 1.6, to: 2 }], shotAt: 2.6 },
  { id: "s4", name: "Overlap and cut back", start: fb["4-3-3"], holder: 0, moves: [{ who: 9, t: 0, path: [[42, 56], [26, 65], [9, 60]] }, { who: 4, t: 1.4, path: [[27, 61], [24, 54]] }, { who: 5, t: 2.6, path: [[25, 34], [11, 31]] }, { who: 2, t: 2, path: [[31, 46], [15, 40]] }], passes: [{ t: 0.4, to: 4 }, { t: 3.2, to: 9 }, { t: 5.2, to: 2 }], shotAt: 7 },
  { id: "s5", name: "One-two through the middle", start: fb["4-3-3"], holder: 0, moves: [{ who: 5, t: 0, path: [[25, 34], [30, 36]] }, { who: 0, t: 0.8, path: [[36, 34], [26, 28], [14, 30]] }], passes: [{ t: 0.6, to: 5 }, { t: 2, to: 0 }], shotAt: 4.4 },
  { id: "s6", name: "Switch and shoot", start: fb["4-4-2"], holder: 0, moves: [{ who: 3, t: 0, path: [[30, 60], [22, 55], [16, 46]] }, { who: 4, t: 0.6, path: [[26, 28], [13, 24]] }], passes: [{ t: 0.4, to: 1 }, { t: 1.8, to: 3 }], shotAt: 5 }];

export const blank = (set = "Five out"): Drawn => ({ id: "", name: "", start: (bb[set] ?? fb[set]).map((p) => [...p] as XY), holder: 0, moves: [], passes: [], shotAt: 3 });

/** Where attacker `who` is, `t` seconds into a drawn play. */
export function spot(d: Drawn, who: number, t: number): XY {
  let p = d.start[who];
  for (const m of d.moves.filter((m) => m.who === who).sort((a, b) => a.t - b.t)) {
    if (t < m.t) break;
    p = along(m.path, (t - m.t) * gameOf(d.start.length).runSpeed);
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

/** A drawn play against defenders who start between their man and the hoop, or in football in a real team's shape. */
export function compile(d: Drawn): Script {
  const g = gameOf(d.start.length), ball = d.start[d.holder], def = g === FOOTBALL ? block(ball[0], ball[1]) : d.start.map(([x, y], k): XY => {
    const L = dist(x, y, HOOP[0], HOOP[1]) || 1, gap = Math.min(k === d.holder ? 4 : 7, L * 0.6);
    return [x + ((HOOP[0] - x) / L) * gap, y + ((HOOP[1] - y) / L) * gap];
  });
  const steps = Math.round(d.shotAt / C.dt) + 1;
  return {
    paths: list(g.A).map((k) => Array.from({ length: steps }, (_, s) => spot(d, k, s * C.dt))),
    past: Array(C.history).fill({ off: d.start, def, ball }), holder: d.holder, actions: actionsOf(d),
  };
}

/** Drop a drawn play into a real moment. The attackers first run to their marks. */
export function dropIn(d: Drawn, l: Loaded, from: number): { script: Script; cast: number[]; setup: number } {
  const { g } = l, real = holderAt(l.play, from), here = list(g.A).map((k) => at(l, from, k));
  // whoever really has the ball plays the ball handler; the rest take the nearest mark
  const cast = Array(g.A).fill(-1);
  cast[d.holder] = real;
  const pairs = list(g.A).flatMap((m) => here.map((h, k) => [dist(h[0], h[1], d.start[m][0], d.start[m][1]), m, k])).sort((a, b) => a[0] - b[0]);
  for (const [, m, k] of pairs) if (cast[m] < 0 && !cast.includes(k)) cast[m] = k;
  // with ten men, nearest-first leaves the last ones a long way to go, so swap any pair that shortens the run-up
  const cost = (m: number, k: number) => (here[k][0] - d.start[m][0]) ** 2 + (here[k][1] - d.start[m][1]) ** 2;
  if (g === FOOTBALL) for (let again = true; again;) {
    again = false;
    for (let m = 0; m < g.A; m++) for (let n = m + 1; n < g.A; n++) if (m !== d.holder && n !== d.holder && cost(m, cast[n]) + cost(n, cast[m]) < cost(m, cast[m]) + cost(n, cast[n]) - 1e-6) { [cast[m], cast[n]] = [cast[n], cast[m]]; again = true; }
  }
  const far = Math.max(...cast.map((k, m) => dist(here[k][0], here[k][1], d.start[m][0], d.start[m][1])));
  const setup = Math.ceil(far / g.runSpeed / C.dt) * C.dt, steps = Math.round((setup + d.shotAt) / C.dt) + 1;
  const paths: XY[][] = Array(g.A);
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
  const { play, g } = l, from = Math.max(0, play.release - 60);
  // real players step over the lines; a drawn play cannot, or its link would be refused
  const inside = (f: number, k: number): XY => { const [x, y] = at(l, f, k); return [Math.min(g.far, Math.max(0, x)), Math.min(g.width, Math.max(0, y))]; };
  const line = (k: number) => {
    const p: XY[] = [];
    for (let f = from; f <= play.release; f += 5) p.push(inside(f, k));
    return p;
  };
  // drawn players run at one speed, so split each route into short timed pieces
  const moves = list(g.A).flatMap((who) => {
    const p = line(who), out: Move[] = [];
    for (let i = 0; i + 1 < p.length; i += 2) {
      const piece = p.slice(i, i + 3);
      if (lengthOf(piece) > g.runSpeed / 10) out.push({ who, t: (i * 5) / HZ, path: piece });
    }
    return out;
  });
  return { id: "", name: play.title, start: list(g.A).map((k) => inside(from, k)), holder: holderAt(play, from), moves,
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
    // five starting spots make it basketball, ten make it football
    if (!Array.isArray(v[1]) || (v[1].length !== BASKETBALL.A && v[1].length !== FOOTBALL.A)) return null;
    const g = gameOf(v[1].length);
    const who = (n: unknown) => { if (!Number.isInteger(n)) throw 0; return num(n, 0, g.A - 1); };
    const xy = (p: unknown): XY => { if (!Array.isArray(p) || p.length !== 2) throw 0; return [num(p[0], 0, g.far), num(p[1], 0, g.width)]; };
    const items = (a: unknown, max: number, min = 0) => { if (!Array.isArray(a) || a.length > max || a.length < min) throw 0; return a; };
    if (typeof v[0] !== "string") return null;
    return { id: "", name: v[0].slice(0, 60), start: items(v[1], g.A).map(xy), holder: who(v[2]),
      moves: items(v[3], 100).map((m) => ({ who: who(m[0]), t: num(m[1], 0, 24), path: items(m[2], 200, 2).map(xy) })),
      passes: items(v[4], 30).map((p) => ({ t: num(p[0], 0, 24), to: who(p[1]) })), shotAt: num(v[5], 0.4, 24) };
  } catch { return null; }
}
