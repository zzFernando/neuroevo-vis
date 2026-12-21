"""Record an evosax OpenES run on a six-dimensional sphere objective."""

import argparse

import jax
import jax.numpy as jnp
import optax
from evosax.algorithms import Open_ES

from neuroevo_vis.adapters.evosax import EvosaxRecorder

SEED = 42
POPULATION_SIZE = 16
SIGMA = 0.25


def record(folder, *, generations=16):
    """Run OpenES on the CPU and save the evaluated generations."""
    with jax.default_device(jax.devices("cpu")[0]):
        initial_mean = jnp.ones(6)
        strategy = Open_ES(
            population_size=POPULATION_SIZE,
            solution=initial_mean,
            std_schedule=optax.constant_schedule(SIGMA),
        )
        recorder = EvosaxRecorder(
            strategy,
            config={"population_size": POPULATION_SIZE, "sigma": SIGMA},
            id="evosax_open_es_sphere",
            title="Sphere objective, evosax OpenES",
            seed=SEED,
            fitness_name="sum of squared coordinates",
            direction="minimize",
            task="sphere",
        )
        key, init_key = jax.random.split(jax.random.key(SEED))
        params = strategy.default_params
        state = strategy.init(init_key, initial_mean, params)
        for _ in range(generations):
            key, ask_key, tell_key = jax.random.split(key, 3)
            population, state = strategy.ask(ask_key, state, params)
            fitness = jnp.sum(population**2, axis=1)
            state, _ = recorder.tell(tell_key, population, fitness, state, params)
    return recorder.save(folder)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default="evosax-run")
    print(record(parser.parse_args().out))
