# Data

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
