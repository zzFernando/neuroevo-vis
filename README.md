# Population Redistribution Fields: interactive viewer

Static web viewer for the method of the dissertation *Beyond Fitness Curves:
Visualizing Neuroevolutionary Search through Projected Population Redistribution
Fields* (UFRGS/PPGC, 2026). The full reproduction package is in
[beyond-fitness-curves](https://github.com/zzFernando/beyond-fitness-curves); this
repository is a small, explorable companion and is not part of the evaluated results.

Live: <https://kavinsky.net/population-field>

It replaces the earlier Streamlit prototype, which used a per-generation aligned UMAP
with a temporal-alignment parameter (lambda). That method was removed from the
dissertation, and so was the app that implemented it.

## What it shows

One SimpleGA run on a 2D task (Make Moons, Blobs or Circles), seen from outside:

- **Joint map:** one UMAP fitted to every individual of every generation, so all
  generations share one frame. The selected generation is highlighted.
- **Field:** consecutive generations are paired by uniform optimal transport in the 2D
  map; each displacement is anchored at its midpoint and averaged per cell of a
  22 x 22 grid. Arrows are drawn only for cells with at least 10 displacements from at
  least 5 transitions. The background shows occupancy or the disagreement of the arrows
  (1 minus the mean resultant length of the unit directions).
- **Evidence tiers:** cells with any data, eligible cells (at least 10 displacements
  from 5 transitions) and stable cells (circular block bootstrap of 5-transition blocks,
  500 resamples; lower 2.5th percentile of the projection on the observed direction
  positive, 95% of resamples in the same half-plane, 95th percentile of the angular
  deviation at most 45 degrees).
- **Presentation layer:** hexagonal decluttering (one hexagon per individual) and
  support-weighted Gaussian-kernel streamlines (bandwidth 1.35 cells of a 22 x 22 grid).
- **Time windows:** whole run, or early, middle and late transitions (27, 26, 26).
- **Colour:** generation (viridis) or fitness rank over the whole run (top 30% in greens,
  the rest in reds).
- **Fitness curve** and scalar summaries.

Reading limits: the field is a regional, retrospective summary under the chosen
projection and cost. It does not say who descends from whom, and arrows are not
individual trajectories.

## Differences from the dissertation

- The runs come from a NumPy reimplementation of the SimpleGA configuration, not from
  the evosax/JAX runs of the dissertation; cell counts and other numbers therefore do
  not match the reported ones. Use the viewer to build intuition, and the
  reproduction package for results.
- Hexagonal decluttering omits the flood-fill of internal cavities and the
  component-wise minimum-cost reassignment: individuals take the nearest free lattice
  site, densest neighbourhoods first.
- Only SimpleGA and the three 2D tasks are included; OpenES, CMA-ES, MNIST, the
  mutation diagnostic and the lineage comparison are not.

## Configuration of the runs

50 individuals, 80 generations, 25 parents, no crossover, no elitism; network
2 -> 16 -> 1 with no biases (48 weights); initial std 0.5; mutation std 0.003 (low),
0.1 (reference) or 1.0 (high); data seed equals search seed; joint UMAP with 15
neighbours, min_dist 0.1, Euclidean, seed 42, on raw weights.

## Run

```bash
pixi install
pixi run build-data     # precompute site/data/*.json (about 30 s per run, 27 runs)
pixi run serve          # http://localhost:8000
```

The browser only draws precomputed data; nothing is computed live. `core.py` holds the
pipeline and `build_data.py` the list of runs.
