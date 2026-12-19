"""Tables for the issue #12 report from the output of issue12_measure.py.

Usage: python3 issue12_summarize.py OUT_DIR [TAG]
"""
import argparse
import json

import numpy as np
import pandas as pd

ap = argparse.ArgumentParser(description="Tables for the issue #12 report")
ap.add_argument("out_dir", help="output directory of issue12_measure.py")
ap.add_argument("tag", nargs="?", default="all", help="suffix of the output files (TAG of issue12_measure.py)")
args = ap.parse_args()
OUT, TAG = args.out_dir, args.tag
pd.set_option("display.width", 250); pd.set_option("display.max_rows", 500); pd.set_option("display.max_columns", 40)


def load(name):
    with open(f"{OUT}/{name}_{TAG}.json") as fh:
        return pd.DataFrame(json.load(fh))


runs, cells, nulls = load("runs"), load("cells"), load("nulls")


def fam(t):
    return "MNIST h16" if t == "mnist" else "MNIST h4" if t == "mnist-h4" else "2D"


for df in (runs, cells, nulls):
    df["family"] = df.task.map(fam)
ES = ["openes", "sepcma", "cma"]
MN = ["mnist", "mnist-h4"]


def md(df, floatfmt=3):
    return df.to_markdown(floatfmt=f".{floatfmt}f")


print("## Tier mismatches between recomputation and published JSON (all runs, all windows)")
mm = runs[runs.tier_mismatch > 0]
print(f"{len(mm)} of {len(runs)} run-windows differ in at least one cell; total cells {mm.tier_mismatch.sum()}")
print(md(mm[["run", "window", "tier_mismatch", "pub_eligible", "eligible", "pub_stable", "stable"]], 0))
mn = runs[runs.task.isin(MN) & runs.algo.isin(ES)]
print("MNIST ES run-windows with mismatch:", int((mn.tier_mismatch > 0).sum()))

print("\n## Published eligible and stable counts, MNIST runs")
t = runs[runs.task.isin(MN)].copy()
t["cell"] = t.pub_stable.astype(str) + "/" + t.pub_eligible.astype(str)
pv = t.pivot_table(index=["task", "algo", "seed"], columns="window", values="cell", aggfunc="first")
print(md(pv[["all", "early", "middle", "late"]]))
print("\nsupported cells and cells per transition (window all)")
a = runs[runs.window == "all"]
print(md(a.groupby(["family", "algo"])[["supported", "eligible", "stable", "near_eligible", "cells_per_transition",
                                        "mean_len"]].mean(), 2))

print("\n## Stable share by family and algorithm, window all only (published counts)")
g = a.groupby(["family", "algo"])[["pub_eligible", "pub_stable"]].sum()
g["share"] = g.pub_stable / g.pub_eligible
print(md(g))
print("sub-windows only (early+middle+late)")
g = runs[runs.window != "all"].groupby(["family", "algo"])[["pub_eligible", "pub_stable"]].sum()
g["share"] = g.pub_stable / g.pub_eligible
print(md(g))

print("\n## Every eligible cell of the MNIST ES runs (recomputed)")
e = cells[cells.task.isin(MN) & cells.algo.isin(ES)]
cols = ["run", "window", "iy", "ix", "count", "n_trans", "span", "R", "Q", "R_tr", "lower_rel", "same", "a95",
        "frac_empty", "frac_exact", "stable"]
print(md(e[cols]))

print("\n## Eligible-cell profile by family and algorithm (window all)")
ca = cells[cells.window == "all"]
agg = ca.groupby(["family", "algo"]).agg(
    cells=("stable", "size"), stable=("stable", "mean"), n_trans_med=("n_trans", "median"),
    nt_le6=("n_trans", lambda x: (x <= 6).mean()), contiguous=("span", lambda s: np.nan),
    count_med=("count", "median"), R_med=("R", "median"), Q_med=("Q", "median"), R_tr_med=("R_tr", "median"),
    lower_rel_med=("lower_rel", "median"), same_med=("same", "median"), a95_med=("a95", "median"),
    empty_med=("frac_empty", "median"), exact_med=("frac_exact", "median"))
agg["contiguous"] = ca.assign(c=ca.span == ca.n_trans).groupby(["family", "algo"]).c.mean()
print(md(agg))

print("\n## Profile-matched comparison: eligible cells with n_trans <= 6 and span <= 6 (window all)")
pm = ca[(ca.n_trans <= 6) & (ca.span <= 6)]
print(md(pm.groupby(["family", "algo"]).agg(cells=("stable", "size"), stable=("stable", "mean"),
                                             R_med=("R", "median"), R_tr_med=("R_tr", "median"))))
print("same, all windows (cells overlap between all and sub-windows)")
pmw = cells[(cells.n_trans <= 6) & (cells.span <= 6)]
print(md(pmw.groupby(["family", "algo"]).agg(cells=("stable", "size"), stable=("stable", "mean"),
                                              R_med=("R", "median"), R_tr_med=("R_tr", "median"))))

print("\n## Stable share by between-transition coherence R_tr (window all, non-MNIST-ES cells)")
ref = ca[~(ca.task.isin(MN) & ca.algo.isin(ES))].copy()
bins = [0, 0.5, 0.7, 0.8, 0.9, 0.95, 0.99, 1.0001]
ref["R_tr_bin"] = pd.cut(ref.R_tr, bins, right=False)
print(md(ref.groupby("R_tr_bin", observed=True).agg(cells=("stable", "size"), stable=("stable", "mean"))))
print("restricted to n_trans <= 6")
print(md(ref[ref.n_trans <= 6].groupby("R_tr_bin", observed=True).agg(cells=("stable", "size"), stable=("stable", "mean"))))
ref["R_bin"] = pd.cut(ref.R, bins, right=False)
print("by segment-level R")
print(md(ref.groupby("R_bin", observed=True).agg(cells=("stable", "size"), stable=("stable", "mean"))))
print("MNIST ES cells: min R, min R_tr:", e.R.min(), e.R_tr.min())

print("\n## Null rejection rates (share of null replicates declared not stable), window all")
na = nulls[nulls.window == "all"].copy()
na["group"] = np.where(na.task.isin(MN) & na.algo.isin(ES), "MNIST ES",
                       np.where(na.task.isin(MN), "MNIST GA", "2D " + na.algo))
na["nt"] = np.where(na.n_trans <= 6, "n_trans<=6", "n_trans>=7")
r = na.groupby(["null", "group"]).agg(cells=("stable_rate", "size"), reject=("stable_rate", lambda s: 1 - s.mean()))
print(md(r.unstack(0)))
print("\nby n_trans stratum (rot_transition)")
rt = na[na.null == "rot_transition"]
print(md(rt.groupby(["group", "nt"]).agg(cells=("stable_rate", "size"), reject=("stable_rate", lambda s: 1 - s.mean()))))
print("\nrot_transition, n_trans == 5 vs >5, all groups pooled, all windows")
rta = nulls[nulls.null == "rot_transition"]
print(md(rta.groupby(rta.n_trans.clip(upper=12)).agg(cells=("stable_rate", "size"),
                                                      reject=("stable_rate", lambda s: 1 - s.mean()))))
print("\nwhich criterion fails under rot_transition (window all, MNIST ES)")
print(md(rt[rt.group == "MNIST ES"][["fail_lower", "fail_same", "fail_a95"]].mean().to_frame().T))
print("\nall windows, MNIST ES cells, per null")
ne = nulls[nulls.task.isin(MN) & nulls.algo.isin(ES)]
print(md(ne.groupby("null").agg(cells=("stable_rate", "size"), reject=("stable_rate", lambda s: 1 - s.mean()),
                                reject_min=("stable_rate", lambda s: 1 - s.max()))))
