import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as ort from "onnxruntime-web/wasm";
import { recommend, summarise } from "@/engine/coach";
import { block } from "@/engine/defence";
import { FOOTBALL } from "@/engine/game";
import { beyond, footballPass, footballShot } from "@/engine/odds";
import { at, blank, borrow, compile, dropIn, fromLink, READY, scriptOf, SETS, toLink, unpack, type Card, type Play } from "@/engine/plays";
import { look, simulate } from "@/engine/simulate";
import type { DefenceStyle, Predictor, Run, XY } from "@/engine/types";

const dir = new URL("../public/football/", import.meta.url), read = <T,>(f: string) => JSON.parse(readFileSync(new URL(f, dir), "utf8")) as T;
const cards = read<Card[]>("index.json"), plays = cards.map((c) => unpack(read<Play>(`${c.id}.json`))), ready = READY.filter((d) => d.start.length === 10);
const def = (...p: XY[]) => p.flat(), mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
let session: Promise<ort.InferenceSession> | undefined;
const real: Predictor = { async predict(h, B) {
  ort.env.wasm.numThreads = 1;
  session ??= ort.InferenceSession.create(new Uint8Array(readFileSync(new URL("../public/model/football.onnx", import.meta.url))));
  const out = await (await session).run({ history: new ort.Tensor("float32", h.slice(), [B, 6, 22, 2]), team: new ort.Tensor("int64", new BigInt64Array(B).fill(30n), [B]) });
  return out.step.data as Float32Array;
} };

describe("football odds", () => {
  it("likes a close, central, unblocked shot", () => {
    const gk: XY = [2, 34], far: XY = [40, 5];
    expect(footballShot(9, 34, def(far, gk)).chance).toBeGreaterThan(footballShot(25, 34, def(far, gk)).chance);
    expect(footballShot(9, 34, def(far, gk)).chance).toBeGreaterThan(footballShot(9, 55, def(far, gk)).chance);
    expect(footballShot(15, 34, def(far, gk)).chance).toBeGreaterThan(footballShot(15, 34, def([12, 34], gk)).chance);
  });
  it("fears a defender in the lane", () => expect(footballPass(30, 34, 10, 34, def([20, 34.5], [2, 34]))).toBeGreaterThan(footballPass(30, 34, 10, 34, def([20, 50], [2, 34]))));
  it("knows offside", () => {
    const line = def([20, 10], [21, 30], [2, 34]);
    expect(beyond(15, 40, line)).toBeGreaterThan(0); expect(beyond(22, 40, line)).toBeLessThan(0);
    expect(beyond(15, 12, line)).toBeLessThan(0); // behind the ball is always onside
    expect(beyond(60, 70, def([80, 1], [2, 34]))).toBeLessThan(0); // so is your own half
  });
});

describe("football plays", () => {
  it("has a file for every card", () => expect(readdirSync(dir).length).toBe(cards.length + 2));
  it("puts the goal at the top and the keeper in it", () => {
    for (const l of plays) { const k = at(l, l.play.release, 20); expect(Math.hypot(k[0], k[1] - 34)).toBeLessThan(25); expect(at(l, l.play.release, l.play.shooter)[0]).toBeLessThan(45); }
  });
  it("starts every shape onside", () => {
    for (const s of Object.values(SETS.football)) for (const [x] of s) expect(beyond(x, s[0][0], block(...s[0]).flat())).toBeLessThan(0);
  });
  it("survives a save and a reload, and stays football", () => {
    for (const d of [...ready, ...plays.map(borrow), blank("4-3-3")]) expect(fromLink(toLink(d))?.start).toHaveLength(10);
  });
  it("refuses a link that mixes the sports", () => {
    const d = blank("4-3-3"); expect(fromLink(toLink({ ...d, start: d.start.slice(0, 7) }))).toBeNull(); expect(fromLink(toLink({ ...blank(), holder: 7 }))).toBeNull();
  });
  it.each(["man", "zone", "press"] as DefenceStyle[])("%s: bodies stay on the pitch and move like people", async (style) => {
    for (const r of await simulate(compile(ready[0]), { style, runs: 10, noise: 1 })) {
      expect(r.frames).toHaveLength(r.steps * 44); expect(r.value).toBe(1); expect(r.expected).toBeCloseTo(r.keep * r.shot, 6);
      for (let i = 0; i < r.frames.length; i += 2) { expect(r.frames[i]).toBeGreaterThanOrEqual(0); expect(r.frames[i]).toBeLessThanOrEqual(105); expect(r.frames[i + 1]).toBeLessThanOrEqual(68); }
      for (let s = 1; s < r.steps; s++) for (let d = 20; d < 42; d += 2)
        expect(Math.hypot(r.frames[s * 44 + d] - r.frames[s * 44 - 44 + d], r.frames[s * 44 + d + 1] - r.frames[s * 44 - 43 + d])).toBeLessThanOrEqual(FOOTBALL.maxSpeed * 0.2 + 1e-3);
    }
  });
});

describe("the learned football defence, on matches it never saw", () => {
  it("gives up chances at about the real rate, and the nearest man reacts most", async () => {
    const seen: number[] = [], sim: number[] = [], kept: number[] = [], near: number[] = [], far: number[] = [];
    for (const l of plays) {
      const r = l.play.release, from = Math.max(5, r - 40), s = scriptOf(l, { from, trails: {} }), [a] = await simulate(s, { style: "real" }, real), k0 = l.play.shooter;
      seen.push(look(l.frames, r * l.row, k0, 0, FOOTBALL).chance); sim.push(a.shot); kept.push(a.keep);
      // move a man without the ball eight metres sideways
      const k = [...Array(10).keys()].filter((i) => i !== k0 && i !== s.holder).sort((x, y) => s.paths[x][0][0] - s.paths[y][0][0])[0], way = s.paths[k][0][1] < 34 ? 8 : -8;
      const moved = { ...s, paths: s.paths.map((p, i) => (i === k ? p.map(([x, y], t): XY => [x, y + way * Math.min(1, t / 8)]) : p)) };
      const [b] = await simulate(moved, { style: "real" }, real), e = (a.steps - 1) * 44 + 20;
      const shift = (d: number) => Math.hypot(a.frames[e + d * 2] - b.frames[e + d * 2], a.frames[e + d * 2 + 1] - b.frames[e + d * 2 + 1]);
      const order = [...Array(10).keys()].sort((x, y) => { const g = (d: number) => Math.hypot(a.frames[20 + d * 2] - a.frames[k * 2], a.frames[21 + d * 2] - a.frames[k * 2 + 1]); return g(x) - g(y); });
      near.push(shift(order[0])); far.push(shift(order[9]));
    }
    // real passes were legal, so this counts how often tracking error alone would look offside by a metre or more
    const flagged = plays.flatMap((l) => l.play.passes.map(([go, , a, b]) => { const f = l.frames.subarray(go * l.row, (go + 1) * l.row); return beyond(f[b * 2], f[a * 2], f.subarray(20, 42)) > 1; }));
    const show = (n: number) => +n.toFixed(3), runs: Record<string, number> = {};
    for (const d of ready) runs[d.name] = show(summarise(await simulate(compile(d), { style: "real", runs: 60, noise: 1 }, real)).points);
    const t = performance.now(), clash: Run[] = await simulate(dropIn(ready[0], plays[0], 20).script, { style: "real", runs: 100, noise: 1 }, real), ms = performance.now() - t;
    writeFileSync(new URL("../../train/results_football_simulator.json", import.meta.url), JSON.stringify({ plays: plays.length, chanceRealDefence: show(mean(seen)), chanceSimulated: show(mean(sim)), kept: show(mean(kept)), nearestMoves: show(mean(near)), farthestMoves: show(mean(far)), runs, realPasses: flagged.length, lookOffside: flagged.filter(Boolean).length, clashMs: Math.round(ms), clashSteps: clash[0].steps }, null, 1));
    expect(Math.abs(mean(sim) - mean(seen))).toBeLessThan(0.025);
    expect(mean(near)).toBeGreaterThan(mean(far) * 1.5);
  }, 60000);
  it("the coach only suggests changes that help", async () => {
    for (const t of await recommend(ready[1], { style: "man" })) expect(t.gain).toBeGreaterThan(0.008);
  }, 60000);
});
