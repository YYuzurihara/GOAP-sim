"""Run the same game engine that the browser runs, with a Python policy."""
import json
import random
import subprocess
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent
TIMEOUT = 120
KINDS = ("vertical", "horizontal", "bridge", "cargo", "enemy")


class Simulator:
    def __init__(self):
        self.proc = subprocess.Popen(["node", str(ROOT / "simulator.cjs")],
                                     stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                     cwd=ROOT)

    def send(self, value):
        self.proc.stdin.write((json.dumps(value, separators=(",", ":")) + "\n").encode())
        self.proc.stdin.flush()

    def read(self):
        line = self.proc.stdout.readline()
        if not line:
            raise RuntimeError("Game simulator exited unexpectedly")
        return json.loads(line)

    def play(self, scene, policy):
        self.send(dict(scene=scene, timeout=TIMEOUT, policy=policy is not None))
        while True:
            message = self.read()
            if isinstance(message, dict):
                return message
            self.send(policy(message))

    def close(self):
        self.proc.stdin.close()
        self.proc.wait()
        self.proc.stdout.close()


class Games:
    def __init__(self, workers=8):
        self.local = threading.local()
        self.pool = ThreadPoolExecutor(workers, initializer=self.start)
        self.games = []

    def start(self):
        self.local.game = Simulator()
        self.games.append(self.local.game)

    def __enter__(self):
        def get_map():
            self.local.game.send("map")
            return self.local.game.read()
        self.map = self.pool.submit(get_map).result()
        return self

    def __exit__(self, *_):
        self.pool.shutdown()
        for game in self.games:
            game.close()

    def run(self, jobs):
        return list(self.pool.map(lambda job: self.local.game.play(*job), jobs))


def scenarios(board, seed):
    """Schedules are fixed before training and do not depend on game outcomes."""
    rng = random.Random(seed)
    west = [p for p in board["enemy"] if p[0] <= 5]
    east = [p for p in board["enemy"] if p[0] >= 18]
    seen = set()

    def sample(kind):
        # Limit west-side spawns to one. Leave a slot for an enemy intervention.
        n = rng.randint(1, 2 if kind == "enemy" else 3)
        points = [rng.choice(west)] if rng.randrange(3) == 0 else []
        points.extend(rng.sample(east, n - len(points)))
        if kind == "bridge":
            args = ["bridge"]
            seconds = rng.randint(6, 18)
        else:
            # The occupied west section and the intervention zone are disjoint.
            # All spatial interventions precede the courier's arrival there.
            seconds = rng.randint(2, 8)
            def free(p):
                x, y = p
                if x < 10:
                    return False
                dx, dy = int(kind == "horizontal"), int(kind == "vertical")
                return all([x+i*dx, y+i*dy] not in points for i in (-1, 0, 1))
            pos = rng.choice([p for p in board[kind] if free(p)])
            args = ["block", *pos, kind] if kind in ("vertical", "horizontal") else [kind, *pos]
        event = dict(tick=round(seconds / board["tick"]), args=args)
        return dict(enemies=[dict(x=x, y=y) for x, y in points], bridge=True, event=event)

    def split(size):
        if size % len(KINDS):
            raise ValueError("Use balanced splits")
        rows = []
        for i in range(size):
            while True:
                row = sample(KINDS[i % len(KINDS)])
                key = (tuple(sorted((p["x"],p["y"]) for p in row["enemies"])),
                       row["event"]["tick"], tuple(row["event"]["args"]))
                if key not in seen:
                    seen.add(key)
                    rows.append(row)
                    break
        rng.shuffle(rows)
        return rows
    training = split(480)
    validation = split(120)
    # Reserve the pilot comparison schedules. They have already been inspected,
    # so they must not be used for model selection or final measurement.
    split(1000)
    validation.extend(split(480))
    return training, validation, split(1000)
