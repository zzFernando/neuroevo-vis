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


def build_one(task, seed, level):
    run = core.run_simple_ga(task, seed, sigma=SIGMAS[level])
    z = core.joint_umap(run.weights, seed=42)
    f = core.build_field(z, GRID)
    best = run.fitness.max(axis=1)
    rank = run.fitness.argsort(1).argsort(1) / (run.fitness.shape[1] - 1)
    return {
        "task": task, "seed": seed, "level": level, "sigma": SIGMAS[level],
        "T": int(z.shape[0]), "N": int(z.shape[1]), "grid": GRID,
        "z": nn(z, 3), "fitness_rank": [round(float(x), 2) for x in rank.ravel()],
        "best_fitness": nn(best, 4), "mean_fitness": nn(run.fitness.mean(1), 4),
        "xc": nn(f.xc, 3), "yc": nn(f.yc, 3),
        "count": f.count.astype(int).ravel().tolist(), "n_trans": f.n_trans.ravel().tolist(),
        "u": nn(f.u, 4), "v": nn(f.v, 4), "disp": nn(f.disp, 3),
        "eligible": f.eligible.astype(int).ravel().tolist(),
        "summary": {"mean_displacement": round(f.mean_disp, 3), "spread": round(f.spread, 3),
                    "occupied": round(f.occupied, 3), "eligible_cells": int(f.eligible.sum()),
                    "supported_cells": int((f.count > 0).sum())},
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
