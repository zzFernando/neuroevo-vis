"""Time and peak memory of `neuroevo-vis build` on synthetic runs.

    PYTHONPATH=src python benchmarks/build_cost.py 100x50x1000 100x50x10000 --csv cost.csv

Each size is T x N x d (generations, individuals per generation, weights). A synthetic run is
written by one process and built by another, so the peak memory is that of the build
alone, including the imports and the compilation of the numba functions. The populations follow
a toy evolution: each child copies a parent among the first fifth of the population and adds
Gaussian noise. The cost of a recorded run of the same size can differ, because the neighbour
search and the assignment depend on the data. A build that exceeds --max-gb is stopped.
"""
from __future__ import annotations

import argparse
import csv
import ctypes
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

STAGES = ("validate", "umap", "declutter", "transport", "field", "preservation", "check_output")
COLUMNS = ("T", "N", "d", "points", "status", "total_s", "peak_gb", "input_gb", "json_mb",
           *(f"{s}_s" for s in STAGES))


def generate(folder, T, N, d):
    import numpy as np

    rng = np.random.default_rng(0)
    pops = np.empty((T, N, d), dtype=np.float32)
    pops[0] = rng.standard_normal((N, d), dtype=np.float32)
    for t in range(1, T):
        pops[t] = rng.standard_normal((N, d), dtype=np.float32)
        pops[t] *= 0.1
        pops[t] += pops[t - 1][rng.integers(0, max(1, N // 5), N)]
    fit = -np.square(pops[:, :, : min(d, 100)]).mean(axis=2)
    np.savez(folder / "run.npz", populations=pops, fitnesses=fit)
    (folder / "run.json").write_text(json.dumps({
        "schema_version": "1.0.0", "id": "bench", "title": "Synthetic run", "data": "run.npz",
        "algorithm": {"name": "toy"}, "seed": 42,
        "fitness": {"name": "toy", "direction": "maximize"}, "genome": {"kind": "real", "dimension": d}}))


def footprint(pid):
    """(current, peak) memory of a process in GB. On macOS it is the physical footprint, which
    also counts compressed and swapped pages; elsewhere it is the resident memory."""
    if sys.platform == "darwin":
        info = (ctypes.c_uint64 * 64)()  # struct rusage_info_v4: a 16-byte uuid, then 64-bit counters
        if ctypes.CDLL(None).proc_pid_rusage(pid, 4, ctypes.byref(info)):
            return 0.0, 0.0
        return info[2 + 7] / 2**30, info[2 + 28] / 2**30
    try:
        status = Path(f"/proc/{pid}/status").read_text()
    except OSError:
        return 0.0, 0.0
    kb = {k: int(v.split()[0]) for k, v in (r.split(":", 1) for r in status.splitlines()) if k in ("VmRSS", "VmHWM")}
    return kb.get("VmRSS", 0) / 2**20, kb.get("VmHWM", 0) / 2**20


def build(folder):
    start = time.perf_counter()
    from neuroevo_vis import cli, core, export

    spent = dict.fromkeys(STAGES, 0.0)

    def timed(module, name, stage):
        inner = getattr(module, name)

        def wrapper(*args, **kwargs):
            t0 = time.perf_counter()
            try:
                return inner(*args, **kwargs)
            finally:
                spent[stage] += time.perf_counter() - t0
        setattr(module, name, wrapper)

    for module, name, stage in ((cli, "validate", "validate"), (core, "joint_umap", "umap"),
                                (core, "hex_declutter", "declutter"), (core, "collect_transitions", "transport"),
                                (core, "window_field", "field"), (core, "smoothed_flow", "field"),
                                (export, "neighbourhood_preservation", "preservation"),
                                (cli, "validate_output", "check_output")):
        timed(module, name, stage)
    checked = cli.validate(folder)
    if checked.errors:
        sys.exit("\n".join(map(str, checked.errors)))
    paths = cli.write_build(checked, folder / "out", sys.stderr)
    print(json.dumps({"total_s": time.perf_counter() - start, "peak_gb": footprint(os.getpid())[1],
                      "json_mb": paths[0].stat().st_size / 1e6, **{f"{k}_s": v for k, v in spent.items()}}))


def measure(size, max_gb, max_seconds, tmp):
    T, N, d = size
    row = {"T": T, "N": N, "d": d, "points": T * N, "input_gb": T * N * d * 4 / 2**30}
    if shutil.disk_usage(tmp or tempfile.gettempdir()).free < 2 * T * N * d * 4 + 2**30:
        return {**row, "status": "no disk space"}
    with tempfile.TemporaryDirectory(prefix="build-cost-", dir=tmp) as folder:
        me = [sys.executable, __file__]
        subprocess.run([*me, "--generate", folder, f"{T}x{N}x{d}"], check=True)
        with open(Path(folder) / "log", "w+") as log:
            child = subprocess.Popen([*me, "--build", folder], stdout=subprocess.PIPE, stderr=log, text=True)
            t0, status = time.monotonic(), "ok"
            while child.poll() is None:
                if footprint(child.pid)[0] > max_gb:
                    status = f"over {max_gb:g} GB"
                elif time.monotonic() - t0 > max_seconds:
                    status = f"over {max_seconds:g} s"
                if status != "ok":
                    child.kill()
                    break
                time.sleep(0.2)
            out = child.communicate()[0]
            if status == "ok" and child.returncode:
                log.seek(0)
                print(log.read(), file=sys.stderr)
                status = f"exit {child.returncode}"
    return {**row, "status": status, **(json.loads(out) if status == "ok" else {})}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("sizes", nargs="*", metavar="TxNxd")
    ap.add_argument("--csv", type=Path, help="append the measurements to this file")
    ap.add_argument("--max-gb", type=float, default=8.0, help="stop a build above this memory (default 8)")
    ap.add_argument("--max-seconds", type=float, default=600.0, help="stop a build after this time (default 600)")
    ap.add_argument("--tmp", help="folder for the synthetic runs (default: the system one)")
    ap.add_argument("--generate", type=Path, help=argparse.SUPPRESS)
    ap.add_argument("--build", type=Path, help=argparse.SUPPRESS)
    args = ap.parse_args()
    sizes = [tuple(int(n) for n in s.split("x")) for s in args.sizes]
    if args.build:
        return build(args.build)
    if args.generate:
        return generate(args.generate, *sizes[0])
    for size in sizes:
        row = measure(size, args.max_gb, args.max_seconds, args.tmp)
        row = {k: round(v, 3) if isinstance(v, float) else v for k, v in row.items()}
        print("  ".join(f"{k}={row[k]}" for k in COLUMNS if k in row), flush=True)
        if args.csv:
            new = not args.csv.exists()
            with args.csv.open("a", newline="") as f:
                writer = csv.DictWriter(f, COLUMNS)
                if new:
                    writer.writeheader()
                writer.writerow(row)


if __name__ == "__main__":
    main()
