import { recommend } from "./coach";
import { loadModel } from "./model";
import { simulate } from "./simulate";
import type { Drawn } from "./plays";
import type { Predictor, Script, SimOptions } from "./types";

export type Job = { id: number; base: string } & (
  | { kind: "simulate"; script: Script; opt: SimOptions }
  | { kind: "recommend"; play: Drawn; opt: SimOptions });

let model: Promise<Predictor> | null = null;

self.onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    let predictor: Predictor | undefined;
    if (data.opt.style === "real") {
      model ??= loadModel(data.base);
      predictor = await model.catch((e) => { model = null; throw e; }); // so the next try can load it again
    }
    const t = performance.now();
    const value = data.kind === "simulate" ? await simulate(data.script, data.opt, predictor) : await recommend(data.play, data.opt, predictor);
    self.postMessage({ id: data.id, value, ms: performance.now() - t });
  } catch (e) {
    self.postMessage({ id: data.id, error: e instanceof Error ? e.message : String(e) });
  }
};
