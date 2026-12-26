"""Loads every extracted game, split by game so no possession leaks between sets."""
import json, pathlib, zlib
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
GAMES = ROOT / "data/work/games"
C = json.load(open(ROOT / "web/src/engine/constants.json"))
HOOP = np.array(C["hoop"])


def split_of(game_id):
    r = zlib.crc32(game_id.encode()) % 100
    return "test" if r < 10 else "val" if r < 20 else "train"


def games(split=None):
    for f in sorted(GAMES.glob("*.npz")):
        if split and split_of(f.stem) != split:
            continue
        z = np.load(f)
        m = json.loads(str(z["meta"]))
        st = z["starts"]
        for i, p in enumerate(m["plays"]):   # rounding to 10 Hz can land one frame past the end
            p["release"] = min(p["release"], int(st[i + 1] - st[i]) - 1)
        yield f.stem, z["frames"], st, m["plays"], m["names"]


def holders(f, release):
    """Per 10 Hz frame, the attacker holding the ball, or -1 while it is in the air."""
    d = np.linalg.norm(f[:, :5, :2] - f[:, 10:11, :2], axis=2)
    who = d.argmin(1)
    held = (d.min(1) < 3.0) & (f[:, 10, 2] < 9.0)
    h = np.where(held, who, -1)[: release + 1]
    # a touch shorter than 0.3 s is the ball flying past, not a catch
    i = 0
    while i < len(h):
        j = i
        while j < len(h) and h[j] == h[i]:
            j += 1
        if h[i] >= 0 and j - i < 3 and j < len(h):
            h[i:j] = -1
        i = j
    return h


def passes(f, release):
    """[(leaves, caught, from, to)] in 10 Hz frames."""
    h = holders(f, release)
    out, last = [], None
    for i, w in enumerate(h):
        if w < 0:
            continue
        if last is not None and w != last[1]:
            out.append((last[0], i, int(last[1]), int(w)))
        last = (i, w)
    return out
