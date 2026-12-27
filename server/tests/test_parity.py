"""The Python engine must match the browser engine, run for run. Regenerate the cases with `npm test` in web/."""
import json, pathlib, sys
import numpy as np, pytest
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from engine import simulate

DATA = json.loads((pathlib.Path(__file__).parent / "parity.json").read_text())


def fake(h, team):
    out = np.zeros((len(h), 5, 4), np.float32)
    out[..., :2] = (h[:, -1, 10:11] - h[:, -1, 5:10]) * .05
    out[..., 2:] = -2
    return out


@pytest.mark.parametrize("case", DATA["cases"], ids=lambda c: f'{c["style"]}-{c["noise"]}-{c["strength"]}')
def test_same_as_browser(case):
    mine = simulate(DATA["script"], case["style"], 30, 3, case["noise"], 42, fake, case["strength"])
    for a, b in zip(mine, case["runs"]):
        assert np.abs(a["frames"].reshape(-1) - np.array(b["frames"])).max() < 2e-3
        assert a["outcome"] == b["outcome"] and a["lostAt"] == b["lostAt"] and a["value"] == b["value"]
        assert abs(a["expected"] - b["expected"]) < 1e-4 and abs(a["openness"] - b["openness"]) < 2e-3
