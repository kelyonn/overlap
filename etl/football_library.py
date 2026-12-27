"""Picks the football plays that ship with the app, from held-out matches only -> web/public/football/."""
import json, pathlib, sys
from collections import Counter
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "train"))
from data import ROOT
from football_odds import SC, TEST, VAL

# "val" or "test" writes that split's attacks and movement windows to data/work instead, for web/test/levels.test.ts
CHECK = sys.argv[1] if len(sys.argv) > 1 else ""
MATCHES, OUT = (VAL if CHECK == "val" else TEST), (ROOT / f"data/work/football_{CHECK}" if CHECK else ROOT / "web/public/football")


def tags(p, f):
    r, s, ps = p["release"], p["shooter"], p["passes"]
    x, y = f[r, s, :2]
    far, t = np.hypot(x, y - 34), []
    if p["phase"] in ("quick_break", "transition"):
        t.append("counter-attack")
    if ps:
        a, _, i, _ = ps[-1]
        if (f[a, i, 1] < 16 or f[a, i, 1] > 52) and f[a, i, 0] < 30:
            t.append("cross")
    if any(a[2] == b[3] and a[3] == b[2] for a, b in zip(ps, ps[1:])):
        t.append("one-two")
    if len(ps) >= 4:
        t.append("passing move")
    if r - (ps[-1][1] if ps else 0) > 30:
        t.append("solo run")
    if far > 20:
        t.append("long shot")
    if far < 9:
        t.append("close range")
    return t or ["quick chance"]


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    index, thumbs, sizes, names, seen, dropped = [], {}, [], {}, Counter(), 0
    for m in sorted(MATCHES):
        z = np.load(SC / f"{m}.npz"); meta = json.loads(str(z["meta"]))
        names |= meta["names"]
        for i, p in enumerate(meta["plays"]):
            f = z["frames"][z["starts"][i]:z["starts"][i + 1]]
            r, s = p["release"], p["shooter"]
            # the shooter must mostly have been on camera, and the ball must really be at his feet
            if p["seenShooter"] < .6 or np.linalg.norm(f[r, s, :2] - f[r, 21, :2]) > 3 or any(b - a > 35 for a, b, *_ in p["passes"]):
                dropped += 1
                continue
            last = p["players"][s][0].split(" ", 1)[-1]
            card = {k: p[k] for k in ("id", "off", "def", "home", "date", "quarter", "clock", "score", "result", "shooter")}
            card |= {"three": False, "tags": tags(p, f), "seconds": round(r / 10, 1), "title": f"{last} from {np.hypot(f[r, s, 0], f[r, s, 1] - 34):.0f} metres"}
            seen.update(card["tags"])
            ints = np.round(np.c_[f[:, :21, :2].reshape(len(f), 42), f[:, 21]] * 10).astype(int)
            body = json.dumps({**card, "players": p["players"], "release": r, "end": len(f) - 1, "holder": p["holder"], "passes": p["passes"],
                               "d": np.diff(ints, axis=0, prepend=0).ravel().tolist()}, separators=(",", ":"))
            (OUT / f'{p["id"]}.json').write_text(body)
            index.append(card); sizes.append(len(body))
            picks = [*range(max(0, r - 45), r, 5), r]
            thumbs[p["id"]] = ["M" + "L".join(f"{f[t, k, 1]:.0f} {f[t, k, 0]:.0f}" for t in picks) for k in range(10)]
    keep = {c["id"] for c in index}
    for f in OUT.glob("f*.json"):
        if f.stem not in keep:
            f.unlink()
    (OUT / "index.json").write_text(json.dumps(sorted(index, key=lambda c: (c["date"], c["id"])), separators=(",", ":")))
    (OUT / "thumbs.json").write_text(json.dumps(thumbs, separators=(",", ":")))
    if CHECK:   # the three-second movement windows are a much larger sample than the attacks
        z = [np.load(SC / f"{m}.npz") for m in sorted(MATCHES)]
        json.dump([{"f": w.astype(float).round(2).reshape(len(w), -1).tolist(), "seen": s.astype(int).tolist()}
                   for a in z for w, s in zip(a["windows"], a["seen"])], open(OUT / "windows.json", "w"))
    print(len(index), "plays,", dropped, "dropped,", sum(c["result"] == "made" for c in index), "goals", dict(seen), "mean KB", round(np.mean(sizes) / 1e3, 1))
    print(names)
