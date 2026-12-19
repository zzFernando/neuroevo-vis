"""Recompute the joint UMAP coordinates z of every published run from the Zenodo run bundle
with core.joint_umap (same call as build_data.build_one) and cache them as .npy, so that the
analyses use unrounded z. The exported z in site/data is rounded to 3 decimals, which moves
some OT midpoints across cell edges and does not reproduce the published tiers.
Usage: python recompute_z.py WORKTREE RUNS_DIR DATA_DIR CACHE_DIR"""
import argparse
import json
import os
import time
from pathlib import Path

import numpy as np
from common import load_pipeline, run_names


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("worktree", help="checkout whose core.py and build_data.py are used")
    ap.add_argument("runs", help="Zenodo run bundle (the RUNS directory of build_data.py)")
    ap.add_argument("data", help="published data directory (site/data)")
    ap.add_argument("cache", help="output directory for <run>.npy")
    a = ap.parse_args()
    core, build_data = load_pipeline(a.worktree)
    build_data.RUNS = Path(a.runs)
    os.makedirs(a.cache, exist_ok=True)
    for r in run_names(a.data):
        out = f"{a.cache}/{r}.npy"
        if os.path.exists(out):
            continue
        with open(f"{a.data}/{r}.json") as fh:
            d = json.load(fh)
        t0 = time.time()
        rec = np.load(build_data.run_file(d["task"], d["algo"], d["seed"]))
        z = core.joint_umap(rec["populations"].astype(float), seed=42)
        ze = np.array(d["z"], float).reshape(d["T"], d["N"], 2)
        np.save(out, z)
        print(r, f"max|round(z,3)-exported|={np.abs(np.round(z, 3) - ze).max():.4g}", "%.1fs" % (time.time() - t0),
              flush=True)


if __name__ == "__main__":
    main()
