"""Python twin of web/src/engine/simulate.ts. Used by the fallback server and to score the models.

Any change here must be made there too; server/tests/test_parity.py fails when they drift.
"""
import json, math, pathlib
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
C = json.load(open(ROOT / "web/src/engine/constants.json"))
W = json.load(open(ROOT / "web/src/engine/odds.json"))
H, DT, HOOP = C["history"], C["dt"], C["hoop"]
M32 = 0xFFFFFFFF
RULE_GAIN = .55
rnd = lambda x: math.floor(x + 0.5)   # Math.round, not banker's rounding
sigmoid = lambda z: 1 / (1 + math.exp(-z))
hyp = math.hypot


class Rng:
    def __init__(self, seed): self.a = seed & M32

    def next(self):
        self.a = (self.a + 0x6D2B79F5) & M32
        a = self.a
        t = ((a ^ (a >> 15)) * (1 | a)) & M32
        t = ((t + (((t ^ (t >> 7)) * (61 | t)) & M32)) & M32) ^ t
        return ((t ^ (t >> 14)) & M32) / 4294967296

    def normal(self):
        u = self.next()
        return math.sqrt(-2 * math.log(1 - u)) * math.cos(2 * math.pi * self.next())


def is_three(x, y):
    return abs(y - 25) >= 22 if x <= 14 else hyp(x - HOOP[0], y - HOOP[1]) >= 23.75


def shot_chance(x, y, o1, o2, speed):
    d, o = hyp(x - HOOP[0], y - HOOP[1]), min(o1, 12)
    three, near = float(is_three(x, y)), math.exp(-d / 3)
    f = [1, d, max(0, d - 4), max(0, d - 10), max(0, d - 22), three, o, max(0, o - 4),
         o * min(d, 25) / 25, min(o2, 15), min(speed, 20), abs(math.atan2(y - 25, max(x - HOOP[0], .01))),
         three * min(o, 8), near, near * o, near * min(speed, 20)]
    return sigmoid(sum(a * b for a, b in zip(W["shot"], f)))


def pass_risk(ax, ay, bx, by, defenders):
    dx, dy = bx - ax, by - ay
    L2, gap = dx * dx + dy * dy or 1, 10
    for x, y in defenders:
        u = ((x - ax) * dx + (y - ay) * dy) / L2
        if .15 <= u <= 1:
            gap = min(gap, hyp(x - ax - u * dx, y - ay - u * dy))
    return sigmoid(W["pass"][0] + W["pass"][1] * gap + W["pass"][2] * min(hyp(dx, dy), 45))


ZONE = [[21, 18], [21, 32], [10, 10], [8, 25], [10, 40]]


def _toward(x, y, gap):
    L = hyp(x - HOOP[0], y - HOOP[1]) or 1
    return [x + (HOOP[0] - x) / L * gap, y + (HOOP[1] - y) / L * gap]


def match_up(p):
    pairs = sorted((hyp(*(p[5 + d] - p[a])), d, a) for d in range(5) for a in range(5))
    out = [-1] * 5
    for _, d, a in pairs:
        if out[d] < 0 and a not in out:
            out[d] = a
    return out


def targets(style, p, match):
    bx, by = p[10]
    if style == "zone":
        out = [[z[0] + (min(bx, 30) - 18) * .22, z[1] + (by - 25) * .42] for z in ZONE]
        if bx < 32:
            out[min(range(5), key=lambda d: hyp(out[d][0] - bx, out[d][1] - by))] = _toward(bx, by, 3.5)
        return out
    out = []
    for d in range(5):
        ax, ay = p[match[d]]
        to_ball = hyp(ax - bx, ay - by)
        on = to_ball < 4
        gap = (2 if on else 3) if style == "press" else 3.5 if on else min(4 + to_ball * .28, 13)
        t = _toward(ax, ay, min(gap, hyp(ax - HOOP[0], ay - HOOP[1]) * .6))
        if not on and style == "man":
            t = [t[0] + (bx - t[0]) * .1, t[1] + (by - t[1]) * .12]
        out.append(t)
    if style == "press" and bx > 18:
        out[sorted(range(5), key=lambda d: (hyp(p[5 + d][0] - bx, p[5 + d][1] - by), d))[1]] = _toward(bx, by, 2.5)
    return out


def legal(wx, wy, vx, vy):
    ax, ay = wx / DT - vx, wy / DT - vy
    a, top = hyp(ax, ay), C["maxAccel"] * DT
    if a > top:
        ax, ay = ax * top / a, ay * top / a
    nx, ny = vx + ax, vy + ay
    s = hyp(nx, ny)
    if s > C["maxSpeed"]:
        nx, ny = nx * C["maxSpeed"] / s, ny * C["maxSpeed"] / s
    return nx * DT, ny * DT


clamp = lambda v, lo, hi: min(hi, max(lo, v))


def look(now, before, a):
    x, y = now[a]
    g = sorted(hyp(q[0] - x, q[1] - y) for q in now[5:10])
    speed = 0 if before is None else hyp(x - before[a][0], y - before[a][1]) / DT
    return shot_chance(x, y, g[0], g[1], speed), g[0]


def simulate(script, style="real", team=30, runs=1, noise=0.0, seed=1, predict=None, strength=0.0):
    """predict(history [B,6,11,2] float32, team) -> [B,5,4]"""
    if style == "real" and predict is None:
        raise ValueError("The real defence needs the trained model loaded")
    paths = np.asarray(script["paths"], float)
    shot = next(a for a in script["actions"] if a["type"] == "shot")
    last = max(1, min(rnd(shot["t"] / DT), paths.shape[1] - 1))
    ps = sorted((a for a in script["actions"] if a["type"] == "pass" and a["t"] < shot["t"]), key=lambda a: a["t"])
    past = np.array([[*f["off"], *f["def"], f["ball"]] for f in script["past"][-H:]], np.float32)
    pos = np.zeros((runs, last + 1, 11, 2), np.float32)
    pos[:, 0] = past[-1]
    hist = np.repeat(past[None], runs, 0)
    match = match_up(past[-1].astype(float))
    R = [dict(r=Rng(seed + b * 7919), holder=script["holder"], flight=None, next=0, keep=1.0, lost=None, meter=[],
              wobble=[0.0] * 10, v=((past[-1] - past[-2])[5:10].astype(float) / DT).tolist()) for b in range(runs)]

    def lose(q, s, risk):
        q["keep"] *= 1 - risk
        if q["r"].next() < risk and q["lost"] is None:
            q["lost"] = s

    for s in range(last + 1):
        for b, q in enumerate(R):
            now = pos[b, s].astype(float)
            if q["flight"] and s >= q["flight"][3]:
                q["holder"], q["flight"] = q["flight"][1], None
            if not q["flight"] and q["next"] < len(ps) and rnd(ps[q["next"]]["t"] / DT) <= s < last:
                to = ps[q["next"]]["to"]
                q["next"] += 1
                if to != q["holder"]:
                    f = now[q["holder"]]
                    n = max(1, rnd(max(C["minPassTime"], hyp(*(f - paths[to, s])) / C["passSpeed"]) / DT))
                    end = min(s + n, last)
                    lose(q, s, pass_risk(*f, *paths[to, end], now[5:10]))
                    q["flight"] = (f, to, s, end)
            elif not q["flight"] and s > 0:
                lose(q, s, W["hold"] * DT)
            q["meter"].append(look(now, pos[b, s - 1].astype(float) if s else None, q["flight"][1] if q["flight"] else q["holder"])[0])
        if s == last:
            break
        out = predict(hist, team).astype(float) if style == "real" else None
        for b, q in enumerate(R):
            now, nxt, r = pos[b, s].astype(float), pos[b, s + 1], q["r"]
            pull = strength if out is not None else 0   # the learned defence, pulled towards man to man
            aim = targets("man" if out is not None else style, now, match) if out is None or pull else None
            marker = match.index(q["flight"][1] if q["flight"] else q["holder"]) if pull else -1   # only the shooter's man is pulled
            for d in range(5):
                x, y = now[5 + d]
                if out is not None:
                    wx, wy, sx, sy = out[b, d]
                    if d == marker:
                        wx += pull * ((aim[d][0] - x) * RULE_GAIN - wx)
                        wy += pull * ((aim[d][1] - y) * RULE_GAIN - wy)
                    if noise:
                        wx += math.exp(sx) * r.normal() * noise * C["defenceNoise"]
                        wy += math.exp(sy) * r.normal() * noise * C["defenceNoise"]
                else:
                    wx, wy = (aim[d][0] - x) * RULE_GAIN, (aim[d][1] - y) * RULE_GAIN
                    if noise:
                        wx += r.normal() * .35 * noise
                        wy += r.normal() * .35 * noise
                dx, dy = legal(wx, wy, *q["v"][d])
                nxt[5 + d] = clamp(x + dx, 0, 50), clamp(y + dy, 0, 50)
                q["v"][d] = [dx / DT, dy / DT]
            for w in range(10):
                if noise:
                    k = C["offenceNoiseKeep"]
                    q["wobble"][w] = q["wobble"][w] * k + r.normal() * noise * C["offenceNoise"] * math.sqrt(1 - k * k)
                nxt[w // 2, w % 2] = clamp(paths[w // 2, min(s + 1, paths.shape[1] - 1), w % 2] + q["wobble"][w], 0, 50 if w % 2 else 47)
            if q["flight"]:
                f, to, s0, s1 = q["flight"]
                nxt[10] = f + (nxt[to] - f) * min(1, (s + 1 - s0) / (s1 - s0))
            else:
                nxt[10] = nxt[q["holder"]]
        hist = np.concatenate([hist[:, 1:], pos[:, s + 1][:, None]], 1)

    done = []
    for b, q in enumerate(R):
        now = pos[b, last].astype(float)
        chance, gap = look(now, pos[b, last - 1].astype(float), q["holder"])
        x, y = now[q["holder"]]
        value, made = 3 if is_three(x, y) else 2, q["r"].next() < chance
        outcome = "turnover" if q["lost"] is not None else "made" if made else "missed"
        done.append(dict(frames=pos[b], steps=last + 1, outcome=outcome, points=value if outcome == "made" else 0, keep=q["keep"],
                         shot=chance, value=value, expected=q["keep"] * chance * value, shotAt=[x, y], openness=gap,
                         meter=q["meter"], lostAt=q["lost"]))
    return done
