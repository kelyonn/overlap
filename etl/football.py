"""One SkillCorner match -> data/work/football/<id>.npz, at 10 Hz.

One frame of reference for every attack: metres, x = distance from the goal line being attacked,
y = 0 to 68 from the attacker's left, so the goal is at (0, 34). Turned, never mirrored.
Body order: 10 outfield attackers, 10 outfield defenders, the defending keeper, ball.
"""
import csv, json, pathlib, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / "data/raw/football/sc/data/matches"
OUT = ROOT / "data/work/football"
L, W = 105.0, 68.0


def load(mid):
    m = json.load(open(RAW / mid / f"{mid}_match.json"))
    ids = {p["id"]: i for i, p in enumerate(m["players"])}
    lines = [json.loads(s) for s in open(RAW / mid / f"{mid}_tracking_extrapolated.jsonl")]
    n = max(j["frame"] for j in lines) + 1
    xy, seen = np.full((n, len(ids), 2), np.nan, np.float32), np.zeros((n, len(ids)), bool)
    ball, period = np.full((n, 3), np.nan, np.float32), np.zeros(n, int)
    # every pitch is stretched to 105 x 68, so the goals and boxes line up
    sx, sy = L / m["pitch_length"], W / m["pitch_width"]
    for j in lines:
        f, b = j["frame"], j["ball_data"]
        period[f] = j["period"] or 0
        if b.get("x") is not None:
            ball[f] = b["x"] * sx, b["y"] * sy, b["z"] or 0
        for p in j["player_data"]:
            k = ids.get(p["player_id"])
            if k is not None:
                xy[f, k], seen[f, k] = (p["x"] * sx, p["y"] * sy), p["is_detected"]
    return m, ids, xy, seen, ball, period


def turn(a, right):
    """Raw centre-origin metres -> attacking frame. `right` means the attack goes towards +x."""
    s = 1 if right else -1
    out = a.copy()
    out[..., 0], out[..., 1] = L / 2 - s * a[..., 0], W / 2 - s * a[..., 1]
    return out


def attack(M, team, right, a, b):
    """Frames a..b in body order, or None if the two teams cannot be followed all the way through."""
    m, _, xy, seen, ball, _ = M
    pl = m["players"]
    here = [i for i in range(len(pl)) if not np.isnan(xy[a:b + 1, i, 0]).any()]
    keeper = lambda i: pl[i]["player_role"]["acronym"] == "GK"
    off = [i for i in here if pl[i]["team_id"] == team and not keeper(i)]
    dfn = [i for i in here if pl[i]["team_id"] != team and not keeper(i)]
    gk = [i for i in here if pl[i]["team_id"] != team and keeper(i)]
    if len(off) != 10 or len(dfn) != 10 or len(gk) != 1:
        return None
    who = off + dfn + gk
    f = np.zeros((b + 1 - a, 22, 3), np.float32)
    f[:, :21, :2] = turn(xy[a:b + 1][:, who], right)
    if np.abs(np.diff(f[:, :21, :2], axis=0)).max() > 1.3:   # over 13 m/s: the tracker swapped someone
        return None
    c = ball[a:b + 1]
    ok = ~np.isnan(c[:, 0])
    if ok.mean() < .5:
        return None
    t = np.arange(len(c))
    c = np.stack([np.interp(t, t[ok], c[ok, k]) for k in range(3)], 1)
    f[:, 21] = turn(c, right)
    return f, seen[a:b + 1][:, who], who


def match(mid):
    M = load(mid)
    m, ids, period = M[0], M[1], M[5]
    rows = [r for r in csv.DictReader(open(RAW / mid / f"{mid}_dynamic_events.csv")) if r["event_type"] == "player_possession"]
    chains, cur = [], []
    for r in rows:
        r["a"], r["b"], r["team"], r["who"] = int(r["frame_start"]), int(r["frame_end"]), int(r["team_id"]), int(r["player_id"])
        # one team keeping the ball: same side, no stoppage, at most 4 s between touches
        if cur and (r["team"] != cur[-1]["team"] or r["period"] != cur[-1]["period"] or r["a"] - cur[-1]["b"] > 40 or cur[-1]["game_interruption_after"]):
            chains.append(cur); cur = []
        cur.append(r)
    chains.append(cur)
    abbr = {m[s]["id"]: m[s]["acronym"] for s in ("home_team", "away_team")}
    names = {m[s]["acronym"]: m[s]["short_name"] for s in ("home_team", "away_team")}
    W_, S_, plays, frames, passes, holds, side, aimless = [], [], [], [], [], [], [], 0
    for ch in chains:
        team, right = ch[0]["team"], ch[0]["attacking_side"] == "left_to_right"
        # training windows: any stretch of possession in the attacking half
        a, b = ch[0]["a"], ch[-1]["b"]
        for s in range(max(a - 10, 0), b - 40 + 1, 8):
            got = attack(M, team, right, s, s + 40) if period[s] == period[s + 40] else None
            if got and got[0][:, 21, 0].max() < 65:
                W_.append(got[0][::2, :, :2].astype(np.float16)); S_.append(got[1][::2, 10:21])
        for r in ch:
            got = attack(M, team, right, r["a"], r["b"]) if r["b"] > r["a"] else None
            if not got or r["who"] not in ids or ids[r["who"]] not in got[2][:10]:
                continue
            f, _, who = got
            k = who.index(ids[r["who"]])
            if f[-1, k, 0] > 65:
                continue
            side.append((r["player_position"], float(f[-1, k, 1])))
            near = np.linalg.norm(f[::2, 10:21, :2] - f[::2, k:k + 1, :2], axis=2).min(1)
            holds += [(float(g), 0) for g in near[:-1]] + [(float(near[-1]), int(r["end_type"] == "possession_loss"))]
            to = int(float(r["player_targeted_id"])) if r["player_targeted_id"] else None
            aimless += r["end_type"] == "pass" and r["pass_outcome"] == "unsuccessful" and to not in ids
            if r["end_type"] == "pass" and r["pass_outcome"] in ("successful", "unsuccessful") and to in ids and ids[to] in who[:10]:
                # a lost pass has no reception point, so every pass is aimed where its target stood as it left
                j = who.index(ids[to])
                passes.append((*f[-1, k, :2], *f[-1, j, :2], r["high_pass"] == "True", r["pass_outcome"] == "unsuccessful", *f[-1, 10:21, :2].ravel()))
        shot = ch[-1]
        if shot["end_type"] != "shot" or shot["is_header"] == "True":
            continue
        end = shot["b"]
        first = next((i for i in range(len(ch)) if ch[i]["a"] >= end - 120), len(ch) - 1)
        start = max(ch[first]["a"], end - 120)
        got = attack(M, team, right, start, end + 6)
        if not got or end - start < 25:
            continue
        f, det, who = got
        idx = [who.index(ids[r["who"]]) if r["who"] in ids and ids[r["who"]] in who[:10] else -1 for r in ch[first:]]
        if min(idx) < 0 or f[:, 21, 0].max() > 70:
            continue
        ps, bad = [], False
        for (p, i), (q, j) in zip(zip(ch[first:], idx), zip(ch[first + 1:], idx[1:])):
            if i != j:
                bad |= p["end_type"] != "pass" or q["a"] <= p["b"]
                ps.append((p["b"] - start, q["a"] - start, i, j))
        if bad:
            continue
        home = team == m["home_team"]["id"]
        foe = next(t for t in abbr if t != team)
        sc = [int(float(shot["team_score"])), int(float(shot["opponent_team_score"]))]
        plays.append({"id": f"f{mid}-{end}", "off": abbr[team], "def": abbr[foe], "home": abbr[m["home_team"]["id"]], "date": m["date_time"][:10],
                      "quarter": int(shot["period"]), "clock": int(shot["minute_start"]) * 60 + int(shot["second_start"]),
                      "score": " - ".join(map(str, sc[::-1] if home else sc)),   # away first, as in the basketball files
                      "result": "made" if shot["lead_to_goal"] == "True" else "missed", "shooter": idx[-1], "release": end - start, "holder": idx[0], "passes": ps,
                      "phase": shot["team_in_possession_phase_type"], "seen": round(float(det[:, :].mean()), 3), "seenShooter": round(float(det[:, idx[-1]].mean()), 3),
                      "players": [[pl["short_name"].strip(), str(pl["number"]), pl["player_role"]["acronym"]] for pl in (m["players"][i] for i in who)]})
        frames.append(f)
    OUT.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(OUT / f"{mid}.npz", windows=np.array(W_, np.float16).reshape(-1, 21, 22, 2), seen=np.array(S_, bool).reshape(-1, 21, 11),
                        frames=np.concatenate(frames) if frames else np.zeros((0, 22, 3), np.float32), starts=np.cumsum([0] + [len(f) for f in frames]),
                        passes=np.array(passes, np.float32), holds=np.array(holds, np.float32), meta=json.dumps({"plays": plays, "names": names, "side": side, "aimless": int(aimless)}))
    shots = sum(r["end_type"] == "shot" for r in rows)
    return mid, len(W_), len(passes), len(holds), shots, len(plays), float(np.mean(S_)) if S_ else 0


if __name__ == "__main__":
    ids = sys.argv[1:] or sorted(p.name for p in RAW.iterdir() if p.is_dir())
    with ProcessPoolExecutor(5) as ex:
        for r in ex.map(match, ids):
            print("%s  windows %d  passes %d  holds %d  shots %d  kept %d  defenders on camera %.2f" % r, flush=True)
