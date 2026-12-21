import json
import subprocess
import sys
from importlib.metadata import version
from pathlib import Path

import numpy as np
import pytest

import neuroevo_vis


def test_adapter_imports_do_not_load_frameworks():
    subprocess.run(
        [
            sys.executable,
            "-c",
            "import sys; import neuroevo_vis.adapters.evosax, neuroevo_vis.adapters.evotorch; "
            "assert not {'jax', 'torch', 'evosax', 'evotorch'}.intersection(sys.modules)",
        ],
        cwd=Path(neuroevo_vis.__file__).resolve().parents[1],
        check=True,
    )


@pytest.mark.parametrize(
    ("library", "algorithm", "config_key"),
    [("evosax", "Open_ES", "sigma"), ("evotorch", "CMAES", "stdev_init")],
)
def test_recorded_sphere(tmp_path, library, algorithm, config_key):
    pytest.importorskip(library)
    if library == "evosax":
        from examples.record_evosax import record
    else:
        from examples.record_evotorch import record

    manifest_path = record(tmp_path, generations=4)
    manifest = json.loads(manifest_path.read_text())
    assert manifest["fitness"]["direction"] == "minimize"
    assert manifest["algorithm"]["name"] == algorithm
    config = manifest["algorithm"]["config"]
    assert config["engine"] == library
    assert config[f"{library}_version"] == version(library)
    assert config["implementation"].startswith(f"{library}.algorithms.")
    assert config["implementation"].endswith(f".{algorithm}")
    assert config[config_key] == 0.25

    with np.load(tmp_path / manifest["data"], allow_pickle=False) as arrays:
        assert arrays["populations"].shape == (4, 16, 6)
        assert arrays["fitnesses"].shape == (4, 16)
        np.testing.assert_allclose(
            arrays["fitnesses"], np.sum(arrays["populations"] ** 2, axis=-1), rtol=1e-6
        )
        assert "parent_index" not in arrays


def test_evosax_tell_records_supplied_parents(tmp_path):
    pytest.importorskip("evosax")
    import jax.numpy as jnp

    from neuroevo_vis.adapters.evosax import EvosaxRecorder

    class CloningStrategy:
        def tell(self, key, population, fitness, state, params):
            return population[fitness.argmin()], {"evaluations": len(fitness)}

    recorder = EvosaxRecorder(
        CloningStrategy(), config={}, id="cloning", title="Cloning", seed=42,
        fitness_name="coordinate", direction="minimize",
    )
    population = jnp.array([[2.0], [1.0], [3.0], [4.0]])
    best, metrics = recorder.tell(None, population, population[:, 0], None, None)
    assert metrics == {"evaluations": 4}
    clones = jnp.stack([best] * 4)
    for parent in (1, 0, 0):
        recorder.tell(None, clones, clones[:, 0], None, None, parents=jnp.full((4,), parent))
    recorder.save(tmp_path)
    with np.load(tmp_path / "run.npz", allow_pickle=False) as arrays:
        np.testing.assert_array_equal(arrays["parent_index"], [[-1] * 4, [1] * 4, [0] * 4, [0] * 4])


def test_evotorch_removes_hook_on_step_failure(tmp_path):
    evotorch = pytest.importorskip("evotorch")

    from neuroevo_vis.adapters.evotorch import record_evotorch

    problem = evotorch.Problem("max", sum, solution_length=2, initial_bounds=(-1, 1))

    class FailingSearcher:
        def step(self):
            raise RuntimeError("step failed")

    searcher = FailingSearcher()
    searcher.problem = problem
    existing_hooks = list(problem.after_eval_hook)
    with pytest.raises(RuntimeError, match="step failed"):
        record_evotorch(
            searcher, tmp_path, generations=2, config={}, id="failure",
            title="Failure", seed=42, fitness_name="sum",
        )
    assert list(problem.after_eval_hook) == existing_hooks
