# Population Redistribution Fields: interactive viewer

Static web viewer for the method of the dissertation *Beyond Fitness Curves:
Visualizing Neuroevolutionary Search through Projected Population Redistribution
Fields* (UFRGS/PPGC, 2026). The full reproduction package is in
[beyond-fitness-curves](https://github.com/zzFernando/beyond-fitness-curves); this
repository is a small, explorable companion and is not part of the evaluated results.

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
- **Fitness curve** and three scalar summaries.

Reading limits: the field is a regional, retrospective summary under the chosen
projection and cost. It does not say who descends from whom, and arrows are not
individual trajectories.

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
pixi run deploy         # Firebase Hosting (needs `firebase login` and a project)
```

The browser only draws precomputed data; nothing is computed live. `core.py` holds the
pipeline and `build_data.py` the list of runs.
