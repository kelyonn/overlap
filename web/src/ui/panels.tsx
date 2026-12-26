"use client";
import * as S from "@/lib/store";

const { useLab } = S;
export const pct = (n: number) => `${Math.round(n * 100)}%`;
export const last = (n: string) => n.split(" ").slice(1).join(" ") || n;
export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const quarter = (q: number) => (q > 4 ? "overtime" : ["1st", "2nd", "3rd", "4th"][q - 1] + " quarter");

export function Notice() {
  const error = useLab((s) => s.error), busy = useLab((s) => s.busy);
  return <div className="notice" role="status" aria-live="polite">{error ? <p className="bad">{error}</p> : busy ? <p className="busy">{busy}</p> : null}</div>;
}

export function arrows(e: React.KeyboardEvent, k: number) {
  const d = ({ ArrowUp: [-2, 0], ArrowDown: [2, 0], ArrowLeft: [0, -2], ArrowRight: [0, 2] } as Record<string, number[]>)[e.key];
  if (d) { e.preventDefault(); S.nudge(k, d[0], d[1]); }
}

export function SharedLink() {
  const link = useLab((s) => s.link);
  return link ? <label className="fine">Share link <input readOnly value={link} onFocus={(e) => e.target.select()} /></label> : null;
}
