"""Change of the smoothed flow (core.smoothed_flow) when core.hex_declutter is replaced by the exact
greedy variant of issue13_measure.py, restricted to grid points where the viewer traces streamlines
(support s >= 0.12 in both, web/src/lib/draw.js:62). Reports, over the 252 run-windows, the angle
between the two flow vectors and the speed change relative to the run-window's maximum speed.
Usage: python issue13_flow_support.py WORKTREE DATA_DIR ZCACHE"""
import argparse

import numpy as np
from common import load_pipeline, run_names
from issue13_measure import exact


def main():
    ap = argparse.ArgumentParser(description="Issue #13: flow change where streamlines are traced")
    ap.add_argument("worktree", help="checkout whose core.py and build_data.py are used")
    ap.add_argument("data", help="published data directory (site/data)")
    ap.add_argument("zcache", help="directory of <run>.npy written by recompute_z.py")
    a = ap.parse_args()
    core, bd = load_pipeline(a.worktree)
    angs, rels, npts, shifted = [], [], 0, 0
    for r in run_names(a.data):
        z = np.load(f"{a.zcache}/{r}.npy"); T = z.shape[0]
        h0, h1 = core.hex_declutter(z), exact(z)
        t0, t1 = core.collect_transitions(z, h0, 22), core.collect_transitions(z, h1, 22)
        for _name, span in bd.windows_for(T - 1).items():
            ts = list(range(T - 1)) if span is None else list(range(*span))
            g0 = core.smoothed_flow(t0, ts, h0, 32, 22); g1 = core.smoothed_flow(t1, ts, h1, 32, 22)
            if not (np.array_equal(g0[0], g1[0]) and np.array_equal(g0[1], g1[1])):
                shifted += 1  # grid moved with the hex extent; compare at the same grid indices anyway
            U0, V0, S0 = g0[2:5]; U1, V1, S1 = g1[2:5]
            k = (S0 >= 0.12) & (S1 >= 0.12)
            sp0, sp1 = np.hypot(U0, V0), np.hypot(U1, V1)
            ok = k & (sp0 > 0) & (sp1 > 0)
            c = np.clip((U0 * U1 + V0 * V1)[ok] / (sp0 * sp1)[ok], -1, 1)
            angs.append(np.degrees(np.arccos(c))); rels.append(np.abs(sp1 - sp0)[ok] / sp0[k].max())
            npts += int(ok.sum())
    a = np.concatenate(angs); q = np.concatenate(rels)
    print(f"grid points with s >= 0.12 in both: {npts}; run-windows whose flow grid moved: {shifted}")
    print("angle change (deg) quantiles 50/90/99/max:", *[round(float(np.quantile(a, p)), 3) for p in (.5, .9, .99)],
          round(float(a.max()), 3),
          "; share > 5 deg:", round(float((a > 5).mean()), 4), "; share > 15 deg:", round(float((a > 15).mean()), 4))
    print("|speed change| / max speed quantiles 50/90/99/max:", *[round(float(np.quantile(q, p)), 4) for p in (.5, .9, .99)],
          round(float(q.max()), 4))


if __name__ == "__main__":
    main()
