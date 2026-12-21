"""Record an EvoTorch CMA-ES run on a six-dimensional sphere objective."""

import argparse

from evotorch import Problem
from evotorch.algorithms import CMAES
from evotorch.decorators import vectorized

from neuroevo_vis.adapters.evotorch import record_evotorch

SEED = 42
POPULATION_SIZE = 16
SIGMA = 0.25


@vectorized
def sphere(population):
    """Return the sum of squared coordinates for each row."""
    return population.square().sum(dim=1)


def record(folder, *, generations=16):
    """Run CMA-ES on the CPU and save the evaluated generations."""
    problem = Problem(
        "min", sphere, solution_length=6, initial_bounds=(0.5, 1.5), seed=SEED, device="cpu"
    )
    searcher = CMAES(problem, popsize=POPULATION_SIZE, stdev_init=SIGMA)
    return record_evotorch(
        searcher,
        folder,
        generations=generations,
        config={"popsize": POPULATION_SIZE, "stdev_init": SIGMA},
        id="evotorch_cmaes_sphere",
        title="Sphere objective, EvoTorch CMA-ES",
        seed=SEED,
        fitness_name="sum of squared coordinates",
        task="sphere",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default="evotorch-run")
    print(record(parser.parse_args().out))
