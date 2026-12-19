"""Pipeline of the dissertation applied to the recorded populations.

Recorded run (T, N, d_w) -> one joint UMAP of every generation -> uniform optimal
transport between consecutive generations in the 2D map -> displacements
anchored at their midpoints and averaged per grid cell.

The field is a regional summary under the chosen projection and cost. It is not
a lineage record and its vectors are not individual trajectories.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.optimize import linear_sum_assignment
from scipy.spatial.distance import cdist

# Base of the stability bootstrap seed in the dissertation pipeline
# (beyond-fitness-curves src/visualizations/field_postmatching_audit.py): a run with seed s
# uses numpy.random.default_rng(BOOTSTRAP_RANDOM_STATE + s).
BOOTSTRAP_RANDOM_STATE = 20260714


def joint_umap(weights: np.ndarray, seed: int = 42) -> np.ndarray:
    """One UMAP fitted to every individual of every generation (raw weights)."""
    import umap

    T, N, d = weights.shape
    z = umap.UMAP(n_neighbors=15, min_dist=0.1, metric="euclidean",
                  random_state=int(seed)).fit_transform(weights.reshape(T * N, d))
    return z.reshape(T, N, 2)


def ot_pairs(src: np.ndarray, tgt: np.ndarray):
    """Uniform optimal transport between equal-size point sets, squared Euclidean
    cost. Both sets are ordered by coordinates first, so the result does not
    depend on storage order. Returns the matched row indices (src_idx, tgt_idx)."""
    if src.shape != tgt.shape:
        raise ValueError(f"src and tgt must have the same shape, got {src.shape} and {tgt.shape}")
    so = np.lexsort((src[:, 1], src[:, 0]))
    to = np.lexsort((tgt[:, 1], tgt[:, 0]))
    r, c = linear_sum_assignment(cdist(src[so], tgt[to], metric="sqeuclidean"))
    return so[r], to[c]


# ---------------------------------------------------------------- decluttering
def hex_declutter(z: np.ndarray, marker_frac: float = 0.0105):
    """Presentation-only hexagonal decluttering of all T*N projected points.

    Anchors with the densest neighbourhood (radius containing the 12 nearest anchors)
    are processed first and take the nearest free site of a regular hexagonal lattice.
    Generation, fitness, row position and lineage are never consulted.
    Returns points unchanged when the projected extent is zero.
    Simplification with respect to the dissertation: the flood-fill of internal
    cavities and the component-wise minimum-cost reassignment are not implemented.
    """
    from scipy.spatial import cKDTree

    T, N, _ = z.shape
    pts = z.reshape(-1, 2)
    lo, hi = pts.min(0), pts.max(0)
    extent = float((hi - lo).max())
    if extent == 0:
        return z.copy()
    step = marker_frac * extent
    a = 0.12 * extent  # absolute padding on every side; grown until the lattice has room to spare
    while True:
        xs = np.arange(lo[0] - a, hi[0] + a, step)
        ys = np.arange(lo[1] - a, hi[1] + a, step * 0.8660254)
        if len(xs) * len(ys) >= 3 * len(pts):
            break
        a *= 1.25
    nx, ny = len(xs), len(ys)
    sx = xs[None, :] + (np.arange(ny)[:, None] % 2) * step / 2  # (ny, nx) site x
    sy = np.repeat(ys[:, None], nx, axis=1)  # (ny, nx) site y
    taken = np.zeros((ny, nx), dtype=bool)
    radius = cKDTree(pts).query(pts, k=min(12, len(pts)))[0][:, -1]
    order = np.lexsort((pts[:, 1], pts[:, 0], radius))  # densest first, coordinate tie-break
    out = np.zeros_like(pts)
    for idx in order:
        p = pts[idx]
        j0 = int(np.clip(round((p[1] - ys[0]) / (step * 0.8660254)), 0, ny - 1))
        i0 = int(np.clip(round((p[0] - xs[0]) / step), 0, nx - 1))
        r = 1
        while True:
            ja, jb, ia, ib = max(0, j0 - r), min(ny, j0 + r + 1), max(0, i0 - r), min(nx, i0 + r + 1)
            free = ~taken[ja:jb, ia:ib]
            if free.any():
                if r < max(ny, nx):  # look two rings further so the nearest free site is not missed
                    r += 2
                    ja, jb, ia, ib = max(0, j0 - r), min(ny, j0 + r + 1), max(0, i0 - r), min(nx, i0 + r + 1)
                    free = ~taken[ja:jb, ia:ib]
                jj, ii = np.nonzero(free)
                d = (sx[ja:jb, ia:ib][jj, ii] - p[0]) ** 2 + (sy[ja:jb, ia:ib][jj, ii] - p[1]) ** 2
                q = int(np.argmin(d)); jq, iq = ja + jj[q], ia + ii[q]
                taken[jq, iq] = True
                out[idx] = (sx[jq, iq], sy[jq, iq])
                break
            r += 4
            if r > 4 * max(ny, nx):
                raise RuntimeError('hexagonal lattice exhausted')
    return out.reshape(T, N, 2)


# ----------------------------------------------------------------------- field
@dataclass
class Field:
    count: np.ndarray  # (G, G) segments per cell
    n_trans: np.ndarray  # (G, G) distinct transitions per cell
    u: np.ndarray  # mean displacement per cell (NaN where empty)
    v: np.ndarray
    disp: np.ndarray  # directional dispersion D = 1 - R over the non-zero displacements (NaN where none)
    tier: np.ndarray  # 0 empty, 1 supported (>= 1 displacement), 2 eligible, 3 stable


@dataclass
class Transitions:
    """Midpoint cell and displacement of every OT segment, by transition."""
    cell: list  # per transition: (iy, ix) arrays
    disp: list  # per transition: (N, 2) displacements in map coordinates
    anchor_hex: list  # per transition: (N, 2) midpoints of matched hexagon positions
    edges_x: np.ndarray
    edges_y: np.ndarray


def collect_transitions(z: np.ndarray, hexpos: np.ndarray, grid: int = 22) -> Transitions:
    """Pair consecutive generations by uniform OT in the UMAP coordinates z and assign each
    displacement to the cell of its midpoint in a grid x grid grid over the extent of z."""
    pts = z.reshape(-1, 2)
    lo, hi = pts.min(0), pts.max(0)
    ex = np.linspace(lo[0], hi[0], grid + 1)
    ey = np.linspace(lo[1], hi[1], grid + 1)
    cells, disps, anchors = [], [], []
    for k in range(z.shape[0] - 1):
        si, ti = ot_pairs(z[k], z[k + 1])
        p, q = z[k][si], z[k + 1][ti]
        mid = 0.5 * (p + q)
        ix = np.clip(np.searchsorted(ex, mid[:, 0], side="right") - 1, 0, grid - 1)
        iy = np.clip(np.searchsorted(ey, mid[:, 1], side="right") - 1, 0, grid - 1)
        cells.append((iy, ix))
        disps.append(q - p)
        anchors.append(0.5 * (hexpos[k][si] + hexpos[k + 1][ti]))
    return Transitions(cells, disps, anchors, ex, ey)


def _cell_arrays(tr: Transitions, ts, grid: int):
    ru = np.zeros((grid, grid)); rv = np.zeros((grid, grid)); mc = np.zeros((grid, grid))
    per_t = np.zeros((len(ts), grid, grid, 3))  # sum u, sum v, count per transition
    for a, t in enumerate(ts):
        iy, ix = tr.cell[t]; d = tr.disp[t]
        np.add.at(per_t[a, :, :, 0], (iy, ix), d[:, 0])
        np.add.at(per_t[a, :, :, 1], (iy, ix), d[:, 1])
        np.add.at(per_t[a, :, :, 2], (iy, ix), 1)
        norm = np.linalg.norm(d, axis=1); nz = norm > 0
        np.add.at(ru, (iy[nz], ix[nz]), d[nz, 0] / norm[nz])
        np.add.at(rv, (iy[nz], ix[nz]), d[nz, 1] / norm[nz])
        np.add.at(mc, (iy[nz], ix[nz]), 1)
    su, sv, cnt = per_t[..., 0].sum(0), per_t[..., 1].sum(0), per_t[..., 2].sum(0)
    nt = (per_t[..., 2] > 0).sum(0)
    return su, sv, cnt, nt, ru, rv, mc, per_t


def stable_cells(per_t, eligible, n_boot: int = 500, block: int = 5, seed: int = 0):
    """Stability of eligible cell vectors under a circular block bootstrap of the
    transitions (blocks of 5, 500 resamples; all segments of a transition stay together).
    Stable: 2.5th percentile of the projection on the observed direction is positive,
    >= 95% of bootstrap vectors lie in the same half-plane, and the 95th percentile of
    the angular deviation is <= 45 degrees.

    A resample in which the cell receives no segment has no mean vector; it is left out of
    all three statistics, so the 95% fraction is taken over the non-empty resamples. A
    non-empty resample whose mean vector is exactly zero has projection 0: it counts as a
    failure in the half-plane fraction and enters the 2.5th percentile, but its angle is
    undefined and it is left out of the angular percentile. Both rules follow
    bootstrap_cell_uncertainty in the dissertation pipeline, which tests the mean length
    against 1e-15 instead of exact zero. The generator is numpy.random.default_rng(seed);
    build_data passes BOOTSTRAP_RANDOM_STATE + run seed."""
    if not eligible.any():
        return np.zeros_like(eligible, dtype=bool)
    A = per_t.shape[0]
    elig_per_t = per_t[:, eligible, :]  # (A, M, 3)
    rng = np.random.default_rng(seed)
    nb = int(np.ceil(A / block))
    starts = rng.integers(0, A, size=(n_boot, nb))
    idx = ((starts[:, :, None] + np.arange(block)[None, None, :]) % A).reshape(n_boot, -1)[:, :A]
    S = np.concatenate([elig_per_t[idx[i:i + 50]].sum(1) for i in range(0, n_boot, 50)])  # (n_boot, M, 3)
    with np.errstate(invalid="ignore", divide="ignore"):
        bu, bv = S[..., 0] / S[..., 2], S[..., 1] / S[..., 2]
    tot = elig_per_t.sum(0)
    with np.errstate(invalid="ignore", divide="ignore"):
        ou, ov = tot[..., 0] / tot[..., 2], tot[..., 1] / tot[..., 2]
    on = np.hypot(ou, ov)
    proj = (bu * ou + bv * ov) / on  # projection on the observed direction
    cosang = proj / np.hypot(bu, bv)
    ang = np.degrees(np.arccos(np.clip(cosang, -1, 1)))
    ok = np.isfinite(proj)
    lower = np.nanpercentile(np.where(ok, proj, np.nan), 2.5, axis=0)
    same = np.nanmean(np.where(ok, proj > 0, np.nan), axis=0)
    a95 = np.nanpercentile(np.where(ok, ang, np.nan), 95, axis=0)
    out = np.zeros_like(eligible, dtype=bool)
    out[eligible] = (lower > 0) & (same >= 0.95) & (a95 <= 45.0)
    return out


def window_field(
    tr: Transitions,
    ts,
    grid: int = 22,
    min_cnt: int = 10,
    min_nt: int = 5,
    n_boot: int | None = None,
    block: int | None = None,
    seed: int | None = None,
) -> Field:
    """Cell field of the transitions ts. count, n_trans and the mean (u, v) use every
    displacement; disp = 1 - R uses only the displacements of non-zero length, since a
    zero displacement has no direction. Eligible: count >= min_cnt and n_trans >= min_nt.
    Stable: see stable_cells, whose bootstrap generator is default_rng(seed), with seed 0
    unless one is given (build_data passes BOOTSTRAP_RANDOM_STATE + run seed)."""
    su, sv, cnt, nt, ru, rv, mc, per_t = _cell_arrays(tr, ts, grid)
    with np.errstate(invalid="ignore", divide="ignore"):
        u = np.where(cnt > 0, su / cnt, np.nan)
        v = np.where(cnt > 0, sv / cnt, np.nan)
        R = np.hypot(ru, rv) / np.where(mc > 0, mc, np.nan)
    eligible = (cnt >= min_cnt) & (nt >= min_nt)
    boot_kw = {k: v for k, v in (("n_boot", n_boot), ("block", block), ("seed", seed)) if v is not None}
    stable = (
        stable_cells(per_t, eligible, **boot_kw)
        if eligible.any() and len(ts) >= 5  # minimum window length, independent of min_nt
        else np.zeros_like(eligible)
    )
    tier = np.where(stable, 3, np.where(eligible, 2, np.where(cnt > 0, 1, 0)))
    return Field(cnt, nt, u, v, 1.0 - R, tier)


def smoothed_flow(tr: Transitions, ts, hexpos: np.ndarray, n: int = 32, grid: int = 22):
    """Support-weighted Gaussian kernel average of the original-coordinate OT
    displacements around the midpoints of the matched hexagon positions
    (bandwidth 1.35 cells of a 22 x 22 grid over the display coordinates).
    Returns zero velocity and support arrays when the bandwidth is zero."""
    if len(ts) == 0:
        raise ValueError("ts must not be empty")
    pts = hexpos.reshape(-1, 2)
    lo, hi = pts.min(0), pts.max(0)
    bw = 1.35 * (hi - lo).max() / grid
    gx = np.linspace(lo[0], hi[0], n); gy = np.linspace(lo[1], hi[1], n)
    if bw == 0:
        return gx, gy, np.zeros((n, n)), np.zeros((n, n)), np.zeros((n, n)), bw
    A = np.vstack([tr.anchor_hex[t] for t in ts]); Dv = np.vstack([tr.disp[t] for t in ts])
    U = np.zeros((n, n)); V = np.zeros((n, n)); W = np.zeros((n, n))
    for j, y in enumerate(gy):
        w = np.exp(-0.5 * (((A[:, 0][None, :] - gx[:, None]) ** 2 + (A[:, 1][None, :] - y) ** 2) / bw**2))
        sw = w.sum(1)
        W[j] = sw
        with np.errstate(invalid="ignore", divide="ignore"):
            U[j] = (w @ Dv[:, 0]) / sw
            V[j] = (w @ Dv[:, 1]) / sw
    sup = W / W.max()
    return gx, gy, np.nan_to_num(U), np.nan_to_num(V), sup, bw


def summary_stats(z: np.ndarray, tr: Transitions, grid: int = 22):
    """Mean OT displacement length, mean RMS radius per generation, and the fraction of
    field cells that contain at least one projected individual (positions, not the
    displacement midpoints that define supported cells)."""
    if z.shape[0] < 2:
        raise ValueError(f"summary_stats requires T >= 2, got T={z.shape[0]}")
    pts = z.reshape(-1, 2)
    lengths = np.concatenate([np.linalg.norm(d, axis=1) for d in tr.disp])
    spread = float(np.mean([np.sqrt(((g - g.mean(0)) ** 2).sum(1).mean()) for g in z]))
    ex, ey = tr.edges_x, tr.edges_y
    ix = np.clip(np.searchsorted(ex, pts[:, 0], side="right") - 1, 0, grid - 1)
    iy = np.clip(np.searchsorted(ey, pts[:, 1], side="right") - 1, 0, grid - 1)
    occ = np.zeros((grid, grid), dtype=bool); occ[iy, ix] = True
    return float(lengths.mean()), spread, float(occ.mean())
