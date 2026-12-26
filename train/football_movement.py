"""How ten defenders and a keeper move next: the basketball model's design, trained on football tracking.

python train/football_movement.py [steps]          train from scratch
python train/football_movement.py [steps] longer   carry on from the last weights with full three-second rollouts,
                                                   without which defenders slowly drift off the shooter
Players the camera could not see were guessed by the tracker, so guesses never count towards the loss or the score.
"""
import json, math, sys, time
import numpy as np, onnxruntime as ort, torch
from torch import nn
from data import ROOT
from football_odds import SC, TEST, VAL
from movement import DEV, H, LEAGUE, Movement, UNROLL

ROLES = (0,) * 10 + (1,) * 10 + (2, 3)   # attackers, defenders, keeper, ball
DEF = slice(10, 21)


def windows(ids):
    z = [np.load(SC / f"{i}.npz") for i in ids]
    return torch.tensor(np.concatenate([a["windows"] for a in z])).float(), torch.tensor(np.concatenate([a["seen"] for a in z])).float()


def rollout(m, x, steps):
    h, out = x[:, :H], []
    team = torch.full((len(x),), LEAGUE, device=x.device)
    for s in range(steps):
        p = m(h, team)
        at = h[:, -1, DEF] + p[..., :2]
        out.append((at, p))
        h = torch.cat([h[:, 1:], torch.cat([x[:, H + s, :10], at, x[:, H + s, 21:]], 1)[:, None]], 1)
    return out


def loss_of(m, x, seen, steps):
    total = 0
    for s, (at, p) in enumerate(rollout(m, x, steps)):
        w = seen[:, H + s] / seen[:, H + s].sum().clamp(1)
        err = x[:, H + s, DEF] - at
        if s == 0:
            total = total + ((.5 * (err / p[..., 2:].exp()) ** 2 + p[..., 2:]).mean(-1) * w).sum()
        total = total + (torch.sqrt((err ** 2).sum(-1) + .001) * w).sum() / steps
    return total


class Plain(nn.Module):
    def __init__(self, k): super().__init__(); self.k = k
    def forward(self, h, team):
        v = (h[:, -1, DEF] - h[:, -2, DEF]) * self.k
        return torch.cat([v, v * 0], -1)


@torch.no_grad()
def score(m, X, S):
    num, den = torch.zeros(UNROLL), torch.zeros(UNROLL)
    for x, s in zip(X.split(2048), S.split(2048)):
        x, s = x.to(DEV), s[:, H:].to(DEV)
        e = torch.linalg.norm(torch.stack([a for a, _ in rollout(m, x, UNROLL)], 1) - x[:, H:, DEF], dim=-1)
        num += (e * s).sum((0, 2)).cpu(); den += s.sum((0, 2)).cpu()
    e = num / den
    return {"1s": e[4].item(), "2s": e[9].item(), "3s": e[14].item(), "mean": e.mean().item()}


if __name__ == "__main__":
    count = int(sys.argv[1]) if len(sys.argv) > 1 else 5000
    longer = "longer" in sys.argv
    ids = [f.stem for f in sorted(SC.glob("*.npz"))]
    (X, S), (V, VS), (E, ES) = windows([i for i in ids if i not in TEST | VAL]), windows([i for i in ids if i in VAL]), windows([i for i in ids if i in TEST])
    print("windows", len(X), len(V), len(E), flush=True)
    torch.manual_seed(0)
    make = lambda: Movement(roles=ROLES, goal=[0., 34.])
    m = make().to(DEV)
    if longer:
        m.load_state_dict(torch.load(ROOT / "data/work/football.pt"))
    X, S = X.to(DEV), S.to(DEV)
    opt, best, t0 = torch.optim.AdamW(m.parameters(), 2e-3, weight_decay=.02), (9e9, None), time.time()
    for n in range(count):
        u = n / count
        for g in opt.param_groups:
            g["lr"] = (8e-4 if longer else 2e-3) * min(1, (n + 1) / 200) * (.5 + .5 * math.cos(math.pi * u)) + 1e-5
        i = torch.randint(len(X), (256,), device=DEV)
        x = X[i].clone()
        flip = torch.rand(len(x), device=DEV) < .5
        x[flip, ..., 1] = 68 - x[flip][..., 1]
        loss = loss_of(m, x, S[i], UNROLL if longer else 1 if u < .15 else 4 if u < .4 else 8)
        opt.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(m.parameters(), 1.0); opt.step()
        if (n + 1) % 500 == 0 or n + 1 == count:
            s = score(m, V, VS)
            print(f"step {n + 1} loss {loss.item():.3f} val mean {s['mean']:.3f} m, 3s {s['3s']:.2f} m, {time.time() - t0:.0f}s", flush=True)
            if s["mean"] < best[0]:
                best = (s["mean"], {k: v.detach().cpu().clone() for k, v in m.state_dict().items()})
    m.load_state_dict(best[1])
    r = {"stage": "longer rollouts" if longer else "from scratch", "steps": count, "minutes": round((time.time() - t0) / 60, 1), "parameters": sum(p.numel() for p in m.parameters()),
         "matches": {"train": len(ids) - len(TEST) - len(VAL), "validation": len(VAL), "test": len(TEST)}, "windows": [len(X), len(V), len(E)],
         "test_error_m": score(m, E, ES), "baselines": {"still": score(Plain(0), E, ES), "same speed": score(Plain(1), E, ES)}}
    json.dump(r, open(ROOT / "train/results_football_movement.json", "w"), indent=1)
    print(json.dumps(r, indent=1))
    m = m.cpu().eval()
    torch.save(m.state_dict(), ROOT / "data/work/football.pt")
    out = ROOT / "web/public/model/football.onnx"
    x, t = E[:3, :H], torch.full((3,), LEAGUE)
    torch.onnx.export(m, (x, t), out, input_names=["history", "team"], output_names=["step"], dynamo=False, opset_version=17,
                      dynamic_axes={"history": {0: "b"}, "team": {0: "b"}, "step": {0: "b"}})
    run = ort.InferenceSession(str(out))
    x, t = E[:100, :H], torch.full((100,), LEAGUE)
    gap = np.abs(run.run(None, {"history": x.numpy(), "team": t.numpy()})[0] - m(x, t).detach().numpy()).max()
    assert gap < 1e-3, gap
    print(f"exported {out.stat().st_size / 1e3:.0f} KB, matches PyTorch")
