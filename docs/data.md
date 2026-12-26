# Data

Overlap has two sports with separate sources. Basketball comes first below; [football](#football) follows.

## Where it comes from

SportVU optical tracking from the 2015-16 NBA season, as collected in the public GitHub repository [sealneaward/nba-movement-data](https://github.com/sealneaward/nba-movement-data), together with its play-by-play files. Cameras recorded all ten players and the ball 25 times a second.

**Rights.** That repository carries an MIT licence, but the tracking was originally published by the NBA, which has not granted a licence we know of. Treat it as a grey area. This project is not affiliated with or endorsed by the NBA, uses no logos, and does not redistribute the raw files. It does publish 160 short processed plays, which include player names. Replace or remove `web/public/plays` before any commercial use.

## From raw files to possessions

`etl/possessions.py` does the following for each game:

1. Reads the archive with a small dedicated parser. Loading the whole JSON file needs several gigabytes of memory; this needs about 200 MB.
2. Merges the overlapping events and drops duplicated moments.
3. Finds each shot by looking for the ball's arc to the rim, then steps back to the release. Blocked shots and airballs never reach the rim, so misses without rim contact have their own rule. Leaving them out would make shooters look better than they were.
4. Rotates everything to one half court and resamples to 10 frames a second.
5. Joins the shot or turnover to the play-by-play for the result, the player and the score.

636 archives give 101,833 possessions. Five archives had no usable tracking and were skipped.

## Splits

Games, not possessions, are assigned by a hash of the game id: 509 to training, 61 to validation and 61 to test. A possession can never be in training while its neighbour is in the test set. The play library uses **test games only**, so the model has never seen a play you open.

## Choosing the 160 plays

`etl/library.py` keeps possessions where the ball can be followed from hand to hand to the shooter, everyone stays in the half court, and no "pass" lasts over 1.5 seconds (that is a miss and a rebound). It then picks the play whose tags and team are least represented so far. Tags such as "ball screen" and "drive" are computed from movement, not labelled by a person.

## Play file format

`web/public/plays/index.json` lists the cards. Each play is its own file, about 8 KB before compression.

| Field | Meaning |
|---|---|
| `id` | Game id and event number |
| `off`, `def`, `home` | Team codes |
| `date`, `quarter`, `clock`, `score` | When it happened. `clock` is seconds left in the quarter at the shot; `score` is away then home |
| `result`, `three`, `shooter` | How it ended, and which of the five attackers shot |
| `players` | Ten `[name, number, position]`, attackers first |
| `release`, `end` | Frame of the shot, and the last frame |
| `holder` | Who has the ball at frame 0 |
| `passes` | `[leaves, caught, from, to]` in frames |
| `d` | Movement: 23 integers a frame (ten players x and y, ball x, y and height), in tenths of a foot, each frame stored as the change from the one before |

## Football

**Tracking** comes from [SkillCorner Open Data](https://github.com/SkillCorner/opendata): 20 A-League matches from 2024/25, MIT licence, credit requested. Positions are worked out from broadcast video, so players outside the picture are the provider's estimates. Defenders were really on camera 62 to 85% of the time, depending on the match.

**Shots** come from [StatsBomb Open Data](https://github.com/statsbomb/open-data): 230 matches from the 2018 and 2022 World Cups and Euro 2020 and 2024. Its terms are stricter. The data may not be redistributed or used commercially, and anything published from it must name StatsBomb and show its logo. This repository contains none of the data, only the eight fitted numbers in `web/src/engine/football-odds.json`. The logo is shown wherever football results appear. **Get permission from StatsBomb before any commercial use.**

`etl/football.py` turns each match so the attack always goes towards the same goal and resamples it to 5 frames a second for training. The training windows are open play with the ball in the attacking half of the pitch.

**Splits.** 13 matches to train, 2 to validate, 5 to test. The play library uses the five test matches only.

**The library** (`etl/football_library.py`) holds 43 attacks that end in a shot, 4 of them goals. Another 18 were dropped because the ball could not be followed cleanly from player to player.

The file format is the same as basketball's, in metres instead of feet, with ten attackers, ten defenders, the keeper and the ball. `quarter` is the half, and `clock` is seconds since kick-off.
