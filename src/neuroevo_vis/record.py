"""Record complete generations for neuroevo-vis validate and build."""

import json
from pathlib import Path

import numpy as np

from neuroevo_vis.cli import validate


def _real_array(values):
    array = np.array(values)
    if array.dtype.kind in "iu":
        return array.astype(float)
    return array


def _stack(name, rows):
    try:
        return np.stack(rows)
    except ValueError as exc:
        raise ValueError(f"{name} must have the same shape in every generation") from exc


class RunRecorder:
    """Keep snapshots of evaluated generations and save them as a version 1 recorded run.

    Algorithm, network and dataset are manifest blocks. Supply the dataset archive
    separately in the output folder before saving.
    """

    def __init__(self, *, id, title, algorithm, seed, fitness_name, direction,
                 network=None, dataset=None, task=None, description=None):
        self._metadata = {
            "id": id,
            "title": title,
            "algorithm": algorithm,
            "seed": seed,
            "fitness": {"name": fitness_name, "direction": direction},
        }
        optional = {"network": network, "dataset": dataset, "task": task, "description": description}
        self._metadata.update({key: value for key, value in optional.items() if value is not None})
        self._generations = []

    def log(self, population, fitness, parents=None):
        """Record a population of shape N x d and its N fitnesses in matching row order."""
        indices = None if parents is None else np.array(parents)
        if indices is not None and indices.dtype.kind == "u" and indices.size:
            # Keep unsigned indices compatible with the signed generation-zero sentinel.
            if int(indices.max()) <= np.iinfo(np.int64).max:
                indices = indices.astype(np.int64)
        self._generations.append((_real_array(population), _real_array(fitness), indices))

    def save(self, folder) -> Path:
        """Write run.npz and run.json, then return the validated manifest path.

        Validation errors raise ValueError with all V and W diagnostics. Warnings
        alone permit the save and can be inspected with neuroevo-vis validate.
        """
        if not self._generations:
            raise ValueError("log at least one generation before saving")
        populations, fitnesses, parents = zip(*self._generations, strict=True)
        pops = _stack("population", populations)
        arrays = {"populations": pops, "fitnesses": _stack("fitness", fitnesses)}
        if any(row is not None for row in parents):
            first, *later = parents
            if any(row is None for row in later):
                raise ValueError("supply parents for every generation after generation 0, or omit them throughout")
            if first is None:
                first = np.full(later[0].shape, -1, dtype=int)
            arrays["parent_index"] = _stack("parents", [first, *later])

        manifest = {
            **self._metadata,
            "schema_version": "1.0.0",
            "data": "run.npz",
            "generations": len(populations),
            "genome": {"kind": "real", "dimension": pops.shape[2] if pops.ndim == 3 else 1},
        }
        if pops.ndim == 3:
            manifest["population_size"] = pops.shape[1]
        encoded = json.dumps(manifest, indent=2) + "\n"
        folder = Path(folder)
        folder.mkdir(parents=True, exist_ok=True)
        np.savez(folder / "run.npz", **arrays)
        path = folder / "run.json"
        path.write_text(encoded, encoding="utf-8")
        checked = validate(path)
        if checked.errors:
            raise ValueError("\n".join(map(str, checked.issues)))
        return path
