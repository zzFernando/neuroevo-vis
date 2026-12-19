"""Issue #12: why almost every eligible cell is stable in MNIST OpenES and sep-CMA-ES runs.

Usage: python issue12_measure.py WORKTREE DATA_DIR OUT_DIR
Environment: N_NULL replicates per null (default 200, 0 skips the nulls), ONLY a comma-separated
list of run-name prefixes, TAG the suffix of the output files (default "all").

Recomputes the transitions and window fields from the exported UMAP coordinates z and
hexagon positions of every run (the pipeline of core.py), checks that the tiers equal the
published ones, and writes per-cell bootstrap statistics and null rejection rates.
"""
import argparse
import json
import os
import warnings
import zlib

import numpy as np
from common import load_pipeline, run_names

GRID, N_BOOT, BLOCK = 22, 500, 5
N_NULL = int(os.environ.get("N_NULL", 200))


def windows_for(n_tr):
    q, r = divmod(n_tr, 3)
    e = q + (1 if r > 0 else 0)
    m = q + (1 if r > 1 else 0)
    return {"all": (0, n_tr), "early": (0, e), "middle": (e, e + m), "late": (e + m, n_tr)}


def boot_counts(A, n_boot=N_BOOT, block=BLOCK, seed=0):
    """Multiplicity of each transition in each bootstrap resample, drawn exactly as in
    core.stable_cells (same generator, same circular blocks)."""
    rng = np.random.default_rng(seed)
    nb = int(np.ceil(A / block))
    starts = rng.integers(0, A, size=(n_boot, nb))
    idx = ((starts[:, :, None] + np.arange(block)[None, None, :]) % A).reshape(n_boot, -1)[:, :A]
    C = np.zeros((n_boot, A))
    for b in range(n_boot):
        np.add.at(C[b], idx[b], 1)
    return C


def boot_stats(per_t, C):
    """per_t: (A, K, 3) per-transition sums (u, v, count) for K columns. Returns the
    three statistics of core.stable_cells and the stable flag, column by column."""
    A, K, _ = per_t.shape
    out = {k: np.empty(K) for k in ("lower", "same", "a95", "frac_exact", "frac_empty")}
    for s in range(0, K, 20000):
        P = per_t[:, s:s + 20000]
        S = np.einsum("ba,akc->bkc", C, P)
        with np.errstate(invalid="ignore", divide="ignore"):
            bu, bv = S[..., 0] / S[..., 2], S[..., 1] / S[..., 2]
            tot = P.sum(0)
            ou, ov = tot[:, 0] / tot[:, 2], tot[:, 1] / tot[:, 2]
            on = np.hypot(ou, ov)
            proj = (bu * ou + bv * ov) / on
            ang = np.degrees(np.arccos(np.clip(proj / np.hypot(bu, bv), -1, 1)))
        ok = np.isfinite(proj)
        with np.errstate(invalid="ignore"), warnings.catch_warnings():
            warnings.simplefilter("ignore")
            out["lower"][s:s + 20000] = np.nanpercentile(np.where(ok, proj, np.nan), 2.5, axis=0)
            out["same"][s:s + 20000] = np.nanmean(np.where(ok, proj > 0, np.nan), axis=0)
            out["a95"][s:s + 20000] = np.nanpercentile(np.where(ok, ang, np.nan), 95, axis=0)
            # share of resamples whose cell vector equals the observed one (every transition of
            # the cell drawn with the same multiplicity), and share with no segment in the cell
            exact = np.hypot(bu - ou, bv - ov) <= 1e-9 * on
            out["frac_exact"][s:s + 20000] = np.nanmean(np.where(ok, exact, np.nan), axis=0)
            out["frac_empty"][s:s + 20000] = (~ok).mean(0)
    out["stable"] = (out["lower"] > 0) & (out["same"] >= 0.95) & (out["a95"] <= 45.0)
    return out


def rot(d, th):
    c, s = np.cos(th), np.sin(th)
    return np.stack([c * d[:, 0] - s * d[:, 1], s * d[:, 0] + c * d[:, 1]], 1)


def null_per_t(seg_a, seg_d, A, kind, rng, reps):
    """Per-transition sums of one cell under a null, for reps replicates: (A, reps, 3).
    seg_a: window-relative transition index of each segment; seg_d: (n, 2) displacements."""
    n = len(seg_a)
    out = np.zeros((A, reps, 3))
    for r in range(reps):
        if kind == "rot_segment":  # every segment rotated independently: isotropic directions
            d = rot(seg_d, rng.uniform(0, 2 * np.pi, n))
        elif kind == "rot_transition":  # one angle per transition: keeps within-transition coherence
            d = rot(seg_d, rng.uniform(0, 2 * np.pi, A)[seg_a])
        elif kind == "rot_block":  # one angle per block of 5 consecutive transitions
            d = rot(seg_d, rng.uniform(0, 2 * np.pi, A // BLOCK + 1)[seg_a // BLOCK])
        elif kind == "sign_transition":  # random sign per transition
            d = seg_d * rng.choice([-1.0, 1.0], A)[seg_a][:, None]
        elif kind == "permute_transitions":  # same segments, transition order shuffled
            d = seg_d
            seg_a_p = rng.permutation(A)[seg_a]
        else:
            raise ValueError(kind)
        a = seg_a_p if kind == "permute_transitions" else seg_a
        np.add.at(out[:, r, 0], a, d[:, 0])
        np.add.at(out[:, r, 1], a, d[:, 1])
        np.add.at(out[:, r, 2], a, 1)
    return out


NULLS = ["rot_segment", "rot_transition", "rot_block", "sign_transition", "permute_transitions"]

def main():
    ap = argparse.ArgumentParser(description="Issue #12: bootstrap statistics and null rejection rates")
    ap.add_argument("worktree", help="checkout whose core.py is used")
    ap.add_argument("data", help="published data directory (site/data)")
    ap.add_argument("out", help="output directory for runs_, cells_ and nulls_<TAG>.json")
    a = ap.parse_args()
    DATA, OUT = a.data, a.out
    core, _ = load_pipeline(a.worktree)
    runs = run_names(DATA)
    only = os.environ.get("ONLY")
    if only:
        runs = [r for r in runs if any(r.startswith(o) for o in only.split(","))]

    cells, nulls, runrows = [], [], []
    for run in runs:
        with open(f"{DATA}/{run}.json") as fh:
            d = json.load(fh)
        T, N = d["T"], d["N"]
        z = np.array(d["z"], float).reshape(T, N, 2)
        hx = np.array(d["hex"], float).reshape(T, N, 2)
        tr = core.collect_transitions(z, hx, GRID)
        task, algo, seed = d["task"], d["algo"], d["seed"]
        # cells occupied by one transition's midpoints: how concentrated the population is
        cells_per_tr = [len(set(zip(*tr.cell[t], strict=False))) for t in range(T - 1)]
        lens = np.concatenate([np.linalg.norm(x, axis=1) for x in tr.disp])
        for w, (a0, a1) in windows_for(T - 1).items():
            ts = list(range(a0, a1)); A = len(ts)
            f = core.window_field(tr, ts, GRID)
            pub = np.array(d["windows"][w]["tier"]).reshape(GRID, GRID)
            tier_mismatch = int((pub != f.tier).sum())  # z is exported rounded to 3 decimals
            elig = f.tier >= 2
            runrows.append(dict(run=run, task=task, algo=algo, seed=seed, window=w, A=A,
                                supported=int((f.tier >= 1).sum()), eligible=int(elig.sum()),
                                stable=int((f.tier >= 3).sum()), tier_mismatch=tier_mismatch,
                                pub_eligible=int((pub >= 2).sum()), pub_stable=int((pub >= 3).sum()),
                                near_eligible=int(((f.count >= 10) & (f.n_trans >= 3) & ~elig).sum()),
                                cells_per_transition=float(np.mean(cells_per_tr[a0:a1])),
                                mean_len=float(lens.mean())))
            if not elig.any() or A < 5:
                continue
            per_t = core._cell_arrays(tr, ts, GRID)[-1]
            C = boot_counts(A)
            st = boot_stats(per_t[:, elig, :], C)
            assert np.array_equal(st["stable"], (f.tier == 3)[elig]), (run, w)
            # segments per eligible cell
            segs = {}
            for a, t in enumerate(ts):
                iy, ix = tr.cell[t]
                for j in range(N):
                    if elig[iy[j], ix[j]]:
                        segs.setdefault((int(iy[j]), int(ix[j])), []).append((a, tr.disp[t][j]))
            rng = np.random.default_rng(zlib.crc32(f"{run}|{w}".encode()))
            for k, (iy, ix) in enumerate(zip(*np.nonzero(elig), strict=False)):
                sa = np.array([s[0] for s in segs[(iy, ix)]]); sd = np.array([s[1] for s in segs[(iy, ix)]])
                nrm = np.linalg.norm(sd, axis=1); nz = nrm > 0
                R = float(np.linalg.norm((sd[nz] / nrm[nz, None]).mean(0))) if nz.any() else np.nan
                Q = float(np.linalg.norm(sd.sum(0)) / nrm.sum()) if nrm.sum() > 0 else np.nan
                ut = np.unique(sa)
                obs = np.linalg.norm(sd.mean(0))
                # coherence of the per-transition mean directions (between-transition agreement)
                pt = np.array([sd[sa == a].mean(0) for a in ut]); ptn = np.linalg.norm(pt, axis=1)
                R_tr = float(np.linalg.norm((pt[ptn > 0] / ptn[ptn > 0, None]).mean(0))) if (ptn > 0).any() else np.nan
                row = dict(run=run, task=task, algo=algo, seed=seed, window=w, A=A, iy=int(iy), ix=int(ix),
                           count=int(f.count[iy, ix]), n_trans=int(f.n_trans[iy, ix]),
                           span=int(ut.max() - ut.min() + 1), R=R, Q=Q, R_tr=R_tr, obs_norm=float(obs),
                           mean_seg_len=float(nrm.mean()),
                           lower=float(st["lower"][k]), lower_rel=float(st["lower"][k] / obs) if obs > 0 else np.nan,
                           same=float(st["same"][k]), a95=float(st["a95"][k]), stable=bool(st["stable"][k]),
                           frac_exact=float(st["frac_exact"][k]), frac_empty=float(st["frac_empty"][k]))
                cells.append(row)
                if N_NULL:
                    for kind in NULLS:
                        pn = null_per_t(sa, sd, A, kind, rng, N_NULL)
                        sn = boot_stats(pn, C)
                        nulls.append(dict(run=run, task=task, algo=algo, seed=seed, window=w, iy=int(iy), ix=int(ix),
                                          count=row["count"], n_trans=row["n_trans"], null=kind, reps=N_NULL,
                                          stable_rate=float(sn["stable"].mean()),
                                          fail_lower=float((sn["lower"] <= 0).mean()),
                                          fail_same=float((sn["same"] < 0.95).mean()),
                                          fail_a95=float((sn["a95"] > 45).mean())))
        print(run, "done", flush=True)

    os.makedirs(OUT, exist_ok=True)
    tag = os.environ.get("TAG", "all")
    for name, rows in (("runs", runrows), ("cells", cells), ("nulls", nulls)):
        with open(f"{OUT}/{name}_{tag}.json", "w") as fh:
            json.dump(rows, fh)
    print("cells", len(cells), "null rows", len(nulls))


if __name__ == "__main__":
    main()
