![Overlap: a rewritten play in blue printed over the real one in orange](docs/img/programme.jpg)

# Overlap

Freeze a real NBA play, move anyone, and see what the defence does about it.

**[Open Overlap](https://overlap-bay.vercel.app)**

Overlap is a basketball lab that runs entirely in your browser. The defenders are a small neural network trained on player tracking from 509 real games, and every simulation runs on your own device. It is free, with no account.

## Three things to do

- **Replay Lab.** Watch a real play, freeze it, give a player a new run or send the ball somewhere else. Your version plays as a ghost over the real one, with the difference in expected points.
- **Playbook Studio.** Draw your own play, pick a defence, and run it 60 times. See how often it scores, where it breaks, and which small change would help.
- **Clash.** Drop your play into a real moment from a real game and play it 100 times against defenders standing where they really stood.

## Three looks

The same app, drawn three ways. Game programme is the main one. Switch from the links at the foot of the page (on a phone, under My plays).

| Game programme | Tactics room | Glass floor |
|---|---|---|
| ![Two versions of a play printed in orange and blue](docs/img/programme.jpg) | ![A 3D court at night](docs/img/tactics-room.jpg) | ![An LED court coloured by shot value](docs/img/glass-floor.jpg) |
| Opens first. Marker on a printed sheet, easiest to draw on | 3D, with a player's-eye camera | Every tile shows what a shot from there is worth |

## How good is it?

Measured on games the model never saw:

- After three seconds of running on its own, a simulated defender is on average **3.6 ft** from where the real one was. Assuming they keep their speed gives 12.5 ft.
- Replaying 2,500 real possessions, the shot model rates the shots the simulated defence allows the same as the shots the real one allowed: **0.97 points** each.
- Move an attacker 12 ft and the nearest defender follows by about 5 ft, while the farthest barely moves.

It also has clear limits. It is too soft on drawn plays, it does not know who the players are, and it ignores fouls and rebounds. Read [the limitations](docs/limitations.md) before trusting a number.

## Run it

Needs Node 20.9 or newer.

```bash
cd web && npm install && npm run dev
```

Then open `http://localhost:3000`. The trained model and 160 plays are included, so nothing else is needed.

## Documentation

| | |
|---|---|
| [Architecture](docs/architecture.md) | The parts, and why they are split this way |
| [The simulator](docs/engine.md) | What happens in each step of a run |
| [Models](docs/models.md) | How each model was trained and how it scored |
| [Data](docs/data.md) | Source, rights, processing and file format |
| [Fallback API](docs/api.md) | The optional Python server |
| [Design](docs/design.md) | The three looks, and how to add a fourth |
| [Testing](docs/testing.md) | What is tested, and how to run it |
| [Deployment](docs/deployment.md) | Hosting and retraining |
| [Limitations](docs/limitations.md) | What it cannot do |

## Credits

Tracking data: NBA SportVU, 2015-16 season, by way of [sealneaward/nba-movement-data](https://github.com/sealneaward/nba-movement-data). Overlap is an independent project, not affiliated with or endorsed by the NBA or any team.
