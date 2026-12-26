# Models

Every number here is measured on games the models never trained on, unless it says otherwise. The raw results are in `train/results_*.json`.

## 1. Movement: where do defenders go next?

**Input.** The last second for all eleven bodies: six samples, 0.2 seconds apart. **Output.** Each defender's next 0.2 second step, and how uncertain it is.

The model predicts a correction to "keep going at the current speed". It is trained by rolling it forward up to eight steps on its own predictions, so it learns to live with its own mistakes. Half of each batch is mirrored, because a court is symmetric.

It is trained on 521,832 windows from 509 games and tested on 42,495 from 61 others. The score is the average distance between predicted and real defenders while the model runs on its own output for three seconds. Attackers and the ball follow the truth.

| Model | Parameters | Average | After 1 s | After 3 s |
|---|---|---|---|---|
| Everyone stands still | | 5.22 ft | 3.79 ft | 8.49 ft |
| Everyone keeps their speed | | 5.82 ft | 2.79 ft | 12.53 ft |
| Graph network, 3,000 steps | 63,172 | 2.79 ft | 1.76 ft | 4.99 ft |
| Transformer, 3,000 steps | 71,268 | 2.29 ft | 1.56 ft | 3.87 ft |
| Transformer, 6,000 steps | 71,268 | 2.11 ft | 1.45 ft | 3.58 ft |
| **Play-JEPA: 3,000 pretraining + 3,000 steps (used in the app)** | 71,268 | **2.14 ft** | **1.48 ft** | **3.63 ft** |

**Play-JEPA** is the same transformer, first trained without any goal: hide about a third of the players, and predict what a slowly updated copy of the network makes of them. It never sees coordinates as targets, only representations. A collapse check (the spread of the targets, 0.73) shows it did not learn a trivial answer.

**Did the pretraining help? No.** Against 3,000 ordinary steps it looks like a win, 2.14 ft against 2.29. But Play-JEPA also had 3,000 pretraining steps, so the fair rival is the same transformer given 6,000 ordinary steps, and that one is level or slightly ahead: 2.11 ft on test games, and 2.15 against 2.18 on validation games. The gain came from training longer, not from the self-supervised goal.

The app ships the Play-JEPA weights because the simulator checks below were run on them and a 0.03 ft gap is too small to matter. Pretraining may still pay off where labels are scarce, but here every frame is its own label.

Each model was trained once, with one random seed. Small gaps between them could change with another seed.

**Team styles did not work.** The model was told which team was defending, to let you play "against San Antonio". It made no difference: 2.14 ft with the team and 2.14 ft without. So the app does not offer it.

The exported file is 313 KB and matches PyTorch to within 0.001 ft.

## 2. Shots: does it go in?

Logistic regression on distance, angle, the nearest two defenders, the shooter's speed, and whether it is a three. Trained on 70,051 shots, tested on 8,282.

| | Log loss (lower is better) |
|---|---|
| Always say the average | 0.686 |
| **Logistic regression (used)** | **0.654** |
| Gradient-boosted trees | 0.648 |

Trees are slightly better. The regression is used because it is sixteen numbers, runs anywhere, and changes smoothly as you drag a player.

It predicts that 44.4% of test shots go in; 44.2% did. In ten equal groups from hardest to easiest, the prediction is within 3 points of the truth in nine. The easiest group is underrated: 71% predicted, 75% real.

## 3. Lost balls

- **Passes:** chance of a turnover from the gap between the nearest defender and the passing lane, and the pass length. 165,507 passes. Log loss 0.131, against 0.150 for the average.
- **Holding:** about 1% a second.

## 4. Win chance

Score lead, time left and home court, from 18,639 moments in the 2015-16 play-by-play. Log loss 0.486, measured on the same games it was fitted to. It knows nothing about how good the teams are, or who gets the ball next.

## The whole simulator

2,500 real possessions replayed against the learned defence (`train/evaluate.py`):

| Check | Real defenders | Simulated defenders |
|---|---|---|
| Points per shot, by the shot model | 0.972 | 0.972 |
| Space around the shooter | 4.2 ft | 4.5 ft |

When an off-ball attacker is moved 12 feet, the nearest defender ends up 4.9 ft from where they would have been, and the farthest 0.4 ft.

These two checks cover real attacks only. Drawn plays are a harder test, and the defence is too soft on them: see [limitations](limitations.md).

Is the shot model fair on long possessions? Over all 6,760 test shots taken at least 4.5 seconds in, it expects 0.972 points and the real shots scored 0.956 (difference 0.016, standard error 0.014), so there is no clear bias.

# Football models

All numbers are from the five test matches. That is a small sample: treat them as rougher than the basketball ones.

## Movement

The same transformer as basketball, predicting ten defenders and the keeper. Trained on 16,148 windows from 13 matches, tested on 6,569 from 5 others. Players the cameras could not see were estimated by the data provider, so they count towards neither training nor the score.

| Model | Average | After 1 s | After 3 s |
|---|---|---|---|
| Everyone stands still | 4.02 m | 2.61 m | 7.26 m |
| Everyone keeps their speed | 2.02 m | 0.79 m | 4.85 m |
| Transformer, 5,000 steps | 0.94 m | 0.39 m | 2.07 m |
| **Then 2,000 more with three-second rollouts (used)** | **0.89 m** | **0.39 m** | **1.92 m** |

The second stage was added because defenders slowly drifted off the shooter in longer simulations. The need for it was spotted on the library attacks, which come from the test matches; the weights were chosen on the validation matches.

## Shots and lost balls

| | Tested on | Really happened | Predicted | Log loss | Always the average |
|---|---|---|---|---|---|
| Shot goes in | 1,270 shots | 9.2% | 8.6% | 0.253 | 0.308 |
| Pass is lost | 1,880 passes | 11.7% | 12.8% | 0.258 | 0.363 |

Shots use distance, angle, defenders in the way, the nearest defender and where the keeper stands. They are fitted on 3,068 StatsBomb shots, and passes on 5,430 SkillCorner passes.

## The whole simulator

All 43 library attacks replayed from four seconds before the shot:

| Check | Real defenders | Simulated defenders |
|---|---|---|
| Chance the shot goes in | 7.1% | 9.0% |

**The simulated defence is too soft**, by about 2 goals in 100. When an attacker without the ball is moved 8 metres, the nearest defender ends up 1.4 m from where they would have been, and the farthest 0.1 m. None of the 89 real passes was wrongly called offside.
