import * as ort from "onnxruntime-web/wasm";
import { sizeOf, type Game } from "./game";
import type { Predictor } from "./types";

/** Loads the trained movement model. The WASM files are served by us, so nothing is fetched from elsewhere. */
export async function loadModel(base: string, G: Game): Promise<Predictor & { backend: string }> {
  ort.env.wasm.wasmPaths = `${base}/ort/`;
  ort.env.wasm.numThreads = 1; // more threads need cross-origin isolation headers, and one is fast enough
  const res = await fetch(`${base}/model/${G.id === "football" ? "football" : "movement"}.onnx`);
  if (!res.ok) throw new Error(`The movement model did not load (${res.status})`);
  const session = await ort.InferenceSession.create(new Uint8Array(await res.arrayBuffer()), { executionProviders: ["wasm"] });
  return {
    backend: "wasm",
    async predict(history, batch, team) {
      const teams = new BigInt64Array(batch).fill(BigInt(team));
      const out = await session.run({
        history: new ort.Tensor("float32", history.slice(), [batch, 6, sizeOf(G) / 2, 2]),
        team: new ort.Tensor("int64", teams, [batch]),
      });
      return out.step.data as Float32Array;
    },
  };
}
