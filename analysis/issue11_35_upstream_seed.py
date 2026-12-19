"""Stable counts of the dissertation's Table runs (Make Moons and MNIST h16 SimpleGA, whole run)
with the upstream bootstrap seed 20260714 + run seed (beyond-fitness-curves
src/visualizations/field_postmatching_audit.py:30 and :671), under the published rule and A1, A2, B.
Reuses variants() from issue11_35_measure.py. Usage: python issue11_35_upstream_seed.py WORKTREE DATA_DIR ZCACHE"""
import argparse
import json

import numpy as np
from common import load_pipeline
from issue11_35_measure import norm_per_t, variants

RUNS = ["moons_ga_42", "moons_ga_7", "moons_ga_123", "mnist_ga_42", "mnist_ga_7", "mnist_ga_123"]


def main():
    ap = argparse.ArgumentParser(description="Stable counts under the upstream bootstrap seed")
    ap.add_argument("worktree", help="checkout whose core.py is used")
    ap.add_argument("data", help="published data directory (site/data)")
    ap.add_argument("zcache", help="directory of <run>.npy written by recompute_z.py")
    a = ap.parse_args()
    core, _ = load_pipeline(a.worktree)
    for r in RUNS:
        with open(f"{a.data}/{r}.json") as fh:
            d = json.load(fh)
        T = d["T"]
        z = np.load(f"{a.zcache}/{r}.npy")
        tr = core.collect_transitions(z, z, 22); ts = list(range(T - 1))
        f = core.window_field(tr, ts, 22)
        elig = (f.count >= 10) & (f.n_trans >= 5)
        per_t = core._cell_arrays(tr, ts, 22)[-1]
        v = variants(per_t, norm_per_t(tr, ts), elig, seed=20260714 + d["seed"])
        print(r, "eligible", int(elig.sum()), "stable", {k: int(v[k].sum()) for k in ("base", "A1", "A2", "B")},
              "empty", int(v["n_empty"].sum()), "cancel", int(v["n_cancel"].sum()))


if __name__ == "__main__":
    main()
