"use client";
import { useEffect, useRef } from "react";
import type { Sport } from "./store";
import { clock, duration, play } from "./store";

/** Markings in court feet or pitch metres, goal at the top: [kind, ...]. */
export type Mark = ["line", number, number, number, number] | ["arc", number, number, number, number, number];
const A = Math.asin(22 / 23.75);
const D = Math.acos(5.5 / 9.15);
export const MARKS: Record<Sport, Mark[]> = { basketball: [
  ["line", 0, 0, 47, 0], ["line", 0, 50, 47, 50], ["line", 0, 0, 0, 50], ["line", 47, 0, 47, 50],
  ["line", 0, 17, 19, 17], ["line", 0, 33, 19, 33], ["line", 19, 17, 19, 33],
  ["arc", 19, 25, 6, -Math.PI / 2, Math.PI / 2], ["arc", 5.25, 25, 4, -Math.PI / 2, Math.PI / 2],
  ["line", 0, 3, 14, 3], ["line", 0, 47, 14, 47], ["arc", 5.25, 25, 23.75, -A, A],
  ["line", 4, 22, 4, 28], ["arc", 5.25, 25, 0.75, 0, Math.PI * 2], ["arc", 47, 25, 6, Math.PI / 2, Math.PI * 1.5]], football: [
  ["line", 0, 0, 64, 0], ["line", 0, 68, 64, 68], ["line", 0, 0, 0, 68], ["line", 52.5, 0, 52.5, 68], ["arc", 52.5, 34, 9.15, 0, Math.PI * 2],
  ["line", 0, 13.84, 16.5, 13.84], ["line", 0, 54.16, 16.5, 54.16], ["line", 16.5, 13.84, 16.5, 54.16],
  ["line", 0, 24.84, 5.5, 24.84], ["line", 0, 43.16, 5.5, 43.16], ["line", 5.5, 24.84, 5.5, 43.16],
  ["arc", 11, 34, 9.15, -D, D], ["arc", 11, 34, 0.3, 0, Math.PI * 2],
  ["line", 0, 30.34, -2, 30.34], ["line", 0, 37.66, -2, 37.66], ["line", -2, 30.34, -2, 37.66]] };

/** Runs `draw` every frame. Exactly one court is mounted at a time, so it also drives the clock. */
export function useFrames(draw: (dt: number) => void) {
  const fn = useRef(draw);
  fn.current = draw;
  useEffect(() => {
    let id = 0, was = performance.now(), rest = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - was) / 1000);
      was = now;
      advance(dt, () => { rest += dt; if (rest > 1.4) { rest = 0; return true; } return false; });
      fn.current(dt);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, []);
}
function advance(dt: number, loopAgain: () => boolean) {
  if (!clock.playing) return;
  const end = duration();
  clock.t = Math.min(end, clock.t + dt);
  if (clock.t >= end) { if (looping()) { if (loopAgain()) clock.t = 0; } else play(false); }
}
let looping = () => false;
export const loopWhen = (f: () => boolean) => { looping = f; };
