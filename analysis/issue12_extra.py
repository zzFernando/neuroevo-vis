"""Extra tables: null rejection rates in compact form and drift-to-spread ratios.
Usage: python3 issue12_extra.py OUT_DIR DATA_DIR"""
import argparse
import json

import numpy as np
import pandas as pd
from common import run_names

ap = argparse.ArgumentParser(description="Issue #12: null rejection rates and drift-to-spread ratios")
ap.add_argument("out_dir", help="output directory of issue12_measure.py")
ap.add_argument("data", help="published data directory (site/data)")
args = ap.parse_args()
OUT, DATA = args.out_dir, args.data
MN = ["mnist", "mnist-h4"]; ES = ["openes", "sepcma", "cma"]
with open(f"{OUT}/nulls_all.json") as fh:
    n = pd.DataFrame(json.load(fh))
n["group"] = np.where(n.task.isin(MN) & n.algo.isin(ES), "MNIST ES", np.where(n.task.isin(MN), "MNIST GA", "2D " + n.algo))
na = n[n.window == "all"]
t = na.groupby(["group", "null"]).stable_rate.mean().map(lambda s: 1 - s).unstack()
t.insert(0, "cells", na[na.null == "rot_transition"].groupby("group").size())
print("rejection rate under each null, window all\n", t.to_markdown(floatfmt=".3f"))
rows = []
for run in run_names(DATA):
    with open(f"{DATA}/{run}.json") as fh:
        d = json.load(fh)
    s = d["summary"]
    fam = "MNIST h16" if d["task"] == "mnist" else "MNIST h4" if d["task"] == "mnist-h4" else "2D"
    rows.append(dict(family=fam, algo=d["algo"], mean_disp=s["mean_displacement"], spread=s["spread"],
                     ratio=s["mean_displacement"] / s["spread"], occupied=s["occupied"]))
r = pd.DataFrame(rows).groupby(["family", "algo"]).agg(["min", "max"])
print("\nmean OT displacement / mean RMS radius per generation (published summaries)\n", r.to_markdown(floatfmt=".3f"))
