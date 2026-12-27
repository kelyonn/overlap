# Testing

```bash
cd web && npm test
```

```bash
cd web && npm run typecheck
```

```bash
.venv/bin/python -m pytest server/tests
```

Run the web tests first: they write the cases that the Python engine must reproduce.

| Test file | What it protects |
|---|---|
| `web/test/engine.test.ts` | Movement limits, passes, defence styles, repeatable seeds, share links, drawn plays |
| `web/test/library.test.ts` | Every play in the library opens, can be re-run, and survives being saved |
| `web/test/football.test.ts` | Offside, shot and pass chances, share links, movement limits, and the trained football defence on matches it never saw |
| `web/test/store.test.ts` | The ball holder in every frame, several passes in a row, saved scores and their level, old saves |
| `web/test/levels.test.ts` | Easy matches the engine before levels, each level is tougher over many plays, limits hold on Hard |
| `web/test/parity.test.ts` + `server/tests/test_parity.py` | The browser and Python engines give the same runs, for every style, with and without randomness |
| `server/tests/test_api.py` | All five endpoints, and that broken or hostile requests are refused |

## Is the simulator any good?

Unit tests cannot answer that, so `train/evaluate.py` does, on games the model never saw. It has two pass marks, and a model that misses either should not ship:

1. **Points.** Untouched possessions are replayed against the learned defence. The shot model must rate the resulting shots within 0.06 points of how it rates the same shots with the real defenders in place.
2. **Reaction.** When one attacker is moved, the nearest defender must respond, and clearly more than the farthest one.

Football has the same two checks inside `web/test/football.test.ts`, which runs the exported model on all 43 library attacks and writes `train/results_football_simulator.json`. The pass marks are 2.5 goals in 100 for the first, and the nearest defender moving at least 1.5 times as far as the farthest for the second.

## Tuning the levels

Tune on validation games only. Football needs its validation data first (`val`, or `test` for the final check):

```bash
.venv/bin/python etl/football_library.py val
```

```bash
cd web && LEVELS=0,0.013,0.4 SPLIT=val SPORT=football npx vitest run levels --disableConsoleIntercept
```

Basketball takes a split and the strengths to try:

```bash
.venv/bin/python train/evaluate.py 2500 val 0 0.06 0.4
```

And the ready-made Clash plays across every library moment, in both sports:

```bash
cd web && LEVELS=0,0.06,0.4 SPORT=clash npx vitest run levels --disableConsoleIntercept
```

The results are in [models.md](models.md).
