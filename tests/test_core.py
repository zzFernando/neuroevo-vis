"""Tests of the field pipeline on synthetic populations (no recorded run bundle)."""

import numpy as np
import pytest

from neuroevo_vis import core, export

T, N = 30, 50


def drifting_population(seed=0, drift=(0.05, 0.0), noise=0.01):
    """T generations of N points in the unit square, all moving by `drift` per generation."""
    rng = np.random.default_rng(seed)
    base = rng.uniform(0, 1, size=(N, 2))
    z = np.stack([base + k * np.asarray(drift) for k in range(T)])
    return z + rng.normal(0, noise, size=z.shape)


def test_ot_pairs_is_independent_of_storage_order():
    rng = np.random.default_rng(1)
    src, tgt = rng.normal(size=(N, 2)), rng.normal(size=(N, 2))
    si, ti = core.ot_pairs(src, tgt)
    pairs = {(tuple(src[a]), tuple(tgt[b])) for a, b in zip(si, ti, strict=True)}
    ps, pt = rng.permutation(N), rng.permutation(N)
    si2, ti2 = core.ot_pairs(src[ps], tgt[pt])
    pairs2 = {(tuple(src[ps][a]), tuple(tgt[pt][b])) for a, b in zip(si2, ti2, strict=True)}
    assert pairs == pairs2


def test_ot_pairs_recovers_a_small_translation():
    rng = np.random.default_rng(2)
    src = rng.uniform(0, 10, size=(N, 2))
    si, ti = core.ot_pairs(src, src + 0.01)
    assert np.array_equal(np.sort(si), np.arange(N))
    assert np.array_equal(si, ti)


def test_hex_declutter_gives_every_point_its_own_site():
    z = drifting_population()
    h = core.hex_declutter(z)
    assert h.shape == z.shape
    assert len(np.unique(np.round(h.reshape(-1, 2), 9), axis=0)) == T * N


def test_hex_declutter_places_each_anchor_on_the_nearest_free_site():
    # A dense cluster fills many lattice rings around its centre; the former box search
    # placed about 100 of these anchors on a free site that was not the nearest (#13).
    rng = np.random.default_rng(0)
    z = np.concatenate([rng.normal(0, 0.01, (6, 100, 2)), rng.uniform(-1, 1, (6, 4, 2))], axis=1)
    h = core.hex_declutter(z).reshape(-1, 2)
    pts = z.reshape(-1, 2)
    fx, fy, order = core._hex_lattice(pts, 0.0105)
    free = np.ones(fx.size, dtype=bool)
    for i in order:
        site = np.flatnonzero((fx == h[i, 0]) & (fy == h[i, 1]))
        assert site.size == 1 and free[site[0]]
        d = (fx - pts[i, 0]) ** 2 + (fy - pts[i, 1]) ** 2
        assert d[site[0]] == d[free].min()
        free[site[0]] = False
    assert np.array_equal(core.hex_declutter(z).reshape(-1, 2), h)


def test_coherent_drift_gives_stable_cells_pointing_along_the_drift():
    z = drifting_population()
    tr = core.collect_transitions(z, z, grid=22)
    f = core.window_field(tr, list(range(T - 1)), grid=22)
    stable = f.tier == 3
    assert stable.any()
    assert np.all(f.u[stable] > 0)
    assert np.all(np.abs(f.v[stable]) < np.abs(f.u[stable]))
    assert np.nanmax(f.disp[stable]) < 0.2
    # tiers are nested: stable implies eligible implies supported
    assert np.array_equal(f.tier >= 2, (f.count >= 10) & (f.n_trans >= 5))
    assert np.all((f.tier >= 1) == (f.count > 0))


def test_isotropic_noise_gives_few_stable_cells():
    rng = np.random.default_rng(3)
    z = rng.uniform(0, 1, size=(T, N, 2))
    tr = core.collect_transitions(z, z, grid=22)
    f = core.window_field(tr, list(range(T - 1)), grid=22)
    coherent = core.window_field(core.collect_transitions(drifting_population(), drifting_population(), 22),
                                 list(range(T - 1)), 22)
    assert (f.tier == 3).sum() < (coherent.tier == 3).sum()


def test_counts_add_up_to_every_segment():
    z = drifting_population()
    tr = core.collect_transitions(z, z, grid=22)
    ts = list(range(T - 1))
    f = core.window_field(tr, ts, grid=22)
    assert f.count.sum() == N * len(ts)


@pytest.mark.parametrize("name", ["early", "middle", "late"])
def test_window_bounds_are_inside_an_80_generation_run(name):
    lo, hi = export.WINDOWS[name]
    assert 0 <= lo < hi <= 79


def test_windows_partition_the_79_transitions():
    spans = [export.WINDOWS[k] for k in ("early", "middle", "late")]
    covered = [t for lo, hi in spans for t in range(lo, hi)]
    assert covered == list(range(79))
    assert [hi - lo for lo, hi in spans] == [27, 26, 26]


def test_field_json_has_one_value_per_cell():
    z = drifting_population()
    tr = core.collect_transitions(z, z, grid=22)
    j = export.field_json(core.window_field(tr, list(range(T - 1)), grid=22))
    assert {len(v) for v in j.values()} == {22 * 22}


def test_ot_pairs_shape_mismatch_raises():
    with pytest.raises(ValueError, match="same shape"):
        core.ot_pairs(np.zeros((5, 2)), np.zeros((3, 2)))


def test_hex_declutter_zero_extent_returns_copy():
    z = np.ones((3, 4, 2))
    out = core.hex_declutter(z)
    assert out.shape == z.shape
    assert np.array_equal(out, z)
    assert out is not z


def test_smoothed_flow_degenerate_inputs():
    z = drifting_population()
    tr = core.collect_transitions(z, z, grid=22)
    with pytest.raises(ValueError, match="empty"):
        core.smoothed_flow(tr, [], z)

    gx, gy, u, v, sup, bw = core.smoothed_flow(tr, [0], np.zeros_like(z), n=8)
    assert bw == 0.0
    assert u.shape == (8, 8) and np.all(u == 0)
    assert v.shape == (8, 8) and np.all(v == 0)
    assert sup.shape == (8, 8) and np.all(sup == 0)


def test_summary_stats_requires_two_generations():
    z = np.zeros((1, 5, 2))
    tr = core.collect_transitions(np.zeros((2, 5, 2)), np.zeros((2, 5, 2)), grid=22)
    with pytest.raises(ValueError, match="T >= 2"):
        core.summary_stats(z, tr)


def test_window_field_accepts_bootstrap_kwargs():
    z = drifting_population()
    tr = core.collect_transitions(z, z, grid=22)
    f_default = core.window_field(tr, list(range(T - 1)), grid=22)
    f_explicit = core.window_field(tr, list(range(T - 1)), grid=22, min_cnt=10, min_nt=5, n_boot=500, block=5, seed=0)
    assert np.array_equal(f_default.tier, f_explicit.tier)


@pytest.mark.filterwarnings("ignore:n_jobs value 1 overridden.*:UserWarning:umap.umap_")
def test_joint_umap_shape_and_determinism():
    rng = np.random.default_rng(0)
    w = rng.normal(0.0, 1.0, size=(4, 10, 6))
    z1 = core.joint_umap(w, seed=42)
    z2 = core.joint_umap(w, seed=42)
    assert z1.shape == (4, 10, 2)
    assert np.isfinite(z1).all()
    np.testing.assert_array_equal(z1, z2)


def test_stable_cells_direct_cases():
    # No eligible cells -> all False
    per_t = np.zeros((10, 4, 4, 3))
    elig = np.zeros((4, 4), dtype=bool)
    assert not core.stable_cells(per_t, elig).any()

    # Positive observed drift with resamples that can cancel exactly.
    per_t[:, 0, 0, 0] = [1, -1, 1, -1, 1, -1, 1, -1, 1, 1]
    per_t[:, 0, 0, 2] = 1.0
    elig[0, 0] = True
    with np.errstate(invalid="ignore"):
        assert not core.stable_cells(per_t, elig, n_boot=500, block=1, seed=0)[0, 0]

    # A < block and determinism
    per_t_short = np.zeros((2, 4, 4, 3))
    per_t_short[:, 0, 0, 0] = 1.0
    per_t_short[:, 0, 0, 2] = 1.0
    s1 = core.stable_cells(per_t_short, elig, n_boot=50, block=5, seed=7)
    s2 = core.stable_cells(per_t_short, elig, n_boot=50, block=5, seed=7)
    assert np.array_equal(s1, s2)
    assert s1[0, 0]


def test_smoothed_flow_uses_display_anchors_and_original_displacements():
    z = np.array([[[0.0, 0.0], [0.0, 2.0]], [[1.0, 0.0], [0.0, 2.0]]])
    hexpos = z + [10.0, 20.0]
    tr = core.collect_transitions(z, hexpos)
    gx, gy, u, v, sup, bw = core.smoothed_flow(tr, [0], hexpos, n=3, grid=2)

    np.testing.assert_array_equal(gx, [10.0, 10.5, 11.0])
    np.testing.assert_array_equal(gy, [20.0, 21.0, 22.0])
    # Cell sides 0.5 and 1.0 of a 2 x 2 grid over the display extent; their mean is 0.75.
    assert bw == pytest.approx(1.35 * 0.75)
    assert u.shape == v.shape == sup.shape == (3, 3)
    np.testing.assert_array_equal(v, 0)
    assert sup.max() == pytest.approx(1.0)
    # At x=10.5, y=20 the moving pair is centered on the sample and
    # the stationary pair is sqrt(4.25) display units away.
    assert u[0, 1] == pytest.approx(1 / (1 + np.exp(-4.25 / (2 * bw**2))))


def test_smoothed_flow_bandwidth_follows_dissertation_rule():
    # display_anchored_transport_field (beyond-fitness-curves) uses 1.35 times the mean
    # of the two cell sides of a grid x grid grid over the display extent.
    rng = np.random.default_rng(3)
    z = rng.normal(size=(3, 6, 2))
    hexpos = z * [8.0, 0.5] + [3.0, -2.0]  # elongated display extent
    tr = core.collect_transitions(z, hexpos)
    *_, bw = core.smoothed_flow(tr, [0, 1], hexpos, n=5, grid=22)
    shown = hexpos.reshape(-1, 2)
    low, high = shown.min(axis=0), shown.max(axis=0)
    edges_x = np.linspace(low[0], high[0], 23)
    edges_y = np.linspace(low[1], high[1], 23)
    cell_size = 0.5 * (float(np.mean(np.diff(edges_x))) + float(np.mean(np.diff(edges_y))))
    assert bw == 1.35 * cell_size
    span = high - low
    assert bw < 1.35 * span.max() / 22


def test_summary_stats_exact():
    # Two generations, 2 points each, shifting by (+1, 0)
    z = np.array([[[0.0, 0.0], [0.0, 2.0]], [[1.0, 0.0], [1.0, 2.0]]])
    tr = core.collect_transitions(z, z, grid=22)
    md, spread, occ = core.summary_stats(z, tr, grid=22)
    assert md == pytest.approx(1.0)
    assert spread == pytest.approx(1.0)
    assert occ == pytest.approx(4 / (22 * 22))


def test_ot_pairs_ties():
    pts = np.array([[0.0, 0.0], [0.0, 0.0], [1.0, 1.0]])
    src_idx, tgt_idx = core.ot_pairs(pts, pts)
    assert sorted(src_idx.tolist()) == [0, 1, 2]
    assert sorted(tgt_idx.tolist()) == [0, 1, 2]
    np.testing.assert_array_equal(pts[src_idx], pts[tgt_idx])


def test_ot_pairs_rejects_mismatched_shapes():
    with pytest.raises(ValueError, match="must have the same shape"):
        core.ot_pairs(np.zeros((2, 2)), np.zeros((3, 2)))


# ------------------------------------------------- k-d tree placement versus the exhaustive search
def _reference_hex_lattice(pts, marker_frac, density_neighbours=12):
    """Copy of core._hex_lattice before the k-d tree search of issue #158."""
    from scipy.spatial import cKDTree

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
    fx = (xs[None, :] + (np.arange(ny)[:, None] % 2) * step / 2).ravel()
    fy = np.repeat(ys[:, None], nx, axis=1).ravel()
    radius = cKDTree(pts).query(pts, k=min(density_neighbours, len(pts)))[0][:, -1]
    order = np.lexsort((pts[:, 1], pts[:, 0], radius))
    return fx, fy, order


def reference_hex_declutter(z, marker_frac=0.0105, density_neighbours=12):
    """Copy of core.hex_declutter before #158: distances to every site, exact argmin."""
    T_, N_, _ = z.shape
    pts = z.reshape(-1, 2)
    if float((pts.max(0) - pts.min(0)).max()) == 0:
        return z.copy()
    fx, fy, order = _reference_hex_lattice(pts, marker_frac, density_neighbours)
    free = np.ones(fx.size, dtype=bool)
    out = np.zeros_like(pts)
    for idx in order:
        p = pts[idx]
        d = (fx - p[0]) ** 2 + (fy - p[1]) ** 2
        d[~free] = np.inf
        q = int(np.argmin(d))
        free[q] = False
        out[idx] = (fx[q], fy[q])
    return out.reshape(T_, N_, 2)


def _synthetic(kind, n, seed):
    rng = np.random.default_rng(seed)
    if kind == "uniform":
        pts = rng.uniform(-1, 1, (n, 2))
    elif kind == "clusters":
        c = rng.normal(0, 3, (5, 2))
        pts = c[rng.integers(0, 5, n)] + rng.normal(0, 0.3, (n, 2))
    elif kind == "dense":  # a tight core that exhausts many rings of sites
        pts = np.concatenate([rng.normal(0, 0.005, (n - n // 20, 2)), rng.uniform(-1, 1, (n // 20, 2))])
    elif kind == "grid":  # coordinates on a coarse grid: many equal distances to several sites
        pts = rng.integers(0, 12, (n, 2)).astype(float) / 4
    elif kind == "duplicates":  # identical points compete for the same sites
        pts = np.repeat(rng.uniform(-1, 1, (max(n // 10, 2), 2)), 10, axis=0)[:n]
    else:  # lattice: points exactly on sites of the lattice of the same set, equidistant from neighbours
        pts = np.array([(i * 0.0105 * 2, j * 0.0105 * 2 * 0.8660254) for i in range(20) for j in range(20)])[:n]
        pts = np.concatenate([pts, pts[:n - len(pts)]]) if len(pts) < n else pts
    return pts


@pytest.mark.parametrize("kind", ["uniform", "clusters", "dense", "grid", "duplicates", "lattice"])
@pytest.mark.parametrize("n", [37, 400, 1500, 4000, 6000])
def test_hex_declutter_equals_the_exhaustive_search(kind, n):
    pts = _synthetic(kind, n, seed=n)
    n = len(pts)
    z = pts.reshape(1, n, 2) if n % 2 else pts.reshape(2, n // 2, 2)
    if float((pts.max(0) - pts.min(0)).max()) == 0:
        pytest.skip("degenerate")
    for frac in (0.0105, 0.004):
        new, old = core.hex_declutter(z, frac), reference_hex_declutter(z, frac)
        assert new.dtype == old.dtype and np.array_equal(new, old)


def test_hex_declutter_equals_the_exhaustive_search_with_a_padded_lattice():
    # 20000 points at the default marker_frac: the lattice grows far beyond the points (#158).
    z = _synthetic("clusters", 12000, 3).reshape(60, 200, 2)
    new, old = core.hex_declutter(z), reference_hex_declutter(z)
    assert new.dtype == old.dtype and np.array_equal(new, old)
    assert core.lattice_padding(z, 0.0105) > 0.25


def test_displacement_and_padding_statistics():
    z = _synthetic("uniform", 1000, 0).reshape(10, 100, 2)
    h = core.hex_declutter(z)
    mean, peak = core.declutter_displacement(z, h)
    assert 0 < mean <= peak < 0.1
    assert core.lattice_padding(z, 0.0105) == pytest.approx(0.12)
    assert core.declutter_displacement(np.zeros((2, 3, 2)), np.zeros((2, 3, 2))) == (0.0, 0.0)


def test_marker_frac_scales_only_above_the_calibrated_size():
    assert export.parameters(79, 1, points=4000)["declutter"]["marker_frac"] == 0.0105
    assert export.parameters(79, 1)["declutter"]["marker_frac"] == 0.0105
    assert export.parameters(79, 1, points=20000)["declutter"]["marker_frac"] == round(0.0105 * 0.2 ** 0.5, 6)
    over = {"declutter": {"marker_frac": 0.02}}
    assert export.parameters(79, 1, over, points=20000)["declutter"]["marker_frac"] == 0.02


def test_window_no_longer_than_a_block_has_no_stable_cell():
    """Circular blocks as long as the window only rotate it, so the bootstrap cannot vary the mean."""
    z = np.zeros((7, 12, 2))
    z[:, :, 0] = np.arange(7)[:, None] * 0.01  # every individual moves by (0.01, 0) each generation
    z[:, :, 1] = np.arange(12)[None, :]
    tr = core.collect_transitions(z, z, 1)
    assert core.window_field(tr, list(range(5)), 1).tier.tolist() == [[2]]
    assert core.window_field(tr, list(range(6)), 1).tier.tolist() == [[3]]
