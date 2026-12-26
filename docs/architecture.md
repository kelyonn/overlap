# Architecture

Overlap is a static website. Everything the user does, including every simulation, runs on their own device. There is no database, no account and no server to pay for.

```mermaid
flowchart LR
  raw[NBA tracking, 636 games] --> etl[etl/ cut into possessions]
  etl --> train[train/ fit the models]
  etl --> lib[web/public/plays 160 plays]
  train --> odds[odds.json shot, pass, win]
  train --> onnx[movement.onnx defenders]
  lib --> app
  odds --> app
  onnx --> app
  subgraph browser
    app[Three looks] --> store[One shared store]
    store --> worker[Web Worker: engine + model]
    worker --> store
  end
```

## The parts

| Folder | What it does |
|---|---|
| `etl/` | Turns raw tracking files into clean half-court possessions, then picks the play library |
| `train/` | Fits the outcome odds and the movement model, exports them, and scores the whole simulator |
| `web/src/engine/` | The simulator in TypeScript. No React and no page code, so it also runs in tests |
| `web/src/lib/store.ts` | All state and every action (freeze, drag, simulate, save, share) |
| `web/src/ui/` | Shared panels, one court renderer per look, and the Game programme pages |
| `web/app/` | The pages and one stylesheet per look |
| `server/` | A Python twin of the engine behind an API, for devices too weak to simulate |

## Why it is built this way

**Simulations on the device.** It is free at any traffic, has no cold start, and nothing the user draws leaves their browser unless they share it.

**A Web Worker.** The engine and the model run off the main thread, so the court keeps moving while 100 runs are computed.

**One store, three looks.** A look only decides how to draw a `Scene` (who is where, which lines, which ghost) and how to turn a pointer into court feet. The modes and rules are shared, so a fix lands in all three. Tactics room and Glass floor also share their panels; Game programme has its own.

**The playhead lives outside React.** `clock.t` changes 60 times a second. Keeping it in component state would re-render the panels every frame.

**The engine exists twice.** The Python copy scores the models and backs the fallback server. A shared random generator and `server/tests/test_parity.py` keep both copies giving the same answers, run for run.

## What happens when you press "See what happens"

1. `scriptOf` turns the frozen play and your changes into a script: five paths, the passes, the shot, and the last second of real movement.
2. The worker loads the model the first time it is needed.
3. The engine runs twice against the same defence: once with the real attack, once with yours. The difference is therefore your change, not a quirk of the model.
4. The store receives both runs. The court draws yours as a ghost over the real play, and the panel puts the difference into words.

## Coordinates

Feet, on one half court. `x` runs from the baseline (0) to half court (47), and `y` from sideline to sideline (0 to 50). The hoop is at (5.25, 25). Plays towards the other hoop are rotated onto this half when the data is processed.
