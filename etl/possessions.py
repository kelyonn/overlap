"""One raw SportVU game -> half-court possessions at 10 Hz.

Output arrays use one frame of reference: feet, attacking basket at (5.25, 25),
x runs 0 (baseline) to 47 (half-court line). Entity order: 5 attackers, 5 defenders, ball.
"""
import csv, json, pathlib, re, sys
import numpy as np

HZ = 10
HOOP = np.array([5.25, 25.0])
MAX_LEAD = 14.0   # seconds kept before the release
MIN_LEAD = 2.0
KIND = {"1": "made", "2": "missed", "5": "turnover"}


MOMENT = re.compile(rb"\[(\d+),(\d{12,14}),([\d.]+),([\d.]+|null),null,\[(\[[^\]]*\](?:,\[[^\]]*\])*)\]\]")


def load(path):
    """(header, moments by quarter), without building the whole file as Python objects.

    A raw file is about 100 MB and two thirds of its frames are repeats, so repeats are
    skipped before they are parsed. Keeps frames holding exactly a ball and ten players.
    """
    raw = pathlib.Path(path).read_bytes()
    header = json.loads(raw[:raw.index(b'"moments"')] + b'"moments":[]}]}')
    seen = {}
    for m in MOMENT.finditer(raw):
        key = (int(m[1]), int(m[2]))
        if key in seen:
            continue
        v = np.array(re.sub(rb"[\[\]]", b"", m[5]).split(b","), dtype=float)
        if len(v) != 55 or v[0] != -1:
            continue
        seen[key] = (float(m[3]), None if m[4] == b"null" else float(m[4]), v.reshape(11, 5))
    quarters = {}
    for (q, ms) in sorted(seen):
        quarters.setdefault(q, []).append((ms, *seen[(q, ms)]))
    return header, quarters


def quarter_arrays(rows):
    t = np.array([r[0] for r in rows]) / 1000.0
    clock = np.array([r[1] for r in rows])
    sc = np.array([np.nan if r[2] is None else r[2] for r in rows])
    ents = np.array([r[3] for r in rows])
    ball = ents[:, 0, 2:5]
    teams, ids, pos = ents[:, 1:, 0].astype(int), ents[:, 1:, 1].astype(int), ents[:, 1:, 2:4]
    return t, clock, sc, ball, ids, teams, pos


def flip(xy):
    out = xy.copy()
    out[..., 0], out[..., 1] = 94 - xy[..., 0], 50 - xy[..., 1]
    return out


def find_shot(t, clock, ball, pos, ids, shooter, c, made):
    """(release, rim) frame indices, or None when they cannot be found."""
    win = np.where((clock <= c + 5) & (clock >= c - 3))[0]
    if len(win) < 10:
        return None
    hoops = np.array([[5.25, 25.0], [88.75, 25.0]])
    d = np.linalg.norm(ball[win, None, :2] - hoops, axis=2).min(1)
    hit = win[(d < 2.0) & (ball[win, 2] > 8.0)]
    if not len(hit):
        # Blocks and airballs never touch the rim. Dropping them would lose misses only.
        if made:
            return None
        near = [i for i in win if clock[i] >= c and shooter in ids[i] and ball[i, 2] < 9.5
                and np.linalg.norm(pos[i, np.argmax(ids[i] == shooter)] - ball[i, :2]) < 2.5]
        return (near[-1], min(near[-1] + 12, len(t) - 1)) if near else None
    # play-by-play clocks are logged at or just after the rim, so take the nearest contact
    rim = hit[np.argmin(np.abs(clock[hit] - c))]
    while rim - 1 in set(hit):
        rim -= 1
    for i in range(rim, max(rim - 75, 0), -1):
        who = np.where(ids[i] == shooter)[0]
        if not len(who):
            return None
        if np.linalg.norm(pos[i, who[0]] - ball[i, :2]) < 2.5 and ball[i, 2] < 9.5:
            return i, rim
    return None


def cut(q, arrays, release, end, offence, meta):
    t, clock, sc, ball, ids, teams, pos = arrays
    right = ball[end, 0] > 47
    b = ball.copy()
    if right:
        b[:, :2] = flip(ball[:, :2])
    p = flip(pos) if right else pos
    start = release
    while (start > 0 and t[start] - t[start - 1] < 0.12 and t[release] - t[start - 1] <= MAX_LEAD
           and b[start - 1, 0] < 47 and set(ids[start - 1]) == set(ids[release])):
        start -= 1
    if t[release] - t[start] < MIN_LEAD:
        return None
    stop = end
    while stop + 1 < len(t) and t[stop + 1] - t[stop] < 0.12 and t[stop + 1] - t[end] <= 0.5:
        stop += 1
    seg = slice(start, stop + 1)
    if (np.diff(t[seg]) > 0.12).any() or (np.diff(t[seg]) <= 0).any():
        return None
    order = [int(i) for i in ids[release][teams[release] == offence]] + \
            [int(i) for i in ids[release][teams[release] != offence]]
    if (teams[release] == offence).sum() != 5:
        return None
    grid = np.arange(t[start], t[stop], 1 / HZ)
    out = np.zeros((len(grid), 11, 3), np.float32)
    for k, pid in enumerate(order):
        col = np.argmax(ids[seg] == pid, axis=1)
        xy = p[seg][np.arange(stop + 1 - start), col]
        for a in range(2):
            out[:, k, a] = np.interp(grid, t[seg], xy[:, a])
    for a in range(3):
        out[:, 10, a] = np.interp(grid, t[seg], b[seg][:, a])
    if np.abs(np.diff(out[:, :10, :2], axis=0)).max() > 4.5:   # over 45 ft/s: a tracking jump
        return None
    r = min(int(round((t[release] - t[start]) * HZ)), len(grid) - 1)
    return out, {**meta, "quarter": int(q), "clock": round(float(clock[start]), 1),
                 "shotClock": None if np.isnan(sc[start]) else round(float(sc[start]), 1),
                 "players": order, "release": r, "end": min(int(round((t[end] - t[start]) * HZ)), len(grid) - 1)}


def possessions(game, moments, pbp):
    abbr = {}
    names = {}
    e = game["events"][0]
    for side in ("home", "visitor"):
        abbr[e[side]["teamid"]] = e[side]["abbreviation"]
        for p in e[side]["players"]:
            names[p["playerid"]] = [f'{p["firstname"]} {p["lastname"]}'.strip(), p["jersey"], p["position"]]
    quarters = {q: quarter_arrays(r) for q, r in moments.items()}
    frames, metas, last_score, tried = [], [], "0 - 0", 0
    for row in pbp:
        kind = KIND.get(row["EVENTMSGTYPE"])
        score_before = last_score
        last_score = row["SCORE"] or last_score
        q = int(row["PERIOD"])
        if not kind or q not in quarters or not row["PLAYER1_TEAM_ID"]:
            continue
        tried += 1
        m, s = row["PCTIMESTRING"].split(":")
        c, who, team = int(m) * 60 + int(s), int(row["PLAYER1_ID"]), int(float(row["PLAYER1_TEAM_ID"]))
        A = quarters[q]
        text = row["HOMEDESCRIPTION"] + row["VISITORDESCRIPTION"]
        if team not in abbr:
            continue
        if kind == "turnover":
            near = np.where(np.abs(A[1] - (c + 1)) < 0.5)[0]
            if not len(near):
                continue
            release = end = int(near[0])
        else:
            hit = find_shot(A[0], A[1], A[3], A[6], A[4], who, c, kind == "made")
            if not hit:
                continue
            release, end = hit
        got = cut(q, A, release, end, team, {
            "game": game["gameid"], "date": game["gamedate"], "event": int(row["EVENTNUM"]),
            "off": abbr[team], "def": next(a for i, a in abbr.items() if i != team),
            "home": abbr[e["home"]["teamid"]], "score": score_before,
            "result": kind, "three": "3PT" in text, "actor": who, "text": text})
        if got:
            frames.append(got[0])
            metas.append(got[1])
    return frames, metas, names, tried


def save(raw_json, events_csv, out):
    game, moments = load(raw_json)
    with open(events_csv, newline="") as f:
        frames, metas, names, tried = possessions(game, moments, list(csv.DictReader(f)))
    if not frames:
        return 0, tried
    starts = np.cumsum([0] + [len(f) for f in frames])
    np.savez_compressed(out, frames=np.concatenate(frames).astype(np.float32), starts=starts,
                        meta=json.dumps({"plays": metas, "names": names}))
    return len(frames), tried


if __name__ == "__main__":
    print("kept %d of %d events" % save(*sys.argv[1:4]))
