# The simulator

`web/src/engine/simulate.ts`, mirrored by `server/engine.py`.

## The idea

Attackers follow a script. Defenders react to it. Time moves in steps of 0.2 seconds until the shot. Any number of runs advance together, so the model is called once per step for all of them.

## One step

1. **Ball.** A pass that is due leaves the passer. It arrives after `distance / pass speed`, with a minimum flight time. Passing and holding both carry a chance of losing the ball.
2. **Meter.** The chance of scoring if the ball holder shot right now.
3. **Defenders.** The model (or a written style) proposes a step for each defender.
4. **Limits.** Each step is cut to human speed and acceleration.
5. **Attackers.** They move along their lines. In repeated runs they drift a little, because nobody runs a play perfectly.

## Defence styles

| Style | How it works |
|---|---|
| Real NBA | The trained model, learned from every team |
| Man to man | Written rules: stay between your player and the hoop, closer when they have the ball |
| 2-3 zone | Written rules: five areas that slide with the ball, nearest one steps out |
| Press | Written rules: tight on everyone, and two defenders trap the ball |

The last three are written by hand because the data does not say which defence a team was playing, so they cannot be learned from it.

## Scoring a run

`expected points = chance the ball is kept x chance the shot goes in x its value`

Runs are scored on that number, not on whether a simulated coin flip went in. Averages settle much sooner this way: 60 runs give a steady answer. The result bars use the same chances, so three times the "Three" bar plus twice the "Two" bar is always the points shown. The coin flips only decide how a single replayed run ends.

## The three modes

- **Replay Lab** runs the real attack and your version once each with no randomness, against the learned defence.
- **Playbook Studio** runs your play 60 times with randomness. "Suggest changes" tries small variations, keeps the ones that clearly help, and shows the gain.
- **Clash** sends your play into the last six seconds of a real possession. The real players first run to your starting marks. It plays 100 times, next to 100 runs of what the team really did. Drawn plays have an easier time than they should here ([limitations](limitations.md)).

## Repeatable

Every run takes a seed. The same seed gives the same result in the browser and in Python.
