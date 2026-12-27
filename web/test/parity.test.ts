import { writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { simulate } from "@/engine/simulate";
import { blank, compile } from "@/engine/plays";
import type { DefenceStyle, Predictor } from "@/engine/types";

/** A stand-in model both languages can compute exactly: drift toward the ball. */
export const fake: Predictor = { async predict(h, B) {
  const out = new Float32Array(B * 20);
  for (let b = 0; b < B; b++) for (let d = 0; d < 5; d++) for (let k = 0; k < 2; k++) {
    const o = (b * 6 + 5) * 22; out[(b * 5 + d) * 4 + k] = (h[o + 20 + k] - h[o + 10 + d * 2 + k]) * 0.05; out[(b * 5 + d) * 4 + 2 + k] = -2;
  }
  return out;
} };

it("writes the cases the Python engine must reproduce", async () => {
  const script = compile({ ...blank("Horns"), moves: [{ who: 0, t: 0, path: [[31, 25], [22, 30], [12, 27]] }, { who: 4, t: 0.6, path: [[7, 2.5], [20, 8]] }], passes: [{ t: 0.8, to: 1 }, { t: 1.8, to: 4 }], shotAt: 3 });
  const cases = [];
  for (const style of ["real", "man", "zone", "press"] as DefenceStyle[]) for (const noise of [0, 1])
    for (const strength of style === "real" ? [0, 0.4] : [0])
      cases.push({ style, noise, strength, runs: (await simulate(script, { style, noise, strength, runs: 3, seed: 42 }, fake)).map((r) => ({ ...r, frames: [...r.frames], meter: [...r.meter] })) });
  writeFileSync(new URL("../../server/tests/parity.json", import.meta.url), JSON.stringify({ script, cases }));
  expect(cases).toHaveLength(10);
});
