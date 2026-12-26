"""Picks the plays that ship with the app, from held-out games only, and writes them as small static files."""
import json, pathlib, sys
from collections import Counter
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "train"))
from data import C, HOOP, ROOT, games, holders, passes

OUT = ROOT / "web/public/plays"
WANT = int(sys.argv[1]) if len(sys.argv) > 1 else 160


def tags(f, p, ps, h):
    r, s = p["release"], p["shooter"]
    t, x = [], f[r, s, :2]
    caught = ps[-1][1] if ps else 0
    held = (r - caught) / 10
    if p["three"]:
        t.append("corner three" if x[0] <= 14 else "three")
    if ps and held < 1.2:
        t.append("catch and shoot")
    elif held > 5:
        t.append("isolation")
    b = max(caught, r - 25)
    if np.linalg.norm(f[b, s, :2] - HOOP) - np.linalg.norm(x - HOOP) > 10 and np.linalg.norm(x - HOOP) < 9:
        t.append("drive")
    for i in range(0, r, 2):          # a slow teammate standing on the ball handler's defender
        k = h[i]
        if k < 0 or i < 4 or f[i, k, 0] < 15:
            continue
        guard = 5 + np.linalg.norm(f[i, 5:10, :2] - f[i, k, :2], axis=1).argmin()
        near = np.linalg.norm(f[i, :5, :2] - f[i, guard, :2], axis=1)
        slow = np.linalg.norm(f[i, :5, :2] - f[i - 4, :5, :2], axis=1) < 1.6
        near[k] = 99
        if ((near < 3) & slow).any():
            t.append("ball screen")
            break
    if len(ps) >= 4:
        t.append("ball movement")
    return t


def pick():
    pool = []
    for g, F, st, plays, names in games("test"):
        for i, p in enumerate(plays):
            f = F[st[i]:st[i + 1]]
            if p["result"] == "turnover" or not 40 <= p["release"] <= 140 or p["actor"] not in p["players"][:5]:
                continue
            p["shooter"] = p["players"].index(p["actor"])
            h, ps = holders(f, p["release"]), passes(f, p["release"])
            on = h[h >= 0]
            if not len(on) or on[-1] != p["shooter"] or f[:, :10, :2].min() < -4 or f[:p["release"], :, 0].max() > 47.5:
                continue
            # a chain of passes must join up, or the re-simulated ball would teleport
            if any(a[3] != b[2] for a, b in zip(ps, ps[1:])):
                continue
            if any(caught - left > 15 for left, caught, *_ in ps):   # no pass takes 1.5 s: that was a miss and a rebound
                continue
            p["tags"] = tags(f, p, ps, h)
            if p["tags"]:
                pool.append((p, f, ps, int(on[0]), names))
    rng, out, seen, teams = np.random.default_rng(7), [], Counter(), Counter()
    rng.shuffle(pool)
    while len(out) < WANT and pool:    # always take the play whose tags and team are least covered so far
        j = min(range(len(pool)), key=lambda k: min(seen[t] for t in pool[k][0]["tags"]) + teams[pool[k][0]["off"]] * 1.5)
        p = pool.pop(j)
        out.append(p); seen.update(p[0]["tags"]); teams[p[0]["off"]] += 1
    return out, seen


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for f in OUT.glob("*.json"):
        f.unlink()
    chosen, seen = pick()
    index, sizes = [], []
    for p, f, ps, holder, names in chosen:
        who = names[str(p["actor"])]
        last = who[0].split(" ", 1)[-1]
        dist = np.linalg.norm(f[p["release"], p["shooter"], :2] - HOOP)
        title = f"{last}, {p['tags'][0]}" if p["three"] else f"{last} from {dist:.0f} feet"
        card = {"id": f'{p["game"]}-{p["event"]}', "off": p["off"], "def": p["def"], "home": p["home"], "date": p["date"],
                "quarter": p["quarter"], "clock": p["clock"], "score": p["score"], "result": p["result"], "three": p["three"],
                "shooter": p["shooter"], "tags": p["tags"], "seconds": round(p["release"] / 10, 1), "title": title}
        flat = np.c_[f[:, :10, :2].reshape(len(f), 20), f[:, 10]]
        ints = np.round(flat * 10).astype(int)
        d = np.diff(ints, axis=0, prepend=0)
        body = json.dumps({**card, "players": [names[str(i)] for i in p["players"]], "release": p["release"], "end": p["end"],
                           "holder": holder, "passes": ps, "d": d.ravel().tolist()}, separators=(",", ":"))
        (OUT / f'{card["id"]}.json').write_text(body)
        index.append(card); sizes.append(len(body))
    (OUT / "index.json").write_text(json.dumps(sorted(index, key=lambda c: c["date"]), separators=(",", ":")))
    print(len(index), "plays,", dict(seen), "made", sum(c["result"] == "made" for c in index), "mean KB", round(np.mean(sizes) / 1e3, 1), "max KB", round(max(sizes) / 1e3, 1))
