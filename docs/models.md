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

2,500 real possessions from test games replayed against the learned defence (`train/evaluate.py`), at each [level](engine.md):

| Check | Real defenders | Easy | Normal | Hard |
|---|---|---|---|---|
| Points per shot, by the shot model | 0.972 | 0.972 | 0.916 | 0.885 |
| Space around the shooter | 4.2 ft | 4.5 ft | 3.4 ft | 2.8 ft |
| Defender error after 3 s | | 3.73 ft | 4.16 ft | 4.32 ft |
| Nearest / farthest defender moves | | 4.9 / 0.4 ft | 4.9 / 0.4 ft | 4.8 / 0.4 ft |

The last line is what happens when an off-ball attacker is moved 12 feet.

**How Normal was chosen.** On validation games only: the strongest pull that keeps points per shot within 0.06 of the real defenders, without raising the three-second error by more than 10%. There it gave 0.918 against 0.973, and 4.05 ft against 3.69. Hard is past the 0.06 mark on purpose.

These checks cover real attacks. Drawn plays are a harder test. All 160 library attacks redrawn as plays are worth 0.99 points a try on Easy, 0.89 on Normal and 0.81 on Hard.

**The ready-made Clash plays**, across all 160 library moments (100 runs each). The real play gets harder too: 0.93, 0.86 and 0.79 points a try.

| Play | Points: Easy / Normal / Hard | Beats the real play: Easy / Normal / Hard |
|---|---|---|
| Drive and kick | 1.05 / 1.02 / 0.91 | 79% / 85% / 83% |
| Give and go | 1.30 / 1.28 / 1.19 | 99% / 99% / 99% |
| Horns flare | 0.98 / 0.97 / 0.91 | 66% / 82% / 84% |

Each level gives these plays fewer points, but **they still beat the real play, and more often than on Easy**: the pull costs the real play more than it costs them.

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

All 43 library attacks replayed from four seconds before the shot, and 6,569 three-second stretches from the same five test matches:

| Check | Real defenders | Easy | Normal | Hard |
|---|---|---|---|---|
| Chance the shot goes in, 43 attacks | 7.1% | 9.0% | 8.5% | 6.6% |
| The same, 6,569 stretches | 1.97% | 2.36% | 1.98% | 1.67% |
| Space around the shooter, 43 attacks | 2.7 m | 3.8 m | 3.5 m | 2.2 m |
| Defender error after 3 s | | 2.04 m | 2.27 m | 2.69 m |

**Normal is still soft on the 43 attacks**, by about 1.4 goals in 100, although it matches on the much larger set of stretches. It was chosen on the two validation matches: the strongest pull that does not raise the three-second error by more than 10%. There the stretches gave 1.99% against 1.94%, and the 14 attacks 5.9% against 6.1%. Fourteen attacks are too few to tune anything on their own.

**The ready-made football Clash plays**, across all 43 library moments (100 runs each). The real attack allows 5.9, 5.2 and 3.6 goals in 100 on Easy, Normal and Hard.

| Play | Goals in 100: Easy / Normal / Hard | Beats the real attack: Easy / Normal / Hard |
|---|---|---|
| Overlap and cut back | 4.3 / 4.4 / 3.9 | 53% / 60% / 67% |
| One-two through the middle | 9.2 / 8.7 / 5.2 | 88% / 86% / 86% |
| Switch and shoot | 3.2 / 2.3 / 1.9 | 30% / 19% / 33% |

When an attacker without the ball is moved 8 metres, the nearest defender ends up about 1.5 m from where they would have been, and the farthest 0.1 m, at every level. None of the 89 real passes was wrongly called offside.
