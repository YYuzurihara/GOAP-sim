"""One affine Gaussian policy. Training, differentiation and export live in Python."""
import json
import numpy as np

INPUTS, OUTPUTS = 9, 5
REPLAN_COST = 0.1


def reward(result):
    return ((10 if result["ok"] else -10) - result["replans"]) / 10


def returns(result, steps):
    # At decision t, t replans have already been charged. Pad terminated runs with 0.
    t = np.arange(steps)
    return np.where(t <= result["replans"], reward(result) + REPLAN_COST*t, 0.0)


def action(z):
    # The planner compares near-tied routes. Give every backend the same
    # float32 output contract, including the stochastic training environment.
    return np.exp(np.clip(z, -2, 2)).astype(np.float32).tolist()


class Sample:
    def __init__(self, params, sigma, seed):
        self.params = params
        self.sigma = sigma
        self.rng = np.random.default_rng(seed)
        self.steps = []

    def __call__(self, observation):
        x = np.array([*observation, 1.0])
        z = x @ self.params + self.rng.normal(0, self.sigma, OUTPUTS)
        self.steps.append((x, z))
        return action(z)


def training_data(policies, results, repeats):
    """Return detached states, raw Gaussian actions and leave-one-out advantages."""
    states, actions, advantages = [], [], []
    for i in range(0, len(results), repeats):
        group = results[i:i+repeats]
        length = max(row["replans"] for row in group) + 1
        gains = np.stack([returns(row, length) for row in group])
        baseline = (gains.sum(axis=0) - gains) / (repeats - 1)
        for j, row in enumerate(group):
            steps = policies[i+j].steps
            if len(steps) != row["replans"] + 1:
                raise ValueError("Expected one decision per plan")
            for t, (x, z) in enumerate(steps):
                states.append(x)
                actions.append(z)
                advantages.append(gains[j,t] - baseline[j,t])
    return np.stack(states), np.stack(actions), np.asarray(advantages)


def backward(params, x, z, advantage, sigma, episodes):
    # REINFORCE: -A log p(z | x). Backpropagate through the Gaussian mean
    # and then through the linear layer (last input is the bias).
    delta = x @ params - z
    log_prob = -0.5 * (delta**2 / sigma**2 + np.log(2*np.pi*sigma**2))
    loss = -advantage @ log_prob.sum(axis=1) / episodes
    d_mean = advantage[:, None] * delta / (sigma**2 * episodes)
    return float(loss), x.T @ d_mean


class Adam:
    def __init__(self, rate):
        self.rate = rate
        self.m = self.v = self.t = 0

    def step(self, params, grad):
        self.t += 1
        self.m = 0.9*self.m + 0.1*grad
        self.v = 0.999*self.v + 0.001*grad**2
        mean = self.m / (1-0.9**self.t)
        var = self.v / (1-0.999**self.t)
        return params - self.rate * mean / (np.sqrt(var) + 1e-8)


def export(params, folder):
    """Binary ONNX and the same ModelProto as protobuf JSON for offline playback."""
    import onnx
    from onnx import TensorProto, helper
    from google.protobuf.json_format import MessageToDict
    dtype = TensorProto.DOUBLE
    def tensor(name, data):
        data = np.asarray(data)
        return helper.make_tensor(name, dtype, data.shape, data.ravel().tolist())
    graph = helper.make_graph([
        helper.make_node("Gemm", ["state","W","b"], ["mean"]),
        helper.make_node("Clip", ["mean","minimum","maximum"], ["bounded"]),
        helper.make_node("Exp", ["bounded"], ["positive"]),
        helper.make_node("Cast", ["positive"], ["weights"], to=TensorProto.FLOAT)
    ], "DeliveryCosts", [helper.make_tensor_value_info("state", dtype, [1,INPUTS])],
       [helper.make_tensor_value_info("weights", TensorProto.FLOAT, [1,OUTPUTS])],
       [tensor("W", params[:-1]), tensor("b", params[-1]),
        tensor("minimum", -2.), tensor("maximum", 2.)])
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("",13)], ir_version=9)
    onnx.checker.check_model(model)
    folder.mkdir(parents=True, exist_ok=True)
    onnx.save_model(model, folder / "policy.onnx")
    (folder / "policy.json").write_text(json.dumps(MessageToDict(model), indent=2), encoding="utf8")


def runtime(path):
    import onnxruntime as ort
    options = ort.SessionOptions()
    options.intra_op_num_threads = options.inter_op_num_threads = 1
    session = ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])
    def infer(observation):
        state = np.array([observation], dtype=np.float64)
        return session.run(["weights"], {"state": state})[0][0].tolist()
    return infer
