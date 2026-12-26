"""Fits the outcome models: shot, pass, holding the ball, and winning. Writes web/src/engine/odds.json.

Logistic regression ships because it is a dot product in the browser. LightGBM is fitted
alongside as a check on how much that costs.
"""
import csv, json
import numpy as np, lightgbm as lgb
from data import C, HOOP, ROOT, games, passes


def is_three(x, y):
    return np.where(x <= 14, np.abs(y - 25) >= 22, np.hypot(x - HOOP[0], y - HOOP[1]) >= 23.75)


def shot_features(x, y, o1, o2, speed):
    """Same order as shotFeatures in web/src/engine/odds.ts."""
    d, o = np.hypot(x - HOOP[0], y - HOOP[1]), np.minimum(o1, 12)
    three, near = is_three(x, y).astype(float), np.exp(-d / 3)
    return np.stack([np.ones_like(d), d, np.maximum(0, d - 4), np.maximum(0, d - 10), np.maximum(0, d - 22),
                     three, o, np.maximum(0, o - 4), o * np.minimum(d, 25) / 25,
                     np.minimum(o2, 15), np.minimum(speed, 20), np.abs(np.arctan2(y - 25, np.maximum(x - HOOP[0], .01))),
                     three * np.minimum(o, 8), near, near * o, near * np.minimum(speed, 20)], 1)


def lane_gap(a, b, d):
    v = b - a
    L2 = (v ** 2).sum() or 1
    u = ((d - a) @ v) / L2
    ok = (u >= .15) & (u <= 1)
    return min(10, np.linalg.norm(d[ok] - (a + u[ok, None] * v), axis=1).min()) if ok.any() else 10


def collect(split):
    S, P, held, lost_held = [], [], 0.0, 0
    for _, F, st, plays, _ in games(split):
        for i, p in enumerate(plays):
            f, r = F[st[i]:st[i + 1]].astype(float), p["release"]
            ps = passes(f, r)
            for a, b, i0, i1 in ps:
                x, y = f[a, i0, :2], f[b, i1, :2]
                P.append((lane_gap(x, y, f[a, 5:10, :2]), min(np.linalg.norm(y - x), 45), 0))
            held += r / 10 - sum(b - a for a, b, *_ in ps) / 10
            if p["result"] == "turnover":
                if "Bad Pass" in p["text"]:
                    from data import holders
                    h = holders(f, r)
                    k = np.where(h >= 0)[0]
                    if len(k):
                        a, w = k[-1], h[k[-1]]
                        aim = f[-1, 10, :2] - f[a, 10, :2]
                        mates = [m for m in range(5) if m != w]
                        rel = f[a, mates, :2] - f[a, w, :2]
                        to = mates[int(np.argmax(rel @ aim / (np.linalg.norm(rel, axis=1) + 1e-6)))]
                        x, y = f[a, w, :2], f[a, to, :2]
                        P.append((lane_gap(x, y, f[a, 5:10, :2]), min(np.linalg.norm(y - x), 45), 1))
                else:
                    lost_held += 1
                continue
            who = p["players"].index(p["actor"]) if p["actor"] in p["players"] else -1
            if not 0 <= who < 5:
                continue
            x = f[r, who, :2]
            g = np.sort(np.linalg.norm(f[r, 5:10, :2] - x, axis=1))
            sp = np.linalg.norm(x - f[max(r - 2, 0), who, :2]) / .2
            S.append((*x, g[0], g[1], sp, p["result"] == "made", p["three"]))
    return np.array(S, float), np.array(P, float), held, lost_held


def newton(X, y, l2=0.0, steps=40):
    """Logistic regression by Newton's method. The first column is never penalised."""
    w, R = np.zeros(X.shape[1]), np.eye(X.shape[1]) * l2 * len(y)
    R[0, 0] = 0
    for _ in range(steps):
        p = 1 / (1 + np.exp(-X @ w))
        d = np.linalg.solve((X * (p * (1 - p))[:, None]).T @ X + R, X.T @ (p - y) + R @ w)
        w -= d
        if np.abs(d).max() < 1e-9:
            break
    return w


def logistic(X, y):
    mu, sd = X[:, 1:].mean(0), X[:, 1:].std(0) + 1e-9
    w = newton(np.c_[X[:, :1], (X[:, 1:] - mu) / sd], y, 2e-4)
    return np.r_[w[0] - (w[1:] * mu / sd).sum(), w[1:] / sd]


sig = lambda z: np.clip(1 / (1 + np.exp(-z)), 1e-9, 1 - 1e-9)
logloss = lambda p, y: float(-(y * np.log(p) + (1 - y) * np.log(1 - p)).mean())


def win_model():
    X, y = [], []
    for f in (ROOT / "data/raw/nba-movement-data/data/events").glob("*.csv"):
        rows = [(int(r["PERIOD"]), r["PCTIMESTRING"], r["SCORE"]) for r in csv.DictReader(open(f, newline="")) if r["SCORE"]]
        if not rows:
            continue
        a, h = map(int, rows[-1][2].split(" - "))
        for q, c, s in rows[::4]:
            if q > 4:
                continue
            m, sec = map(int, c.split(":"))
            left = (4 - q) * 720 + m * 60 + sec
            va, ho = map(int, s.split(" - "))
            root = np.sqrt(max(left, 1) / 60)
            X.append(((ho - va) / np.sqrt(max(left, 1) / 60 + .25), min(root / 7, 1)))
            y.append(h > a)
    X, y = np.array(X), np.array(y, float)
    w = newton(X, y)
    return w, logloss(sig(X @ w), y), len(y)


if __name__ == "__main__":
    S, P, held, lost = collect("train")
    T, Q, _, _ = collect("test")
    X, Xt = shot_features(*S[:, :5].T), shot_features(*T[:, :5].T)
    w = logistic(X, S[:, 5])
    p = sig(Xt @ w)
    g = lgb.train({"objective": "binary", "learning_rate": .03, "num_leaves": 15, "min_data_in_leaf": 200, "verbose": -1, "num_threads": 2},
                  lgb.Dataset(X, S[:, 5]), 200)
    pg, base = g.predict(Xt), np.full(len(T), S[:, 5].mean())
    wp = logistic(np.c_[np.ones(len(P)), P[:, :2]], P[:, 2])
    pp = sig(np.c_[np.ones(len(Q)), Q[:, :2]] @ wp)
    ww, wl, wn = win_model()
    json.dump({"shot": w.round(5).tolist(), "pass": wp.round(5).tolist(), "hold": round(lost / held, 5), "win": ww.round(5).tolist()},
              open(ROOT / "web/src/engine/odds.json", "w"))
    bins = np.quantile(p, np.linspace(0, 1, 11))
    k = np.clip(np.searchsorted(bins, p) - 1, 0, 9)
    report = {"shots_train": len(S), "shots_test": len(T), "test_make_rate": T[:, 5].mean(), "predicted_make_rate": p.mean(),
              "logloss": {"always_average": logloss(base, T[:, 5]), "logistic": logloss(p, T[:, 5]), "lightgbm": logloss(pg, T[:, 5])},
              "calibration": [[float(p[k == b].mean()), float(T[k == b, 5].mean())] for b in range(10)],
              "three_rule_agrees": float((is_three(T[:, 0], T[:, 1]) == (T[:, 6] > 0)).mean()),
              "passes_train": len(P), "bad_pass_rate": P[:, 2].mean(), "test_bad_pass_rate": Q[:, 2].mean(), "predicted_bad_pass_rate": pp.mean(),
              "pass_logloss": {"always_average": logloss(np.full(len(Q), P[:, 2].mean()), Q[:, 2]), "logistic": logloss(pp, Q[:, 2])},
              "hold_loss_per_second": lost / held, "win_logloss_in_sample": wl, "win_rows": wn}
    json.dump(report, open(ROOT / "train/results_odds.json", "w"), indent=1, default=float)
    print(json.dumps(report, indent=1, default=float))
