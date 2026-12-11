"""Pipeline of the dissertation, small enough to run interactively.

SimpleGA on a 2D task -> one joint UMAP of every generation -> uniform optimal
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
from sklearn.datasets import make_blobs, make_circles, make_moons
from sklearn.preprocessing import StandardScaler

HIDDEN = 16  # 2 -> 16 -> 1, no biases: 48 weights
D_W = 2 * HIDDEN + HIDDEN

TASKS = {
    "moons": (make_moons, {"n_samples": 1000, "noise": 0.25}),
    "blobs": (make_blobs, {"n_samples": 1000, "centers": [[-2.0, -2.0], [2.0, 2.0]], "cluster_std": 1.3}),
    "circles": (make_circles, {"n_samples": 1000, "factor": 0.4, "noise": 0.12}),
}


@dataclass
class Run:
    weights: np.ndarray  # (T, N, d_w)
    fitness: np.ndarray  # (T, N), negative cross-entropy (higher is better)


def make_task(task: str, seed: int):
    gen, kwargs = TASKS[task]
    X, y = gen(random_state=int(seed), **kwargs)
    return StandardScaler().fit_transform(X), y.astype(float)


def _fitness(pop: np.ndarray, X: np.ndarray, y: np.ndarray) -> np.ndarray:
    w1 = pop[:, : 2 * HIDDEN].reshape(-1, 2, HIDDEN)
    w2 = pop[:, 2 * HIDDEN :].reshape(-1, HIDDEN, 1)
    h = np.tanh(np.einsum("nd,pdh->pnh", X, w1))
    logits = np.einsum("pnh,pho->pn", h, w2)
    # stable binary cross-entropy from logits
    loss = np.maximum(logits, 0) - logits * y + np.log1p(np.exp(-np.abs(logits)))
    return -loss.mean(axis=1)


def run_simple_ga(task: str, seed: int, n_pop: int = 50, n_gen: int = 80,
                  sigma: float = 0.1, sigma0: float = 0.5, parent_ratio: float = 0.5) -> Run:
    """SimpleGA as configured in the dissertation: the best half become parents,
    each child is a copy of a uniformly drawn parent plus Gaussian noise, no
    crossover and no exact elite preservation."""
    rng = np.random.default_rng(seed)
    X, y = make_task(task, seed)
    pop = rng.normal(0.0, sigma0, size=(n_pop, D_W))
    n_parents = max(1, int(round(n_pop * parent_ratio)))
    weights, fitness = [], []
    for _ in range(n_gen):
        fit = _fitness(pop, X, y)
        weights.append(pop.copy())
        fitness.append(fit)
        parents = pop[np.argsort(fit)[-n_parents:]]
        picks = rng.integers(0, n_parents, size=n_pop)
        pop = parents[picks] + rng.normal(0.0, sigma, size=(n_pop, D_W))
    return Run(np.stack(weights), np.stack(fitness))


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
    depend on storage order."""
    so = np.lexsort((src[:, 1], src[:, 0]))
    to = np.lexsort((tgt[:, 1], tgt[:, 0]))
    r, c = linear_sum_assignment(cdist(src[so], tgt[to], metric="sqeuclidean"))
    return src[so][r], tgt[to][c]


@dataclass
class Field:
    xc: np.ndarray  # cell centres, shape (G,)
    yc: np.ndarray
    count: np.ndarray  # (G, G) segments per cell
    n_trans: np.ndarray  # (G, G) distinct transitions per cell
    u: np.ndarray  # mean displacement per cell (NaN where empty)
    v: np.ndarray
    disp: np.ndarray  # directional dispersion D = 1 - R (NaN where empty)
    eligible: np.ndarray  # >= 10 segments from >= 5 transitions
    mean_disp: float  # mean OT displacement over all pairs
    spread: float  # RMS radius around the centroid, averaged over generations
    occupied: float  # fraction of grid cells visited by any generation


def build_field(z: np.ndarray, grid: int = 22) -> Field:
    T = z.shape[0]
    pts = z.reshape(-1, 2)
    lo, hi = pts.min(0), pts.max(0)
    ex = np.linspace(lo[0], hi[0], grid + 1)
    ey = np.linspace(lo[1], hi[1], grid + 1)

    def cell(p):
        ix = np.clip(np.searchsorted(ex, p[:, 0], side="right") - 1, 0, grid - 1)
        iy = np.clip(np.searchsorted(ey, p[:, 1], side="right") - 1, 0, grid - 1)
        return ix, iy

    su = np.zeros((grid, grid)); sv = np.zeros((grid, grid)); cnt = np.zeros((grid, grid))
    ru = np.zeros((grid, grid)); rv = np.zeros((grid, grid)); mcnt = np.zeros((grid, grid))
    trans = np.zeros((grid, grid), dtype=int)
    lengths = []
    for k in range(T - 1):
        p, q = ot_pairs(z[k], z[k + 1])
        d = q - p
        ix, iy = cell(0.5 * (p + q))
        np.add.at(su, (iy, ix), d[:, 0]); np.add.at(sv, (iy, ix), d[:, 1]); np.add.at(cnt, (iy, ix), 1)
        norm = np.linalg.norm(d, axis=1)
        nz = norm > 0
        np.add.at(ru, (iy[nz], ix[nz]), d[nz, 0] / norm[nz])
        np.add.at(rv, (iy[nz], ix[nz]), d[nz, 1] / norm[nz])
        np.add.at(mcnt, (iy[nz], ix[nz]), 1)
        seen = np.zeros((grid, grid), dtype=bool); seen[iy, ix] = True
        trans += seen
        lengths.append(norm)
    with np.errstate(invalid="ignore", divide="ignore"):
        u = np.where(cnt > 0, su / cnt, np.nan)
        v = np.where(cnt > 0, sv / cnt, np.nan)
        R = np.hypot(ru, rv) / np.where(mcnt > 0, mcnt, np.nan)
    disp = 1.0 - R
    ix, iy = cell(pts)
    occ = np.zeros((grid, grid), dtype=bool); occ[iy, ix] = True
    spread = float(np.mean([np.sqrt(((g - g.mean(0)) ** 2).sum(1).mean()) for g in z]))
    return Field(0.5 * (ex[:-1] + ex[1:]), 0.5 * (ey[:-1] + ey[1:]), cnt, trans, u, v, disp,
                 (cnt >= 10) & (trans >= 5), float(np.concatenate(lengths).mean()), spread,
                 float(occ.mean()))
