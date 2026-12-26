import { describe, expect, it } from "vitest";
import C from "@/engine/constants.json";
import { laneGap, isThree, passRisk, shotChance, winChance } from "@/engine/odds";
import { simulate } from "@/engine/simulate";
import { recommend, summarise } from "@/engine/coach";
import { blank, borrow, compile, dropIn, fromLink, scriptOf, spot, toLink, unpack, type Drawn, type Play } from "@/engine/plays";
import type { DefenceStyle } from "@/engine/types";

const play: Drawn = { ...blank(), name: "Swing", moves: [{ who: 0, t: 0, path: [[31, 25], [22, 30], [12, 27]] }], passes: [{ t: 1.6, to: 3 }], shotAt: 2.8 };

/** Ten bodies jogging in straight lines, stored the way the library stores them. */
function fake(): Play {
  const d: number[] = []; let prev = Array(23).fill(0);
  for (let f = 0; f < 60; f++) {
    const row = [...play.start.flatMap(([x, y]) => [x - f * 0.05, y]), ...play.start.flatMap(([x, y]) => [x - 5 - f * 0.05, y]), 31 - f * 0.05, 25, 4].map((v) => Math.round(v * 10));
    d.push(...row.map((v, i) => v - prev[i])); prev = row;
  }
  return { id: "x", off: "TOR", def: "CHA", home: "TOR", date: "", quarter: 1, clock: 300, score: "0 - 0", result: "made", three: false, shooter: 1, tags: [], seconds: 4, title: "t",
    players: Array(10).fill(["A Player", "1", "G"]), release: 40, end: 48, holder: 0, passes: [[20, 24, 0, 1]], d };
}

describe("odds", () => {
  it("knows the arc", () => {
    expect(isThree(5, 2.9)).toBe(true); expect(isThree(5, 4)).toBe(false);
    expect(isThree(29.1, 25)).toBe(true); expect(isThree(28.9, 25)).toBe(false);
  });
  it("likes space and closeness", () => {
    expect(shotChance(7, 25, 6, 8, 5)).toBeGreaterThan(shotChance(24, 25, 6, 8, 5));
    for (const d of [3, 12, 18, 24]) expect(shotChance(5.25 + d, 25, 8, 10, 3)).toBeGreaterThan(shotChance(5.25 + d, 25, 1.5, 10, 3));
  });
  it("fears a defender in the lane", () => {
    expect(laneGap(30, 25, 10, 25, [20, 27])).toBeCloseTo(2);
    expect(passRisk(30, 25, 10, 25, [20, 26])).toBeGreaterThan(passRisk(30, 25, 10, 25, [20, 45]));
  });
  it("gives the leader the edge, more so late", () => {
    expect(winChance(5, 60, false)).toBeGreaterThan(winChance(5, 1800, false)); expect(winChance(-5, 60, true)).toBeLessThan(0.5);
  });
});

describe("simulate", () => {
  it.each(["man", "zone", "press"] as DefenceStyle[])("%s: bodies stay on court and move like people", async (style) => {
    for (const r of await simulate(compile(play), { style, runs: 20, noise: 1 })) {
      expect(r.steps).toBe(15); expect(r.frames).toHaveLength(15 * 22);
      expect(r.frames.every((v) => v >= 0 && v <= 50)).toBe(true);
      for (let s = 1; s < r.steps; s++) for (let d = 10; d < 20; d += 2)
        expect(Math.hypot(r.frames[s * 22 + d] - r.frames[s * 22 - 22 + d], r.frames[s * 22 + d + 1] - r.frames[s * 22 - 21 + d])).toBeLessThanOrEqual(C.maxSpeed * C.dt + 1e-3);
      expect(r.expected).toBeCloseTo(r.keep * r.shot * r.value, 6);
    }
  });
  it("is repeatable, and noise is what makes runs differ", async () => {
    const go = (noise: number, seed: number) => simulate(compile(play), { style: "man", runs: 2, noise, seed });
    expect((await go(1, 5))[1].frames).toEqual((await go(1, 5))[1].frames);
    expect((await go(1, 5))[0].frames).not.toEqual((await go(1, 6))[0].frames);
    const [a, b] = await go(0, 5); expect(a.frames).toEqual(b.frames);
  });
  it("the ball ends with the player who shoots", async () => {
    const [r] = await simulate(compile(play), { style: "man" }), o = (r.steps - 1) * 22;
    expect([r.frames[o + 20], r.frames[o + 21]]).toEqual([r.frames[o + 6], r.frames[o + 7]]);
  });
  it("defenders answer a changed route", async () => {
    const moved = { ...play, moves: [{ who: 0, t: 0, path: [[31, 25], [28, 45]] as [number, number][] }] };
    const [a] = await simulate(compile(play), { style: "man" }), [b] = await simulate(compile(moved), { style: "man" }), o = (a.steps - 1) * 22 + 10;
    expect(Math.hypot(a.frames[o] - b.frames[o], a.frames[o + 1] - b.frames[o + 1])).toBeGreaterThan(5);
  });
  it("says so when the model is missing", () => expect(simulate(compile(play), { style: "real" })).rejects.toThrow(/model/));
  it("sampled results agree with the expected value", async () => {
    const runs = await simulate(compile(play), { style: "man", runs: 3000, noise: 1 }), s = summarise(runs);
    expect(runs.reduce((t, r) => t + r.points, 0) / runs.length).toBeCloseTo(s.points, 0);
    expect(s.spread.reduce((t, x) => t + x.share, 0)).toBeCloseTo(1);
  });
});

describe("plays", () => {
  const l = unpack(fake());
  it("unpacks what was packed", () => { expect(l.count).toBe(60); expect(l.frames[59 * 23]).toBeCloseTo(28.1, 1); });
  it("an untouched play keeps its real routes and shot", () => {
    const s = scriptOf(l, { from: 10, trails: {} });
    expect(s.actions).toEqual([{ t: 1, type: "pass", to: 1 }, { t: 3, type: "shot" }]);
    expect(s.paths[1][5][0]).toBeCloseTo(23, 1);
  });
  it("a new line replaces the route", () => expect(scriptOf(l, { from: 10, trails: { 2: [[24, 7], [10, 7]] } }).paths[2].at(-1)).toEqual([10, 7]));
  it("the handler can pass or shoot instead", () => {
    expect(scriptOf(l, { from: 10, trails: {}, ball: { type: "shoot" } }).actions).toHaveLength(1);
    expect(scriptOf(l, { from: 10, trails: {}, ball: { type: "pass", to: [4] } }).actions[0]).toMatchObject({ type: "pass", to: 4 });
  });
  it("passes in a chain happen in order, and the last to catch it shoots", async () => {
    const s = scriptOf(l, { from: 10, trails: { 3: [[24, 7], [10, 7]] }, ball: { type: "pass", to: [1, 3, 0] } }), t = s.actions.map((a) => a.t);
    expect(s.actions.map((a) => (a.type === "pass" ? a.to : a.type))).toEqual([1, 3, 0, "shot"]);
    t.slice(1).forEach((x, i) => expect(x - t[i]).toBeGreaterThan(0.2));
    const [r] = await simulate(s, { style: "man" }), o = (r.steps - 1) * 22, near = [0, 1, 2, 3, 4].map((k) => Math.hypot(r.frames[o + k * 2] - r.frames[o + 20], r.frames[o + k * 2 + 1] - r.frames[o + 21]));
    expect(near.indexOf(Math.min(...near))).toBe(0);
  });
  it("drops into a real moment with five different players", () => {
    const { script, cast, setup } = dropIn(play, l, 10);
    expect([...cast].sort()).toEqual([0, 1, 2, 3, 4]); expect(cast[0]).toBe(0);
    expect(script.paths[cast[3]].at(-1)![0]).toBeCloseTo(spot(play, 3, 2.8)[0], 3); expect(setup).toBeGreaterThanOrEqual(0);
  });
  it("a borrowed play can be compiled and shared", () => {
    const b = borrow(l), back = fromLink(toLink(b))!;
    expect(compile(back).actions.at(-1)!.type).toBe("shot"); expect(back.name).toBe("t");
  });
  it.each(["", "%%%", btoa("null"), btoa("[1,2,3]"), btoa(JSON.stringify(["x", [[1, 1]], 0, [], [], 2])), btoa(JSON.stringify(["x", play.start, 9, [], [], 2])), "a".repeat(30000)])("a bad link is refused: %.12s", (c) => expect(fromLink(c)).toBeNull());
  it("tweaks come back sorted and worth making", async () => {
    const t = await recommend(play, { style: "man" });
    expect(t.length).toBeLessThanOrEqual(3);
    t.forEach((x, i) => { expect(x.gain).toBeGreaterThan(0); if (i) expect(x.gain).toBeLessThanOrEqual(t[i - 1].gain); });
  });
});

it("shows bars that agree with the points above them", async () => {
  for (const shotAt of [1, 2.8]) {
    const s = summarise(await simulate(compile({ ...play, shotAt }), { style: "man", runs: 40, noise: 1 })), [three, two, miss, lost] = s.spread.map((x) => x.share);
    expect(3 * three + 2 * two).toBeCloseTo(s.points, 6);
    expect(three + two).toBeCloseTo(s.scored, 6);
    expect(three + two + miss + lost).toBeCloseTo(1, 6);
  }
});
