![Overlap: a rewritten play in blue printed over the real one in orange](docs/img/programme.jpg)

# Overlap

Freeze a real NBA or A-League play, move anyone, and see what the defence does about it.

**[Open Overlap](https://overlap-bay.vercel.app)**

Overlap is a basketball and football lab that runs entirely in your browser. The defenders are small neural networks trained on player tracking, from 509 NBA games and 13 A-League matches, and every simulation runs on your own device. It is free, with no account.

## Three things to do

- **Replay Lab.** Watch a real play, freeze it, give players new runs, and choose who passes to whom before the shot. Your version is printed over the real one, with the difference in expected points or goals.
- **Playbook Studio.** Draw your own play, pick a defence, and run it 60 times. See how often it scores, where it breaks, and which small change would help.
- **Clash.** Drop your play into a real moment from a real game and play it 100 times against defenders standing where they really stood.

## How good is it?

Measured on games the model never saw:

- After three seconds of running on its own, a simulated defender is on average **3.6 ft** from where the real one was. Assuming they keep their speed gives 12.5 ft.
- Replaying 2,500 real possessions, the shot model rates the shots the real defenders allowed at **0.97 points** each, and those the simulated defence allows at **0.97** on Easy, **0.92** on Normal and **0.89** on Hard.
- Move an attacker 12 ft and the nearest defender follows by about 5 ft, while the farthest barely moves.

Football has far less data behind it. On five matches it never saw, a simulated defender is on average **1.9 m** from the real one after three seconds (4.8 m if everyone just keeps their speed), but on 43 real attacks, on Normal, it still allows about 1.4 more goals in 100 shots than the real defenders did.

The distances above are for Easy, the model as trained. Pick **Easy, Normal or Hard** in the Studio and Clash.

It also has clear limits. It is soft on drawn plays at every level, it does not know who the players are, and it ignores fouls and rebounds. Read [the limitations](docs/limitations.md) before trusting a number.

## Run it

Needs Node 20.9 or newer.

```bash
cd web && npm install && npm run dev
```

Then open `http://localhost:3000`. The trained models, 160 basketball plays and 43 football attacks are included, so nothing else is needed.

## Documentation

| | |
|---|---|
| [Architecture](docs/architecture.md) | The parts, and why they are split this way |
| [The simulator](docs/engine.md) | What happens in each step of a run |
| [Models](docs/models.md) | How each model was trained and how it scored |
| [Data](docs/data.md) | Source, rights, processing and file format |
| [Fallback API](docs/api.md) | The optional Python server |
| [Design](docs/design.md) | How it looks, and why |
| [Testing](docs/testing.md) | What is tested, and how to run it |
| [Deployment](docs/deployment.md) | Hosting and retraining |
| [Limitations](docs/limitations.md) | What it cannot do |

## Credits

Tracking data: NBA SportVU, 2015-16 season, by way of [sealneaward/nba-movement-data](https://github.com/sealneaward/nba-movement-data). Football tracking: [SkillCorner Open Data](https://github.com/SkillCorner/opendata).

Football shot chances are fitted on [StatsBomb Open Data](https://github.com/statsbomb/open-data), whose terms do not allow commercial use.

[<img src="web/public/statsbomb.png" alt="StatsBomb" height="28">](https://statsbomb.com)

Overlap is an independent project, not affiliated with or endorsed by the NBA, the A-League, SkillCorner, StatsBomb or any team.
