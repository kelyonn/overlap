import C from "./constants.json";
import type { XY } from "./types";

/** The sizes and speeds of one sport. Basketball is in feet, football in metres; times are seconds. */
export interface Game {
  id: "basketball" | "football";
  /** Attackers and defenders on show. In football the last defender is the keeper; the attack's own keeper is left out. */
  A: number; D: number;
  goal: XY;
  /** How far from the goal the drawing reaches, how far anyone may go, and the width. */
  depth: number; far: number; width: number;
  maxSpeed: number; maxAccel: number; passSpeed: number; offenceNoise: number; defenceNoise: number;
  /** Speed along a drawn line. */
  runSpeed: number;
  /** Finger reach, the closest two drawn points may be, and how near a teammate a pass must end. */
  reach: number; grain: number; catchR: number;
  /** The pull towards man to man at each difficulty level of the learned defence. */
  strength: Record<Level, number>;
}
export type Level = "easy" | "normal" | "hard";

export const BASKETBALL: Game = { id: "basketball", A: 5, D: 5, goal: C.hoop as XY, depth: C.court[0], far: C.court[0], width: C.court[1],
  maxSpeed: C.maxSpeed, maxAccel: C.maxAccel, passSpeed: C.passSpeed, offenceNoise: C.offenceNoise, defenceNoise: C.defenceNoise, runSpeed: 15, reach: 3.5, grain: 0.7, catchR: 7, strength: C.strength.basketball };
export const FOOTBALL: Game = { id: "football", A: 10, D: 11, goal: [0, 34], depth: 64, far: 105, width: 68,
  maxSpeed: 9, maxAccel: 8, passSpeed: 13, offenceNoise: 0.3, defenceNoise: 1, runSpeed: 6.5, reach: 4, grain: 0.7, catchR: 7, strength: C.strength.football };

/** Plays, links and scripts say which sport they are by how many attackers they hold. */
export const gameOf = (attackers: number) => (attackers === FOOTBALL.A ? FOOTBALL : BASKETBALL);
/** Numbers per frame: two for each body, ball last. */
export const sizeOf = (g: Game) => (g.A + g.D + 1) * 2;
export const list = (n: number) => Array.from({ length: n }, (_, i) => i);
