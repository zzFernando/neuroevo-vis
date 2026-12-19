"""Precompute every run shown by the static viewer (site/data/*.json).

Inputs are the recorded populations of the dissertation (the run bundle of
https://github.com/zzFernando/beyond-fitness-curves, Zenodo 10.5281/zenodo.24443810).
Point RUNS at the extracted `runs/` directory, or pass --runs DIR.

Each run: recorded populations -> joint UMAP -> uniform OT between consecutive generations ->
midpoint-anchored field on a 22 x 22 grid (see src/neuroevo_vis/core.py). Run with
`pixi run build-data`.

Each run is described by its manifest manifests/<id>.json (docs/run-format.md, section 2.2),
whose paths name files of the bundle's runs/ directory. The manifests are generated from the
tables below and the metadata of each archive with --write-manifests, and every run is built
from its manifest by neuroevo_vis.cli.validate and neuroevo_vis.cli.build, the code path of the
command line tool neuroevo-vis.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
from pathlib import Path

import numpy as np

from neuroevo_vis import cli
from neuroevo_vis.export import DECIMALS, build_run, dataset_json, int8_weights, int16_weights, mnist_bytes, nn, parameters

RUNS = Path(os.environ.get("RUNS", Path.home() / "beyond-fitness-curves" / "runs"))
TASKS = ["moons", "blobs", "circles", "mnist", "mnist-h4"]
SEEDS = [42, 7, 123]
ALGOS = {"ga": "simple_ga_tuned", "openes": "open_es", "cma": "cma_es", "sepcma": "sep_cma_es"}
OUT = Path(__file__).parent / "site" / "data"
MANIFESTS = Path(__file__).parent / "manifests"  # run.json manifest of each run, named <id>.json
WEIGHTS = Path(__file__).parent / "weights"  # large per-individual MNIST weights, not in git or in dist
RECORD = "10.5281/zenodo.24443810"  # Zenodo record of the run bundle


# Manifest metadata of each task and algorithm key. The titles are the English labels of the
# viewer (web/src/lib/i18n.js); the fitness and the networks are those of the run generators of
# the bundle (scripts/runs/evolve_moons.py and evolve_mnist.py) and of the dissertation, Eqs.
# (3.13) and (3.14).
TASK_TITLES = {"moons": "Make Moons", "blobs": "Blobs", "circles": "Circles", "mnist": "MNIST h16",
               "mnist-h4": "MNIST h4"}
ALGO_TITLES = {"ga": "SimpleGA", "ga-low": "SimpleGA, low mutation", "ga-high": "SimpleGA, high mutation",
               "openes": "OpenES", "cma": "CMA-ES", "sepcma": "sep-CMA-ES"}
FITNESS_2D = {"name": "negative mean binary cross-entropy", "direction": "maximize"}
FITNESS_MNIST = {"name": "negative mean cross-entropy", "direction": "maximize"}
NETWORK_2D = {"layers": [2, 16, 1], "activation": "tanh", "output": "logit", "bias": False, "input_scaling": "none"}


def mnist_network(hid):
    return {"layers": [784, hid, 10], "activation": "tanh", "output": "softmax", "bias": False,
            "input_scaling": "fan_in"}


def run_file(task, algo, seed):
    """Name of the recorded run for a viewer id: task, algorithm key, seed."""
    if algo in ("ga-low", "ga-high"):  # mutation-diagnostic discovery blocks, Make Moons only
        level = algo.split("-")[1]
        return RUNS / f"mutation_diagnostic_moons_discovery_{level}_data{seed}_search{seed}.npz"
    stem = {"mnist": "mnist", "mnist-h4": "mnist_h4"}.get(task, task)
    return RUNS / f"{stem}_{ALGOS[algo]}_seed{seed}.npz"


def task_algos(task):
    """Algorithms with a recorded run: full CMA-ES does not fit MNIST h16 (12,704 weights)."""
    algos = list(ALGOS)
    if task == "mnist":
        algos.remove("cma")
    if task == "moons":
        algos += ["ga-low", "ga-high"]
    return algos


def run_index():
    return [
        {"id": f"{task}_{algo}_{seed}", "task": task, "algo": algo, "seed": seed}
        for task in TASKS for algo in task_algos(task) for seed in SEEDS
    ]


def manifest(task, algo, seed, meta):
    """The run.json manifest (docs/run-format.md, section 2.2) of a published run, from the
    tables above and meta, the metadata_json of its archive. Its paths are base names in the
    bundle's runs/ directory, except the MNIST subset (mnist_subset_file), which the bundle does
    not hold and write_mnist_subset writes."""
    dim = meta["dimensions"]
    _check_weight_dim(dim)
    out = {
        "schema_version": "1.0.0",
        "id": f"{task}_{algo}_{seed}",
        "title": f"{TASK_TITLES[task]}, {ALGO_TITLES[algo]}",
        "data": run_file(task, algo, seed).name,
        "task": task,
        "algorithm": {"name": meta["algorithm"], "config": meta["algorithm_config"]},
        "seed": seed,
        "generations": meta["generations"],
        "population_size": meta["population_size"],
        "fitness": dict(FITNESS_2D if dim == 48 else FITNESS_MNIST),
        "genome": {"kind": "real", "dimension": dim},
        "network": dict(NETWORK_2D) if dim == 48 else mnist_network(16 if dim == 12704 else 4),
    }
    out["dataset"] = ({"kind": "points2d", "file": f"{task}_data_seed{seed}.npz"} if dim == 48
                      else {"kind": "mnist", "file": mnist_subset_file(seed)})
    out["record"] = RECORD
    return out


def write_manifests(entries):
    """Write manifests/<id>.json for each entry of the run index from its archive's metadata."""
    MANIFESTS.mkdir(exist_ok=True)
    for entry in entries:
        task, algo, seed = entry["task"], entry["algo"], entry["seed"]
        with np.load(run_file(task, algo, seed), allow_pickle=False) as rec:
            meta = json.loads(str(rec["metadata_json"]))
        text = json.dumps(manifest(task, algo, seed, meta), indent=2, ensure_ascii=False) + "\n"
        (MANIFESTS / f"{entry['id']}.json").write_text(text, encoding="utf-8")
        print("manifest", entry["id"], flush=True)


def build_published(entry):
    """Run JSON of a published run built from its manifest with neuroevo_vis.cli, as the command
    line tool builds it, and its side files written under the names of the published runs: the
    2D dataset as data_<task>_<seed>.json, the MNIST weights in WEIGHTS, and the MNIST subset
    as mnist_data_<seed>.bin (docs/run-format.md, section 4.4). The tool reads the files of the
    manifest from a temporary folder that links those of RUNS and holds the MNIST subset."""
    task, algo, seed = entry["task"], entry["algo"], entry["seed"]
    path = MANIFESTS / f"{entry['id']}.json"
    m = json.loads(path.read_text(encoding="utf-8"))
    with tempfile.TemporaryDirectory() as tmp:
        stage = Path(tmp)
        for name in (m["data"], m.get("dataset", {}).get("file")):
            if name and (RUNS / name).exists():
                (stage / name).symlink_to((RUNS / name).resolve())
        if m.get("dataset", {}).get("kind") == "mnist":
            write_mnist_subset(seed, stage)
        checked = cli.validate(path, data_dir=stage)
        if checked.errors:
            raise ValueError(f"{path}: " + "; ".join(map(str, checked.errors)))
        d, blobs = cli.build(checked, algo=algo, names={"dataset": f"data_{task}_{seed}.json",
                                                                    "mnist": f"mnist_data_{seed}.bin"})
    for key, name in d["files"].items():
        if key == "weights_int8":
            WEIGHTS.mkdir(exist_ok=True)
            (WEIGHTS / name).write_bytes(blobs[name])
        elif key not in ("dataset", "mnist") or not (OUT / name).exists():  # shared by several runs
            (OUT / name).write_bytes(blobs[name])
    return d


def mnist_subset(seed):
    """The 3,000-example training subset the MNIST fitness is computed on, pixels and labels as
    uint8. Same sampling as the run generator (numpy default_rng(seed) choice without replacement)."""
    sys.path.insert(0, str(RUNS.parent / "src"))
    from mnist_raw import load_mnist_raw

    X, y = load_mnist_raw()
    idx = np.random.default_rng(seed).choice(len(X), size=3000, replace=False)
    return X[idx].astype(np.uint8), y[idx].astype(np.uint8)


def mnist_subset_file(seed):
    return f"mnist_subset_seed{seed}.npz"


def write_mnist_subset(seed, folder):
    """The MNIST subset as the dataset archive of a manifest (docs/run-format.md, section 2.2)."""
    X, y = mnist_subset(seed)
    np.savez(Path(folder) / mnist_subset_file(seed), X=X, y=y)


def export_mnist_data(seed):
    """The MNIST subset as raw bytes (mnist_bytes): per-pixel mean and std (float32), labels
    (uint8), pixels (uint8)."""
    path = OUT / f"mnist_data_{seed}.bin"
    if path.exists():
        return
    path.write_bytes(mnist_bytes(*mnist_subset(seed)))


def _check_weight_dim(dim):
    if dim not in (48, 3176, 12704):
        raise ValueError(f"Unsupported weight dimension: {dim}")


def export_extras(task, algo, seed, name, d=None, rec=None):
    """Export fitness, recorded parents (SimpleGA only), datasets, and quantized weights.

    The 2D tasks use int16 weights (<id>.w.bin). MNIST uses int8 weights (<id>.w8.bin)
    with a scale for each layer of each individual.
    """
    if rec is None:
        rec = np.load(run_file(task, algo, seed))
    pops = rec["populations"].astype(np.float32)
    dim = pops.shape[-1]
    _check_weight_dim(dim)
    extras = {"fitness": nn(rec["fitnesses"], DECIMALS["fitness"])}
    files = {}
    if dim != 48:
        hid = 16 if dim == 12704 else 4
        # int8 per individual and per layer; the browser reads one individual with a byte-range request
        data, wq = int8_weights(pops, hid)
        WEIGHTS.mkdir(exist_ok=True)
        (WEIGHTS / f"{name}.w8.bin").write_bytes(data)
        files["weights_int8"] = f"{name}.w8.bin"
        extras["hid"] = hid
        extras["wq"] = wq
        export_mnist_data(seed)
        if (OUT / f"mnist_data_{seed}.bin").exists():
            files["mnist"] = f"mnist_data_{seed}.bin"
    if dim == 48:  # The 2D tasks use one scale for the run and an int16 file.
        data, scale = int16_weights(pops)
        (OUT / f"{name}.w.bin").write_bytes(data)
        files["weights"] = f"{name}.w.bin"
        extras["wscale"] = scale
    if algo.startswith("ga"):
        extras["parent"] = rec["parent_index"].astype(int).ravel().tolist()
    dpath = OUT / f"data_{task}_{seed}.json"
    if dim == 48 and not dpath.exists():
        ds = np.load(RUNS / f"{task}_data_seed{seed}.npz")
        dpath.write_text(dataset_json(ds["X"], ds["y"]))
    if dim == 48 and dpath.exists():
        files["dataset"] = dpath.name
    extras["files"] = files
    if d is not None:
        d.update(extras)
        return d
    p = OUT / f"{name}.json"
    data = json.loads(p.read_text()); data.update(extras)
    p.write_text(json.dumps(data, separators=(",", ":")))


def build_one(task, algo, seed, rec=None, direction="maximize", record=RECORD, run=None):
    """Run JSON of version 1.1.0 (docs/run-format.md) for one recorded run of the dissertation,
    with the default parameters and without the side files of export_extras. The recorded
    fitness is kept as it is; best_fitness and fitness_rank follow the direction. run is the
    optional run block (see run_block)."""
    source = run_file(task, algo, seed)
    if rec is None:
        rec = np.load(source)
    pops, fit = rec["populations"].astype(float), rec["fitnesses"].astype(float)
    _check_weight_dim(pops.shape[-1])
    return build_run(pops, fit, task=task, algo=algo, seed=seed, source=source,
                     params=parameters(pops.shape[0] - 1, seed), direction=direction, record=record, run=run)


def main():
    global RUNS, OUT, WEIGHTS, MANIFESTS
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=Path, default=RUNS)
    ap.add_argument("--out", type=Path, default=OUT, help="output folder of the run JSON files (site/data)")
    ap.add_argument("--weights", type=Path, default=WEIGHTS, help="output folder of the MNIST int8 weights")
    ap.add_argument("--manifests", type=Path, default=MANIFESTS, help="folder of the <id>.json manifests")
    ap.add_argument("--only", help="build a single id, e.g. moons_ga_42")
    ap.add_argument("--tasks", nargs="*", help="restrict to these tasks")
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument("--extras-only", action="store_true", help="add weights/fitness/dataset to already built runs")
    mode.add_argument("--force", action="store_true", help="rebuild selected runs even if their JSON already exists")
    mode.add_argument("--write-manifests", action="store_true",
                      help="write the manifests of the selected runs from the tables and the archives' metadata")
    args = ap.parse_args()
    RUNS, OUT, WEIGHTS, MANIFESTS = args.runs, args.out, args.weights, args.manifests
    index = run_index()
    selected = [entry for entry in index if not (args.tasks and entry["task"] not in args.tasks)
                and not (args.only and entry["id"] != args.only)]
    if args.write_manifests:
        write_manifests(selected)
        return
    OUT.mkdir(parents=True, exist_ok=True)
    for entry in selected:
        name, task, algo, seed = entry["id"], entry["task"], entry["algo"], entry["seed"]
        path = OUT / f"{name}.json"
        if args.extras_only:
            export_extras(task, algo, seed, name)
            print("extras", name, flush=True)
        elif args.force or not path.exists():
            d = build_published(entry)
            path.write_text(json.dumps(d, separators=(",", ":")))
            print("built", name, flush=True)
    (OUT / "index.json").write_text(json.dumps(index, indent=1))


if __name__ == "__main__":
    main()
