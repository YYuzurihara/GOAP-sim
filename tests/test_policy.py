import csv
import json
import os
import subprocess
import unittest
from collections import Counter
import numpy as np
import onnx
from google.protobuf.json_format import Parse

from environment import KINDS, ROOT, Games, scenarios
from evaluate import kind
from policy import INPUTS, OUTPUTS, reward, returns, backward, runtime, action, Sample, training_data
from train import OUT, summary


class PolicyTests(unittest.TestCase):
    def test_rewards(self):
        for ok, terminal in [(True, 1), (False, -1)]:
            row = dict(ok=ok, replans=2)
            self.assertAlmostEqual(reward(row), terminal-.2)
            np.testing.assert_allclose(returns(row,4), [terminal-.2, terminal-.1, terminal, 0])

    def test_backprop_on_fixed_actions(self):
        params = np.zeros((INPUTS+1,OUTPUTS))
        sigma = .5
        samples = [Sample(params, sigma, i) for i in range(4)]
        rows = [dict(ok=i!=0,replans=i) for i in range(4)]
        rng = np.random.default_rng(17)
        for i, sample in enumerate(samples):
            for _ in range(i+1):
                sample(rng.random(INPUTS))
        x, z, a = training_data(samples,rows,4)
        self.assertAlmostEqual(a[0], -1 - (.9+.8+.7)/3)
        def f(p):
            return backward(p,x,z,a,sigma,4)
        _, grad = f(params)
        h = 1e-5
        for ij in np.ndindex(params.shape):
            step = np.zeros_like(params)
            step[ij] = h
            self.assertAlmostEqual(grad[ij], (f(params+step)[0]-f(params-step)[0])/(2*h), places=7)

    def test_export(self):
        binary = onnx.load(OUT/"policy.onnx")
        graph = Parse((OUT/"policy.json").read_text(), onnx.ModelProto())
        self.assertEqual(binary, graph)
        w, b, _, _ = [onnx.numpy_helper.to_array(t) for t in graph.graph.initializer]
        predict = runtime(OUT/"policy.onnx")
        for x in np.random.default_rng(2).random((50,INPUTS)):
            self.assertEqual(predict(x), action(x@w+b))

    def test_interventions_and_replay(self):
        report = json.loads((OUT/"report.json").read_text())
        with Games(1) as games:
            splits = scenarios(games.map,report["settings"]["seed"])
        all_scenes = [s for split in splits for s in split]
        self.assertEqual(len(set(map(json.dumps, all_scenes))),len(all_scenes))
        test = splits[-1]
        self.assertEqual(Counter(map(kind,test)), {k:200 for k in KINDS})
        with (OUT/"results.csv").open(encoding="utf-8-sig") as f:
            rows = list(csv.DictReader(f))
        self.assertEqual(len(rows),1000)
        example = report["example"]
        self.assertEqual(example["scene"],test[example["id"]-1])
        self.assertEqual(example["base"]["replans"] - example["learned"]["replans"],
                         max(int(r["replans_saved"]) for r in rows))
        self.assertEqual(report["update"], max(report["history"], key=lambda row:row["reward"])["update"])
        self.assertEqual(report["initial"],report["base"])
        for mode in ["base","initial","learned"]:
            def result(r):
                vals = {k:int(r[mode+"_"+k]) for k in ["replans","contact","crossing","edit","hp"]}
                vals.update(time=float(r[mode+"_time"]), ok=r[mode+"_ok"]=="True", status=r[mode+"_status"])
                self.assertEqual(vals["edit"],1)
                self.assertEqual(vals["replans"], vals["contact"]+vals["crossing"]+vals["edit"])
                self.assertEqual(reward(vals), float(r[mode+"_reward"]))
                return vals
            expected = [result(r) for r in rows]
            self.assertEqual(summary(expected), report[mode])
            indices = range(len(rows)) if os.getenv("FULL_REPLAY") == "1" else [*range(5),759,example["id"]-1]
            script = """
              const {play}=require('./simulator.cjs');
              require('./model/browser-data.js'); require('./inference.js');
              const {scenes,mode}=JSON.parse(require('fs').readFileSync(0,'utf8'));
              const policy=({base:null,initial:DeliveryCosts.initial,learned:DeliveryCosts.model})[mode];
              console.log(JSON.stringify(scenes.map(s=>play(s,CostResults.settings.timeout,policy))));
            """
            actual = subprocess.check_output(["node","-e",script],cwd=ROOT,
                input=json.dumps(dict(scenes=[test[i] for i in indices],mode=mode)).encode())
            for i, row in zip(indices,json.loads(actual),strict=True):
                self.assertEqual(expected[i],row, f"{mode} case {i+1}")


if __name__ == "__main__":
    unittest.main()
