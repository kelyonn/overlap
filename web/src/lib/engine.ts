import type { Job } from "@/engine/worker";
import type { Drawn } from "@/engine/plays";
import type { Tweak } from "@/engine/coach";
import type { Run, Script, SimOptions } from "@/engine/types";

let worker: Worker | null = null, next = 0;
const waiting = new Map<number, { ok: (v: never) => void; no: (e: Error) => void }>();
export let lastMs = 0;

type Ask = Job extends infer J ? (J extends Job ? Omit<J, "id" | "base"> : never) : never;

function ask<T>(job: Ask): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL("../engine/worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => {
      const w = waiting.get(data.id);
      waiting.delete(data.id);
      lastMs = data.ms ?? lastMs;
      if (data.error) w?.no(new Error(data.error)); else w?.ok(data.value as never);
    };
    worker.onerror = () => {
      for (const w of waiting.values()) w.no(new Error("The simulator stopped. Try again."));
      waiting.clear(); worker?.terminate(); worker = null;
    };
  }
  const id = ++next;
  return new Promise((ok, no) => { waiting.set(id, { ok, no }); worker!.postMessage({ ...job, id, base: location.origin }); });
}

export const runSim = (script: Script, opt: SimOptions) => ask<Run[]>({ kind: "simulate", script, opt });
export const askCoach = (play: Drawn, opt: SimOptions) => ask<Tweak[]>({ kind: "recommend", play, opt });
