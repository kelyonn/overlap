export type XY = [number, number];
export type DefenceStyle = "real" | "man" | "zone" | "press";
export type Action = { t: number; type: "pass"; to: number } | { t: number; type: "shot" };

/** What the engine runs: where the attackers go, what the ball does, where defenders start. Feet or metres (see game.ts) and seconds. */
export interface Script {
  /** One path per attacker, sampled every `dt` (0.2 s). Index 0 is t = 0. */
  paths: XY[][];
  /** Defender and attacker positions for the `history` samples ending at t = 0, oldest first. */
  past: { off: XY[]; def: XY[]; ball: XY }[];
  holder: number;
  actions: Action[];
}

export interface SimOptions {
  style: DefenceStyle;
  /** Index into constants.teams, or 30 for a league-average defence. */
  team?: number;
  runs?: number;
  /** 0 replays the single most likely future; 1 is a realistic spread. */
  noise?: number;
  seed?: number;
  /** How hard the learned defence's man on the ball is pulled towards man to man, 0 to 1. 0 is the model as trained. */
  strength?: number;
}

export type Outcome = "made" | "missed" | "turnover";

export interface Run {
  /** steps x bodies x 2: attackers, defenders, ball. */
  frames: Float32Array;
  steps: number;
  outcome: Outcome;
  points: number;
  /** Chance of keeping the ball up to the shot. */
  keep: number;
  /** Chance the shot goes in, if it gets off. */
  shot: number;
  /** 2 or 3 points in basketball, 1 goal in football. */
  value: number;
  /** keep x shot x value: expected points or goals, with no coin flips in it. */
  expected: number;
  shotAt: XY;
  openness: number;
  /** Shot chance for whoever holds the ball at each step, for the live meter. */
  meter: Float32Array;
  lostAt: number | null;
}

/** history is [B, H, bodies, 2]; returns B x defenders x 4: mean dx, dy and log std of each, for the next dt. */
export interface Predictor {
  predict(history: Float32Array, batch: number, team: number): Promise<Float32Array>;
}
