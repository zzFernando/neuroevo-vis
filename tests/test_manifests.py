"""The manifests of the published runs (manifests/<id>.json) and their build through the code
path of the command line tool. The tests need neither the run bundle nor a UMAP fit."""
import json
import re
from pathlib import Path

import numpy as np
import pytest

import build_data
from neuroevo_vis import cli as nf
from neuroevo_vis import core, export

pytestmark = pytest.mark.filterwarnings("error")
ROOT = Path(__file__).resolve().parent.parent
MANIFESTS = sorted((ROOT / "manifests").glob("*.json"))


def _metadata(m):
    """The keys of an archive's metadata_json that a manifest copies."""
    return {"algorithm": m["algorithm"]["name"], "algorithm_config": m["algorithm"]["config"],
            "dimensions": m["genome"]["dimension"], "generations": m["generations"],
            "population_size": m["population_size"]}


def test_there_is_one_manifest_for_each_published_run():
    assert [p.stem for p in MANIFESTS] == sorted(e["id"] for e in build_data.run_index())
    assert len(MANIFESTS) == 63


@pytest.mark.parametrize("entry", build_data.run_index(), ids=lambda e: e["id"])
def test_each_manifest_is_valid_and_follows_the_tables(entry):
    path = ROOT / "manifests" / f"{entry['id']}.json"
    m = json.loads(path.read_text(encoding="utf-8"))
    issues = []
    assert nf._check_fields(m, path.name, issues) and issues == []
    assert m == build_data.manifest(entry["task"], entry["algo"], entry["seed"], _metadata(m))
    assert path.read_text(encoding="utf-8") == json.dumps(m, indent=2, ensure_ascii=False) + "\n"
    assert (m["generations"], m["population_size"]) == (80, 50)
    assert m["algorithm"]["name"] == {"ga": "simple_ga_tuned", "openes": "open_es", "cma": "cma_es",
                                      "sepcma": "sep_cma_es"}.get(entry["algo"], "evosax_simple_ga_mutation_diagnostic")
    sigma = {"ga-low": 0.003, "ga-high": 1.0}.get(entry["algo"])
    if sigma is not None or entry["algo"] == "ga":
        assert m["algorithm"]["config"]["mutation_std"] == (sigma or 0.1)


def test_the_documented_manifest_is_that_of_moons_ga_42():
    doc = (ROOT / "docs" / "run-format.md").read_text(encoding="utf-8")
    example = doc.split("**Example.** The manifest of the published run `moons_ga_42`")[1]
    example = re.search(r"```json\n(.*?)\n```", example, re.S).group(1)
    assert json.loads(example) == json.loads((ROOT / "manifests" / "moons_ga_42.json").read_text())


def _bundle(runs, task, algo, seed, dim, T=16, N=12):
    """A synthetic archive of the bundle, with its metadata_json and, for 2D, its dataset."""
    rng = np.random.default_rng(5)
    pops = rng.normal(0.0, 1.0, size=(T, N, dim)).astype(np.float32)
    pops[:, 2:, :2] = rng.normal(0.0, 0.05, size=(T, N - 2, 2)) + np.linspace(0, 0.3, T)[:, None, None]
    pops[:, 0, :2], pops[:, 1, :2] = -2.0 + 0.01 * pops[:, 0, 2:4], 2.0 + 0.01 * pops[:, 1, 2:4]
    fit = rng.normal(size=(T, N)).astype(np.float32)
    fit[3, :2] = fit[3, 2]
    meta = {"algorithm": "simple_ga_tuned", "algorithm_config": {"mutation_std": 0.1}, "dimensions": dim,
            "generations": T, "population_size": N}
    arrays = {"populations": pops, "fitnesses": fit, "metadata_json": np.array(json.dumps(meta))}
    if algo.startswith("ga"):
        arrays["parent_index"] = np.vstack([-np.ones((1, N), np.int64), rng.integers(0, N, size=(T - 1, N))])
    np.savez(build_data.run_file(task, algo, seed), **arrays)
    if dim == 48:
        np.savez(runs / f"{task}_data_seed{seed}.npz", X=rng.normal(size=(6, 2)).astype(np.float32),
                 y=np.array([0, 1, 0, 1, 1, 0], np.float32))


@pytest.mark.parametrize(("task", "algo", "dim"), [("moons", "ga", 48), ("blobs", "cma", 48),
                                                    ("mnist-h4", "ga", 3176)])
def test_a_published_run_built_from_its_manifest_equals_the_previous_build(monkeypatch, tmp_path, task, algo, dim):
    """build_published (manifest, neuroevo_vis.cli.validate and build) writes what build_one and
    export_extras wrote, apart from the run block and the hash of the manifest."""
    runs, out, weights, manifests = (tmp_path / n for n in ("runs", "out", "weights", "manifests"))
    for folder in (runs, out, manifests):
        folder.mkdir()
    for name, value in (("RUNS", runs), ("OUT", out), ("WEIGHTS", weights), ("MANIFESTS", manifests)):
        monkeypatch.setattr(build_data, name, value)
    monkeypatch.setattr(core, "joint_umap", lambda w, **kw: (w[..., :2] * np.float32(1.37)).astype(np.float32))
    seed = 7
    rng = np.random.default_rng(3)
    subset = (rng.integers(0, 256, size=(3000, 784), dtype=np.uint8), rng.integers(0, 10, size=3000, dtype=np.uint8))
    monkeypatch.setattr(build_data, "mnist_subset", lambda s: subset if s == seed else None)
    _bundle(runs, task, algo, seed, dim)
    entry = {"id": f"{task}_{algo}_{seed}", "task": task, "algo": algo, "seed": seed}
    build_data.write_manifests([entry])
    mpath = manifests / f"{entry['id']}.json"

    new = json.loads(json.dumps(build_data.build_published(entry)))
    side = {p.name: p.read_bytes() for folder in (out, weights) if folder.exists() for p in folder.iterdir()}
    for p in [*out.iterdir(), *(weights.iterdir() if weights.exists() else [])]:
        p.unlink()
    with np.load(build_data.run_file(task, algo, seed)) as rec:
        ref = build_data.build_one(task, algo, seed, rec=rec)
        build_data.export_extras(task, algo, seed, entry["id"], ref, rec=rec)
    ref = json.loads(json.dumps(ref))
    ref_side = {p.name: p.read_bytes() for folder in (out, weights) if folder.exists() for p in folder.iterdir()}

    assert nf.validate_output(new) == []
    run = new.pop("run")
    manifest = json.loads(mpath.read_text())
    manifest.get("dataset", {}).pop("file", None)
    assert run == {k: manifest[k] for k in run} and "data" not in run and "record" not in run
    assert new["provenance"]["input"].pop("manifest_sha256") == export.sha256(mpath)
    assert json.dumps(new) == json.dumps(ref)  # same keys in the same order, same values
    assert side == ref_side
    assert set(new["files"]) == ({"weights", "dataset"} if dim == 48 else {"weights_int8", "mnist"})
    assert run["dataset"] == {"kind": "points2d" if dim == 48 else "mnist"}
