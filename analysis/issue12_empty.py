"""Counterfactual: count bootstrap resamples with no segment in the cell as failures.
Usage: python3 issue12_empty.py OUT_DIR"""
import argparse
import json

import numpy as np
import pandas as pd

ap = argparse.ArgumentParser(description="Issue #12: empty resamples counted as failures")
ap.add_argument("out_dir", help="output directory of issue12_measure.py")
with open(f"{ap.parse_args().out_dir}/cells_all.json") as fh:
    c = pd.DataFrame(json.load(fh))
c = c[c.window == "all"].copy()
MN = ["mnist", "mnist-h4"]; ES = ["openes", "sepcma", "cma"]
c["group"] = np.where(c.task.isin(MN) & c.algo.isin(ES), "MNIST ES", np.where(c.task.isin(MN), "MNIST GA", "2D " + c.algo))
c["same_cf"] = c.same * (1 - c.frac_empty)
# empty resamples as zero projection: the 2.5th percentile is then <= 0 when more than 2.5% are empty
c["stable_cf"] = c.stable & (c.same_cf >= 0.95) & (c.frac_empty <= 0.025)
c["stable_cf_halfplane"] = c.stable & (c.same_cf >= 0.95)
print(c.groupby("group").agg(cells=("stable", "size"), stable=("stable", "mean"),
                             empty_gt_5pct=("frac_empty", lambda s: (s > 0.05).mean()),
                             stable_if_empty_fail_halfplane=("stable_cf_halfplane", "mean"),
                             stable_if_empty_zero=("stable_cf", "mean")).to_markdown(floatfmt=".3f"))
r = c[~(c.group == "MNIST ES")]
print("\nreference cells with R_tr >= 0.986:", int((r.R_tr >= 0.986).sum()), "stable:", int(r[r.R_tr >= 0.986].stable.sum()))
sel = (r.R_tr >= 0.986) & (r.n_trans <= 6)
print("of which n_trans <= 6:", int(sel.sum()), "stable:", int(r[sel].stable.sum()))
