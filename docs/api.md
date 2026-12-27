# Fallback API

A small FastAPI server with the same engine. It stores nothing and has no accounts.

**Status: it works and is tested, but it is not hosted, and the website does not call it.** The site simulates on the device. The server is here for the day a weak device needs it.

```bash
python -m venv .venv && .venv/bin/pip install -r server/requirements.txt
```

```bash
.venv/bin/python -m uvicorn server.main:app --port 8000
```

Interactive docs are then at `http://localhost:8000/docs`. Set `ORIGINS` (comma separated) to the sites allowed to call it. The default is `http://localhost:3000`.

| Endpoint | Takes | Returns |
|---|---|---|
| `GET /plays?tags=drive,three&team=OKC` | Optional filters | Matching library cards |
| `POST /clash` | `script`, `style`, `runs` (1 to 200), `seed` | Points per try, outcome shares, best and worst run |
| `POST /recommend` | `base` and up to 12 alternative scripts | Up to three that beat the base by more than 0.03 points |
| `POST /commentary` | `before`, `after`, `space`, `lost` | Plain sentences from written rules |
| `WS /simulate` | One JSON request per message | One message per step, then a final result |

## A script

```json
{
  "paths": [[[31, 25], [30.4, 25.2]], "... five attackers, one point every 0.2 s"],
  "past": [{ "off": "five points", "def": "five points", "ball": [31, 25] }, "... six samples, oldest first"],
  "holder": 0,
  "actions": [{ "t": 0.8, "type": "pass", "to": 1 }, { "t": 3, "type": "shot" }]
}
```

Requests are checked strictly: unknown fields, positions off the court, uneven paths, or anything other than one shot give a `422` with the reason. Socket messages over 200 KB are refused, and so are browser connections from sites not in `ORIGINS`.

There is no rate limit. Add one in front before putting it on the public internet, because each request costs CPU time.

The API runs the learned defence without [difficulty levels](engine.md), which is the site's Easy.
