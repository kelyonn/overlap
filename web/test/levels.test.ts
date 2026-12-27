/** The difficulty levels of the learned defence. The two measuring runs at the end are skipped by `npm test`; see docs/testing.md.
 *  LEVELS=0,0.2,0.4 SPLIT=val|test SPORT=football|clash npx vitest run levels --disableConsoleIntercept */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as ort from "onnxruntime-web/wasm";
import { summarise } from "@/engine/coach";
import { BASKETBALL, FOOTBALL, gameOf, sizeOf, type Game } from "@/engine/game";
import { borrow, compile, dropIn, READY, scriptOf, unpack, type Card, type Play } from "@/engine/plays";
import { look, simulate } from "@/engine/simulate";
import type { Predictor, Script, XY } from "@/engine/types";
import type { Drawn } from "@/engine/plays";

const strengths = (process.env.LEVELS ?? "").split(",").filter(Boolean).map(Number), football = Object.values(FOOTBALL.strength), split = process.env.SPLIT ?? "val";
const file = (f: string) => JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8"));
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length, num = (_: string, v: unknown) => (typeof v === "number" ? +v.toFixed(4) : v);
function model(name: string, G: Game): Predictor {
  let session: Promise<ort.InferenceSession> | undefined;
  return { async predict(h, B) {
    ort.env.wasm.numThreads = 1;
    session ??= ort.InferenceSession.create(new Uint8Array(readFileSync(new URL(`../public/model/${name}.onnx`, import.meta.url))));
    const out = await (await session).run({ history: new ort.Tensor("float32", h.slice(), [B, 6, sizeOf(G) / 2, 2]), team: new ort.Tensor("int64", new BigInt64Array(B).fill(30n), [B]) });
    return out.step.data as Float32Array;
  } };
}

// reference numbers recorded from the engine as it was before levels existed: [real attacks, ready-made drawn plays]
const SPORTS = [
  { G: BASKETBALL, dir: "../public/plays/", name: "movement", was: [0.93245, 1.14306] },
  { G: FOOTBALL, dir: "../public/football/", name: "football", was: [0.05847, 0.06279] }];

describe.each(SPORTS)("difficulty levels, $name", ({ G, dir, name, was }) => {
  const predict = model(name, G), plays = (file(`${dir}index.json`) as Card[]).map((c) => unpack(file(`${dir}${c.id}.json`) as Play));
  const ready = READY.filter((d) => gameOf(d.start.length) === G);
  /** Expected value a try over every library attack, the ready-made drawn plays, and every attack redrawn as a play. */
  async function allowed(strength?: number) {
    const score = async (d: Drawn, runs: number) => summarise(await simulate(compile(d), { style: "real", strength, runs, noise: 1 }, predict)).points;
    const real: number[] = [], drawn: number[] = [], many: number[] = [];
    for (const l of plays) real.push((await simulate(scriptOf(l, { from: Math.max(5, l.play.release - 40), trails: {} }), { style: "real", strength }, predict))[0].expected);
    for (const d of ready) drawn.push(await score(d, 60));
    for (const l of plays) many.push(await score(borrow(l), 20));
    return { real: mean(real), ready: mean(drawn), many: mean(many) };
  }

  // averaged over many plays: a single drawn play can get easier as a level goes up
  it("Easy is the defence as it was, and each level up gives away less", async () => {
    const easy = await allowed(G.strength.easy), normal = await allowed(G.strength.normal), hard = await allowed(G.strength.hard);
    expect(easy).toEqual(await allowed());
    expect(easy.real).toBeCloseTo(was[0], 3); expect(easy.ready).toBeCloseTo(was[1], 3);
    for (const k of ["real", "many"] as const) { expect(normal[k]).toBeLessThanOrEqual(easy[k]); expect(hard[k]).toBeLessThan(normal[k]); }
  }, 600_000);

  it("Hard still moves defenders like people, and keeps them on the ground", async () => {
    const N = sizeOf(G);
    for (const d of ready) for (const r of await simulate(compile(d), { style: "real", strength: G.strength.hard, runs: 20, noise: 1 }, predict)) {
      for (let s = 1; s < r.steps; s++) for (let i = G.A * 2; i < (G.A + G.D) * 2; i += 2) {
        const x = r.frames[s * N + i], y = r.frames[s * N + i + 1];
        expect(Math.hypot(x - r.frames[(s - 1) * N + i], y - r.frames[(s - 1) * N + i + 1])).toBeLessThanOrEqual(G.maxSpeed * 0.2 + 1e-3);
        expect(x >= 0 && x <= (G === FOOTBALL ? G.far : 50) && y >= 0 && y <= G.width).toBe(true);
      }
    }
  }, 600_000);
});

it.skipIf(!strengths.length || process.env.SPORT !== "football")("football", async () => {
  const dir = `../../data/work/football_${split}/`, predict = model("football", FOOTBALL);
  const plays = (file(`${dir}index.json`) as Card[]).map((c) => unpack(file(`${dir}${c.id}.json`) as Play));
  const windows = file(`${dir}windows.json`) as { f: number[][]; seen: number[][] }[];
  for (const strength of strengths) {
    const seen: number[] = [], sim: number[] = [], gapSeen: number[] = [], gapSim: number[] = [], near: number[] = [], far: number[] = [];
    for (const l of plays) {
      const r = l.play.release, from = Math.max(5, r - 40), s = scriptOf(l, { from, trails: {} }), opt = { style: "real" as const, strength }, k0 = l.play.shooter;
      const [a] = await simulate(s, opt, predict), was = look(l.frames, r * l.row, k0, 0, FOOTBALL);
      seen.push(was.chance); sim.push(a.shot); gapSeen.push(was.open); gapSim.push(a.openness);
      const k = [...Array(10).keys()].filter((i) => i !== k0 && i !== s.holder).sort((x, y) => s.paths[x][0][0] - s.paths[y][0][0])[0], way = s.paths[k][0][1] < 34 ? 8 : -8;
      const [b] = await simulate({ ...s, paths: s.paths.map((p, i) => (i === k ? p.map(([x, y], t): XY => [x, y + way * Math.min(1, t / 8)]) : p)) }, opt, predict), e = (a.steps - 1) * 44 + 20;
      const shift = (d: number) => Math.hypot(a.frames[e + d * 2] - b.frames[e + d * 2], a.frames[e + d * 2 + 1] - b.frames[e + d * 2 + 1]);
      const gap = (d: number) => Math.hypot(a.frames[20 + d * 2] - a.frames[k * 2], a.frames[21 + d * 2] - a.frames[k * 2 + 1]);
      const order = [...Array(10).keys()].sort((x, y) => gap(x) - gap(y));
      near.push(shift(order[0])); far.push(shift(order[9]));
    }
    // three seconds of movement, attackers as they really ran
    const err: number[] = [], wSeen: number[] = [], wSim: number[] = [];
    for (const w of windows) {
      const pair = (row: number[], i: number): XY => [row[i * 2], row[i * 2 + 1]];
      const holds = w.f.map((row) => { const d = [...Array(10).keys()].map((k) => Math.hypot(row[k * 2] - row[42], row[k * 2 + 1] - row[43])); const k = d.indexOf(Math.min(...d)); return d[k] < 2 ? k : -1; });
      const near0 = [...Array(10).keys()].sort((x, y) => Math.hypot(w.f[5][x * 2] - w.f[5][42], w.f[5][x * 2 + 1] - w.f[5][43]) - Math.hypot(w.f[5][y * 2] - w.f[5][42], w.f[5][y * 2 + 1] - w.f[5][43]))[0];
      const actions: Script["actions"] = [];
      let holder = near0, had = 0;
      for (let s = 1; s <= 15; s++) { const h = holds[5 + s]; if (h < 0) continue; if (h !== holder) { actions.push({ t: had * 0.2, type: "pass", to: h }); holder = h; } had = s; }
      const script: Script = { paths: [...Array(10).keys()].map((k) => w.f.slice(5).map((row) => pair(row, k))), holder: near0, actions: [...actions, { t: 3, type: "shot" }],
        past: w.f.slice(0, 6).map((row) => ({ off: [...Array(10).keys()].map((k) => pair(row, k)), def: [...Array(11).keys()].map((k) => pair(row, 10 + k)), ball: pair(row, 21) })) };
      const [a] = await simulate(script, { style: "real", strength }, predict);
      const off = [...Array(11).keys()].filter((d) => w.seen[20][d]).map((d) => Math.hypot(a.frames[15 * 44 + 20 + d * 2] - w.f[20][20 + d * 2], a.frames[15 * 44 + 21 + d * 2] - w.f[20][21 + d * 2]));
      err.push(...off);
      wSeen.push(look(Float32Array.from(w.f[20]), 0, holder, 0, FOOTBALL).chance); wSim.push(a.shot);
    }
    console.log(JSON.stringify({ split, strength, attacks: plays.length, chanceReal: mean(seen), chanceSim: mean(sim), se: Math.sqrt(mean(sim.map((x, i) => (x - seen[i] - (mean(sim) - mean(seen))) ** 2)) / sim.length),
      spaceReal: mean(gapSeen), spaceSim: mean(gapSim), near: mean(near), far: mean(far), windows: windows.length, wChanceReal: mean(wSeen), wChanceSim: mean(wSim), err3s: mean(err) }, num));
  }
}, 3_600_000);

it.skipIf(!strengths.length || process.env.SPORT !== "clash")("the ready-made Clash plays across every library moment", async () => {
  for (const [G, dir, name] of [[BASKETBALL, "../public/plays/", "movement"], [FOOTBALL, "../public/football/", "football"]] as const) {
    const predict = model(name, G), moments = (file(`${dir}index.json`) as Card[]).map((c) => unpack(file(`${dir}${c.id}.json`) as Play));
    for (const strength of G === FOOTBALL ? football : strengths) {
      const opt = { style: "real" as const, strength, runs: 100, noise: 1 }, real: ReturnType<typeof summarise>[] = [], mine = READY.filter((d) => gameOf(d.start.length) === G).map((d) => ({ d, s: [] as ReturnType<typeof summarise>[] }));
      for (const l of moments) {
        const from = Math.max(5, l.play.release - 60);
        real.push(summarise(await simulate(scriptOf(l, { from, trails: {} }), { ...opt, seed: 4242 }, predict)));
        for (const m of mine) m.s.push(summarise(await simulate(dropIn(m.d, l, from).script, opt, predict)));
      }
      console.log(JSON.stringify({ sport: G.id, strength, real: { points: mean(real.map((x) => x.points)), space: mean(real.map((x) => x.open)) },
        ready: mine.map((m) => ({ name: m.d.name, points: mean(m.s.map((x) => x.points)), space: mean(m.s.map((x) => x.open)), lost: mean(m.s.map((x) => x.lost)), beatsReal: mean(m.s.map((x, i) => +(x.points > real[i].points))) })) }, num));
    }
  }
}, 7_200_000);
