"""Precompute every run shown by the static viewer (site/data/*.json).

Inputs are the recorded populations of the dissertation (the run bundle of
https://github.com/zzFernando/beyond-fitness-curves, Zenodo 10.5281/zenodo.24443810).
Point RUNS at the extracted `runs/` directory, or pass --runs DIR.

Each run: recorded populations -> joint UMAP -> uniform OT between consecutive generations ->
midpoint-anchored field on a 22 x 22 grid (see core.py). Run with `pixi run build-data`.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

import numpy as np
from scipy.stats import rankdata

import core

RUNS = Path(os.environ.get("RUNS", Path.home() / "beyond-fitness-curves" / "runs"))
TASKS = ["moons", "blobs", "circles", "mnist", "mnist-h4"]
SEEDS = [42, 7, 123]
ALGOS = {"ga": "simple_ga_tuned", "openes": "open_es", "cma": "cma_es", "sepcma": "sep_cma_es"}
GRID = 22
OUT = Path(__file__).parent / "site" / "data"
WEIGHTS = Path(__file__).parent / "weights"  # large per-individual MNIST weights, not in git or in dist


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


def nn(a, nd=3):
    a = np.asarray(a, dtype=float)
    return [None if not np.isfinite(x) else round(float(x), nd) for x in a.ravel()]


def windows_for(n_tr: int):
    if n_tr < 3:
        raise ValueError(f"Need at least 3 transitions for early/middle/late windows, got {n_tr}")
    q, r = divmod(n_tr, 3)
    e = q + (1 if r > 0 else 0)
    m = q + (1 if r > 1 else 0)
    return {"all": None, "early": (0, e), "middle": (e, e + m), "late": (e + m, n_tr)}


WINDOWS = windows_for(79)


def field_json(f):
    return {"count": f.count.astype(int).ravel().tolist(), "n_trans": f.n_trans.ravel().tolist(),
            "u": nn(f.u, 4), "v": nn(f.v, 4), "disp": nn(f.disp, 3),
            "tier": f.tier.astype(int).ravel().tolist()}


def export_mnist_data(seed):
    """The 3,000-example training subset the MNIST fitness is computed on, as raw bytes:
    per-pixel mean and std (float32), labels (uint8), pixels (uint8). Same sampling as the
    run generator (numpy default_rng(seed) choice without replacement)."""
    path = OUT / f"mnist_data_{seed}.bin"
    if path.exists():
        return
    sys.path.insert(0, str(RUNS.parent / "src"))
    from mnist_raw import load_mnist_raw

    X, y = load_mnist_raw()
    idx = np.random.default_rng(seed).choice(len(X), size=3000, replace=False)
    sub = X[idx].astype(np.float32)
    mean, std = sub.mean(0), sub.std(0)
    std[std == 0] = 1.0
    path.write_bytes(mean.astype("<f4").tobytes() + std.astype("<f4").tobytes()
                     + y[idx].astype(np.uint8).tobytes() + sub.astype(np.uint8).tobytes())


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
    extras = {"fitness": nn(rec["fitnesses"], 4)}
    if dim != 48:
        hid = 16 if dim == 12704 else 4
        # int8 per individual and per layer; the browser reads one individual with a byte-range request
        w1, w2 = pops[..., : 784 * hid], pops[..., 784 * hid :]
        s1 = np.abs(w1).max(-1) / 127.0
        s2 = np.abs(w2).max(-1) / 127.0
        s1[s1 == 0] = 1.0
        s2[s2 == 0] = 1.0
        q = np.concatenate([np.round(w1 / s1[..., None]), np.round(w2 / s2[..., None])], -1).astype(np.int8)
        WEIGHTS.mkdir(exist_ok=True)
        (WEIGHTS / f"{name}.w8.bin").write_bytes(q.reshape(-1, pops.shape[-1]).tobytes())
        extras["hid"] = hid
        extras["wq"] = [round(float(v), 7) if v >= 1e-3 else float(f"{v:.7g}") for v in np.stack([s1, s2], -1).ravel()]
        export_mnist_data(seed)
    if dim == 48:  # The 2D tasks use one scale for the run and an int16 file.
        scale = float(np.abs(pops).max()) / 32767.0
        if scale == 0:
            scale = 1.0
        (OUT / f"{name}.w.bin").write_bytes(np.round(pops.ravel() / scale).astype("<i2").tobytes())
        extras["wscale"] = scale
    if algo.startswith("ga"):
        extras["parent"] = rec["parent_index"].astype(int).ravel().tolist()
    dpath = OUT / f"data_{task}_{seed}.json"
    if dim == 48 and not dpath.exists():
        ds = np.load(RUNS / f"{task}_data_seed{seed}.npz")
        dpath.write_text(json.dumps({"X": nn(ds["X"], 3), "y": ds["y"].astype(int).tolist()}, separators=(",", ":")))
    if d is not None:
        d.update(extras)
        return d
    p = OUT / f"{name}.json"
    data = json.loads(p.read_text()); data.update(extras)
    p.write_text(json.dumps(data, separators=(",", ":")))


def fitness_rank(fit):
    """Rank of each fitness over the whole run, scaled to [0, 1].

    Equal fitness values receive the mean of the ranks they occupy, so the rank of an
    individual does not depend on the storage order of the population.
    """
    fit = np.asarray(fit, dtype=float).ravel()
    return (rankdata(fit, method="average") - 1) / max(fit.size - 1, 1)


def build_one(task, algo, seed, rec=None):
    if rec is None:
        rec = np.load(run_file(task, algo, seed))
    pops, fit = rec["populations"].astype(float), rec["fitnesses"].astype(float)
    _check_weight_dim(pops.shape[-1])
    z = core.joint_umap(pops, seed=42)
    hexpos = core.hex_declutter(z)
    tr = core.collect_transitions(z, hexpos, GRID)
    best = fit.max(axis=1)
    # fitness rank over ALL individuals of the run, as in the dissertation
    flat = fitness_rank(fit)
    wins, flows = {}, {}
    for name, span in windows_for(z.shape[0] - 1).items():
        ts = list(range(z.shape[0] - 1)) if span is None else list(range(*span))
        f = core.window_field(tr, ts, GRID, seed=core.BOOTSTRAP_RANDOM_STATE + seed)
        wins[name] = field_json(f)
        gx, gy, U, V, S, bw = core.smoothed_flow(tr, ts, hexpos, 32, GRID)
        flows[name] = {"u": nn(U, 4), "v": nn(V, 4), "s": nn(S, 3)}
        if name == "all":
            fall = f
    md, spread, occ = core.summary_stats(z, tr, GRID)
    return {
        "task": task, "algo": algo, "seed": seed, "source": run_file(task, algo, seed).name,
        "T": int(z.shape[0]), "N": int(z.shape[1]), "grid": GRID,
        "z": nn(z, 3), "hex": nn(hexpos, 3), "fitness_rank": [round(float(x), 3) for x in flat],
        "best_fitness": nn(best, 4), "mean_fitness": nn(fit.mean(1), 4),
        "xc": nn(0.5 * (tr.edges_x[:-1] + tr.edges_x[1:]), 3), "yc": nn(0.5 * (tr.edges_y[:-1] + tr.edges_y[1:]), 3),
        "edges_x": nn(tr.edges_x, 3), "edges_y": nn(tr.edges_y, 3),
        "windows": wins,
        "flow": {"n": 32, "gx": nn(gx, 3), "gy": nn(gy, 3), "bandwidth": round(float(bw), 3), "fields": flows},
        "summary": {"mean_displacement": round(md, 3), "spread": round(spread, 3), "occupied": round(occ, 3),
                    "supported_cells": int((fall.tier >= 1).sum()), "eligible_cells": int((fall.tier >= 2).sum()),
                    "stable_cells": int((fall.tier >= 3).sum())},
    }


def main():
    global RUNS
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=Path, default=RUNS)
    ap.add_argument("--only", help="build a single id, e.g. moons_ga_42")
    ap.add_argument("--tasks", nargs="*", help="restrict to these tasks")
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument("--extras-only", action="store_true", help="add weights/fitness/dataset to already built runs")
    mode.add_argument("--force", action="store_true", help="rebuild selected runs even if their JSON already exists")
    args = ap.parse_args()
    RUNS = args.runs
    OUT.mkdir(parents=True, exist_ok=True)
    index = run_index()
    for entry in index:
        name, task, algo, seed = entry["id"], entry["task"], entry["algo"], entry["seed"]
        if (args.tasks and task not in args.tasks) or (args.only and name != args.only):
            continue
        path = OUT / f"{name}.json"
        if args.extras_only:
            export_extras(task, algo, seed, name)
            print("extras", name, flush=True)
        elif args.force or not path.exists():
            with np.load(run_file(task, algo, seed)) as rec:
                d = build_one(task, algo, seed, rec=rec)
                export_extras(task, algo, seed, name, d, rec=rec)
            path.write_text(json.dumps(d, separators=(",", ":")))
            print("built", name, flush=True)
    (OUT / "index.json").write_text(json.dumps(index, indent=1))


if __name__ == "__main__":
    main()
