"""Verify a complete local data release against its recorded populations."""

import argparse
import json
import sys
from pathlib import Path
from zipfile import BadZipFile

import numpy as np

from build_data import GRID, OUT, RUNS, SEEDS, TASKS, WEIGHTS, run_file, task_algos, windows_for

T, N = 80, 50
MOONS_GA_SUPPORT = {42: 208, 7: 196, 123: 198}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify_index(data_dir):
    entries = [
        {"id": f"{task}_{algo}_{seed}", "task": task, "algo": algo, "seed": seed}
        for task in TASKS for algo in task_algos(task) for seed in SEEDS
    ]
    expected = {entry["id"]: entry for entry in entries}
    index = json.loads((data_dir / "index.json").read_text())
    require(isinstance(index, list) and all(isinstance(entry, dict) for entry in index),
            "index.json must contain a list of run records")
    require(len(index) == len(expected) and {entry.get("id"): entry for entry in index} == expected,
            "index.json must list each documented run exactly once with matching metadata")
    files = {path.stem for path in data_dir.glob("*.json")
             if path.name != "index.json" and not path.name.startswith("data_")}
    require(files == expected.keys(),
            f"run files differ from index.json (missing {sorted(expected.keys() - files)}, "
            f"unexpected {sorted(files - expected.keys())})")
    return entries


def verify_fields(run):
    windows = windows_for(T - 1)
    require(run["windows"].keys() == windows.keys(), "incorrect field windows")
    for name, span in windows.items():
        transitions = T - 1 if span is None else span[1] - span[0]
        field = run["windows"][name]
        count, n_trans, tier = (np.asarray(field[key]) for key in ("count", "n_trans", "tier"))
        require(all(a.shape == (GRID * GRID,) and a.dtype.kind in "iu" for a in (count, n_trans, tier)),
                f"{name}: count, n_trans and tier must contain one integer per grid cell")
        require(np.all((count >= 0) & (count <= N * transitions)) and count.sum() == N * transitions,
                f"{name}: expected {N * transitions} displacements, found {count.sum()}")
        require(np.all((n_trans >= 0) & (n_trans <= transitions) & (n_trans <= count))
                and np.array_equal(count > 0, n_trans > 0),
                f"{name}: invalid transition counts")
        require(np.all((tier >= 0) & (tier <= 3))
                and np.array_equal(tier >= 1, count > 0)
                and np.array_equal(tier >= 2, (count >= 10) & (n_trans >= 5)),
                f"{name}: tiers do not match support and eligibility")
        if name == "all":
            for level, key in enumerate(("supported_cells", "eligible_cells", "stable_cells"), start=1):
                require(run["summary"][key] == np.count_nonzero(tier >= level),
                        f"summary.{key} disagrees with the all-window tiers")

    if run["task"] == "moons" and run["algo"] == "ga":
        expected = MOONS_GA_SUPPORT[run["seed"]]
        require(run["summary"]["supported_cells"] == expected,
                f"expected {expected} supported cells as documented in the README")


def verify_weights(run, source_path, data_dir, weights_dir):
    run_id = f'{run["task"]}_{run["algo"]}_{run["seed"]}'
    hid = {"mnist": 16, "mnist-h4": 4}.get(run["task"])
    dim = 48 if hid is None else (784 + 10) * hid
    with np.load(source_path) as source:
        population = source["populations"].astype(np.float32, copy=False)
    require(population.shape == (T, N, dim), f"unexpected source population shape {population.shape}")
    require(np.isfinite(population).all(), "source population contains non-finite weights")

    if hid is None:
        path, dtype, limit = data_dir / f"{run_id}.w.bin", np.dtype("<i2"), 32767
        scales = np.full((T, N, 1), float(run["wscale"]))
        layers = (slice(None),)
        reference = np.abs(population).max() / limit
    else:
        path, dtype, limit = weights_dir / f"{run_id}.w8.bin", np.dtype("i1"), 127
        require(run["hid"] == hid, f"expected {hid} hidden units")
        scales = np.asarray(run["wq"], dtype=float)
        require(scales.shape == (T * N * 2,), "expected two scales per individual")
        scales = scales.reshape(T, N, 2)
        layers = (slice(0, 784 * hid), slice(784 * hid, None))

    require(np.all(np.isfinite(scales) & (scales > 0)), "weight scales must be finite and positive")
    size = T * N * dim * dtype.itemsize
    require(path.stat().st_size == size, f"{path.name}: expected {size} bytes")
    quantized = np.memmap(path, dtype=dtype, mode="r", shape=population.shape)
    peak_error = 0.0
    for generation in range(T):
        for layer, columns in enumerate(layers):
            original = population[generation, :, columns]
            codes = quantized[generation, :, columns]
            require(np.all(codes >= -limit), f"{path.name}: out-of-range weight code")
            scale = scales[generation, :, layer]
            ideal = reference if hid is None else np.abs(original).max(axis=1) / limit
            # Allow the half-step rounding error, plus float32 arithmetic and scale serialization.
            exported = np.where(ideal == 0, 1.0, ideal)
            scale_tolerance = (0 if hid is None else np.where(
                exported >= 1e-3, 5e-8, 5 * 10.0 ** (np.floor(np.log10(exported)) - 7),
            ))
            require(np.all(np.abs(scale - exported) <= scale_tolerance + np.finfo(float).eps * exported),
                    f"{path.name}: incorrect scale at generation {generation}, layer {layer + 1}")
            bound = ideal / 2 + limit * np.abs(scale - exported) + 2 * np.finfo(np.float32).eps * limit * ideal
            errors = np.max(np.abs(codes * scale[:, None] - original), axis=1)
            require(np.all(errors <= bound),
                    f"{path.name}: quantization error exceeds the rounding bound at "
                    f"generation {generation}, layer {layer + 1}")
            peak_error = max(peak_error, float(errors.max()))
    if hid is None and run["algo"] != "ga-high":
        require(peak_error <= 5.03e-4, f"{path.name}: maximum quantization error {peak_error:.8g} exceeds 0.000503")
    return peak_error


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=OUT, help="directory containing index.json and run exports")
    parser.add_argument("--weights", type=Path, default=WEIGHTS, help="directory containing MNIST int8 weights")
    parser.add_argument("--runs", type=Path, default=RUNS, help="directory containing the recorded NPZ runs")
    args = parser.parse_args()
    context = str(args.data)
    try:
        entries = verify_index(args.data)
        for entry in entries:
            context = entry["id"]
            run = json.loads((args.data / f"{context}.json").read_text())
            require(all(run[key] == entry[key] for key in ("task", "algo", "seed")),
                    "run metadata disagrees with index.json")
            require((run["T"], run["N"], run["grid"]) == (T, N, GRID),
                    f"expected T={T}, N={N}, grid={GRID}")
            source = run_file(entry["task"], entry["algo"], entry["seed"]).name
            require(run["source"] == source, f"expected source file {source}")
            verify_fields(run)
            error = verify_weights(run, args.runs / source, args.data, args.weights)
            print(f"{context}: maximum quantization error {error:.8g}", flush=True)
    except (OSError, ValueError, KeyError, TypeError, EOFError, BadZipFile) as exc:
        print(f"Verification failed for {context}: {exc}", file=sys.stderr)
        return 1
    print(f"Verified {len(entries)} runs.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
