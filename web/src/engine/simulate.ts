import C from "./constants.json";
import { gameOf, list, sizeOf, type Game } from "./game";
import { dist, footballHold, footballPass, footballShot, holdRisk, isThree, offside, passRisk, shotChance } from "./odds";
import { legal, matchUp, targets } from "./defence";
import type { Predictor, Run, Script, SimOptions, XY } from "./types";

const H = C.history, RULE_GAIN = 0.55; // share of the way to its target a written defender tries to cover each step

/** Same generator in server/engine.py, so both engines draw the same numbers. */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return { next, normal };
}

/** Roll one script forward `runs` times at once. Attackers follow it; defenders react. */
export async function simulate(script: Script, opt: SimOptions, predictor?: Predictor): Promise<Run[]> {
  const B = opt.runs ?? 1, noise = opt.noise ?? 0, team = opt.team ?? 30;
  if (opt.style === "real" && !predictor) throw new Error("The real defence needs the trained model loaded");
  const G = gameOf(script.paths.length), N = sizeOf(G), { A, D } = G, foot = G.id === "football", d0 = A * 2, ball = d0 + D * 2;
  const shot = script.actions.find((a) => a.type === "shot");
  if (!shot) throw new Error("A play needs a shot");
  const last = Math.max(1, Math.min(Math.round(shot.t / C.dt), script.paths[0].length - 1));
  const passes = script.actions.filter((a) => a.type === "pass" && a.t < shot.t).sort((a, b) => a.t - b.t) as { t: number; to: number }[];

  const S = last + 1;
  const pos = new Float32Array(B * S * N);
  const hist = new Float32Array(B * H * N);
  const start = new Float32Array(N);
  script.past.slice(-H).forEach((f, h) => {
    const row = [...f.off, ...f.def, f.ball].flat();
    for (let b = 0; b < B; b++) hist.set(row, (b * H + h) * N);
    start.set(row);
  });
  const match = matchUp(start, 0, G);
  const runs = Array.from({ length: B }, (_, b) => {
    pos.set(start, b * S * N);
    return { r: rng((opt.seed ?? 1) + b * 7919), holder: script.holder, flight: null as null | { from: XY; to: number; s0: number; s1: number },
      next: 0, keep: 1, lostAt: null as number | null, meter: new Float32Array(S), wobble: new Float64Array(d0), v: new Float64Array(D * 2) };
  });
  for (let d = 0; d < D * 2; d++) for (const run of runs)
    run.v[d] = (hist[(H - 1) * N + d0 + d] - hist[(H - 2) * N + d0 + d]) / C.dt;

  for (let s = 0; s < S; s++) {
    // --- what the ball does at this instant, and what it risks
    for (let b = 0; b < B; b++) {
      const run = runs[b], o = (b * S + s) * N;
      if (run.flight && s >= run.flight.s1) { run.holder = run.flight.to; run.flight = null; }
      const p = passes[run.next];
      if (!run.flight && p && Math.round(p.t / C.dt) <= s && s < last) {
        run.next++;
        if (p.to !== run.holder) {
          const fx = pos[o + run.holder * 2], fy = pos[o + run.holder * 2 + 1];
          const guess = script.paths[p.to][s], len = dist(fx, fy, guess[0], guess[1]);
          const n = Math.max(1, Math.round(Math.max(C.minPassTime, len / G.passSpeed) / C.dt));
          const end = Math.min(s + n, last);
          const to = script.paths[p.to][end];
          const def = pos.subarray(o + d0, o + ball);
          lose(run, s, foot ? 1 - (1 - footballPass(fx, fy, to[0], to[1], def)) * (1 - offside(pos[o + p.to * 2], fx, def)) : passRisk(fx, fy, to[0], to[1], def));
          run.flight = { from: [fx, fy], to: p.to, s0: s, s1: end };
        }
      } else if (!run.flight && s > 0) lose(run, s, foot ? footballHold(pos[o + run.holder * 2], pos[o + run.holder * 2 + 1], pos.subarray(o + d0, o + ball)) : holdRisk);
      const h = run.flight ? run.flight.to : run.holder;
      run.meter[s] = look(pos, o, h, s ? N : 0, G).chance;
    }
    if (s === last) break;

    // --- where the defenders go next
    const out = opt.style === "real" ? await predictor!.predict(hist, B, team) : null;
    for (let b = 0; b < B; b++) {
      const run = runs[b], o = (b * S + s) * N, n = o + N;
      const pull = out ? opt.strength ?? 0 : 0; // the learned defence's man on the ball, pulled towards man to man
      const aim = !out || pull ? targets(out ? "man" : (opt.style as "man"), pos, o, match, G) : null;
      const marker = pull ? onShooter(pos, o, run.flight ? run.flight.to : run.holder, match, G) : -1;
      for (let d = 0; d < D; d++) {
        const i = o + d0 + d * 2, m = (b * D + d) * 4;
        let wx: number, wy: number;
        if (out) {
          wx = out[m]; wy = out[m + 1];
          if (d === marker) { wx += pull * ((aim![d * 2] - pos[i]) * RULE_GAIN - wx); wy += pull * ((aim![d * 2 + 1] - pos[i + 1]) * RULE_GAIN - wy); }
          if (noise) { wx += Math.exp(out[m + 2]) * run.r.normal() * noise * G.defenceNoise; wy += Math.exp(out[m + 3]) * run.r.normal() * noise * G.defenceNoise; }
        } else {
          wx = (aim![d * 2] - pos[i]) * RULE_GAIN; wy = (aim![d * 2 + 1] - pos[i + 1]) * RULE_GAIN;
          if (noise) { wx += run.r.normal() * (foot ? 0.12 : 0.35) * noise; wy += run.r.normal() * (foot ? 0.12 : 0.35) * noise; }
        }
        const [dx, dy] = legal(wx, wy, run.v[d * 2], run.v[d * 2 + 1], G);
        pos[n + d0 + d * 2] = clamp(pos[i] + dx, 0, foot ? G.far : 50); pos[n + d0 + 1 + d * 2] = clamp(pos[i + 1] + dy, 0, G.width);
        run.v[d * 2] = dx / C.dt; run.v[d * 2 + 1] = dy / C.dt;
      }
      for (let a = 0; a < A; a++) {
        const q = script.paths[a][Math.min(s + 1, script.paths[a].length - 1)];
        for (let k = 0; k < 2; k++) {
          const w = a * 2 + k;
          if (noise) run.wobble[w] = run.wobble[w] * C.offenceNoiseKeep + run.r.normal() * noise * G.offenceNoise * Math.sqrt(1 - C.offenceNoiseKeep ** 2);
          pos[n + w] = clamp(q[k] + run.wobble[w], 0, k ? G.width : G.far);
        }
      }
      const f = run.flight;
      if (f) {
        const u = Math.min(1, (s + 1 - f.s0) / (f.s1 - f.s0));
        pos[n + ball] = f.from[0] + (pos[n + f.to * 2] - f.from[0]) * u; pos[n + ball + 1] = f.from[1] + (pos[n + f.to * 2 + 1] - f.from[1]) * u;
      } else { pos[n + ball] = pos[n + run.holder * 2]; pos[n + ball + 1] = pos[n + run.holder * 2 + 1]; }
      hist.copyWithin(b * H * N, (b * H + 1) * N, (b * H + H) * N);
      hist.set(pos.subarray(n, n + N), (b * H + H - 1) * N);
    }
  }

  return runs.map((run, b) => {
    const frames = pos.slice(b * S * N, (b + 1) * S * N), o = last * N;
    const l = look(frames, o, run.holder, N, G);
    const x = frames[o + run.holder * 2], y = frames[o + run.holder * 2 + 1], value = foot ? 1 : isThree(x, y) ? 3 : 2;
    const made = run.r.next() < l.chance;
    const outcome = run.lostAt !== null ? "turnover" : made ? "made" : "missed";
    return { frames, steps: S, outcome, points: outcome === "made" ? value : 0, keep: run.keep, shot: l.chance, value,
      expected: run.keep * l.chance * value, shotAt: [x, y], openness: l.open, meter: run.meter, lostAt: run.lostAt } as Run;
  });
}

/** The one defender the pull acts on: the holder's marker in basketball, the outfielder nearest the ball in football. */
function onShooter(p: Float32Array, o: number, holder: number, match: number[], G: Game) {
  if (G.id !== "football") return match.indexOf(holder);
  const d0 = o + G.A * 2, ball = d0 + G.D * 2, gap = (d: number) => dist(p[d0 + d * 2], p[d0 + 1 + d * 2], p[ball], p[ball + 1]);
  return list(G.A).reduce((a, b) => (gap(b) < gap(a) ? b : a)); // never the keeper
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function lose(run: { keep: number; lostAt: number | null; r: { next(): number } }, s: number, risk: number) {
  run.keep *= 1 - risk;
  if (run.r.next() < risk && run.lostAt === null) run.lostAt = s;
}

/** Shot chance and space for attacker a in the frame at offset o. `back` is the distance to the previous frame. */
export function look(p: Float32Array, o: number, a: number, back: number, G: Game) {
  const x = p[o + a * 2], y = p[o + a * 2 + 1], d0 = o + G.A * 2;
  if (G.id === "football") return footballShot(x, y, p.subarray(d0, d0 + G.D * 2));
  const gaps = list(G.D).map((d) => dist(p[d0 + d * 2], p[d0 + 1 + d * 2], x, y)).sort((m, n) => m - n);
  const speed = back ? dist(x, y, p[o - back + a * 2], p[o - back + a * 2 + 1]) / C.dt : 0;
  return { chance: shotChance(x, y, gaps[0], gaps[1], speed), open: gaps[0] };
}
