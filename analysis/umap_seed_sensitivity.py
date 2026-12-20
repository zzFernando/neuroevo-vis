"""Issue #137: sensitivity of the supported, eligible and stable cell counts to the UMAP
random state.

Usage (from the repository root, with PYTHONPATH=src):
    python analysis/umap_seed_sensitivity.py RUNS_DIR OUT_JSON [--runs ID,...] [--states N]

For each run, the run is rebuilt from its manifest in manifests/ with the same pipeline as
`neuroevo-vis build` (export.build_run, every parameter at its default, bootstrap seed
unchanged) and only `parameters.umap.random_state` varied. The published value is 42 for
every run, so it is the first of the states. The first fit of each run is compared with
site/data/<id>.json as a sanity check. Results are written as JSON; `--table` prints
Markdown tables from such a file. Nothing under site/ or data.lock is written.

Besides the counts, the script records the share of the stable cells that lie in the
high-density region of the map. The grids of two embeddings do not correspond, so the cells
cannot be matched across random states. The measure is: the cells whose number of OT
displacements (`count`, period window) is at or above the median over the supported cells of
that window are called dense, and the share is stable / (stable in dense or not), reported as
the fraction of stable cells that are dense. A share near 1 says that stable flow lies where
the displacements concentrate; it does not say that the flow has the same direction or
location across embeddings.
"""
import argparse
import copy
import json
import statistics
import sys
import time
import warnings
from pathlib import Path

import numpy as np

from neuroevo_vis import cli, export

DEFAULT_RUNS = ("moons_ga_42", "moons_ga_7", "moons_ga_123", "mnist_ga_42", "mnist_ga_7", "mnist_ga_123",
                "mnist_openes_42")
PERIODS = ("all", "early", "middle", "late")
PUBLISHED_STATE = 42


def states(n):
    """The published state first, then consecutive integers that avoid it."""
    out = [PUBLISHED_STATE]
    k = 0
    while len(out) < n:
        if k != PUBLISHED_STATE:
            out.append(k)
        k += 1
    return out


def measure(out):
    row = {}
    for p in PERIODS:
        w = out["windows"][p]
        tier = np.array(w["tier"])
        count = np.array(w["count"])
        sup = tier >= 1
        dense = count >= np.median(count[sup]) if sup.any() else np.zeros_like(sup)
        stable = tier >= 3
        row[p] = {"supported": int(sup.sum()), "eligible": int((tier >= 2).sum()), "stable": int(stable.sum()),
                  "stable_dense": int((stable & dense).sum()),
                  "eligible_dense": int(((tier >= 2) & dense).sum())}
    return row


def run_one(manifest_path, runs_dir, n_states):
    checked = cli.validate(manifest_path, runs_dir)
    # The MNIST image file is not in the bundle and the field does not use it (rule V6 only).
    errors = [e for e in checked.errors if not (e.rule == "V6" and "mnist_subset" in e.message)]
    if errors or "populations" not in checked.arrays:
        raise SystemExit(f"{manifest_path}: {errors[0] if errors else 'no populations'}")
    m, arrays = checked.manifest, checked.arrays
    pops, fit = arrays["populations"].astype(float), arrays["fitnesses"].astype(float)
    run, record = export.run_block(m)
    base = export.parameters(pops.shape[0] - 1, m["seed"], m.get("parameters"))
    res = {}
    for rs in states(n_states):
        params = copy.deepcopy(base)
        params["umap"]["random_state"] = rs
        t0 = time.time()
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            out = export.build_run(pops, fit, task=m.get("task", m["id"]), algo=m["algorithm"]["name"],
                                   seed=m["seed"], source=checked.data_path, params=params,
                                   direction=m["fitness"]["direction"], record=record, run=run,
                                   manifest=checked.manifest_path)
        out = json.loads(json.dumps(out))
        res[rs] = {"periods": measure(out), "seconds": round(time.time() - t0, 1)}
        if rs == PUBLISHED_STATE:
            pub = json.loads(Path("site/data", m["id"] + ".json").read_text())
            same = all(out[k] == pub[k] for k in ("z", "hex", "windows", "flow", "summary"))
            res[rs]["reproduces_published"] = bool(same)
            print(f"{m['id']}: published state reproduces site/data: {same}", flush=True)
        print(f"{m['id']} state {rs}: {res[rs]['periods']['all']} {res[rs]['seconds']}s", flush=True)
    return res


def summary(vals):
    return {"min": min(vals), "median": statistics.median(vals), "max": max(vals),
            "mean": round(statistics.fmean(vals), 1), "sd": round(statistics.stdev(vals), 1)}


def tables(data):
    lines = []
    for rid, res in data.items():
        lines += [f"**{rid}** ({len(res)} random states; published 42: "
                  + ", ".join(f"{p} {res['42']['periods'][p]['supported']}/{res['42']['periods'][p]['eligible']}/"
                              f"{res['42']['periods'][p]['stable']}" for p in PERIODS) + ")", "",
                  "| period | count | min | median | max | mean | sd |", "|---|---|---|---|---|---|---|"]
        for p in PERIODS:
            for key in ("supported", "eligible", "stable"):
                s = summary([r["periods"][p][key] for r in res.values()])
                lines.append(f"| {p} | {key} | {s['min']} | {s['median']:g} | {s['max']} | {s['mean']} | {s['sd']} |")
        lines.append("")
        sh = []
        for p in PERIODS:
            a = [r["periods"][p] for r in res.values()]
            v = [x["stable_dense"] / x["stable"] for x in a if x["stable"]]
            sh.append(f"{p} {min(v):.2f} to {max(v):.2f}" if v else f"{p} n/a")
        lines += ["Share of stable cells in dense cells (range over states): " + "; ".join(sh), ""]
        order = {}
        for rs, r in res.items():
            e = r["periods"]
            for key in ("supported", "eligible", "stable"):
                o = tuple(sorted(PERIODS[1:], key=lambda p: (-e[p][key], p)))
                order.setdefault(key, {}).setdefault(o, []).append(rs)
        for key, d in order.items():
            lines.append(f"Period ordering of {key} counts (early, middle, late; ties broken alphabetically): "
                         + "; ".join(f"{' > '.join(o)} in {len(v)}" for o, v in d.items()))
        lines.append("")
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("runs_dir", nargs="?")
    ap.add_argument("out_json", nargs="?")
    ap.add_argument("--runs", default=",".join(DEFAULT_RUNS))
    ap.add_argument("--states", type=int, default=10)
    ap.add_argument("--table", metavar="JSON", help="print Markdown tables from a results file")
    a = ap.parse_args()
    if a.table:
        print(tables(json.loads(Path(a.table).read_text())))
        return
    if not (a.runs_dir and a.out_json):
        ap.error("runs_dir and out_json are required")
    path = Path(a.out_json)
    data = json.loads(path.read_text()) if path.exists() else {}
    for rid in a.runs.split(","):
        if rid in data and len(data[rid]) >= a.states:
            continue
        data[rid] = run_one(Path("manifests") / f"{rid}.json", a.runs_dir, a.states)
        path.write_text(json.dumps(data, indent=1))


if __name__ == "__main__":
    sys.exit(main())
