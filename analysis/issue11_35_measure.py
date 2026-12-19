"""Issues #11 and #35: empty and cancelling bootstrap resamples in core.stable_cells.

For every run in site/data and every window, recompute the published field from the
exported UMAP coordinates z (collect_transitions, window_field) and replicate the body
of core.stable_cells, recording per eligible cell
  * n_empty: resamples whose segment count in the cell is 0 (issue #11),
  * n_cancel: resamples with a positive count and a mean vector exactly (0, 0) (issue #35),
  * n_tiny: resamples with 0 < |mean| <= 1e-15 (the upstream threshold for an angle),
  * n_cancel_allzero: cancelling resamples in which every segment has zero length,
and the stable verdict under these rules:
  base : core.stable_cells as published (must equal the published tier 3),
  A1   : empty resamples count as failures in the half-plane fraction (denominator 500),
  A2   : A1, and empty resamples also enter both percentiles as failures
         (projection -inf, angle 180 degrees), so every statistic uses 500 resamples,
  B    : cancelling resamples enter the angular percentile at 90 degrees,
  AB   : A2 and B together.
Usage: python issue11_35_measure.py WORKTREE DATA_DIR OUT_JSON [ZCACHE]
With ZCACHE, z is read from ZCACHE/<run>.npy (recomputed by recompute_z.py) instead of
the exported, 3-decimal z; only with it do the recomputed tiers equal the published ones.
"""
import argparse
import json
import warnings

import numpy as np
from common import load_pipeline, run_names

GRID = 22


def windows_for(n_tr):
    q, r = divmod(n_tr, 3)
    e = q + (1 if r > 0 else 0)
    m = q + (1 if r > 1 else 0)
    return {"all": None, "early": (0, e), "middle": (e, e + m), "late": (e + m, n_tr)}


def norm_per_t(tr, ts):
    """Per transition and cell, the sum of segment lengths (to detect all-zero resamples)."""
    out = np.zeros((len(ts), GRID, GRID))
    for a, t in enumerate(ts):
        iy, ix = tr.cell[t]
        np.add.at(out[a], (iy, ix), np.linalg.norm(tr.disp[t], axis=1))
    return out


def variants(per_t, nrm_t, eligible, n_boot=500, block=5, seed=0):
    """Same resampling as core.stable_cells (identical generator calls and indices)."""
    A = per_t.shape[0]
    ept = per_t[:, eligible, :]
    ent = nrm_t[:, eligible]
    rng = np.random.default_rng(seed)
    nb = int(np.ceil(A / block))
    starts = rng.integers(0, A, size=(n_boot, nb))
    idx = ((starts[:, :, None] + np.arange(block)[None, None, :]) % A).reshape(n_boot, -1)[:, :A]
    S = np.concatenate([ept[idx[i:i + 50]].sum(1) for i in range(0, n_boot, 50)])
    L = np.concatenate([ent[idx[i:i + 50]].sum(1) for i in range(0, n_boot, 50)])
    with np.errstate(invalid="ignore", divide="ignore"):
        bu, bv = S[..., 0] / S[..., 2], S[..., 1] / S[..., 2]
        tot = ept.sum(0)
        ou, ov = tot[..., 0] / tot[..., 2], tot[..., 1] / tot[..., 2]
        on = np.hypot(ou, ov)
        proj = (bu * ou + bv * ov) / on
        sp = np.hypot(bu, bv)
        cosang = proj / sp
        ang = np.degrees(np.arccos(np.clip(cosang, -1, 1)))
    empty = S[..., 2] == 0
    ok = np.isfinite(proj)
    cancel = (~empty) & (bu == 0) & (bv == 0)
    tiny = (~empty) & (sp > 0) & (sp <= 1e-15)
    allzero = cancel & (L == 0)
    with np.errstate(invalid="ignore", divide="ignore"), warnings.catch_warnings():
        warnings.simplefilter("ignore")
        lower = np.nanpercentile(np.where(ok, proj, np.nan), 2.5, axis=0)
        same = np.nanmean(np.where(ok, proj > 0, np.nan), axis=0)
        a95 = np.nanpercentile(np.where(ok, ang, np.nan), 95, axis=0)
        base = (lower > 0) & (same >= 0.95) & (a95 <= 45.0)
        # A1: half-plane fraction over all n_boot resamples (empty = failure)
        same_all = np.where(ok, proj > 0, False).mean(0)
        a1 = (lower > 0) & (same_all >= 0.95) & (a95 <= 45.0)
        # A2: empty resamples also enter the percentiles as failures.
        # Only resamples that are empty get the failure value; a NaN projection from a zero
        # observed vector stays NaN (such cells cannot be stable in any variant).
        proj_a = np.where(empty & np.isfinite(on), -np.inf, proj)
        ang_a = np.where(empty & np.isfinite(on), 180.0, np.where(ok, ang, np.nan))
        lower_a = np.nanpercentile(proj_a, 2.5, axis=0)
        a95_a = np.nanpercentile(ang_a, 95, axis=0)
        a2 = (lower_a > 0) & (same_all >= 0.95) & (a95_a <= 45.0)
        # B: cancelling resamples (finite projection, zero mean vector) at 90 degrees
        ang_b = np.where(ok & (sp == 0), 90.0, np.where(ok, ang, np.nan))
        a95_b = np.nanpercentile(ang_b, 95, axis=0)
        b = (lower > 0) & (same >= 0.95) & (a95_b <= 45.0)
        ang_ab = np.where(ok & (sp == 0), 90.0, ang_a)
        a95_ab = np.nanpercentile(ang_ab, 95, axis=0)
        ab = (lower_a > 0) & (same_all >= 0.95) & (a95_ab <= 45.0)
    return {
        "n_empty": empty.sum(0), "n_cancel": cancel.sum(0), "n_tiny": tiny.sum(0),
        "n_cancel_allzero": allzero.sum(0), "obs_zero": ~(on > 0),
        "base": base, "A1": a1, "A2": a2, "B": b, "AB": ab,
        "lower": lower, "same": same, "a95": a95, "same_all": same_all, "a95_b": a95_b,
    }


def main():
    ap = argparse.ArgumentParser(description="Issues #11 and #35: empty and cancelling bootstrap resamples")
    ap.add_argument("worktree", help="checkout whose core.py is used")
    ap.add_argument("data", help="published data directory (site/data)")
    ap.add_argument("out", help="output JSON")
    ap.add_argument("zcache", nargs="?", help="directory of <run>.npy written by recompute_z.py")
    a = ap.parse_args()
    DATA, OUT, ZC = a.data, a.out, a.zcache
    core, _ = load_pipeline(a.worktree)
    res = []
    for r in run_names(DATA):
        with open(f"{DATA}/{r}.json") as fh:
            d = json.load(fh)
        T, N = d["T"], d["N"]
        z = np.load(f"{ZC}/{r}.npy") if ZC else np.array(d["z"], dtype=float).reshape(T, N, 2)
        hx = np.array(d["hex"], dtype=float).reshape(T, N, 2)
        tr = core.collect_transitions(z, hx, GRID)
        for w, span in windows_for(T - 1).items():
            ts = list(range(T - 1)) if span is None else list(range(*span))
            f = core.window_field(tr, ts, GRID)
            pub_tier = np.array(d["windows"][w]["tier"]).reshape(GRID, GRID)
            elig = (f.count >= 10) & (f.n_trans >= 5)
            per_t = core._cell_arrays(tr, ts, GRID)[-1]
            row = {"run": r, "task": d["task"], "algo": d["algo"], "seed": d["seed"], "window": w,
                   "tier_matches_published": bool(np.array_equal(f.tier, pub_tier)),
                   "count_ntrans_match_published": f.count.astype(int).ravel().tolist() == d["windows"][w]["count"]
                   and f.n_trans.ravel().tolist() == d["windows"][w]["n_trans"],
                   "supported": int((f.tier >= 1).sum()), "eligible": int(elig.sum()),
                   "stable_published": int((pub_tier == 3).sum())}
            if elig.any() and len(ts) >= 5:
                v = variants(per_t, norm_per_t(tr, ts), elig)
                stable_core = core.stable_cells(per_t, elig)[elig]
                row["base_equals_core"] = bool(np.array_equal(v["base"], stable_core))
                row["n_resamples"] = int(elig.sum()) * 500
                for k in ("n_empty", "n_cancel", "n_tiny", "n_cancel_allzero"):
                    row[k] = int(v[k].sum())
                    row[k + "_cells"] = int((v[k] > 0).sum())
                    row[k + "_max"] = int(v[k].max())
                row["obs_zero_cells"] = int(v["obs_zero"].sum())
                for k in ("base", "A1", "A2", "B", "AB"):
                    row["stable_" + k] = int(v[k].sum())
                    row["changed_" + k] = int((v[k] != v["base"]).sum())
                    row["gained_" + k] = int((v[k] & ~v["base"]).sum())
                # per changed cell detail
                cells = np.argwhere(elig)
                det = []
                for j in np.flatnonzero((v["A2"] != v["base"]) | (v["B"] != v["base"]) | (v["AB"] != v["base"])
                                        | (v["n_empty"] > 0) | (v["n_cancel"] > 0)):
                    det.append({"cell": [int(x) for x in cells[j]], "n_empty": int(v["n_empty"][j]),
                                "n_cancel": int(v["n_cancel"][j]), "n_cancel_allzero": int(v["n_cancel_allzero"][j]),
                                "base": bool(v["base"][j]), "A1": bool(v["A1"][j]), "A2": bool(v["A2"][j]),
                                "B": bool(v["B"][j]), "AB": bool(v["AB"][j]),
                                "lower": float(v["lower"][j]), "same": float(v["same"][j]),
                                "same_all": float(v["same_all"][j]), "a95": float(v["a95"][j]),
                                "a95_b": float(v["a95_b"][j])})
                row["cells"] = det
            res.append(row)
        print(r, flush=True)
    with open(OUT, "w") as fh:
        json.dump(res, fh, indent=1)


if __name__ == "__main__":
    main()
