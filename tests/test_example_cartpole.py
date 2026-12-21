import json

import numpy as np
import pytest


def test_recorded_cartpole(tmp_path):
    pytest.importorskip("gymnasium")
    from examples.record_cartpole import PARENTS, record

    manifest = json.loads(record(tmp_path, generations=4, population_size=12).read_text())
    assert manifest["fitness"] == {"name": "mean episode return", "direction": "maximize"}
    with np.load(tmp_path / manifest["data"], allow_pickle=False) as arrays:
        fitnesses, parents = arrays["fitnesses"], arrays["parent_index"]
        assert arrays["populations"].shape == (4, 12, 48)
    assert fitnesses.min() >= 1 and fitnesses.max() <= 500
    assert (parents[0] == -1).all()
    for generation in range(1, 4):
        best = np.argsort(-fitnesses[generation - 1], kind="stable")[:PARENTS]
        assert set(parents[generation]) <= set(best)
