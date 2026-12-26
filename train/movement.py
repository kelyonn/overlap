"""Where do defenders go next? Trains and compares movement models.

python train/movement.py <graph|transformer|jepa> [steps]
Input: 6 samples (1 s) of all 11 bodies. Output: each defender's next 0.2 s step, with spread.
"""
import json, math, sys, time
import numpy as np, torch
from torch import nn
from data import C, ROOT, games

H, DT = C["history"], C["dt"]
DEV = "mps" if torch.backends.mps.is_available() else "cpu"
LEAGUE = len(C["teams"])
UNROLL, LEARN = 15, 8   # steps scored, steps trained through
D, LAYERS = 64, 2


def windows(split, stride):
    """[n, H+UNROLL, 11, 2] at 5 Hz, ending no later than the release; plus the defending team."""
    X, T = [], []
    for _, F, st, plays, _ in games(split):
        for i, p in enumerate(plays):
            f = F[st[i]:st[i] + p["release"] + 1, :, :2]
            for phase in (0, 1):
                g = f[phase::2]
                for s in range(phase * stride // 2, len(g) - H - UNROLL + 1, stride):
                    X.append(g[s:s + H + UNROLL])
                    T.append(C["teams"].index(p["def"]) if p["def"] in C["teams"] else LEAGUE)
    return torch.tensor(np.array(X, np.float16)), torch.tensor(T)   # good to 0.03 ft, half the memory


class Block(nn.Module):
    def __init__(self, d, graph):
        super().__init__()
        self.n1, self.n2, self.graph = nn.LayerNorm(d), nn.LayerNorm(d), graph
        if graph:
            self.edge = nn.Sequential(nn.Linear(2 * d + 3, d), nn.GELU(), nn.Linear(d, d))
        else:
            self.q, self.o, self.geo = nn.Linear(d, 3 * d), nn.Linear(d, d), nn.Linear(3, 4)
        self.f = nn.Sequential(nn.Linear(d, 2 * d), nn.GELU(), nn.Linear(2 * d, d))

    def forward(self, x, rel):
        h = self.n1(x)
        B, N, D = h.shape
        if self.graph:
            a, b = h[:, :, None].expand(B, N, N, D), h[:, None].expand(B, N, N, D)
            x = x + self.edge(torch.cat([a, b, rel], -1)).mean(2)
        else:
            q, k, v = self.q(h).reshape(B, N, 3, 4, D // 4).permute(2, 0, 3, 1, 4).unbind(0)
            w = q @ k.transpose(-1, -2) / math.sqrt(D // 4) + self.geo(rel).permute(0, 3, 1, 2)
            x = x + self.o((w.softmax(-1) @ v).transpose(1, 2).reshape(B, N, D))
        return x + self.f(self.n2(x))


class Movement(nn.Module):
    def __init__(self, graph=False, d=D, layers=LAYERS, roles=(0,) * 5 + (1,) * 5 + (2,), goal=C["hoop"]):
        super().__init__()
        self.n = len(roles)   # bodies, ball last; the defenders are every body between the attackers (role 0) and the ball
        self.a = roles.count(0)
        self.inp = nn.Linear(H * 2 + (H - 1) * 2 + 4, d)
        self.role, self.team = nn.Embedding(len(set(roles)), d), nn.Embedding(LEAGUE + 1, d)
        self.blocks = nn.ModuleList(Block(d, graph) for _ in range(layers))
        self.norm, self.out = nn.LayerNorm(d), nn.Linear(d, 4)
        nn.init.zeros_(self.out.weight); nn.init.zeros_(self.out.bias)
        self.register_buffer("roles", torch.tensor(roles))
        self.register_buffer("hoop", torch.tensor(goal))

    def encode(self, h, team, hide=None):
        B = h.shape[0]
        now = h[:, -1]
        track = (h - now[:, None]).permute(0, 2, 1, 3).reshape(B, self.n, H * 2) / 5
        vel = (h[:, 1:] - h[:, :-1]).permute(0, 2, 1, 3).reshape(B, self.n, (H - 1) * 2)
        x = self.inp(torch.cat([track, vel, (now - self.hoop) / 25, (now - now[:, -1:]) / 25], -1))
        diff = (now[:, :, None] - now[:, None]) / 25
        rel = torch.cat([diff, (diff ** 2).sum(-1, keepdim=True).add(1e-6).sqrt()], -1)
        if hide is not None:
            x, rel = torch.where(hide[..., None], torch.zeros_like(x), x), rel * (~(hide[:, :, None] | hide[:, None])).unsqueeze(-1)
        x = x + self.role(self.roles) + self.team(team)[:, None]
        for b in self.blocks:
            x = b(x, rel)
        return self.norm(x)

    def forward(self, h, team):
        d = slice(self.a, self.n - 1)
        o = self.out(self.encode(h, team)[:, d])
        # a correction to carrying on at the current speed
        return torch.cat([h[:, -1, d] - h[:, -2, d] + o[..., :2], o[..., 2:].clamp(-5, 1.5) - 1.5], -1)


def rollout(model, x, team, steps):
    """Closed loop: attackers and ball follow the truth, defenders live with their own mistakes."""
    h, out = x[:, :H].clone(), []
    for s in range(steps):
        p = model(h, team)
        out.append(p)
        nxt = torch.cat([x[:, H + s, :5], h[:, -1, 5:10] + p[..., :2], x[:, H + s, 10:]], 1)
        h = torch.cat([h[:, 1:], nxt[:, None]], 1)
        out[-1] = (nxt[:, 5:10], p)
    return out


def loss_of(model, x, team, steps):
    total = 0
    for s, (at, p) in enumerate(rollout(model, x, team, steps)):
        err = x[:, H + s, 5:10] - at
        if s == 0:
            total = total + (.5 * (err / p[..., 2:].exp()) ** 2 + p[..., 2:]).mean()
        total = total + torch.sqrt((err ** 2).sum(-1) + .01).mean() / steps
    return total


class Still(nn.Module):
    """Baselines: stand still, or keep going at the current speed."""
    def __init__(self, k): super().__init__(); self.k = k
    def forward(self, h, team):
        return torch.cat([(h[:, -1, 5:10] - h[:, -2, 5:10]) * self.k, torch.zeros_like(h[:, -1, 5:10])], -1)


@torch.no_grad()
def score(model, x, team):
    e = [torch.linalg.norm(torch.stack([a for a, _ in rollout(model, b.to(DEV).float(), t.to(DEV), UNROLL)], 1) - b[:, H:, 5:10].to(DEV).float(), dim=-1).mean((0, 2)).cpu() * len(b)
         for b, t in zip(x.split(4096), team.split(4096))]
    e = torch.stack(e).sum(0) / len(x)
    return {"0.2s": e[0].item(), "1s": e[4].item(), "2s": e[9].item(), "3s": e[14].item(), "mean": e.mean().item()}


def flip_some(x):
    """The court is symmetric, so mirror half of each batch."""
    m = torch.rand(len(x), 1, 1, device=x.device) < .5
    return torch.stack([x[..., 0], torch.where(m, 50 - x[..., 1], x[..., 1])], -1)


def pretrain(model, X, T, count):
    """Play-JEPA: hide some players and predict what a slow copy of the encoder makes of them."""
    import copy
    slow, guess = copy.deepcopy(model).requires_grad_(False), nn.Sequential(nn.Linear(D, 2 * D), nn.GELU(), nn.Linear(2 * D, D)).to(DEV)
    opt = torch.optim.AdamW([*model.parameters(), *guess.parameters()], 1e-3)
    for _ in range(count):
        i = torch.randint(len(X), (512,))
        x, t = flip_some(X[i].to(DEV).float()), T[i].to(DEV)
        s = int(torch.randint(0, UNROLL, (1,)))
        hide = torch.rand(len(x), 11, device=DEV) < .35
        want = nn.functional.layer_norm(slow.encode(x[:, s:s + H], t), (D,))
        got = guess(model.encode(x[:, s:s + H], t, hide))
        loss = nn.functional.smooth_l1_loss(got[hide], want[hide])
        opt.zero_grad(); loss.backward(); opt.step()
        with torch.no_grad():
            for a, b in zip(slow.parameters(), model.parameters()):
                a.lerp_(b, .004)
    spread = want.reshape(-1, D).std(0).mean().item()
    print(f"pretrained {count} steps, loss {loss.item():.4f}, target spread {spread:.3f} (near 0 would mean collapse)", flush=True)


def train(kind, count, X, T, V, VT):
    torch.manual_seed(0)
    m = Movement(kind == "graph").to(DEV)
    if kind == "jepa":
        pretrain(m, X, T, count)   # extra steps: the supervised steps below are the same for every kind
    opt = torch.optim.AdamW(m.parameters(), 2e-3, weight_decay=.01)
    best = (9e9, None)
    for n in range(count):
        u = n / count
        for g in opt.param_groups:
            g["lr"] = 2e-3 * min(1, (n + 1) / 200) * (.5 + .5 * math.cos(math.pi * u)) + 1e-5
        i = torch.randint(len(X), (256,))
        t = T[i].clone(); t[torch.rand(len(t)) < .15] = LEAGUE   # so "average defence" is learned too
        steps = 1 if u < .15 else 4 if u < .5 else LEARN
        loss = loss_of(m, flip_some(X[i].to(DEV).float()), t.to(DEV), steps)
        opt.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(m.parameters(), 1.0); opt.step()
        if (n + 1) % 500 == 0 or n + 1 == count:
            s = score(m, V[:8192], VT[:8192])
            print(f"{kind} step {n + 1} loss {loss.item():.3f} val mean {s['mean']:.3f} ft, 3s {s['3s']:.2f} ft", flush=True)
            if s["mean"] < best[0]:
                best = (s["mean"], {k: v.detach().cpu().clone() for k, v in m.state_dict().items()})
    m.load_state_dict(best[1])
    return m, best[0]


if __name__ == "__main__":
    kind, count = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 3000
    cache = ROOT / "data/work/windows.pt"
    if not cache.exists():
        torch.save([*windows("train", 8), *windows("val", 12), *windows("test", 12)], cache)
    X, T, V, VT, E, ET = torch.load(cache)
    print("windows", len(X), len(V), len(E), flush=True)
    if kind == "prepare":
        print({"still": score(Still(0), E, ET), "same speed": score(Still(1), E, ET)}); sys.exit()
    t0 = time.time()
    m, val = train(kind, count, X, T, V, VT)
    r = {"kind": kind, "steps": count, "minutes": round((time.time() - t0) / 60, 1), "validation_error_ft": val, "parameters": sum(p.numel() for p in m.parameters()),
         "test_error_ft": score(m, E, ET), "test_error_ft_no_team": score(m, E, torch.full_like(ET, LEAGUE)),
         "baselines": {"still": score(Still(0), E, ET), "same speed": score(Still(1), E, ET)}}
    torch.save(m.state_dict(), ROOT / f"data/work/{kind}.pt")
    json.dump(r, open(ROOT / f"train/results_{kind}.json", "w"), indent=1)
    print(json.dumps(r, indent=1))
