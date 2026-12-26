import C from "./constants.json";
import { FOOTBALL, list, type Game } from "./game";
import { dist, HOOP } from "./odds";
import type { DefenceStyle, XY } from "./types";

/** Nearest-first matchups at the start of a run: assignment[d] = attacker guarded by defender d. */
export function matchUp(p: Float32Array, o: number, G: Game): number[] {
  const n = G.A, d0 = o + n * 2; // football's keeper marks nobody
  const pairs: [number, number, number][] = [];
  for (let d = 0; d < n; d++) for (let a = 0; a < n; a++)
    pairs.push([dist(p[d0 + d * 2], p[d0 + 1 + d * 2], p[o + a * 2], p[o + 1 + a * 2]), d, a]);
  pairs.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
  const out = Array(n).fill(-1), used = new Set<number>();
  for (const [, d, a] of pairs) if (out[d] < 0 && !used.has(a)) { out[d] = a; used.add(a); }
  return out;
}

const ZONE = [[21, 18], [21, 32], [10, 10], [8, 25], [10, 40]];

/** Written rules, used for the styles the 2015-16 data barely contains. Returns target coordinates, two per defender. */
export function targets(style: Exclude<DefenceStyle, "real">, p: Float32Array, o: number, match: number[], G: Game): Float32Array {
  if (G === FOOTBALL) return footballTargets(style, p, o, match);
  const out = new Float32Array(10), bx = p[o + 20], by = p[o + 21];
  if (style === "zone") {
    let near = 0, best = 1e9;
    for (let d = 0; d < 5; d++) {
      out[d * 2] = ZONE[d][0] + (Math.min(bx, 30) - 18) * 0.22;
      out[d * 2 + 1] = ZONE[d][1] + (by - 25) * 0.42;
      const g = dist(out[d * 2], out[d * 2 + 1], bx, by);
      if (g < best) { best = g; near = d; }
    }
    if (bx < 32) toward(out, near, bx, by, 3.5); // the closest spot steps out to the ball
    return out;
  }
  for (let d = 0; d < 5; d++) {
    const a = match[d], ax = p[o + a * 2], ay = p[o + a * 2 + 1];
    const toBall = dist(ax, ay, bx, by), onBall = toBall < 4;
    const gap = style === "press" ? (onBall ? 2 : 3) : onBall ? 3.5 : Math.min(4 + toBall * 0.28, 13);
    out[d * 2] = ax; out[d * 2 + 1] = ay;
    toward(out, d, ax, ay, Math.min(gap, dist(ax, ay, HOOP[0], HOOP[1]) * 0.6));
    if (!onBall && style === "man") { // help side shades to the ball
      out[d * 2] += (bx - out[d * 2]) * 0.1; out[d * 2 + 1] += (by - out[d * 2 + 1]) * 0.12;
    }
  }
  if (style === "press" && bx > 18) { // the next-closest defender leaves to trap
    const order = [0, 1, 2, 3, 4].sort((i, j) =>
      dist(p[o + 10 + i * 2], p[o + 11 + i * 2], bx, by) - dist(p[o + 10 + j * 2], p[o + 11 + j * 2], bx, by) || i - j);
    toward(out, order[1], bx, by, 2.5);
  }
  return out;
}

/** A 4-4-2 as real teams hold it: where each man stands for a ball at (bx, by), as [a + b bx, c + d by]. Fitted to 15 A-League matches. */
const BLOCK = [[6.08, 0.515, 13.5, 0.306], [5.26, 0.504, 20.5, 0.289], [4.96, 0.503, 27, 0.285], [5.54, 0.511, 33.6, 0.29], [12.95, 0.571, 8.2, 0.409],
  [13.2, 0.562, 12.2, 0.507], [12.6, 0.567, 19.3, 0.512], [14.4, 0.569, 30.5, 0.401], [30, 0.436, 15.5, 0.35], [29.9, 0.447, 28.8, 0.344]];

/** Ten outfielders and a keeper around a ball at (bx, by). */
export function block(bx: number, by: number): XY[] {
  const r = Math.hypot(bx, by - 34) || 1, k = Math.min(Math.max(0.5, 0.223 * r - 2.1), r * 0.6); // the keeper stays on the line to the ball
  return [...BLOCK.map(([a, b, c, d]): XY => [a + b * bx, c + d * by]), [(bx / r) * k, 34 + ((by - 34) / r) * k]];
}

function footballTargets(style: Exclude<DefenceStyle, "real">, p: Float32Array, o: number, match: number[]) {
  const G = FOOTBALL, n = G.A, d0 = o + n * 2, b = d0 + G.D * 2, bx = p[b], by = p[b + 1], shape = block(bx, by), out = new Float32Array(shape.flat());
  // whatever the plan, the nearest men go to the ball
  const near = list(n).sort((i, j) => dist(p[d0 + i * 2], p[d0 + 1 + i * 2], bx, by) - dist(p[d0 + j * 2], p[d0 + 1 + j * 2], bx, by) || i - j);
  if (style !== "zone") for (let d = 0; d < n; d++) {
    const ax = p[o + match[d] * 2], ay = p[o + match[d] * 2 + 1], away = dist(ax, ay, bx, by);
    goalSide(out, d, ax, ay, style === "press" ? 1.2 : Math.min(1.5 + away * 0.1, 4));
  }
  for (const d of near.slice(0, style === "press" ? 3 : 1)) goalSide(out, d, bx, by, 1);
  return out;
}
function goalSide(out: Float32Array, d: number, x: number, y: number, gap: number) {
  const r = dist(x, y, 0, 34) || 1, k = Math.min(gap, r * 0.5);
  out[d * 2] = x - (x / r) * k; out[d * 2 + 1] = y + ((34 - y) / r) * k;
}

/** Put defender d `gap` feet from (x, y), on the hoop side. */
function toward(out: Float32Array, d: number, x: number, y: number, gap: number) {
  const L = dist(x, y, HOOP[0], HOOP[1]) || 1;
  out[d * 2] = x + ((HOOP[0] - x) / L) * gap;
  out[d * 2 + 1] = y + ((HOOP[1] - y) / L) * gap;
}

/** Move one body toward a wanted step, within human speed and acceleration. Returns the step taken. */
export function legal(wx: number, wy: number, vx: number, vy: number, G: Game): [number, number] {
  let ax = wx / C.dt - vx, ay = wy / C.dt - vy;
  const a = Math.hypot(ax, ay), amax = G.maxAccel * C.dt;
  if (a > amax) { ax *= amax / a; ay *= amax / a; }
  let nx = vx + ax, ny = vy + ay;
  const s = Math.hypot(nx, ny);
  if (s > G.maxSpeed) { nx *= G.maxSpeed / s; ny *= G.maxSpeed / s; }
  return [nx * C.dt, ny * C.dt];
}
