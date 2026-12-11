# Population Redistribution Fields: interactive viewer

Static web viewer of the recorded runs of the dissertation *Beyond Fitness Curves:
Visualizing Neuroevolutionary Search through Projected Population Redistribution
Fields* (UFRGS/PPGC, 2026). The full reproduction package is
[beyond-fitness-curves](https://github.com/zzFernando/beyond-fitness-curves); this
repository is a small explorable companion and is not part of the evaluated results.

Live: <https://kavinsky.net/population-field>

It replaces an earlier Streamlit prototype that used a per-generation aligned UMAP with
a temporal-alignment parameter (lambda). That method was removed from the dissertation,
and so was the app that implemented it.

## What it shows

Each page view is one recorded run (task, algorithm, seed):

- **Joint map:** one UMAP fitted to every individual of every generation, so all
  generations share one frame. Hexagonal decluttering gives every individual its own
  marker; support-weighted Gaussian-kernel streamlines (bandwidth 1.35 cells of a 22 x 22
  grid) are drawn over it for presentation only.
- **Displacement field:** consecutive generations are paired by uniform optimal transport
  in the 2D map; each displacement is anchored at its midpoint and averaged per cell of a
  22 x 22 grid. Evidence tiers: cells with any data; eligible cells (at least 10
  displacements from at least 5 transitions); stable cells (circular block bootstrap of
  5-transition blocks, 500 resamples; lower 2.5th percentile of the projection on the
  observed direction positive, 95% of resamples in the same half-plane, 95th percentile
  of the angular deviation at most 45 degrees). Hovering a cell shows its counts,
  disagreement of the arrows (1 minus the mean resultant length of the unit directions)
  and tier.
- **Periods:** the whole run, or the early, middle and late transitions (27, 26, 26).
- **Colour:** generation (viridis) or fitness rank over the whole run (top 30% in greens,
  the rest in reds).
- Fitness curve with a draggable cursor, playback (space bar, arrow keys), light and dark
  themes, Portuguese and English.

Reading limits: the field is a regional, retrospective summary under the chosen
projection and cost. It does not say who descends from whom, and arrows are not
individual trajectories.

## Data

The runs are the recorded populations of the dissertation (Make Moons, Blobs and Circles;
SimpleGA, OpenES, CMA-ES and sep-CMA-ES; seeds 42, 7 and 123; 50 individuals, 80
generations, 2 -> 16 -> 1 network without biases, 48 weights), plus the low (sigma 0.003)
and high (sigma 1.0) mutation runs of the discovery blocks of the mutation diagnostic
(Make Moons, SimpleGA). They come from the run bundle on Zenodo
([10.5281/zenodo.24443810](https://doi.org/10.5281/zenodo.24443810)). The pipeline
reproduces the dissertation: the Make Moons SimpleGA runs give 208, 196 and 198 cells with
support for seeds 42, 7 and 123 (196 to 208 in the text).

Differences from the dissertation:

- Hexagonal decluttering omits the flood-fill of internal cavities and the component-wise
  minimum-cost reassignment: individuals take the nearest free lattice site, densest
  neighbourhoods first.
- MNIST, the mutation-diagnostic rule, the controls and the lineage comparison are not
  included.

## Build

```bash
pixi install
python fetch_artifacts.py            # in beyond-fitness-curves: downloads the run bundle
RUNS=/path/to/beyond-fitness-curves/runs pixi run build-data   # writes site/data/*.json
pixi run web-install && pixi run web-build                      # writes web/dist
```

`core.py` holds the pipeline and `build_data.py` the list of runs. The browser only draws
precomputed data; nothing is computed live. The front end is Svelte 5 with Vite and
Tailwind CSS, rendering to canvas. `web/dist` is served as static files; on
kavinsky.net it lives in the folder `population-field/`.
