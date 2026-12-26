import C from "./constants.json";
import { isThree } from "./odds";
import { simulate } from "./simulate";
import { drawnHolder, spot, type Drawn, type Loaded } from "./plays";
import { compile } from "./plays";
import type { Predictor, Run, Script, SimOptions, XY } from "./types";

export interface Summary {
  runs: number; points: number; scored: number; lost: number; shot: number; open: number; keep: number;
  best: number; worst: number; spread: { label: string; share: number }[];
}

const mean = (r: Run[], f: (r: Run) => number) => r.reduce((s, x) => s + f(x), 0) / r.length;

export function summarise(r: Run[]): Summary {
  // the bars use the same chances as the points, so 3 x three + 2 x two always equals points
  const keep = mean(r, (x) => x.keep), scored = mean(r, (x) => x.keep * x.shot), three = mean(r, (x) => (isThree(...x.shotAt) ? x.keep * x.shot : 0));
  const order = r.map((x, i) => [x.expected, i]).sort((a, b) => a[0] - b[0]);
  return { runs: r.length, points: mean(r, (x) => x.expected), scored, lost: 1 - keep,
    shot: mean(r, (x) => x.shot), open: mean(r, (x) => x.openness), keep, best: order.at(-1)![1], worst: order[0][1],
    spread: [{ label: "Three", share: three }, { label: "Two", share: scored - three }, { label: "Miss", share: keep - scored }, { label: "Lost ball", share: 1 - keep }] };
}

export interface Tweak { say: string; play: Drawn; gain: number }

/** Try small changes to a drawn play and keep up to three that still help on fresh luck. */
export async function recommend(d: Drawn, opt: SimOptions, predictor?: Predictor): Promise<Tweak[]> {
  const score = async (p: Drawn, runs: number, seed: number) => mean(await simulate(compile(p), { ...opt, runs, seed, noise: 0.7 }, predictor), (r) => r.expected);
  const shooter = drawnHolder(d, d.shotAt), end = spot(d, shooter, d.shotAt), tries: { say: string; play: Drawn }[] = [];
  for (const [dt, word] of [[-0.6, "earlier"], [0.6, "later"]] as const) {
    const lastPass = Math.max(0, ...d.passes.map((p) => p.t));
    if (d.shotAt + dt > lastPass + 0.6 && d.shotAt + dt >= 0.6) tries.push({ say: `Shoot 0.6 seconds ${word}`, play: { ...d, shotAt: d.shotAt + dt } });
  }
  for (const [dx, dy, word] of [[-4, 0, "closer to the baseline"], [4, 0, "farther out"], [0, -4, "to the left"], [0, 4, "to the right"]] as const) {
    const to: XY = [Math.min(45, Math.max(2, end[0] + dx)), Math.min(48, Math.max(2, end[1] + dy))];
    const mine = d.moves.filter((m) => m.who === shooter).sort((a, b) => a.t - b.t), m = mine.at(-1);
    const play: Drawn = m
      ? { ...d, moves: d.moves.map((x) => (x === m ? { ...m, path: [...m.path.slice(0, -1), to] } : x)) }
      : { ...d, start: d.start.map((p, i) => (i === shooter ? to : p)) };
    tries.push({ say: `Get the shooter 4 feet ${word}`, play });
  }
  for (let k = 0; k < 5; k++) if (k !== shooter) {
    const t = Math.max(0.2, d.shotAt - 0.4);
    tries.push({ say: `Make one more pass, to player ${k + 1}`, play: { ...d, passes: [...d.passes.filter((p) => p.t < t), { t, to: k }], shotAt: t + 1.4 } });
  }
  const first = await score(d, 12, 11);
  const rough: { say: string; play: Drawn; g: number }[] = [];
  for (const x of tries) rough.push({ ...x, g: (await score(x.play, 12, 11)) - first });
  // the best of many noisy tries flatters itself, so the finalists are scored again
  const base = await score(d, 60, 977), out: Tweak[] = [];
  for (const x of rough.sort((a, b) => b.g - a.g).slice(0, 5)) if (x.g > 0) {
    const gain = (await score(x.play, 60, 977)) - base;
    if (gain > 0.03) out.push({ say: x.say, play: x.play, gain });
  }
  return out.sort((a, b) => b.gain - a.gain).slice(0, 3);
}

const pct = (n: number) => `${Math.round(n * 100)}%`;
const feet = (n: number) => (n < 1.5 ? "about a foot" : `${Math.round(n)} feet`);
const last = (n: string) => n.split(" ").slice(1).join(" ") || n;

/** Plain sentences written from the numbers. No model writes these, so they cannot make things up. */
export function sayRewrite(l: Loaded, real: Run, mine: Run, moved: number[], shooter: number): string[] {
  const who = last(l.play.players[shooter][0]), d = mine.expected - real.expected, out: string[] = [];
  out.push(Math.abs(d) < 0.04 ? "Your version is worth about the same as the real one."
    : `Your version is worth ${Math.abs(d).toFixed(2)} points ${d > 0 ? "more" : "less"} per try.`);
  out.push(`${who} shoots with ${feet(mine.openness)} of space: a ${pct(mine.shot)} look at a ${mine.value === 3 ? "three" : "two"}.`);
  const pulled = drift(real, mine);
  if (moved.length && pulled.feet > 3) out.push(`${last(l.play.players[5 + pulled.who][0])} ends up ${Math.round(pulled.feet)} feet from where the defence had them.`);
  if (mine.keep < real.keep - 0.04) out.push(`The pass is riskier: the ball is lost ${pct(1 - mine.keep)} of the time, up from ${pct(1 - real.keep)}.`);
  out.push(l.play.result === "made" ? "In the real game, this one went in." : "In the real game, this one missed.");
  return out;
}

/** The defender whose final spot changed most between two runs. */
export function drift(a: Run, b: Run) {
  let best = { who: 0, feet: 0 };
  const oa = (a.steps - 1) * 22, ob = (b.steps - 1) * 22;
  for (let d = 0; d < 5; d++) {
    const f = Math.hypot(a.frames[oa + 10 + d * 2] - b.frames[ob + 10 + d * 2], a.frames[oa + 11 + d * 2] - b.frames[ob + 11 + d * 2]);
    if (f > best.feet) best = { who: d, feet: f };
  }
  return best;
}

export function sayDrawn(s: Summary): string[] {
  const out = [`Worth ${s.points.toFixed(2)} points a try over ${s.runs} tries. An average NBA half-court shot here is worth about ${AVERAGE.toFixed(2)}.`];
  out.push(s.open < 3 ? `The shot is contested: ${feet(s.open)} of space on average.` : s.open > 6 ? `The shooter is wide open, with ${feet(s.open)} of space.` : `The shooter gets ${feet(s.open)} of space.`);
  if (s.lost > 0.15) out.push(`It breaks before the shot ${pct(s.lost)} of the time. Shorten a pass or move a teammate out of its way.`);
  return out;
}

/** Measured by train/evaluate.py on held-out games. */
export const AVERAGE = 0.98; // real points per shot over 8,282 held-out shots (train/evaluate.py reports a subset)

/** Where runs go wrong: defender positions when the ball is lost or the shot is smothered. */
export function trouble(runs: Run[]): XY[] {
  return runs.filter((r) => r.lostAt !== null || r.openness < 2.5).map((r) => {
    const o = (r.lostAt ?? r.steps - 1) * 22;
    return [r.frames[o + 20], r.frames[o + 21]];
  });
}
export type { Script };
export const DT = C.dt;
