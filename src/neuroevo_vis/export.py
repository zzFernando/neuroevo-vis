"""The run JSON of a recorded run (docs/run-format.md, section 4): the pipeline parameters, the
field computed with core.py, the encoded side files and the provenance block. build_run is the
code path of the command line tool and of build_data.py, which builds the published runs."""
from __future__ import annotations

import functools
import hashlib
import json
import platform
import subprocess
from importlib import metadata
from pathlib import Path

import numpy as np
from scipy.stats import rankdata
from sklearn.manifold import trustworthiness

from neuroevo_vis import core

GRID = 22
SCHEMA_VERSION = "1.1.0"  # docs/run-format.md, section 4.5
UMAP_SEED = 42
NEIGHBOURHOOD_SAMPLE_LIMIT = 5000
NEIGHBOURHOOD_SAMPLE_SEED = 42
FLOW_N = 32
# Field, stability and decluttering parameters passed to core.py; they equal its defaults,
# which are those of the dissertation (tests/test_build_data.py checks both).
MIN_COUNT, MIN_TRANSITIONS = 10, 5
N_BOOT, BLOCK = 500, 5
MARKER_FRAC = 0.0105
# Largest T * N for which MARKER_FRAC applies unchanged (the 63 published runs have T * N = 4000);
# above it, parameters() scales marker_frac by sqrt(CALIBRATED_POINTS / (T * N)) unless it is overridden.
CALIBRATED_POINTS = 4000
# Decimal places of every exported array or value (parameters.decimals). z carries 6 decimals
# so that the counts and tiers of all four periods of the 63 published runs are reproduced when
# the field is recomputed from the exported z; with 3 decimals, 181 of their 252 periods were not.
DECIMALS = {
    "z": 6, "hex": 3, "fitness_rank": 3, "best_fitness": 4, "mean_fitness": 4, "fitness": 4,
    "xc": 3, "yc": 3, "edges_x": 3, "edges_y": 3,
    "windows.u": 4, "windows.v": 4, "windows.disp": 3,
    "flow.gx": 3, "flow.gy": 3, "flow.bandwidth": 3, "flow.fields.u": 4, "flow.fields.v": 4, "flow.fields.s": 3,
    "summary": 3,
}


def nn(a, nd=3):
    a = np.asarray(a, dtype=float)
    return [None if not np.isfinite(x) else round(float(x), nd) for x in a.ravel()]


def windows_for(n_tr: int):
    if n_tr < 3:
        raise ValueError(f"Need at least 3 transitions for early/middle/late windows, got {n_tr}")
    q, r = divmod(n_tr, 3)
    e = q + (1 if r > 0 else 0)
    m = q + (1 if r > 1 else 0)
    return {"all": None, "early": (0, e), "middle": (e, e + m), "late": (e + m, n_tr)}


WINDOWS = windows_for(79)


def field_json(f, decimals=DECIMALS):
    return {"count": f.count.astype(int).ravel().tolist(), "n_trans": f.n_trans.ravel().tolist(),
            "u": nn(f.u, decimals["windows.u"]), "v": nn(f.v, decimals["windows.v"]),
            "disp": nn(f.disp, decimals["windows.disp"]), "tier": f.tier.astype(int).ravel().tolist()}


def cell_counts(tier):
    """Supported, eligible and stable cells of one period: cells of tier >= 1, 2 and 3."""
    tier = np.asarray(tier)
    return {"supported_cells": int((tier >= 1).sum()), "eligible_cells": int((tier >= 2).sum()),
            "stable_cells": int((tier >= 3).sum())}


def default_parameters():
    """The dissertation default of every pipeline parameter (docs/run-format.md, section 4.5),
    without the values derived from a run: the window spans and the bootstrap seed."""
    return {
        "umap": {"n_neighbors": 15, "min_dist": 0.1, "metric": "euclidean", "random_state": UMAP_SEED,
                 "input": "raw_weights"},
        "transport": {"coupling": "uniform_assignment", "cost": "sqeuclidean", "space": "umap",
                      "order": "lexicographic_xy"},
        "field": {"grid": GRID, "anchor": "midpoint", "extent": "umap_bounding_box",
                  "min_count": MIN_COUNT, "min_transitions": MIN_TRANSITIONS,
                  "windows": {"rule": "thirds_earliest_first"}},
        "stability": {"method": "circular_block_bootstrap", "n_boot": N_BOOT,
                      "block": BLOCK, "seed_base": core.BOOTSTRAP_RANDOM_STATE,
                      "seed": None, "min_window_transitions": 5, "lower_percentile": 2.5,
                      "same_sign_fraction": 0.95, "angle_percentile": 95, "max_angle_deg": 45},
        "declutter": {"method": "hex_lattice_densest_first",
                      "marker_frac": MARKER_FRAC, "density_neighbours": 12},
        "flow": {"n": FLOW_N, "bandwidth_cells": 1.35, "bandwidth_grid": GRID, "space": "hex"},
        "fitness_rank": {"scope": "run", "ties": "average"},
        "decimals": dict(DECIMALS),
    }


def _merge(base, overrides):
    for key, value in overrides.items():
        if isinstance(value, dict) and isinstance(base.get(key), dict):
            _merge(base[key], value)
        else:
            base[key] = value


def parameters(n_transitions, seed, overrides=None, points=None):
    """Every pipeline parameter used for a run (docs/run-format.md, section 4.5): the defaults,
    replaced by the overrides of a manifest where it gives them, and the values derived from
    the run (window spans and bootstrap seed). The overrides are assumed to be validated.

    points is T * N. Above CALIBRATED_POINTS, and unless the overrides give declutter.marker_frac,
    marker_frac becomes MARKER_FRAC * sqrt(CALIBRATED_POINTS / points), rounded to 6 decimals, which
    keeps the number of lattice sites per point of the calibrated size; the value used is recorded."""
    params = default_parameters()
    _merge(params, json.loads(json.dumps(overrides or {})))
    if points and points > CALIBRATED_POINTS and "marker_frac" not in (overrides or {}).get("declutter", {}):
        params["declutter"]["marker_frac"] = round(MARKER_FRAC * (CALIBRATED_POINTS / points) ** 0.5, 6)
    spans = {name: [0, n_transitions] if span is None else list(span)
             for name, span in windows_for(n_transitions).items()}
    params["field"]["windows"] = {"rule": params["field"]["windows"]["rule"], **spans}
    params["stability"]["seed"] = params["stability"]["seed_base"] + seed
    return params


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for block in iter(lambda: fh.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


PACKAGE = Path(__file__).resolve().parent


@functools.cache
def generator():
    """Name, version and commit of the tool. In a git checkout of this repository, the version
    is `git describe` of the latest v* tag, with the commit distance and a -dirty suffix when
    the checkout differs from the tag, and the commit is that of HEAD. Otherwise, for example
    when the package is installed from a wheel, the version is that of the installed package
    metadata and the commit is omitted."""
    def git(*args):
        try:
            out = subprocess.run(["git", *args], cwd=PACKAGE, capture_output=True, text=True, check=True)
        except (OSError, subprocess.CalledProcessError):
            return None
        return out.stdout.strip() or None

    # A package installed inside another repository (a virtual environment in a project) is
    # not a checkout of this one: git would describe the enclosing repository.
    top = git("rev-parse", "--show-toplevel")
    checkout = top is not None and Path(top).resolve() / "src" / "neuroevo_vis" == PACKAGE
    if checkout:
        # Without a reachable v* tag the version is unknown; the commit still identifies the code.
        version = git("describe", "--tags", "--match", "v*", "--dirty")
        info = {"name": "neuroevo-vis", "version": version.removeprefix("v") if version else "unknown"}
        commit = git("rev-parse", "HEAD")
        if commit:
            info["commit"] = commit
        return info
    try:
        version = metadata.version("neuroevo-vis")
    except metadata.PackageNotFoundError:
        version = "unknown"
    return {"name": "neuroevo-vis", "version": version}


def software():
    return {"python": platform.python_version(),
            **{name: metadata.version(name) for name in ("numpy", "scipy", "umap-learn", "numba")}}


def provenance(source, record=None, manifest=None, gen=None):
    """What produced a run JSON: generator, library versions and the hashed input files."""
    source = Path(source)
    inp = {"file": source.name, "sha256": sha256(source)}
    if manifest is not None:
        inp["manifest_sha256"] = sha256(manifest)
    if record is not None:
        inp["record"] = record
    return {"generator": dict(gen or generator()), "software": software(), "input": inp}


def run_block(manifest):
    """The run block of a validated manifest: its metadata without paths. Returns the block and
    the manifest's record, which belongs in provenance.input.record."""
    keys = ("id", "title", "description", "task", "algorithm", "seed", "fitness", "genome", "network", "dataset")
    block = {k: json.loads(json.dumps(manifest[k])) for k in keys if k in manifest}
    if "dataset" in block:
        block["dataset"].pop("file", None)
    return block, manifest.get("record")


def int16_weights(pops):
    """Weights of a 2 -> 16 -> 1 network as little-endian int16 with one scale for the run: the
    largest absolute weight divided by 32767, or 1 when every weight is 0."""
    pops = np.asarray(pops, dtype=np.float32)
    scale = float(np.abs(pops).max()) / 32767.0
    if scale == 0:
        scale = 1.0
    return np.round(pops.ravel() / scale).astype("<i2").tobytes(), scale


def int8_weights(pops, hid):
    """Weights of a 784 -> hid -> 10 network as int8 with one scale for each layer of each
    individual (the largest absolute weight divided by 127, or 1 when the layer is 0). Returns
    the bytes and wq, the scales of layer 1 and layer 2 of each individual."""
    pops = np.asarray(pops, dtype=np.float32)
    w1, w2 = pops[..., : 784 * hid], pops[..., 784 * hid :]
    s1 = np.abs(w1).max(-1) / 127.0
    s2 = np.abs(w2).max(-1) / 127.0
    s1[s1 == 0] = 1.0
    s2[s2 == 0] = 1.0
    q = np.concatenate([np.round(w1 / s1[..., None]), np.round(w2 / s2[..., None])], -1).astype(np.int8)
    wq = [round(float(v), 7) if v >= 1e-3 else float(f"{v:.7g}") for v in np.stack([s1, s2], -1).ravel()]
    return q.reshape(-1, pops.shape[-1]).tobytes(), wq


def dataset_json(X, y):
    """The 2D dataset of the decision map, coordinates rounded to 3 decimals."""
    return json.dumps({"X": nn(X, 3), "y": np.asarray(y).astype(int).tolist()}, separators=(",", ":"))


def mnist_bytes(X, y):
    """An MNIST subset as raw bytes: per-pixel mean and std (float32, a std of 0 replaced by 1),
    labels (uint8), pixels (uint8)."""
    sub = np.asarray(X).astype(np.float32)
    mean, std = sub.mean(0), sub.std(0)
    std[std == 0] = 1.0
    return (mean.astype("<f4").tobytes() + std.astype("<f4").tobytes()
            + np.asarray(y).astype(np.uint8).tobytes() + sub.astype(np.uint8).tobytes())


def fitness_rank(fit, direction="maximize", ties="average"):
    """Rank of each fitness over the whole run, scaled to [0, 1], from 0 for the worst to 1
    for the best fitness according to the direction.

    With ties "average", equal fitness values receive the mean of the ranks they occupy, so the
    rank of an individual does not depend on the storage order of the population. With ties
    "ordinal" (data-v1), equal values are ordered by numpy.argsort.
    """
    fit = np.asarray(fit, dtype=float).ravel()
    better = fit if _sign(direction) > 0 else -fit
    if ties == "ordinal":
        return better.argsort().argsort() / max(fit.size - 1, 1)
    if ties != "average":
        raise ValueError(f"fitness rank ties must be average or ordinal, got {ties!r}")
    return (rankdata(better, method="average") - 1) / max(fit.size - 1, 1)


def _sign(direction):
    if direction not in ("maximize", "minimize"):
        raise ValueError(f"fitness direction must be maximize or minimize, got {direction!r}")
    return 1 if direction == "maximize" else -1


def neighbourhood_preservation(pops, z, k):
    """Euclidean neighbourhood scores for the joint embedding, before export rounding."""
    weights = pops.reshape(-1, pops.shape[-1])
    projected = z.reshape(-1, 2)
    n = min(len(weights), NEIGHBOURHOOD_SAMPLE_LIMIT)
    if 2 * k >= n:
        return None
    if n < len(weights):
        rng = np.random.default_rng(NEIGHBOURHOOD_SAMPLE_SEED)
        sample = np.sort(rng.choice(len(weights), size=n, replace=False))
        weights, projected = weights[sample], projected[sample]
    weights = weights.astype(float)  # distances in float64; at most NEIGHBOURHOOD_SAMPLE_LIMIT rows
    return {
        "trustworthiness": float(trustworthiness(weights, projected, n_neighbors=k)),
        # Reversing the spaces penalizes original neighbours by their rank in the projection.
        "continuity": float(trustworthiness(projected, weights, n_neighbors=k)),
        "k": k,
        "sample_size": n,
        "sample_seed": NEIGHBOURHOOD_SAMPLE_SEED,
    }


def build_run(pops, fit, *, task, algo, seed, source, params, direction="maximize", record=None, run=None,
              manifest=None):
    """Run JSON of version 1.1.0 for the populations pops (T x N x d) and fitnesses fit (T x N),
    computed with the pipeline parameters params (see parameters) and recorded with them.
    source is the recorded archive and manifest its run.json, both hashed in provenance."""
    um, fd, st, fl, dec = (params[k] for k in ("umap", "field", "stability", "flow", "decimals"))
    grid = fd["grid"]
    z = core.joint_umap(pops, seed=um["random_state"], n_neighbors=um["n_neighbors"], min_dist=um["min_dist"],
                        metric=um["metric"])
    hexpos = core.hex_declutter(z, params["declutter"]["marker_frac"], params["declutter"]["density_neighbours"])
    tr = core.collect_transitions(z, hexpos, grid)
    best = fit.max(axis=1) if _sign(direction) > 0 else fit.min(axis=1)
    # fitness rank over ALL individuals of the run, as in the dissertation
    flat = fitness_rank(fit, direction, params["fitness_rank"]["ties"])
    stability = {k: st[k] for k in ("min_window_transitions", "lower_percentile", "same_sign_fraction",
                                    "angle_percentile", "max_angle_deg")}
    wins, flows, by_window = {}, {}, {}
    for name, span in fd["windows"].items():
        if name == "rule":
            continue
        ts = list(range(*span))
        f = core.window_field(tr, ts, grid, min_cnt=fd["min_count"], min_nt=fd["min_transitions"],
                              n_boot=st["n_boot"], block=st["block"], seed=st["seed"], **stability)
        wins[name] = field_json(f, dec)
        by_window[name] = cell_counts(f.tier)
        gx, gy, U, V, S, bw = core.smoothed_flow(tr, ts, hexpos, fl["n"], fl["bandwidth_grid"],
                                                 bandwidth_cells=fl["bandwidth_cells"])
        flows[name] = {"u": nn(U, dec["flow.fields.u"]), "v": nn(V, dec["flow.fields.v"]),
                       "s": nn(S, dec["flow.fields.s"])}
    md, spread, occ = core.summary_stats(z, tr, grid)
    k = dec["summary"]
    out = {
        "schema_version": SCHEMA_VERSION,
        "task": task, "algo": algo, "seed": seed, "source": Path(source).name,
        "T": int(z.shape[0]), "N": int(z.shape[1]), "grid": grid,
        "z": nn(z, dec["z"]), "hex": nn(hexpos, dec["hex"]),
        "fitness_rank": [round(float(x), dec["fitness_rank"]) for x in flat],
        "best_fitness": nn(best, dec["best_fitness"]), "mean_fitness": nn(fit.mean(1), dec["mean_fitness"]),
        "xc": nn(0.5 * (tr.edges_x[:-1] + tr.edges_x[1:]), dec["xc"]),
        "yc": nn(0.5 * (tr.edges_y[:-1] + tr.edges_y[1:]), dec["yc"]),
        "edges_x": nn(tr.edges_x, dec["edges_x"]), "edges_y": nn(tr.edges_y, dec["edges_y"]),
        "windows": wins,
        "flow": {"n": fl["n"], "gx": nn(gx, dec["flow.gx"]), "gy": nn(gy, dec["flow.gy"]),
                 "bandwidth": round(float(bw), dec["flow.bandwidth"]), "fields": flows},
        "summary": {"mean_displacement": round(md, k), "spread": round(spread, k), "occupied": round(occ, k),
                    **by_window["all"], "by_window": by_window},
        "parameters": params,
        "provenance": provenance(source, record, manifest),
    }
    if run is not None:
        out["run"] = run
    neighbourhood = neighbourhood_preservation(pops, z, um["n_neighbors"])
    if neighbourhood is not None:
        out["neighbourhood_preservation"] = neighbourhood
    return out
