"""Write a small synthetic recorded run in the format of docs/run-format.md, Section 2.

The run is a toy evolution of a [2, 16, 1] tanh network without biases on a two-moons
dataset generated here, so that the field, the network diagram and the decision map of the
viewer can be tried end to end without the dissertation bundle. It is not one of the
recorded runs of the dissertation and has no scientific standing.

    python examples/make_example_run.py [--out examples/toy-run]

writes run.json, run.npz and data.npz into the output folder in a few seconds. The
evolution uses numpy only and a fixed seed, so every call with the same seed and the same
numpy version writes the same manifest and the same arrays.
"""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

from neuroevo_vis.record import RunRecorder

LAYERS = (2, 16, 1)
DIM = LAYERS[0] * LAYERS[1] + LAYERS[1] * LAYERS[2]  # 48 weights, no biases


def two_moons(m: int, noise: float, rng: np.random.Generator):
    """m points of two interleaving half circles with Gaussian noise; labels 0 and 1."""
    a = m // 2
    t0, t1 = np.linspace(0, np.pi, a), np.linspace(0, np.pi, m - a)
    x = np.vstack([np.column_stack([np.cos(t0), np.sin(t0)]),
                   np.column_stack([1 - np.cos(t1), 0.5 - np.sin(t1)])])
    x += rng.normal(0.0, noise, size=x.shape)
    y = np.concatenate([np.zeros(a), np.ones(m - a)])
    return x.astype(np.float32), y.astype(np.float32)


def logits(w: np.ndarray, x: np.ndarray) -> np.ndarray:
    """Output logits of the networks w (P x 48) on the points x (M x 2), with the layout of
    docs/run-format.md: entry k * 16 + h from input k to hidden unit h, then 32 + h to the output."""
    w1 = w[:, :32].reshape(-1, 2, 16)
    w2 = w[:, 32:]
    return np.einsum("pmh,ph->pm", np.tanh(np.einsum("mk,pkh->pmh", x, w1)), w2)


def fitness(w: np.ndarray, x: np.ndarray, y: np.ndarray) -> np.ndarray:
    """Negative mean binary cross-entropy, with 1e-7 inside each logarithm."""
    p = 1.0 / (1.0 + np.exp(-logits(w, x)))
    return np.mean(y * np.log(p + 1e-7) + (1 - y) * np.log(1 - p + 1e-7), axis=1)


def evolve(x, y, generations: int, size: int, rng: np.random.Generator, init_std=0.5, mutation_std=0.1,
           elite_ratio=0.5):
    """Truncation selection with Gaussian mutation: each individual of generation g + 1 is a
    mutated copy of one parent drawn uniformly from the best elite_ratio of generation g."""
    population = rng.normal(0.0, init_std, size=(size, DIM)).astype(np.float32)
    scores = fitness(population, x, y)
    parents = np.full(size, -1, dtype=np.int64)
    n_elite = max(1, int(round(elite_ratio * size)))
    for g in range(generations):
        if g:
            elite = np.argsort(-scores, kind="stable")[:n_elite]
            parents = elite[rng.integers(0, n_elite, size=size)]
            mutation = rng.normal(0.0, mutation_std, size=(size, DIM))
            population = (population[parents] + mutation).astype(np.float32)
            scores = fitness(population, x, y)
        yield population, scores, parents


def write_run(out: Path, generations: int = 20, size: int = 30, seed: int = 0, points: int = 200) -> Path:
    """Write run.json, run.npz and data.npz into out and return the manifest path."""
    rng = np.random.default_rng(seed)
    x, y = two_moons(points, 0.1, rng)
    recorder = RunRecorder(
        id=f"toy_moons_ga_{seed}",
        title="Toy two moons, truncation GA (synthetic example)",
        description="Synthetic example written by examples/make_example_run.py; not a run of the dissertation.",
        task="toy-moons",
        algorithm={"name": "toy_truncation_ga",
                   "config": {"init_std": 0.5, "mutation_std": 0.1, "elite_ratio": 0.5, "crossover_rate": 0.0}},
        seed=seed,
        fitness_name="negative mean binary cross-entropy",
        direction="maximize",
        network={"layers": list(LAYERS), "activation": "tanh", "output": "logit", "bias": False,
                 "input_scaling": "none"},
        dataset={"kind": "points2d", "file": "data.npz"},
    )
    for population, scores, parents in evolve(x, y, generations, size, rng):
        recorder.log(population, scores, parents)
    out.mkdir(parents=True, exist_ok=True)
    np.savez(out / "data.npz", X=x, y=y)
    return recorder.save(out)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=Path(__file__).resolve().parent / "toy-run",
                    help="output folder (default: examples/toy-run)")
    ap.add_argument("--generations", type=int, default=20, help="generations T (default 20)")
    ap.add_argument("--size", type=int, default=30, help="individuals per generation N (default 30)")
    ap.add_argument("--seed", type=int, default=0, help="seed of the data and the evolution (default 0)")
    args = ap.parse_args(argv)
    print(write_run(args.out, args.generations, args.size, args.seed))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
