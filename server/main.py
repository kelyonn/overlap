"""Fallback for devices too weak to simulate. Stateless: no accounts, nothing stored.

Run from the project folder: python -m uvicorn server.main:app --port 8000
"""
import json, os, pathlib, sys
from typing import Annotated, Literal

import numpy as np
import onnxruntime as ort
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from engine import ROOT, simulate  # noqa: E402

PUBLIC = ROOT / "web/public"
opts = ort.SessionOptions(); opts.intra_op_num_threads = 2
MODEL = ort.InferenceSession(str(PUBLIC / "model/movement.onnx"), opts)
INDEX = json.loads((PUBLIC / "plays/index.json").read_text())

app = FastAPI(title="Overlap fallback")
app.add_middleware(CORSMiddleware, allow_origins=os.environ.get("ORIGINS", "http://localhost:3000").split(","), allow_methods=["GET", "POST"], allow_headers=["content-type"])


def predict(history, team):
    return MODEL.run(None, {"history": history, "team": np.full(len(history), team, np.int64)})[0]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


X, Y, T = Annotated[float, Field(ge=-5, le=52)], Annotated[float, Field(ge=-5, le=55)], Annotated[float, Field(ge=0, le=24)]
Who = Annotated[int, Field(ge=0, le=4)]
Spot = tuple[X, Y]
Five = Annotated[list[Spot], Field(min_length=5, max_length=5)]


class Past(Strict):
    off: Five
    def_: Five = Field(alias="def")
    ball: Spot


class Pass(Strict):
    t: T
    type: Literal["pass"]
    to: Who


class Shot(Strict):
    t: T
    type: Literal["shot"]


class Script(Strict):
    paths: Annotated[list[Annotated[list[Spot], Field(min_length=2, max_length=121)]], Field(min_length=5, max_length=5)]
    past: Annotated[list[Past], Field(min_length=6, max_length=6)]
    holder: Who
    actions: Annotated[list[Pass | Shot], Field(min_length=1, max_length=40)]

    @model_validator(mode="after")
    def whole(self):
        if len({len(p) for p in self.paths}) != 1:
            raise ValueError("every path needs the same number of points")
        if sum(a.type == "shot" for a in self.actions) != 1:
            raise ValueError("a play needs exactly one shot")
        return self


class Ask(Strict):
    script: Script
    style: Literal["real", "man", "zone", "press"] = "real"
    seed: Annotated[int, Field(ge=0, le=2**31)] = 1


class ClashAsk(Ask):
    runs: Annotated[int, Field(ge=1, le=200)] = 100


class Tries(Strict):
    base: Ask
    options: Annotated[list[Script], Field(min_length=1, max_length=12)]


class Numbers(Strict):
    before: Annotated[float, Field(ge=0, le=3)]
    after: Annotated[float, Field(ge=0, le=3)]
    space: Annotated[float, Field(ge=0, le=60)]
    lost: Annotated[float, Field(ge=0, le=1)]


def run(a: Ask, runs=1, noise=0.0, script=None):
    return simulate((script or a.script).model_dump(by_alias=True), a.style, 30, runs, noise, a.seed, predict)


def plain(r):
    return {**r, "frames": np.round(r["frames"], 2).reshape(-1).tolist()}


def totals(rs):
    n = len(rs)
    keep, scored = sum(r["keep"] for r in rs) / n, sum(r["keep"] * r["shot"] for r in rs) / n
    return {"runs": n, "points": sum(r["expected"] for r in rs) / n, "scored": scored, "lost": 1 - keep,
            "outcomes": {"made": scored, "missed": keep - scored, "turnover": 1 - keep}}


@app.get("/plays")
def plays(tags: str = "", team: str = ""):
    want = {t for t in tags.split(",") if t}
    return [c for c in INDEX if want <= set(c["tags"]) and (not team or team in (c["off"], c["def"]))]


@app.post("/clash")
def clash(a: ClashAsk):
    rs = run(a, a.runs, 1.0)
    order = sorted(rs, key=lambda r: r["expected"])
    return {**totals(rs), "best": plain(order[-1]), "worst": plain(order[0])}


@app.post("/recommend")
def recommend(q: Tries):
    """Scores the variations it is given against the original and returns up to three that help."""
    score = lambda s=None: totals(run(q.base, 24, .7, s))["points"]
    base = score()
    gains = sorted(((score(s) - base, i) for i, s in enumerate(q.options)), reverse=True)
    return [{"option": i, "gain": round(g, 3)} for g, i in gains[:3] if g > .03]


@app.post("/commentary")
def commentary(n: Numbers):
    d = n.after - n.before
    out = ["Your version is worth about the same as the real one." if abs(d) < .04 else f"Your version is worth {abs(d):.2f} points {'more' if d > 0 else 'less'} per try.",
           f"The shooter gets {round(n.space)} feet of space."]
    if n.lost > .15:
        out.append(f"The ball is lost {round(n.lost * 100)}% of the time.")
    return {"lines": out}


@app.websocket("/simulate")
async def live(ws: WebSocket):
    origin = ws.headers.get("origin")   # CORS does not cover sockets, so check here
    if origin and origin not in os.environ.get("ORIGINS", "http://localhost:3000").split(","):
        return await ws.close(1008)
    await ws.accept()
    try:
        while True:
            text = await ws.receive_text()
            if len(text) > 200_000:
                await ws.close(1009); return
            try:
                r = run(Ask.model_validate_json(text))[0]
            except ValidationError as e:
                await ws.send_json({"error": e.errors(include_url=False, include_input=False, include_context=False)[0]["msg"]}); continue
            for s in range(r["steps"]):
                await ws.send_json({"step": s, "frame": np.round(r["frames"][s], 2).tolist(), "chance": round(r["meter"][s], 4)})
            await ws.send_json({"done": True, **{k: r[k] for k in ("outcome", "expected", "shot", "keep", "value", "openness")}})
    except WebSocketDisconnect:
        pass
