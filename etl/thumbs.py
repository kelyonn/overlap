"""Write web/public/thumbs.json: the last 4.5 seconds of each library play as five SVG paths, for the play lists."""
import json
from pathlib import Path

WEB = Path(__file__).parents[1] / "web/public"
BODIES = 23

out = {}
for card in json.loads((WEB / "plays/index.json").read_text()):
    play = json.loads((WEB / f"plays/{card['id']}.json").read_text())
    frames, now = [], [0] * BODIES
    for i in range(0, len(play["d"]), BODIES):
        now = [a + b for a, b in zip(now, play["d"][i:i + BODIES])]
        frames.append(now)
    end = play["release"]
    picks = [frames[f] for f in range(max(0, end - 45), end, 5)] + [frames[end]]
    # sideways first: the hoop is at the top of every drawing
    out[card["id"]] = ["M" + "L".join(f"{f[k * 2 + 1] / 10:.0f} {f[k * 2] / 10:.0f}" for f in picks) for k in range(5)]
assert all(len(v) == 5 for v in out.values())
(WEB / "thumbs.json").write_text(json.dumps(out, separators=(",", ":")))
print(len(out), "drawings")
