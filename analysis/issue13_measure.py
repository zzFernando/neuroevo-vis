"""Issue #13: distance of core.hex_declutter from an exact nearest-free-site assignment.

For each published run (z from zcache/, recomputed from the run bundle):
  1. Check that round(core.hex_declutter(z), 3) equals the exported "hex".
  2. In-place audit: replay hex_declutter step by step (same lattice, order and box search)
     and, before each placement, compute the exact nearest free site over the whole lattice
     with the same occupancy. A placement is "non-nearest" when its squared distance exceeds
     the exact minimum by more than 1e-9 * step^2 (ties count as nearest). The extra distance
     is (d_chosen - d_nearest) / step, in lattice steps.
  3. Exact greedy variant: same lattice and order, each anchor takes the exact nearest free
     site (ties: first site in row-major order). Timed against core.hex_declutter.
  4. Downstream: recompute collect_transitions, window_field and smoothed_flow with the exact
     variant's positions and compare with the published hex, at the export rounding of
     build_data (u, v to 4 decimals, s and bandwidth to 3; field arrays as exported).
Usage: python issue13_measure.py WORKTREE DATA_DIR ZCACHE OUT_JSON
"""
import argparse
import json
import time

import numpy as np
from common import load_pipeline, run_names
from scipy.spatial import cKDTree

GRID = 22


def lattice(z, marker_frac=0.0105):
    """Identical lattice construction to core.hex_declutter."""
    pts = z.reshape(-1, 2)
    lo, hi = pts.min(0), pts.max(0)
    extent = float((hi - lo).max())
    step = marker_frac * extent
    a = 0.12 * extent
    while True:
        xs = np.arange(lo[0] - a, hi[0] + a, step)
        ys = np.arange(lo[1] - a, hi[1] + a, step * 0.8660254)
        if len(xs) * len(ys) >= 3 * len(pts):
            break
        a *= 1.25
    nx, ny = len(xs), len(ys)
    sx = xs[None, :] + (np.arange(ny)[:, None] % 2) * step / 2
    sy = np.repeat(ys[:, None], nx, axis=1)
    radius = cKDTree(pts).query(pts, k=min(12, len(pts)))[0][:, -1]
    order = np.lexsort((pts[:, 1], pts[:, 0], radius))
    return pts, step, xs, ys, sx, sy, order


def audit(z):
    """Replay of the core.hex_declutter loop with an exact check before each placement."""
    pts, step, xs, ys, sx, sy, order = lattice(z)
    ny, nx = sx.shape
    fx, fy = sx.ravel(), sy.ravel()
    taken = np.zeros((ny, nx), dtype=bool)
    out = np.zeros_like(pts)
    extra = np.zeros(len(pts)); dist = np.zeros(len(pts)); rfinal = np.zeros(len(pts), int)
    for _n, idx in enumerate(order):
        p = pts[idx]
        dall = (fx - p[0]) ** 2 + (fy - p[1]) ** 2
        dmin = dall[~taken.ravel()].min()
        j0 = int(np.clip(round((p[1] - ys[0]) / (step * 0.8660254)), 0, ny - 1))
        i0 = int(np.clip(round((p[0] - xs[0]) / step), 0, nx - 1))
        r = 1
        while True:
            ja, jb, ia, ib = max(0, j0 - r), min(ny, j0 + r + 1), max(0, i0 - r), min(nx, i0 + r + 1)
            free = ~taken[ja:jb, ia:ib]
            if free.any():
                if r < max(ny, nx):
                    r += 2
                    ja, jb, ia, ib = max(0, j0 - r), min(ny, j0 + r + 1), max(0, i0 - r), min(nx, i0 + r + 1)
                    free = ~taken[ja:jb, ia:ib]
                jj, ii = np.nonzero(free)
                d = (sx[ja:jb, ia:ib][jj, ii] - p[0]) ** 2 + (sy[ja:jb, ia:ib][jj, ii] - p[1]) ** 2
                q = int(np.argmin(d)); jq, iq = ja + jj[q], ia + ii[q]
                taken[jq, iq] = True
                out[idx] = (sx[jq, iq], sy[jq, iq])
                dc = d[q]
                extra[idx] = 0.0 if dc <= dmin + 1e-9 * step ** 2 else (np.sqrt(dc) - np.sqrt(dmin)) / step
                dist[idx] = np.sqrt(dc) / step
                rfinal[idx] = r
                break
            r += 4
    return out.reshape(z.shape), extra, dist, rfinal, step, sx.size


def exact(z):
    """Exact greedy variant: same order, nearest free site over the whole lattice."""
    pts, step, xs, ys, sx, sy, order = lattice(z)
    fx, fy = sx.ravel(), sy.ravel()
    free = np.ones(fx.size, dtype=bool)
    out = np.zeros_like(pts)
    for idx in order:
        p = pts[idx]
        d = (fx - p[0]) ** 2 + (fy - p[1]) ** 2
        d[~free] = np.inf
        q = int(np.argmin(d))
        free[q] = False
        out[idx] = (fx[q], fy[q])
    return out.reshape(z.shape)


def exported(core, build_data, tr, hexpos, T):
    """Fields and flows at the export rounding of build_data.build_one."""
    nn = build_data.nn
    wins, flows = {}, {}
    for name, span in build_data.windows_for(T - 1).items():
        ts = list(range(T - 1)) if span is None else list(range(*span))
        wins[name] = build_data.field_json(core.window_field(tr, ts, GRID))
        gx, gy, U, V, S, bw = core.smoothed_flow(tr, ts, hexpos, 32, GRID)
        flows[name] = {"u": nn(U, 4), "v": nn(V, 4), "s": nn(S, 3), "gx": nn(gx, 3), "gy": nn(gy, 3),
                       "bw": round(float(bw), 3), "raw": (U, V, S)}
    return wins, flows


def main():
    ap = argparse.ArgumentParser(description="Issue #13: exact nearest free site versus core.hex_declutter")
    ap.add_argument("worktree", help="checkout whose core.py and build_data.py are used")
    ap.add_argument("data", help="published data directory (site/data)")
    ap.add_argument("zcache", help="directory of <run>.npy written by recompute_z.py")
    ap.add_argument("out", help="output JSON")
    a = ap.parse_args()
    DATA, ZC, OUT = a.data, a.zcache, a.out
    core, build_data = load_pipeline(a.worktree)
    nn = build_data.nn
    res = []
    for r in run_names(DATA):
        with open(f"{DATA}/{r}.json") as fh:
            d = json.load(fh)
        T, N = d["T"], d["N"]
        z = np.load(f"{ZC}/{r}.npy")
        t0 = time.perf_counter(); h0 = core.hex_declutter(z); t_core = time.perf_counter() - t0
        t0 = time.perf_counter(); hx = exact(z); t_exact = time.perf_counter() - t0
        ha, extra, dist, rfin, step, nsites = audit(z)
        hex_ok = nn(h0, 3) == d["hex"]
        replay_ok = bool(np.array_equal(ha, h0))
        tr0 = core.collect_transitions(z, h0, GRID)
        tr1 = core.collect_transitions(z, hx, GRID)
        w0, f0 = exported(core, build_data, tr0, h0, T)
        w1, f1 = exported(core, build_data, tr1, hx, T)
        moved = np.any(hx != h0, axis=-1)
        disp_steps = np.hypot(*(hx - h0).reshape(-1, 2).T) / step
        flow_cmp = {}
        for w in f0:
            a, b = f0[w], f1[w]
            dif = {k: int(sum(x != y for x, y in zip(a[k], b[k], strict=True))) for k in ("u", "v", "s", "gx", "gy")}
            U0, V0, S0 = a["raw"]; U1, V1, S1 = b["raw"]
            flow_cmp[w] = {"n_diff_exported": dif, "bw_equal": a["bw"] == b["bw"],
                           "max_abs_du": float(np.abs(U1 - U0).max()), "max_abs_dv": float(np.abs(V1 - V0).max()),
                           "max_abs_ds": float(np.abs(S1 - S0).max()),
                           "max_speed": float(np.hypot(U0, V0).max()),
                           "pub_equal": {k: a[k] == d["flow"]["fields"][w][k] for k in ("u", "v", "s")}}
        row = {"run": r, "task": d["task"], "algo": d["algo"], "seed": d["seed"], "n": int(T * N),
               "lattice_sites": int(nsites), "step": float(step),
               "hex_reproduces_export": hex_ok, "replay_equals_core": replay_ok,
               "pub_bandwidth_equal": round(float(core.smoothed_flow(tr0, list(range(T - 1)), h0, 32, GRID)[5]), 3)
               == d["flow"]["bandwidth"],
               "non_nearest": int((extra > 0).sum()), "extra_steps": extra[extra > 0].tolist(),
               "assigned_dist_steps_mean": float(dist.mean()), "assigned_dist_steps_max": float(dist.max()),
               "r_final_max": int(rfin.max()),
               "exact_final_moved": int(moved.sum()),
               "exact_final_shift_mean_steps": float(disp_steps[moved.ravel()].mean()) if moved.any() else 0.0,
               "exact_final_shift_max_steps": float(disp_steps.max()),
               "t_core_s": t_core, "t_exact_s": t_exact,
               "windows_identical": w0 == w1,
               "windows_equal_published": all(w0[w] == d["windows"][w] for w in w0),
               "flow": flow_cmp}
        res.append(row)
        print(r, "hex_ok", hex_ok, "replay", replay_ok, "nonnearest", row["non_nearest"], "moved", row["exact_final_moved"],
              f"t {t_core:.2f}/{t_exact:.2f}", flush=True)
    with open(OUT, "w") as fh:
        json.dump(res, fh, indent=1)


if __name__ == "__main__":
    main()
