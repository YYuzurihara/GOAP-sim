"""Fit REINFORCE on game rollouts, then select a checkpoint using validation only."""
import csv
import json
import numpy as np
from environment import ROOT, Games, TIMEOUT, scenarios
from policy import INPUTS, OUTPUTS, Sample, action, training_data, backward, Adam, export, reward

OUT = ROOT / "model"
SETTINGS = dict(seed=20261226, timeout=TIMEOUT, updates=180, batchSize=12, samples=4,
                validateEvery=20, learningRate=0.035, sigmaStart=0.62, sigmaEnd=0.16)


def initial_params():
    return np.zeros((INPUTS+1,OUTPUTS))


def summary(rows):
    n = len(rows)
    wins = [r for r in rows if r["ok"]]
    total = sum(r["replans"] for r in rows)
    return dict(count=n, wins=len(wins), total=total, avg=total/n,
                reward=round(sum(map(reward, rows))/n, 10),
                time=sum(r["time"] for r in wins)/len(wins) if wins else None,
                **{k: sum(r[k] for r in rows) for k in ("contact", "crossing", "edit")})


def train(games, train_set, validation, cfg):
    rng = np.random.default_rng(cfg["seed"]+1)
    params = initial_params()
    optimizer = Adam(cfg["learningRate"])
    def validate():
        def predict(obs):
            return action(np.array([*obs,1.]) @ params)
        return summary(games.run((scene,predict) for scene in validation))

    history = [dict(update=0, **validate())]
    best, selected = history[0], params
    print("Initial validation", best, flush=True)
    batch, repeats = cfg["batchSize"], cfg["samples"]
    assert len(train_set) % batch == 0
    trace = []
    for update, sigma in enumerate(np.linspace(cfg["sigmaStart"], cfg["sigmaEnd"], cfg["updates"]), 1):
        offset = (update-1)*batch % len(train_set)
        if offset == 0:
            order = rng.permutation(len(train_set))
        scenes = [train_set[i] for i in order[offset:offset+batch] for _ in range(repeats)]
        policies = [Sample(params, sigma, seed) for seed in rng.integers(2**62, size=len(scenes))]
        results = games.run(zip(scenes,policies))
        data = training_data(policies, results, repeats)
        loss, grad = backward(params, *data, sigma, len(scenes))
        if not np.isfinite(grad).all() or not np.isfinite(loss):
            raise ValueError("Non-finite gradient or loss")
        params = optimizer.step(params, grad)
        trace.append(dict(update=update, sigma=sigma, policy_loss=loss,
                          gradient_norm=np.linalg.norm(grad), reward=summary(results)["reward"]))
        if update % cfg["validateEvery"] == 0:
            val = dict(update=update, **validate())
            history.append(val)
            if val["reward"] > best["reward"]:
                best, selected = val, params
            print("Validation", update, val, "selected", best["update"], flush=True)
    export(selected, OUT)
    with (OUT / "training.csv").open("w", newline="", encoding="utf8") as f:
        writer = csv.DictWriter(f, fieldnames=list(trace[0]))
        writer.writeheader()
        writer.writerows(trace)
    report = dict(settings=cfg, history=history, update=best["update"])
    (OUT / "training.json").write_text(json.dumps(report, indent=2), encoding="utf8")


if __name__ == "__main__":
    with Games() as games:
        training, validation, _ = scenarios(games.map, SETTINGS["seed"])
        train(games, training, validation, SETTINGS)
