import json

import numpy as np
import pytest

from neuroevo_vis import cli, core
from neuroevo_vis.record import RunRecorder


@pytest.fixture
def recorder():
    return RunRecorder(id="sphere", title="Sphere", algorithm={"name": "es"},
                       seed=42, fitness_name="squared norm", direction="minimize")


def test_record_minimizing_run_without_parents(recorder, tmp_path, monkeypatch):
    monkeypatch.setattr(core, "joint_umap", lambda weights, **kwargs: weights[..., :2])
    population = np.zeros((5, 3), dtype=np.float32)
    scores = [4, 1, 9, 16, 25]
    for g in range(4):
        population[:, 0] = np.arange(5)
        population[:, 1] = g
        recorder.log(population, scores)
    population[:] = np.nan
    scores[:] = [0] * 5

    folder = tmp_path / "run"
    assert recorder.save(folder) == folder / "run.json"
    assert cli.main(["validate", str(folder)]) == 0
    with np.load(folder / "run.npz") as archive:
        assert set(archive.files) == {"populations", "fitnesses"}
        assert archive["populations"].dtype == np.float32
        np.testing.assert_array_equal(archive["populations"][:, 0, 1], np.arange(4))
        np.testing.assert_array_equal(archive["fitnesses"][0], [4, 1, 9, 16, 25])

    out = tmp_path / "out"
    assert cli.main(["build", str(folder), "--out", str(out)]) == 0
    built = json.loads((out / "sphere.json").read_text())
    assert built["run"]["fitness"]["direction"] == "minimize"
    assert built["best_fitness"] == [1] * 4
    assert "parent" not in built


@pytest.mark.parametrize(
    ("population", "fitness", "message"),
    [
        (np.zeros(5), np.zeros(5), "error V10"),
        (np.zeros((5, 2)), np.zeros((5, 1)), "error V11"),
        (np.full((5, 2), np.inf), np.zeros(5), "error V12.*populations"),
        (np.zeros((5, 2)), np.full(5, np.nan), "error V12.*fitnesses"),
    ],
)
def test_save_reports_validator_issues(recorder, tmp_path, population, fitness, message):
    for _ in range(4):
        recorder.log(population, fitness)
    with pytest.raises(ValueError, match=message) as error:
        recorder.save(tmp_path)
    if population.ndim == 2:
        assert "warning W1" in str(error.value)


def test_rejects_changing_population_shape(recorder, tmp_path):
    recorder.log(np.zeros((5, 2)), np.zeros(5))
    recorder.log(np.zeros((6, 2)), np.zeros(6))
    with pytest.raises(ValueError, match="population must have the same shape"):
        recorder.save(tmp_path)


def test_records_parent_indices_with_implicit_first_generation(recorder, tmp_path):
    recorder.log([[0, 0]] * 5, [0] * 5)
    for _ in range(3):
        recorder.log([[0, 0]] * 5, [0] * 5, np.arange(5, dtype=np.uint64))
    recorder.save(tmp_path)
    with np.load(tmp_path / "run.npz") as archive:
        np.testing.assert_array_equal(archive["parent_index"], [[-1] * 5, *[list(range(5))] * 3])
