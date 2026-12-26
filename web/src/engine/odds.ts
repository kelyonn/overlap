import C from "./constants.json";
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
