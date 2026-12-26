import C from "./constants.json";
import F from "./football-odds.json";
import W from "./odds.json";
import type { XY } from "./types";

export const HOOP = C.hoop as XY;
const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

/** Beyond the 2015-16 NBA arc: 23.75 ft, or 22 ft in the corners. */
export function isThree(x: number, y: number) {
  return x <= 14 ? Math.abs(y - 25) >= 22 : dist(x, y, HOOP[0], HOOP[1]) >= 23.75;
}

/** Feature order must match train/odds.py. */
export function shotFeatures(x: number, y: number, open: number, open2: number, speed: number) {
  const d = dist(x, y, HOOP[0], HOOP[1]);
  const o = Math.min(open, 12), three = +isThree(x, y), near = Math.exp(-d / 3);
  return [1, d, Math.max(0, d - 4), Math.max(0, d - 10), Math.max(0, d - 22), three,
    o, Math.max(0, o - 4), (o * Math.min(d, 25)) / 25, Math.min(open2, 15), Math.min(speed, 20),
    Math.abs(Math.atan2(y - 25, Math.max(x - HOOP[0], 0.01))),
    three * Math.min(o, 8), near, near * o, near * Math.min(speed, 20)];
}

const dot = (w: number[], f: number[]) => w.reduce((s, v, i) => s + v * f[i], 0);
export const shotChance = (...a: Parameters<typeof shotFeatures>) => sigmoid(dot(W.shot, shotFeatures(...a)));

/** Chance a pass is lost, from its length and how close any defender is to the lane. */
export function passRisk(ax: number, ay: number, bx: number, by: number, defenders: ArrayLike<number>) {
  const len = dist(ax, ay, bx, by);
  return sigmoid(dot(W.pass, [1, laneGap(ax, ay, bx, by, defenders), Math.min(len, 45)]));
}

export function laneGap(ax: number, ay: number, bx: number, by: number, d: ArrayLike<number>) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
  let best = 10;
  for (let i = 0; i < d.length; i += 2) {
    const u = ((d[i] - ax) * dx + (d[i + 1] - ay) * dy) / L2;
    // the first stretch is the passer's own defender, who is always close
    if (u < 0.15 || u > 1) continue;
    best = Math.min(best, dist(d[i], d[i + 1], ax + u * dx, ay + u * dy));
  }
  return best;
}

/** Chance of losing the ball in one step while holding it. */
export const holdRisk = W.hold * C.dt;

/** Chance the attacking team wins, given its lead and the seconds left in the game. */
export function winChance(lead: number, secondsLeft: number, atHome: boolean) {
  const s = Math.sqrt(Math.max(secondsLeft, 1) / 60);
  return sigmoid(W.win[0] * (lead / Math.sqrt(Math.max(secondsLeft, 1) / 60 + 0.25)) + (atHome ? 1 : -1) * W.win[1] * Math.min(s / 7, 1));
}

/* ---------- football: metres, goal at (0, 34), defenders as x, y pairs with the keeper last ---------- */

/** Feature order must match shot_features in train/football_odds.py. */
export function footballShot(x: number, y: number, d: ArrayLike<number>) {
  const n = d.length - 2, r = Math.max(Math.hypot(x, y - 34), 0.5), angle = Math.abs(Math.atan2(7.32 * x, x * x + (y - 34) ** 2 - 3.66 ** 2));
  const ay = 30.34 - y, by = 37.66 - y, turn = Math.sign(-x * by + ay * x) || 1; // which way round the two posts are
  let block = 0, near = 6;
  for (let i = 0; i < n; i += 2) {
    const vx = d[i] - x, vy = d[i + 1] - y;
    near = Math.min(near, Math.hypot(vx, vy));
    if ((-x * vy - ay * vx) * turn > 0 && (vx * by + vy * x) * turn > 0 && d[i] < x) block++;
  }
  const kx = d[n], ky = d[n + 1], off = Math.abs(x * (ky - 34) - kx * (y - 34)) / r;
  return { chance: sigmoid(dot(F.shot, [1, r, Math.log(r), angle, Math.min(block, 5), near, Math.min(Math.hypot(kx - x, ky - y), 25), Math.min(off, 5)])), open: near };
}

/** Chance a pass is lost. Feature order must match pass_features in train/football_odds.py. */
export function footballPass(ax: number, ay: number, bx: number, by: number, d: ArrayLike<number>) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
  let gap = 8, mark = 8;
  for (let i = 0; i < d.length; i += 2) {
    const u = ((d[i] - ax) * dx + (d[i + 1] - ay) * dy) / L2;
    if (u >= 0.1 && u <= 1) gap = Math.min(gap, dist(d[i], d[i + 1], ax + u * dx, ay + u * dy));
    mark = Math.min(mark, dist(d[i], d[i + 1], bx, by));
  }
  return sigmoid(dot(F.pass, [1, Math.min(gap, 3), gap, mark, Math.min(Math.sqrt(L2), 50), Math.max(0, 40 - bx) / 40]));
}

/** Chance of losing the ball in one step while running with it: the closer the nearest defender, the likelier. */
export function footballHold(x: number, y: number, d: ArrayLike<number>) {
  let near = 6;
  for (let i = 0; i < d.length; i += 2) near = Math.min(near, dist(d[i], d[i + 1], x, y));
  return sigmoid(dot(F.hold, [1, near]));
}

/** How far past the last line a player is as the pass leaves: beyond the ball and all but one defender. Zero or less is onside. */
export function beyond(x: number, ballX: number, d: ArrayLike<number>) {
  let a = 1e9, b = 1e9; // the two defenders nearest their own goal line, keeper included
  for (let i = 0; i < d.length; i += 2) if (d[i] < a) { b = a; a = d[i]; } else if (d[i] < b) b = d[i];
  return Math.min(b, ballX, 52.5) - x;
}
/** Chance the flag goes up. Soft at the edge, because the tracking is only good to about a metre. */
export const offside = (x: number, ballX: number, d: ArrayLike<number>) => sigmoid((beyond(x, ballX, d) - 1) / 0.3);
