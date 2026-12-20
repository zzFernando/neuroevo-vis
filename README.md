# neuroevo-vis: population redistribution fields viewer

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
  generations share one frame (`n_neighbors=15`, `min_dist=0.1`, Euclidean metric on the
  raw weights, `random_state=42` for every run). Hexagonal decluttering gives every
  individual its own marker. Support-weighted Gaussian-kernel streamlines are drawn over
  it for presentation only. As in `display_anchored_transport_field` of the dissertation
  pipeline, the individuals are paired and their displacements measured in the UMAP
  coordinates, but the Gaussian kernel is anchored at the midpoints of the matched hexagon
  positions, which can lie away from the midpoints in the UMAP coordinates. The kernel is
  isotropic, with a bandwidth of 1.35 times the mean of the two cell sides of a 22 x 22
  grid over the decluttered display coordinates; in an elongated map it therefore covers
  more of these cells along the shorter axis than along the longer one. This
  display-coordinate grid is not the field grid below, which is laid over the UMAP
  coordinates.
- **Displacement field:** consecutive generations are paired by uniform optimal transport
  in the 2D map; each displacement is anchored at its midpoint and averaged per cell of a
  22 x 22 grid over the extent of the UMAP coordinates. Evidence tiers, each contained in
  the previous one: supported cells (at least one displacement; `supported_cells` in the
  run JSON, "supported, not eligible" in the viewer when a cell reaches no higher tier);
  eligible cells (at least 10 displacements from at least 5 transitions); stable cells
  (circular block bootstrap of 5-transition blocks, 500 resamples drawn with
  `numpy.random.default_rng(20260714 + seed)`, where `seed` is the seed of the run, as in
  the dissertation pipeline; the lower 2.5th percentile of the projections on the
  observed direction is positive, at least 95% of the projections are positive, and the
  95th percentile of the angular deviation is at most 45 degrees). A resample in which the
  cell receives no displacement has no mean vector and is left out of all three
  statistics, so the 95% fraction is taken over the non-empty resamples. A non-empty
  resample whose mean vector is exactly zero has a projection of zero, which counts as a
  failure in the 95% fraction and enters the 2.5th percentile, but has no angle and is left
  out of the angular percentile. Both rules are those of `bootstrap_cell_uncertainty` in
  `src/visualizations/field_postmatching_audit.py` of beyond-fitness-curves, which treats
  a mean vector shorter than 1e-15 as zero; no non-empty resample of the 63 runs, in any
  period, has a mean vector shorter than 1e-15. The dissertation applies the bootstrap to
  the whole run only; the viewer applies the same test, with the same seed, to the early,
  middle and late periods. Hovering a cell shows its counts, disagreement of the arrows
  and tier. The displacement count, the number of transitions and the mean
  vector of a cell use all its displacements; the disagreement, 1 minus the mean resultant
  length of the unit directions, uses only the displacements of non-zero length, since a
  zero displacement has no direction.
- **Periods:** the whole run, or the early, middle and late transitions (27, 26, 26).
  The arrows of each period are scaled to the longest eligible arrow of that period, so
  arrow lengths are comparable within a period but not across periods. The summary above
  the maps describes the whole run, whichever period is shown; the supported, eligible
  and stable cells of the selected period are shown below the period selector.
- **Summary:** mean displacement, spread, map occupied and stable cells. Map occupied is
  the fraction of the 484 field cells that contain at least one projected individual, so
  it counts positions, whereas supported cells count displacement midpoints. For Make
  Moons SimpleGA seed 42, 107 of 484 cells are occupied (0.221) and 208 are supported.
- **Colour:** generation (viridis) or fitness rank over the whole run (top 30% in greens,
  the rest in reds). Equal fitness values share the mean of the ranks they occupy.
- **Selected individual:** clicking a marker shows its fitness, its rank in the generation
  and in the run, and the recorded parent (SimpleGA only). For the 2D tasks it also draws
  the network and its decision map; for MNIST, the hidden-layer filters, the output
  weights, the confusion matrix and example digits, computed in the browser from 8-bit
  weights.
- Fitness curve with a draggable cursor, playback (space bar, arrow keys), light and dark
  themes, Portuguese and English.
- **A run from disk:** the Open run control, or a drop onto the page, reads a run JSON in
  the format of [docs/run-format.md](docs/run-format.md) (version 1.0.0 or 1.1.0) together
  with its side files or a folder that holds them. The files are read in the browser with
  the File API and are not uploaded. The file is checked against
  [src/neuroevo_vis/run.schema.json](src/neuroevo_vis/run.schema.json) and the array lengths of Section 4.6 of
  the specification; a file of another major version is refused. Features whose block or
  side file is missing are hidden with a message naming the cause, and the best and worst
  individuals follow `run.fitness.direction`. Closing the local run returns to the
  published runs.
- **Link to a view:** the fragment of the URL records the run, the generation, the period,
  the colour, the markers, the field background, the streamlines, the arrow scale, the
  panel shown below lg, the selected individual and the pinned cell, for example
  `#run=moons_ga_7&gen=12&period=early&ind=10.4&cell=5.9` (individuals, columns and rows
  numbered from 1, generations from 0). Opening the link restores that view; a value that
  is invalid or outside the run is ignored and its default is used. The URL is replaced
  as the view changes, without new history entries, and the Copy link control copies it.
  The language and the theme are not part of the link. A run opened from disk cannot be
  linked: its link carries `run=local` and the rest of the view, which is applied when a
  run is next opened from disk.
- **Export:** the Export controls, in the sidebar from lg up and in the controls sheet
  below it, download the joint map or the displacement field as SVG or as PNG at 3 times
  the resolution, and the numbers as CSV. A figure is drawn by the same paint functions as
  the canvas (`web/src/lib/svgctx.js` records them as SVG elements), in the current theme,
  with a header naming the run, the period and the generation, the legend of the panel and
  a note on the reading limits; the selected individual and the pinned cell are drawn, the
  pointer is not. The cell table has one row per cell with data in the current period:
  column and row (from 1, row 1 at the lowest y), cell centre, displacements, transitions,
  mean displacement vector and its length (map units), disagreement and evidence tier. The
  period table gives, for each period, its transitions and generations and its supported,
  eligible and stable cells. File names start with the run id (`<task>_<algo>_<seed>`, or
  for a run opened from disk `run.id`, else the file name), followed by the period and, for
  figures, the generation: `moons_ga_42_late_g79_field.svg`, `moons_ga_42_late_cells.csv`,
  `moons_ga_42_periods.csv`.

Reading limits: the field is a regional, retrospective summary under the chosen
projection and cost. It does not say who descends from whom, and arrows are not
individual trajectories. Each run has its own joint UMAP, so positions, distances and
directions in the maps of different runs are not comparable.

## Data

The runs are the recorded populations of the dissertation, all with 50 individuals and
80 generations, seeds 42, 7 and 123:

- Make Moons, Blobs and Circles with SimpleGA, OpenES, CMA-ES and sep-CMA-ES; 2 -> 16 -> 1
  network without biases (48 weights).
- The low (sigma 0.003) and high (sigma 1.0) mutation runs of the discovery blocks of the
  mutation diagnostic (Make Moons, SimpleGA).
- MNIST with a 784 -> 16 -> 10 network (12,704 weights; SimpleGA, OpenES and sep-CMA-ES,
  since full CMA-ES does not fit this size) and a 784 -> 4 -> 10 network (3,176 weights;
  all four algorithms), without biases, on a 3,000-example training subset.

They come from the run bundle on Zenodo
([10.5281/zenodo.24443810](https://doi.org/10.5281/zenodo.24443810)). The pipeline matches
the dissertation's supported-cell counts: the Make Moons SimpleGA runs give 208, 196 and
198 cells with support for seeds 42, 7 and 123 (196 to 208 in the text).

The fitness shown is the recorded one. For the 2D tasks it is the negative mean binary
cross-entropy of the upstream fitness function (`src/mlp_fitness.py` in
beyond-fitness-curves), which adds 1e-7 inside each logarithm. The two forms differ
only for saturated networks. Recomputed from the exported int16 weights of the three
high-mutation runs, the recorded fitness differs from the 1e-7 form by at most 0.031 and
from the exact negative cross-entropy by at most 3.261 (seed 123, record 2388: recorded
-7.422, exact -10.683). For seed 42, record 2326, the recorded value differs from the
exact one by 2.885, and the two recomputed forms differ from each other by 2.855.

The exported weights are quantized. The 2D tasks use one scale per run, the largest
absolute weight divided by 32767, and store rounded int16 values (`<id>.w.bin`, little
endian). MNIST uses int8 values with one scale per layer of each individual, the largest
absolute weight of that layer divided by 127 (1 when the layer is zero); the scales are
stored in the run JSON (`wq`), rounded to 7 decimals when at least 1e-3 and to 7
significant digits otherwise. The decision maps, the MNIST accuracy and the confusion
matrix are computed from these quantized weights.

Differences from the dissertation: hexagonal decluttering omits the flood-fill of internal
cavities and the component-wise minimum-cost reassignment (individuals are placed one at a
time, densest neighbourhoods first, each on the nearest lattice site not yet taken); the
streamline kernel is evaluated on a 32 x 32 grid spanning the display extent rather than at
the centres of the 22 x 22 cells, and its support is divided by its maximum rather than by
its 75th percentile clipped to 1; the mutation-diagnostic rule, the controls and the
lineage comparison are not included.

## Build

```bash
pixi install
python fetch_artifacts.py            # in beyond-fitness-curves: downloads the run bundle
RUNS=/path/to/beyond-fitness-curves/runs pixi run build-data   # writes site/data and weights/
pixi run web-install && pixi run web-build                      # writes web/dist
pixi run lint && pixi run test                                  # what CI runs for Python
```

The package `neuroevo_vis` in `src/` holds the pipeline (`core.py`), the export of the run
JSON (`export.py`) and the command `neuroevo-vis` (`cli.py`); `build_data.py` holds the list
of runs and imports the package. Each run is described by its manifest in
`manifests/<id>.json`, and `build-data` builds it through the code of `neuroevo-vis`
(below). `pixi run build-data --write-manifests` regenerates the manifests
from the tables of `build_data.py` and the metadata of the archives. The format of the run JSON that the
viewer reads, and of the recorded run from which it is computed, is specified in
[docs/run-format.md](docs/run-format.md), with the JSON Schema
[src/neuroevo_vis/run.schema.json](src/neuroevo_vis/run.schema.json), which the package ships
and the viewer imports. The MNIST runs also
need `beyond-fitness-curves/src/mnist_raw.py`, found next to the `runs/` directory, to
export the training subset. The browser only draws precomputed data; nothing is computed
live except the MNIST evaluation of one selected individual. The front end is Svelte 5
with Vite and Tailwind CSS, rendering to canvas.

By default, `build-data` skips runs whose JSON already exists. Use
`pixi run build-data --force` to rebuild them. Use `--tasks moons` to select a task
or `--only moons_ga_42` to select one run. The index lists all configured runs,
including runs outside the selection. Verifying or packing a release requires all run
exports to be present.

`build-data` writes two outputs, neither of which is committed:

- `site/data/`: the runs, the 2D datasets, the int16 weights of the 2D tasks and the MNIST
  subsets (about 43 MB). Vite copies it into `web/dist/data`.
- `weights/`: the int8 weights of every MNIST individual (about 600 MB). The viewer reads
  one individual with an HTTP range request to `VITE_WEIGHTS_BASE` (default `weights/`),
  so these files must be served by a host that honours `Range` and sends CORS headers.
  For the live site they are the Hugging Face dataset
  [zzfernando/neuroevo-vis-weights](https://huggingface.co/datasets/zzfernando/neuroevo-vis-weights),
  read at a fixed commit (docs/deploy.md).

### Your own run

`neuroevo-vis` computes the field of a run recorded outside the dissertation with the same
pipeline and the same output code as `build_data.py`. It installs without a clone of this
repository (Python 3.11 or 3.12; the package is not published on PyPI):

```bash
pip install git+https://github.com/zzFernando/neuroevo-vis
neuroevo-vis validate path/to/run            # rules V1 to V23 and W1 to W5
neuroevo-vis build path/to/run --out out/    # writes out/<id>.json and its side files
```

or runs without an installation with
`uvx --from git+https://github.com/zzFernando/neuroevo-vis neuroevo-vis validate path/to/run`.
The run is a folder with a `run.json` manifest and an NPZ archive of the populations and
fitnesses (docs/run-format.md, Section 2). In a checkout, `pixi run neuroevo-vis` runs the
same command in the environment of `pixi.toml`; pixi runs tasks from the repository root, so
give paths relative to it, or absolute paths.

`--data-dir DIR` reads the files that the manifest names from `DIR` instead of the manifest's
folder. With the manifests of this repository and the bundle's `runs/`, it builds a published
2D run; an MNIST run also needs its subset archive, which `build_data.write_mnist_subset`
writes (docs/run-format.md, Section 2.2).

The version of the package derives from the `v*` tags of this repository. The provenance
block of the output names the generator `neuroevo-vis` with the `git describe` version and
the commit when the tool runs from a checkout, and with the version of the installed package,
without a commit, otherwise. A checkout in which no `v*` tag is reachable records the version
`unknown` with the commit; a source tree without git metadata, such as a GitHub zip download,
installs as version `0.0.0+unknown`. The dependencies of `pyproject.toml` pin numpy, scikit-learn
and umap-learn to the exact versions under which the published data were computed, and give
ranges for scipy (`>=1.17,<1.18`), numba (`>=0.60,<1`) and jsonschema. The published data are
reproduced with the pixi environment (`pixi run build-data`), not with an installation of the
package. The joint UMAP differs between the pixi environment and an installation from PyPI
wheels (issue #136). On macOS arm64 the difference was measured as follows. It does not depend
on the numba threading layer or on the thread counts, and pynndescent is not involved for runs
of fewer than 4096 points, where umap-learn computes exact neighbours. It already appears in the
float32 neighbour distances, which differ by about one unit in the last place between the
OpenBLAS builds bundled in the wheels and the one of the pixi environment, and it appears again
in the graph and the layout computed by numba and llvmlite, whose versions available as wheels
differed from those of the pixi environment (numba 0.62.1 and llvmlite 0.45.1 against 0.64.0 and
0.46.0). For the run moons_ga_42, the pixi environment reproduces the published data, with 208
supported, 107 eligible and 42 stable cells, and the wheels gave 197, 115 and 37. Pinning the
Python packages alone therefore does not remove the difference, because the numerical libraries
are not Python packages of the lock; the published data are reproduced only with the pixi
environment. The attribution to the BLAS build and to the numba and llvmlite versions was not
isolated, since numba 0.64.0 could not be installed from wheels on the machine used, and Linux
was not tested. The variability of the field under the UMAP random state is measured in #137.
`validate` prints every error and warning and exits with
status 1 when there is an error. `build` validates the run first, computes the field with the
dissertation defaults unless the manifest overrides a parameter, checks its output against the
schema and the invariants of the specification, and writes nothing if either check fails. The
output records every parameter used. Each run has its own joint UMAP, so the maps of two runs
are not comparable.

[docs/method.md](docs/method.md) describes, for users of their own runs, what the pipeline
computes, its parameters and defaults, the meaning of the outputs and the reading limits.
`examples/make_example_run.py` writes a small synthetic run (a toy evolution of a 2 -> 16 -> 1
network on a generated two-moons dataset, not a run of the dissertation) on which these
commands and the viewer can be tried:

```bash
pixi run python examples/make_example_run.py               # writes examples/toy-run/
pixi run neuroevo-vis validate examples/toy-run
pixi run neuroevo-vis build examples/toy-run --out examples/toy-run/out
```

The three files written to `examples/toy-run/out` open in the viewer with the Open run control.

## Release and deploy

Each pull request that touches the viewer gets a preview URL. A merge into `main` that
touches `web/` or `data.lock` releases the next patch version as a pre-release and deploys
it to the staging site <https://kavinsky-net-staging.web.app/population-field>. Production
receives a version only when it is promoted with the Promote workflow, which commits the
release to [kavinsky.net](https://github.com/zzFernando/kavinsky.net). The steps, the role
of `data.lock`, rollback and how to publish new data are
described in [docs/deploy.md](docs/deploy.md).
