import json
import sys

import numpy as np
import pytest

import build_data
import verify_data

pytestmark = pytest.mark.filterwarnings("error")


def _patch_paths(monkeypatch, tmp_path):
    out = tmp_path / "site_data"
    weights = tmp_path / "weights"
    runs = tmp_path / "runs"
    out.mkdir()
    weights.mkdir()
    runs.mkdir()
    monkeypatch.setattr(build_data, "OUT", out)
    monkeypatch.setattr(build_data, "WEIGHTS", weights)
    monkeypatch.setattr(build_data, "RUNS", runs)
    monkeypatch.setattr(build_data, "export_mnist_data", lambda seed: None)
    return out, weights, runs


def test_export_extras_2d_valid_and_zero(monkeypatch, tmp_path):
    out, _, runs = _patch_paths(monkeypatch, tmp_path)

    # Valid non-zero 2D population (G=2, N=3, D=48)
    rng = np.random.default_rng(0)
    pops = rng.normal(0.0, 0.5, size=(2, 3, 48)).astype(np.float32)
    fit = rng.uniform(0.0, 1.0, size=(2, 3)).astype(np.float32)
    np.savez(runs / "moons_cma_es_seed0.npz", populations=pops, fitnesses=fit)
    np.savez(runs / "moons_data_seed0.npz", X=np.zeros((4, 2)), y=np.zeros(4, dtype=int))

    d = build_data.export_extras("moons", "cma", 0, "moons_cma_0", d={})
    expected_scale = float(np.abs(pops).max()) / 32767.0
    assert d["wscale"] == pytest.approx(expected_scale)
    q = np.frombuffer((out / "moons_cma_0.w.bin").read_bytes(), dtype="<i2").reshape(pops.shape)
    assert np.allclose(q * d["wscale"], pops, atol=expected_scale / 2 + 1e-7, rtol=0)

    # All-zero 2D population: scale falls back to 1.0, no NaN/warning
    zero_pops = np.zeros((2, 3, 48), dtype=np.float32)
    np.savez(runs / "moons_cma_es_seed1.npz", populations=zero_pops, fitnesses=fit)
    np.savez(runs / "moons_data_seed1.npz", X=np.zeros((4, 2)), y=np.zeros(4, dtype=int))

    d_zero = build_data.export_extras("moons", "cma", 1, "moons_cma_1", d={})
    assert d_zero["wscale"] == 1.0
    q_zero = np.frombuffer((out / "moons_cma_1.w.bin").read_bytes(), dtype="<i2")
    assert np.all(q_zero == 0)


def test_export_extras_mnist_zero_and_tiny_scale(monkeypatch, tmp_path):
    _, weights, runs = _patch_paths(monkeypatch, tmp_path)

    dim = 3176
    pops = np.zeros((1, 2, dim), dtype=np.float32)
    # Individual 0: all zero in both layers
    # Individual 1: tiny non-zero in layer 1 (scale < 5e-8), normal in layer 2 (>= 1e-3)
    pops[0, 1, 0] = 1e-8 * 127.0
    pops[0, 1, 784 * 4] = 0.0011764123 * 127.0
    pops[0, 1, 1] = -12.6e-8
    pops[0, 1, 784 * 4 + 1] = -0.0011764123 * 12.6
    fit = np.zeros((1, 2), dtype=np.float32)
    np.savez(runs / "mnist_cma_es_seed0.npz", populations=pops, fitnesses=fit)

    d = build_data.export_extras("mnist", "cma", 0, "mnist_cma_0", d={})
    assert d["hid"] == 4
    # Individual 0: both scales fall back to 1.0
    assert d["wq"][0] == 1.0
    assert d["wq"][1] == 1.0
    # Individual 1: tiny layer-1 scale is preserved with significant digits (not rounded to 0)
    assert d["wq"][2] == pytest.approx(1e-8, rel=1e-6)
    # Individual 1: layer-2 scale >= 1e-3 pins round(v, 7) behaviour
    assert d["wq"][3] == 0.0011764

    q = np.frombuffer((weights / "mnist_cma_0.w8.bin").read_bytes(), dtype=np.int8).reshape(1, 2, dim)
    assert np.all(q[0, 0] == 0)
    assert q[0, 1, 0] == 127
    assert q[0, 1, 784 * 4] == 127
    for layer, scale, original_scale in (
        (slice(0, 784 * 4), d["wq"][2], 1e-8),
        (slice(784 * 4, None), d["wq"][3], 0.0011764123),
    ):
        # Account for nearest-integer quantization and rounding the exported scale.
        bound = original_scale / 2 + 127 * abs(scale - original_scale)
        np.testing.assert_allclose(q[0, 1, layer] * scale, pops[0, 1, layer], atol=bound, rtol=0)


def test_export_extras_unknown_dimension_raises(monkeypatch, tmp_path):
    _, _, runs = _patch_paths(monkeypatch, tmp_path)
    pops = np.zeros((1, 2, 100), dtype=np.float32)
    fit = np.zeros((1, 2), dtype=np.float32)
    np.savez(runs / "mnist_cma_es_seed0.npz", populations=pops, fitnesses=fit)

    with pytest.raises(ValueError, match="Unsupported weight dimension"):
        build_data.export_extras("mnist", "cma", 0, "mnist_cma_0", d={})


def test_windows_for_derives_thirds_and_validates():
    assert build_data.windows_for(79) == build_data.WINDOWS
    assert build_data.windows_for(10) == {"all": None, "early": (0, 4), "middle": (4, 7), "late": (7, 10)}
    with pytest.raises(ValueError, match="at least 3 transitions"):
        build_data.windows_for(2)


def test_build_one_fitness_rank(monkeypatch, tmp_path):
    _, _, runs = _patch_paths(monkeypatch, tmp_path)
    rng = np.random.default_rng(1)
    pops = rng.normal(0.0, 1.0, size=(5, 4, 48)).astype(np.float32)
    fit = np.array([[19, 0, 6, 2], [10, 3, 15, 9], [4, 12, 7, 13], [14, 1, 16, 8], [11, 18, 5, 17]])
    np.savez(runs / "moons_cma_es_seed0.npz", populations=pops, fitnesses=fit)
    monkeypatch.setattr(build_data.core, "joint_umap", lambda w, seed=42: w[..., :2])

    d = build_data.build_one("moons", "cma", 0)
    assert d["fitness_rank"] == [round(rank / 19, 3) for rank in fit.ravel()]


def test_fitness_rank_averages_ties_and_handles_one_individual():
    fit = np.array([[3.0, 1.0, 3.0], [2.0, 3.0, 0.0]])
    assert build_data.fitness_rank(fit).tolist() == [0.8, 0.2, 0.8, 0.4, 0.8, 0.0]
    assert build_data.fitness_rank(fit[:, ::-1]).tolist() == [0.8, 0.2, 0.8, 0.0, 0.8, 0.4]
    assert build_data.fitness_rank(np.array([[0.5]])).tolist() == [0.0]


def test_fitness_rank_matches_the_previous_ranks_without_ties():
    fit = np.random.default_rng(3).normal(size=(6, 7))
    previous = fit.ravel().argsort().argsort() / (fit.size - 1)
    np.testing.assert_allclose(build_data.fitness_rank(fit), previous, rtol=0, atol=1e-12)


def test_build_one_seeds_the_bootstrap_with_the_dissertation_state(monkeypatch, tmp_path):
    _, _, runs = _patch_paths(monkeypatch, tmp_path)
    pops = np.random.default_rng(2).normal(0.0, 1.0, size=(7, 4, 48)).astype(np.float32)
    np.savez(runs / "moons_cma_es_seed123.npz", populations=pops, fitnesses=np.zeros((7, 4)))
    monkeypatch.setattr(build_data.core, "joint_umap", lambda w, seed=42: w[..., :2])
    seeds = []
    window_field = build_data.core.window_field

    def spy(*args, **kwargs):
        seeds.append(kwargs.get("seed"))
        return window_field(*args, **kwargs)

    monkeypatch.setattr(build_data.core, "window_field", spy)
    build_data.build_one("moons", "cma", 123)
    assert seeds == [20260714 + 123] * 4


@pytest.mark.parametrize(
    ("args", "rebuilt"),
    [
        (["--tasks", "moons"], set()),
        (["--tasks", "moons", "--force"], {"moons_ga_42", "moons_cma_42"}),
        (["--only", "moons_ga_42", "--force"], {"moons_ga_42"}),
    ],
)
def test_main_rebuilds_selected_runs_and_writes_full_index(monkeypatch, tmp_path, args, rebuilt):
    out, _, runs = _patch_paths(monkeypatch, tmp_path)
    monkeypatch.setattr(build_data, "TASKS", ["moons", "blobs"])
    monkeypatch.setattr(build_data, "SEEDS", [42])
    monkeypatch.setattr(build_data, "task_algos", lambda task: ["ga", "cma"] if task == "moons" else ["ga"])
    expected = [
        {"id": "moons_ga_42", "task": "moons", "algo": "ga", "seed": 42},
        {"id": "moons_cma_42", "task": "moons", "algo": "cma", "seed": 42},
        {"id": "blobs_ga_42", "task": "blobs", "algo": "ga", "seed": 42},
    ]
    source = runs / "record.npz"
    np.savez(source, marker=1)
    for entry in expected:
        (out / f"{entry['id']}.json").write_text('{"stale":true}')
    (out / "index.json").write_text(json.dumps(expected[:1]))
    monkeypatch.setattr(sys, "argv", ["build_data.py", *args])
    monkeypatch.setattr(build_data, "run_file", lambda task, algo, seed: source)
    monkeypatch.setattr(build_data, "build_one", lambda task, algo, seed, rec: {"marker": int(rec["marker"])})

    def export_extras(task, algo, seed, name, d, rec):
        d["extras"] = int(rec["marker"])

    monkeypatch.setattr(build_data, "export_extras", export_extras)

    build_data.main()

    assert json.loads((out / "index.json").read_text()) == expected
    assert verify_data.verify_index(out) == expected
    for entry in expected:
        name = entry["id"]
        assert json.loads((out / f"{name}.json").read_text()) == (
            {"marker": 1, "extras": 1} if name in rebuilt else {"stale": True}
        )
