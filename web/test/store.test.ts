import { expect, it } from "vitest";
import type { Loaded } from "@/engine/plays";
import type { Run } from "@/engine/types";
import { SETS } from "@/engine/plays";
import { cancel, clock, down, move, newPlay, onBall, savePlay, scene, scoreOf, setLevel, setStyle, undo, up, useLab } from "@/lib/store";
import { fromLink } from "@/engine/plays";

it("finds the attacker with the ball in any frame, not just the first one", () => {
  const p = new Float32Array(22).fill(0);
  [[31, 25], [24, 43], [24, 7], [7, 47], [7, 3]].forEach((q, k) => p.set(q, k * 2));
  for (let k = 0; k < 5; k++) { p.set([p[k * 2] + 1, p[k * 2 + 1] - 1], 20); expect(onBall(p)).toBe(k); }
});

it("shows one play up to the freeze and two after it", () => {
  const real = { count: 100, frames: new Float32Array(2300), play: { players: Array(10).fill(["A B", "1"]) } } as unknown as Loaded;
  const run = { steps: 5, frames: new Float32Array(110), meter: new Float32Array(5) } as unknown as Run;
  useLab.setState({ mode: "replay", real, rewrite: { from: 50, trails: {} }, pair: { real: run, mine: run, say: [] } });
  clock.t = 1; expect(scene().ghost).toBeNull();
  clock.t = 5; expect(scene().ghost).not.toBeNull();
});

it("keeps a tested play's score with that play, and drops it once the play changes", () => {
  const box: Record<string, string> = {};
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => box[k] ?? null, setItem: (k: string, v: string) => { box[k] = v; } } });
  useLab.setState({ mode: "studio", book: [], scores: {} });
  newPlay(Object.keys(SETS)[0]);
  useLab.setState({ sum: { points: 1.1 } as never });
  savePlay();
  const saved = useLab.getState().book[0];
  expect(scoreOf(saved)).toEqual({ points: 1.1, level: "normal" });
  expect(JSON.parse(box["overlap.scores"])).toEqual(useLab.getState().scores);
  expect(scoreOf({ ...saved, shotAt: saved.shotAt + 1 })).toBeUndefined();
});

it("saves the level with a score from the learned defence only", () => {
  const save = () => { useLab.setState({ sum: { points: 1.1 } as never }); savePlay(); return scoreOf(useLab.getState().book[0]); };
  setLevel("hard"); expect(useLab.getState().sum).toBeNull(); // the old result belonged to another level
  expect(save()).toEqual({ points: 1.1, level: "hard" });
  setStyle("man"); expect(save()).toEqual({ points: 1.1 });
  setStyle("real"); setLevel("normal");
});

it("opens a play saved before levels, and shows its score as Easy", () => {
  // a share link and a bare score exactly as the app wrote them before difficulty levels
  const link = "WyJPbGQgcGxheSIsW1szMSwyNV0sWzI0LDQzXSxbMjQsN10sWzcsNDddLFs3LDNdXSwwLFtbMCwwLFtbMzEsMjVdLFsyMiwzMF1dXV0sW1sxLDNdXSwyLjhd";
  const old = fromLink(link)!;
  expect(old).toMatchObject({ name: "Old play", shotAt: 2.8 });
  useLab.setState({ scores: { [link]: 0.9 } });
  expect(scoreOf(old)).toEqual({ points: 0.9, level: "easy" });
});

it("stops waiting when cancelled", () => { useLab.setState({ busy: "Asking the defence" }); cancel(); expect(useLab.getState().busy).toBe(""); });

it("draws one pass after another without touching the timeline", () => {
  useLab.setState({ mode: "studio", tool: "pass" }); newPlay("Five out");
  const at = SETS.basketball["Five out"], pass = (a: number, b: number) => { expect(down(...at[a])).toBe(true); move(...at[b]); up(); };
  pass(0, 1); pass(1, 0); pass(0, 2);
  const { passes, shotAt } = useLab.getState().drawn;
  expect(passes.map((p) => p.to)).toEqual([1, 0, 2]);
  expect(passes[1].t).toBeGreaterThan(passes[0].t); expect(passes[2].t).toBeGreaterThan(passes[1].t); expect(shotAt).toBeGreaterThan(passes[2].t);
  undo(); pass(0, 3);
  expect(useLab.getState().drawn.passes.map((p) => p.to)).toEqual([1, 0, 3]);
});
