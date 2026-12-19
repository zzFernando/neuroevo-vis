"""Tests of the field pipeline on synthetic populations (no recorded run bundle)."""

import numpy as np
import pytest

import build_data
import core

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
    lo, hi = build_data.WINDOWS[name]
    assert 0 <= lo < hi <= 79


def test_windows_partition_the_79_transitions():
    spans = [build_data.WINDOWS[k] for k in ("early", "middle", "late")]
    covered = [t for lo, hi in spans for t in range(lo, hi)]
    assert covered == list(range(79))
    assert [hi - lo for lo, hi in spans] == [27, 26, 26]


def test_field_json_has_one_value_per_cell():
    z = drifting_population()
    tr = core.collect_transitions(z, z, grid=22)
    j = build_data.field_json(core.window_field(tr, list(range(T - 1)), grid=22))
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
