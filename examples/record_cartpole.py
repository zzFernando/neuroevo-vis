"""Evolve a CartPole policy with a genetic algorithm and record the run.

Requires Gymnasium: python -m pip install neuroevo-vis "gymnasium>=1.0,<2"
"""

import argparse

import gymnasium as gym
import numpy as np

from neuroevo_vis.record import RunRecorder

SEED = 42
GENERATIONS = 30
POPULATION_SIZE = 50
PARENTS = 10  # the best individuals of a generation, from which the next one is sampled
SIGMA = 0.1  # standard deviation of the mutation
EPISODES = 3  # episodes per individual; the fitness is their mean return
INPUTS, HIDDEN, ACTIONS = 4, 8, 2


def policy(weights, observation):
    """Return the action of a 4 -> 8 -> 2 tanh network without biases."""
    split = INPUTS * HIDDEN
    hidden = np.tanh(observation @ weights[:split].reshape(INPUTS, HIDDEN))
    return int(np.argmax(hidden @ weights[split:].reshape(HIDDEN, ACTIONS)))


def mean_return(env, weights, episode_seeds):
    """Return the mean number of steps for which the policy keeps the pole up."""
    total = 0.0
    for seed in episode_seeds:
        observation, _ = env.reset(seed=int(seed))
        done = False
        while not done:
            observation, reward, terminated, truncated, _ = env.step(policy(weights, observation))
            total += float(reward)
            done = terminated or truncated
    return total / len(episode_seeds)


def record(folder, *, generations=GENERATIONS, population_size=POPULATION_SIZE):
    """Run the genetic algorithm and save every evaluated generation."""
    rng = np.random.default_rng(SEED)
    recorder = RunRecorder(
        id="cartpole_ga_42",
        title="CartPole, genetic algorithm",
        algorithm={
            "name": "simple_ga",
            "config": {"population_size": population_size, "parents": PARENTS,
                       "sigma": SIGMA, "episodes": EPISODES},
        },
        seed=SEED,
        fitness_name="mean episode return",
        direction="maximize",
        task="CartPole-v1",
    )
    env = gym.make("CartPole-v1")
    dimension = INPUTS * HIDDEN + HIDDEN * ACTIONS
    population = rng.normal(scale=SIGMA, size=(population_size, dimension))
    parents = None
    for generation in range(generations):
        # The same episodes for every individual of a generation, new ones in each generation.
        episode_seeds = rng.integers(2**31, size=EPISODES)
        fitness = np.array([mean_return(env, weights, episode_seeds) for weights in population])
        recorder.log(population, fitness, parents)
        print(f"generation {generation:2d}: best {fitness.max():5.1f}, mean {fitness.mean():5.1f}")

        best = np.argsort(-fitness, kind="stable")[:PARENTS]
        parents = rng.choice(best, size=population_size)
        population = population[parents] + rng.normal(scale=SIGMA, size=population.shape)
    env.close()
    return recorder.save(folder)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", default="cartpole-run")
    print(record(parser.parse_args().out))
