"""The two checks that decide whether the simulator is fit to ship. Held-out games only.

1. Replay unedited possessions against the learned defence: does it give up points at the real rate?
2. Move one attacker: do defenders answer, and mostly the nearest one?

python train/evaluate.py [possessions] [split] [strength ...]
With no strengths it scores the app's Easy, Normal and Hard, and on the test split writes results_simulator.json.
Tune strengths on the val split only.
"""
import json, sys
import numpy as np, onnxruntime as ort
from data import C, ROOT, games, passes
sys.path.insert(0, str(ROOT / "server"))
from engine import DT, H, look, simulate

opts = ort.SessionOptions(); opts.intra_op_num_threads = 1
S = ort.InferenceSession(str(ROOT / "web/public/model/movement.onnx"), opts)
predict = lambda h, team: S.run(None, {"history": h, "team": np.full(len(h), team, np.int64)})[0]
N = int(sys.argv[1]) if len(sys.argv) > 1 else 400
SPLIT = sys.argv[2] if len(sys.argv) > 2 else "test"
rng = np.random.default_rng(3)


def script(f, p, ps, start):
    at = lambda i: f[int(np.clip(i, 0, len(f) - 1)), :, :2]
    past = [at(start - (H - 1 - h) * 2) for h in range(H)]
    n = max(2, int((p["release"] - start) / 2 + .5) + 1)
    who = ps[0][2] if ps else p["shooter"]
    for a, b, i, j in ps:
        if a < start:
            who = j
    return {"paths": [[at(start + 2 * s)[k].tolist() for s in range(n)] for k in range(5)],
            "past": [{"off": x[:5].tolist(), "def": x[5:10].tolist(), "ball": x[10].tolist()} for x in past], "holder": who,
            "actions": [{"t": (a - start) / 10, "type": "pass", "to": j} for a, b, i, j in ps if a >= start] + [{"t": (p["release"] - start) / 10, "type": "shot"}]}


pool = []
for _, F, st, plays, _ in games(SPLIT):
    for i, p in enumerate(plays):
        if p["result"] == "turnover" or p["release"] < 45 or p["actor"] not in p["players"][:5]:
            continue
        p["shooter"] = p["players"].index(p["actor"])
        f = F[st[i]:st[i + 1]].astype(float); ps = passes(f, p["release"])
        if (ps and (ps[-1][3] != p["shooter"] or any(a[3] != b[2] for a, b in zip(ps, ps[1:])) or any(b - a > 15 for a, b, *_ in ps))):
            continue
        pool.append((f, p, ps))
pick = [pool[i] for i in rng.permutation(len(pool))[:N]]


def measure(strength):
    real, seen, sim, gap_real, gap_sim, near, far, lost, err = [], [], [], [], [], [], [], [], []
    for f, p, ps in pick:
        start = p["release"] - 40
        team = 30   # an average defence, as the app uses: knowing the team did not lower the error
        s = script(f, p, ps, start)
        a = simulate(s, "real", team, 1, 0, 1, predict, strength)[0]
        r = p["release"]
        c, g = look(f[r, :, :2], f[max(r - 2, 0), :, :2], p["shooter"])
        v = 3 if p["three"] else 2
        real.append(v * (p["result"] == "made")); seen.append(c * v); sim.append(a["shot"] * a["value"]); gap_real.append(g); gap_sim.append(a["openness"]); lost.append(1 - a["keep"])
        if a["steps"] > 15 and start >= 0:   # defender error three seconds in
            err.append(np.linalg.norm(a["frames"][15, 5:10] - f[start + 30, 5:10, :2], axis=1).mean())
        # push an off-ball attacker 12 feet over the first 1.6 seconds
        k = next(k for k in range(5) if k not in (p["shooter"], s["holder"]))
        q = json.loads(json.dumps(s)); d = 12 if s["paths"][k][0][1] < 25 else -12
        for t, xy in enumerate(q["paths"][k]):
            xy[1] = float(np.clip(xy[1] + d * min(1, t / 8), 1, 49))
        b = simulate(q, "real", team, 1, 0, 1, predict, strength)[0]
        moved = np.linalg.norm(a["frames"][-1, 5:10] - b["frames"][-1, 5:10], axis=1)
        order = np.linalg.norm(a["frames"][0, 5:10] - a["frames"][0, k], axis=1).argsort()
        near.append(moved[order[0]]); far.append(moved[order[-1]])
    se = np.std(real) / np.sqrt(len(real))
    out = {"possessions": len(pick), "real_points_per_shot": np.mean(real), "standard_error": se, "shot_model_on_real_positions": np.mean(seen),
           "shot_model_on_simulated_defence": np.mean(sim), "shooter_space_real_ft": np.mean(gap_real), "shooter_space_simulated_ft": np.mean(gap_sim),
           "chance_ball_lost": np.mean(lost), "expected_points_after_losses": np.mean(np.array(sim) * (1 - np.array(lost))),
           "defender_error_3s_ft": np.mean(err), "nearest_defender_moves_ft": np.mean(near), "farthest_defender_moves_ft": np.mean(far)}
    out = {k: round(float(v), 3) for k, v in out.items()}
    out["gate_points"] = abs(out["shot_model_on_simulated_defence"] - out["shot_model_on_real_positions"]) < .06
    out["gate_reacts"] = out["nearest_defender_moves_ft"] > 3 and out["nearest_defender_moves_ft"] > 1.5 * out["farthest_defender_moves_ft"]
    return out


if len(sys.argv) > 3:
    for k in map(float, sys.argv[3:]):
        print(SPLIT, k, json.dumps(measure(k)), flush=True)
else:
    levels = {name: measure(k) for name, k in C["strength"]["basketball"].items()}
    print(json.dumps(levels, indent=1))
    if SPLIT == "test":
        json.dump({**levels["easy"], "levels": levels}, open(ROOT / "train/results_simulator.json", "w"), indent=1)
