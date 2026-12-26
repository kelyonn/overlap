"use client";
import { useEffect, useRef } from "react";
import { clock, duration, play } from "./store";

/** Court markings in feet: [kind, ...]. Every version draws from this one list. */
export type Mark = ["line", number, number, number, number] | ["arc", number, number, number, number, number];
const A = Math.asin(22 / 23.75);
export const MARKS: Mark[] = [
  ["line", 0, 0, 47, 0], ["line", 0, 50, 47, 50], ["line", 0, 0, 0, 50], ["line", 47, 0, 47, 50],
  ["line", 0, 17, 19, 17], ["line", 0, 33, 19, 33], ["line", 19, 17, 19, 33],
  ["arc", 19, 25, 6, -Math.PI / 2, Math.PI / 2], ["arc", 5.25, 25, 4, -Math.PI / 2, Math.PI / 2],
  ["line", 0, 3, 14, 3], ["line", 0, 47, 14, 47], ["arc", 5.25, 25, 23.75, -A, A],
  ["line", 4, 22, 4, 28], ["arc", 5.25, 25, 0.75, 0, Math.PI * 2], ["arc", 47, 25, 6, Math.PI / 2, Math.PI * 1.5]];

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
  clock.t = Math.min(end, clock.t + dt * clock.speed);
  if (clock.t >= end) { if (looping()) { if (loopAgain()) clock.t = 0; } else play(false); }
}
let looping = () => false;
export const loopWhen = (f: () => boolean) => { looping = f; };

/** A 2D canvas that keeps its pixels sharp and its hoop at the top. Returns a feet-to-pixels scale. */
export function fit(cv: HTMLCanvasElement) {
  const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  return cv.width / 50;
}
export function feet(e: React.PointerEvent<HTMLElement>): [number, number] {
  const r = e.currentTarget.getBoundingClientRect();
  return [((e.clientY - r.top) / r.height) * 47, ((e.clientX - r.left) / r.width) * 50];
}
