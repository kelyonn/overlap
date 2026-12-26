"""Every raw game -> data/work/games/<id>.npz. Unpacks one archive per worker and deletes it again."""
import pathlib, subprocess, sys, tempfile
from concurrent.futures import ProcessPoolExecutor, as_completed
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from possessions import save

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / "data/raw/nba-movement-data/data"
OUT = ROOT / "data/work/games"


def one(archive):
    with tempfile.TemporaryDirectory(dir=ROOT / "data/work") as tmp:
        subprocess.run(["bsdtar", "-xf", archive, "-C", tmp], check=True, capture_output=True)
        raw = next(pathlib.Path(tmp).glob("*.json"))
        events = RAW / "events" / f"{raw.stem}.csv"
        if not events.exists():
            return raw.stem, "no play-by-play", 0
        out = OUT / f"{raw.stem}.npz"
        if out.exists():
            return raw.stem, "ok", 0
        kept, tried = save(raw, events, out)
        return raw.stem, "ok" if kept else "nothing usable", kept


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    files = sorted(RAW.glob("*.7z"))
    total, problems = 0, {}
    with ProcessPoolExecutor(int(sys.argv[1]) if len(sys.argv) > 1 else 6) as ex:
        jobs = {ex.submit(one, f): f.name for f in files}
        for n, j in enumerate(as_completed(jobs), 1):
            try:
                _, state, kept = j.result()
                total += kept
            except Exception as e:
                state = f"{type(e).__name__}: {str(e)[:80]}"
            if state != "ok":
                problems[jobs[j]] = state
            if n % 50 == 0:
                print(n, "games,", total, "possessions", flush=True)
    print("done", len(files), "archives,", total, "possessions,", len(problems), "skipped")
    for k, v in sorted(problems.items()):
        print("  ", k, v)
