"""Summary tables for the issue #13 report. Usage: python issue13_tables.py OUT_JSON"""
import argparse
import collections
import json

import numpy as np

ap = argparse.ArgumentParser(description=__doc__)
ap.add_argument("out_json", help="output of issue13_measure.py")
with open(ap.parse_args().out_json) as fh:
    R = json.load(fh)
print("runs", len(R), "hex reproduces export", sum(r["hex_reproduces_export"] for r in R),
      "replay equals core", sum(r["replay_equals_core"] for r in R),
      "published bandwidth reproduced", sum(r["pub_bandwidth_equal"] for r in R),
      "windows identical with exact hex", sum(r["windows_identical"] for r in R),
      "windows equal published", sum(r["windows_equal_published"] for r in R),
      "flow equals published (all windows, u v s)",
      sum(all(all(f["pub_equal"].values()) for f in r["flow"].values()) for r in R))
n = sum(r["n"] for r in R); nn_ = sum(r["non_nearest"] for r in R)
ex = np.array([x for r in R for x in r["extra_steps"]])
print(f"placements {n}; non-nearest {nn_} ({100*nn_/n:.3f}%); runs with >=1: {sum(r['non_nearest']>0 for r in R)}")
nonn = [r["non_nearest"] for r in R]
print("per-run non-nearest min/median/max:", min(nonn), int(np.median(nonn)), max(nonn))
print("extra distance (steps) quantiles 50/90/99/max:", *[round(float(np.quantile(ex, q)), 4) for q in (.5, .9, .99)],
      round(float(ex.max()), 4), "mean", round(float(ex.mean()), 4))
bins = [0, 0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 1e9]
h = np.histogram(ex, bins)[0]
print("histogram:", {f"({bins[i]}, {bins[i+1]}]": int(h[i]) for i in range(len(h))})
print("assigned distance (steps): mean of run means", round(np.mean([r["assigned_dist_steps_mean"] for r in R]), 3),
      "max", round(max(r["assigned_dist_steps_max"] for r in R), 3))
print("max final ring r", max(r["r_final_max"] for r in R))
mv = sum(r["exact_final_moved"] for r in R)
shift_max = max(r["exact_final_shift_max_steps"] for r in R)
shift_mean = np.mean([r["exact_final_shift_mean_steps"] for r in R if r["exact_final_moved"]])
print(f"exact variant: final positions differing {mv} ({100*mv/n:.2f}%), runs with any: "
      f"{sum(r['exact_final_moved']>0 for r in R)}, max shift steps {shift_max:.2f}, "
      f"mean shift of moved (mean over runs) {shift_mean:.2f}")
tc = np.array([r["t_core_s"] for r in R]); te = np.array([r["t_exact_s"] for r in R])
print(f"runtime per run core mean {tc.mean():.3f}s max {tc.max():.3f}s total {tc.sum():.2f}s; "
      f"exact mean {te.mean():.3f}s max {te.max():.3f}s total {te.sum():.2f}s; "
      f"lattice sites {min(r['lattice_sites'] for r in R)}-{max(r['lattice_sites'] for r in R)}")
# flow changes
cnt = collections.Counter(); tot = 0; mx = collections.defaultdict(float); bw = 0; rel = 0
for r in R:
    for f in r["flow"].values():
        tot += 1024
        for k, v in f["n_diff_exported"].items():
            cnt[k] += v
        for k in ("max_abs_du", "max_abs_dv", "max_abs_ds"):
            mx[k] = max(mx[k], f[k])
        rel = max(rel, max(f["max_abs_du"], f["max_abs_dv"]) / f["max_speed"])
        bw += not f["bw_equal"]
print("flow grid values differing at export rounding (of", tot, "per component):", dict(cnt),
      "bandwidth differs in", bw, "run-windows; max abs", dict(mx), "max (|du|,|dv|)/max speed", round(rel, 4))
print("runs whose flow is unchanged at export rounding:",
      sum(all(sum(f["n_diff_exported"].values()) == 0 for f in r["flow"].values()) for r in R))
print("\n| task | algorithm | runs | placements | non-nearest | % | max extra (steps) | exact: final positions moved |")
print("|---|---|--:|--:|--:|--:|--:|--:|")
g = collections.defaultdict(list)
for r in R:
    g[(r["task"], r["algo"])].append(r)
for (t, a), rows in sorted(g.items()):
    n1 = sum(r["n"] for r in rows); k = sum(r["non_nearest"] for r in rows); e = [x for r in rows for x in r["extra_steps"]]
    print(f"| {t} | {a} | {len(rows)} | {n1} | {k} | {100*k/n1:.2f} | {max(e) if e else 0:.3f} | "
          f"{sum(r['exact_final_moved'] for r in rows)} |")
