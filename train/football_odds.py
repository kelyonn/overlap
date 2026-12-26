"""Football's outcome models: shot, pass, holding the ball. Writes web/src/engine/football-odds.json.

Shots: StatsBomb open data, open play, taken with a foot, with the positions of everyone near the ball.
Passes and lost balls: SkillCorner tracking. Everything is split by match.
"""
import json, zlib
import numpy as np
from data import ROOT
from odds import logistic, logloss, sig

SB, SC = ROOT / "data/raw/football/sb/data", ROOT / "data/work/football"
CUPS = ("43/3", "43/106", "55/43", "55/282")
TEST = {"1886347", "1925299", "1959846", "2010085", "2015213"}   # SkillCorner matches nothing is trained on
VAL = {"1899585", "2006229"}


def shot_features(x, y, d):
    """d: opponents as [n, 2], keeper last. Same order as footballShot in web/src/engine/odds.ts."""
    r = max(np.hypot(x, y - 34), .5)
    angle = abs(np.arctan2(7.32 * x, x * x + (y - 34) ** 2 - 3.66 ** 2))
    out, gk = d[:-1], d[-1]
    a, b = np.array([0, 30.34]) - (x, y), np.array([0, 37.66]) - (x, y)
    v = out - (x, y)
    cross = lambda p, q: p[..., 0] * q[..., 1] - p[..., 1] * q[..., 0]
    turn = np.sign(cross(a, b)) or 1
    block = ((cross(a, v) * turn > 0) & (cross(v, b) * turn > 0) & (out[:, 0] < x)).sum() if len(out) else 0
    near = min(np.hypot(*v.T).min(), 6) if len(out) else 6
    to_gk = np.hypot(*(gk - (x, y)))
    # how far the keeper stands from the line between the ball and the middle of the goal
    off = abs(x * (gk[1] - 34) - gk[0] * (y - 34)) / r
    return [1, r, np.log(r), angle, min(block, 5), near, min(to_gk, 25), min(off, 5)]


def pass_features(ax, ay, bx, by, d):
    """Same order as footballPass in web/src/engine/odds.ts."""
    v, L = np.array([bx - ax, by - ay]), np.hypot(bx - ax, by - ay)
    u = ((d - (ax, ay)) @ v) / (L * L or 1)
    ok = (u >= .1) & (u <= 1)
    gap = min(8, np.linalg.norm(d[ok] - ((ax, ay) + u[ok, None] * v), axis=1).min()) if ok.any() else 8
    mark = min(8, np.linalg.norm(d - (bx, by), axis=1).min())
    return [1, min(gap, 3), gap, mark, min(L, 50), max(0, 40 - bx) / 40]


def shots():
    X, y, m = [], [], []
    for c in CUPS:
        for g in json.load(open(SB / f"matches/{c}.json")):
            for e in json.load(open(SB / f"events/{g['match_id']}.json")):
                s = e.get("shot")
                if not s or s["type"]["name"] != "Open Play" or "Foot" not in s["body_part"]["name"] or e["period"] > 4:
                    continue
                foes = [p for p in s.get("freeze_frame", []) if not p["teammate"]]
                gk = [p for p in foes if p["position"]["name"] == "Goalkeeper"]
                if len(gk) != 1:
                    continue
                at = lambda q: ((120 - q[0]) * 105 / 120, q[1] * 68 / 80)
                X.append(shot_features(*at(e["location"]), np.array([at(p["location"]) for p in foes if p is not gk[0]] + [at(gk[0]["location"])])))
                y.append(s["outcome"]["name"] == "Goal"); m.append(zlib.crc32(str(g["match_id"]).encode()) % 100 < 25)
    return np.array(X, float), np.array(y, float), np.array(m)


def tracked(kind):
    tr, te = [], []
    for f in sorted(SC.glob("*.npz")):
        (te if f.stem in TEST else tr).append(np.load(f)[kind])
    return np.concatenate(tr), np.concatenate(te)


def tell(p, y, base):
    k = np.argsort(p)
    return {"tested_on": len(y), "real_rate": y.mean(), "predicted_rate": p.mean(), "logloss": logloss(p, y), "logloss_always_average": logloss(np.full(len(y), base), y),
            "fifths": [[float(p[i].mean()), float(y[i].mean())] for i in np.array_split(k, 5)]}


if __name__ == "__main__":
    X, y, test = shots()
    w = logistic(X[~test], y[~test])
    P, Q = tracked("passes")
    fp = lambda A: np.array([pass_features(*r[:4], r[6:].reshape(11, 2)) for r in A.astype(float)])
    wp = logistic(fp(P), P[:, 5])
    # some failed passes name no target, so they cannot be fitted; the overall rate still counts them
    lost = P[:, 5].sum()
    extra = sum(json.loads(str(np.load(f)["meta"]))["aimless"] for f in SC.glob("*.npz") if f.stem not in TEST)
    wp[0] += np.log((lost + extra) / lost)
    H, G = tracked("holds")
    fh = lambda A: np.c_[np.ones(len(A)), np.minimum(A[:, 0], 6)].astype(float)
    wh = logistic(fh(H), H[:, 1])
    json.dump({"shot": w.round(5).tolist(), "pass": wp.round(5).tolist(), "hold": wh.round(5).tolist()}, open(ROOT / "web/src/engine/football-odds.json", "w"))
    out = {"shots_train": int((~test).sum()), "shot": tell(sig(X[test] @ w), y[test], y[~test].mean()),
           "passes_train": len(P), "failed_without_target": extra, "pass": tell(sig(fp(Q) @ wp), Q[:, 5].astype(float), P[:, 5].mean()),
           "hold_samples_train": len(H), "hold_per_step": tell(sig(fh(G) @ wh), G[:, 1].astype(float), H[:, 1].mean()),
           "weights": {"shot": w.round(3).tolist(), "pass": wp.round(3).tolist(), "hold": wh.round(3).tolist()}}
    json.dump(out, open(ROOT / "train/results_football_odds.json", "w"), indent=1, default=float)
    print(json.dumps(out, indent=1, default=float))
