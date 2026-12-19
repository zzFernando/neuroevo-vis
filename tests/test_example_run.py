"""The synthetic example run of examples/make_example_run.py through the command line tool.

The joint UMAP is replaced by a fixed projection of the weights, as in test_neuroevo_field.py,
so the test needs no UMAP fit; the rest of the pipeline runs unchanged.
"""
import importlib.util
import json
from pathlib import Path

import numpy as np
import pytest

import build_data
import neuroevo_field as nf

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("make_example_run", ROOT / "examples" / "make_example_run.py")
example = importlib.util.module_from_spec(spec)
spec.loader.exec_module(example)


@pytest.fixture(autouse=True)
def _no_umap(monkeypatch):
    monkeypatch.setattr(build_data.core, "joint_umap", lambda w, **kw: (w[..., :2] * 1.37).astype(np.float32))


def test_the_script_writes_a_valid_run(tmp_path):
    run = tmp_path / "run"
    assert example.main(["--out", str(run)]) == 0
    assert sorted(p.name for p in run.iterdir()) == ["data.npz", "run.json", "run.npz"]
    assert nf.validate(run).issues == []
    assert nf.main(["validate", str(run)]) == 0

    rec = np.load(run / "run.npz")
    assert rec["populations"].shape == (20, 30, 48)
    assert rec["fitnesses"].shape == (20, 30)
    # the toy evolution improves the best fitness of the run
    assert rec["fitnesses"][-1].max() > rec["fitnesses"][0].max()


def test_the_cli_builds_the_run_with_its_network_features(tmp_path):
    run, out = tmp_path / "run", tmp_path / "out"
    example.main(["--out", str(run)])
    assert nf.main(["build", str(run), "--out", str(out)]) == 0

    rid = "toy_moons_ga_0"
    assert sorted(p.name for p in out.iterdir()) == [f"{rid}.data.json", f"{rid}.json", f"{rid}.w.bin"]
    result = json.loads((out / f"{rid}.json").read_text())
    assert nf.validate_output(result) == []
    # the conditions of the network diagram and the decision map (docs/run-format.md, Section 6)
    assert result["run"]["network"]["layers"] == [2, 16, 1]
    assert result["run"]["dataset"]["kind"] == "points2d"
    assert result["files"] == {"weights": f"{rid}.w.bin", "dataset": f"{rid}.data.json"}
    assert (out / f"{rid}.w.bin").stat().st_size == 20 * 30 * 48 * 2
    assert len(result["parent"]) == 20 * 30


def test_the_same_seed_gives_the_same_run(tmp_path):
    example.main(["--out", str(tmp_path / "a")])
    example.main(["--out", str(tmp_path / "b"), "--seed", "0"])
    assert (tmp_path / "a" / "run.json").read_text() == (tmp_path / "b" / "run.json").read_text()
    for name in ("run.npz", "data.npz"):
        a, b = np.load(tmp_path / "a" / name), np.load(tmp_path / "b" / name)
        assert a.files == b.files
        assert all(np.array_equal(a[k], b[k]) for k in a.files)
