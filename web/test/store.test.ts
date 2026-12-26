import { expect, it } from "vitest";
import { onBall } from "@/lib/store";

it("finds the attacker with the ball in any frame, not just the first one", () => {
  const p = new Float32Array(22).fill(0);
  [[31, 25], [24, 43], [24, 7], [7, 47], [7, 3]].forEach((q, k) => p.set(q, k * 2));
  for (let k = 0; k < 5; k++) { p.set([p[k * 2] + 1, p[k * 2 + 1] - 1], 20); expect(onBall(p)).toBe(k); }
});
