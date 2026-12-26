import copy, json, pathlib, sys
import pytest
from fastapi.testclient import TestClient
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent.parent))
from server.main import app

c = TestClient(app)
SCRIPT = json.loads((pathlib.Path(__file__).parent / "parity.json").read_text())["script"]


def test_plays_filter():
    every = c.get("/plays").json()
    some = c.get("/plays", params={"tags": "ball screen", "team": every[0]["off"]}).json()
    assert every and all("ball screen" in p["tags"] for p in some) and len(some) < len(every)


def test_clash_adds_up():
    r = c.post("/clash", json={"script": SCRIPT, "runs": 40}).json()
    assert abs(sum(r["outcomes"].values()) - 1) < 1e-9 and r["best"]["expected"] >= r["worst"]["expected"] and 0 < r["points"] < 3


def test_recommend_keeps_only_real_gains():
    worse = copy.deepcopy(SCRIPT); worse["paths"][4] = [[46, 2]] * len(worse["paths"][4])
    r = c.post("/recommend", json={"base": {"script": SCRIPT, "style": "man"}, "options": [SCRIPT, worse]})
    assert r.status_code == 200 and all(x["gain"] > .03 for x in r.json())


def test_commentary():
    assert "0.30 points more" in c.post("/commentary", json={"before": .9, "after": 1.2, "space": 6, "lost": .1}).json()["lines"][0]


def test_simulate_streams_then_finishes():
    with c.websocket_connect("/simulate") as ws:
        ws.send_text(json.dumps({"script": SCRIPT}))
        got = [ws.receive_json()]
        while "done" not in got[-1]:
            got.append(ws.receive_json())
        assert [g["step"] for g in got[:-1]] == list(range(len(got) - 1)) and len(got[0]["frame"]) == 11
        ws.send_text('{"script": 1}')
        assert "error" in ws.receive_json()


def test_socket_refuses_other_sites():
    with pytest.raises(Exception):
        with c.websocket_connect("/simulate", headers={"origin": "https://elsewhere.example"}) as ws:
            ws.receive_json()


@pytest.mark.parametrize("breaks", [lambda s: s["actions"].clear(), lambda s: s.update(holder=7), lambda s: s["paths"].pop(), lambda s: s["paths"][0].pop(),
                                    lambda s: s["paths"][0][0].__setitem__(0, 9e9), lambda s: s.update(extra=1), lambda s: s["actions"].append({"t": 1, "type": "shot"})])
def test_bad_scripts_are_refused(breaks):
    s = copy.deepcopy(SCRIPT); breaks(s)
    assert c.post("/clash", json={"script": s}).status_code == 422
