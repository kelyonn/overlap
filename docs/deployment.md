# Deployment

## The website

`npm run build` in `web/` writes a plain static site to `web/out`. Any static host works. On Vercel, set the project's root directory to `web`; the free plan is enough because no code runs on the server.

The build copies the ONNX Runtime files from `node_modules` into `web/public/ort`, so they are not kept in git. The site loads its fonts, models and plays from its own address and calls no other service.

What a visitor downloads:

| When | What |
|---|---|
| First page | 164 KB of compressed JavaScript, two font families, the play index and one play. |
| First simulation with the Real NBA defence | The movement model and the ONNX Runtime engine (about 4 MB compressed, cached afterwards) |
| Each play opened | One file of about 8 KB before compression |

Football adds nothing until it is chosen: then its own list, plays of about 11 KB each, and its own model on the first simulation.

The written defences (man, zone, press) need neither the model nor the runtime.

## The fallback server

Not deployed. To host it, run `uvicorn server.main:app` anywhere that runs Python, set `ORIGINS` to the site's address, and put a rate limit in front. The website would also need a switch that sends jobs to it; today it always simulates on the device.

## Retraining from scratch

Needs about 5 GB of disk and a machine with a GPU or Apple silicon for the movement model.

1. Clone the tracking data into `data/raw/nba-movement-data`.
2. `python -m venv .venv && .venv/bin/pip install -r requirements-dev.txt`
3. `.venv/bin/python etl/build_all.py 7` cuts possessions. The number is how many games to process at once; allow 250 MB of memory each.
4. `.venv/bin/python train/odds.py` fits shot, pass and win odds.
5. `.venv/bin/python train/movement.py jepa 3000` trains the defenders. `graph` and `transformer` train the alternatives.
6. `.venv/bin/python train/export.py jepa` writes the browser model.
7. `.venv/bin/python train/evaluate.py 2500` checks both pass marks.
8. `.venv/bin/python etl/library.py 160` rebuilds the play library. Then run `.venv/bin/python etl/thumbs.py` to redraw the small pictures in the play lists.

For football, put the SkillCorner matches in `data/raw/football/sc` and the StatsBomb files in `data/raw/football/sb`, then run `etl/football.py`, `train/football_odds.py`, `train/football_movement.py 5000`, `train/football_movement.py 2000 longer` and `etl/football_library.py` with `.venv/bin/python`, in that order. Finish with the web tests.
