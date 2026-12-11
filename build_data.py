"""Precompute every run shown by the static viewer (site/data/*.json).

Each run: SimpleGA -> joint UMAP -> uniform OT between consecutive generations ->
midpoint-anchored field on a 22 x 22 grid (see core.py). Run with `pixi run build-data`.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

import core

TASKS = ["moons", "blobs", "circles"]
SEEDS = [42, 7, 123]
SIGMAS = {"low": 0.003, "reference": 0.1, "high": 1.0}
GRID = 22
OUT = Path(__file__).parent / "site" / "data"


def nn(a, nd=3):
    a = np.asarray(a, dtype=float)
    return [None if not np.isfinite(x) else round(float(x), nd) for x in a.ravel()]


WINDOWS = {"all": None, "early": (0, 27), "middle": (27, 53), "late": (53, 79)}


def field_json(f):
    return {"count": f.count.astype(int).ravel().tolist(), "n_trans": f.n_trans.ravel().tolist(),
            "u": nn(f.u, 4), "v": nn(f.v, 4), "disp": nn(f.disp, 3),
            "tier": f.tier.astype(int).ravel().tolist()}


def build_one(task, seed, level):
    run = core.run_simple_ga(task, seed, sigma=SIGMAS[level])
    z = core.joint_umap(run.weights, seed=42)
    hexpos = core.hex_declutter(z)
    tr = core.collect_transitions(z, hexpos, GRID)
    best = run.fitness.max(axis=1)
    rank = run.fitness.argsort(1).argsort(1) / (run.fitness.shape[1] - 1)
    # fitness rank over ALL individuals of the run, as in the dissertation
    flat = run.fitness.ravel().argsort().argsort() / (run.fitness.size - 1)
    wins, flows = {}, {}
    hp = hexpos.reshape(-1, 2)
    for name, span in WINDOWS.items():
        ts = list(range(z.shape[0] - 1)) if span is None else list(range(*span))
        f = core.window_field(tr, ts, GRID)
        wins[name] = field_json(f)
        gx, gy, U, V, S, bw = core.smoothed_flow(tr, ts, hexpos, 32, GRID)
        flows[name] = {"u": nn(U, 4), "v": nn(V, 4), "s": nn(S, 3)}
        if name == "all":
            fall = f
    md, spread, occ = core.summary_stats(z, tr, GRID)
    return {
        "task": task, "seed": seed, "level": level, "sigma": SIGMAS[level],
        "T": int(z.shape[0]), "N": int(z.shape[1]), "grid": GRID,
        "z": nn(z, 3), "hex": nn(hexpos, 3), "fitness_rank": [round(float(x), 3) for x in flat],
        "best_fitness": nn(best, 4), "mean_fitness": nn(run.fitness.mean(1), 4),
        "xc": nn(0.5 * (tr.edges_x[:-1] + tr.edges_x[1:]), 3), "yc": nn(0.5 * (tr.edges_y[:-1] + tr.edges_y[1:]), 3),
        "edges_x": nn(tr.edges_x, 3), "edges_y": nn(tr.edges_y, 3),
        "windows": wins,
        "flow": {"n": 32, "gx": nn(gx, 3), "gy": nn(gy, 3), "bandwidth": round(float(bw), 3), "fields": flows},
        "summary": {"mean_displacement": round(md, 3), "spread": round(spread, 3), "occupied": round(occ, 3),
                    "supported_cells": int((fall.tier >= 1).sum()), "eligible_cells": int((fall.tier >= 2).sum()),
                    "stable_cells": int((fall.tier >= 3).sum())},
    }


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    index = []
    only = set(sys.argv[1:])
    for task in TASKS:
        for seed in SEEDS:
            for level in SIGMAS:
                name = f"{task}_{seed}_{level}"
                if only and name not in only:
                    continue
                path = OUT / f"{name}.json"
                if not path.exists():
                    path.write_text(json.dumps(build_one(task, seed, level), separators=(",", ":")))
                    print("built", name, flush=True)
                index.append({"id": name, "task": task, "seed": seed, "level": level,
                              "sigma": SIGMAS[level]})
    if not only:
        (OUT / "index.json").write_text(json.dumps(index, indent=1))


if __name__ == "__main__":
    main()
