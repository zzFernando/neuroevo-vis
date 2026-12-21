<p align="center">
  <img src="https://raw.githubusercontent.com/zzFernando/neuroevo-vis/main/.github/assets/logo.png" width="112" alt="neuroevo-vis logo: a double helix whose nodes go from purple to yellow">
</p>

<h1 align="center">neuroevo-vis</h1>

<p align="center">
  <b>See how a neuroevolution population moves through weight space.</b><br>
  Record a run, compute its population redistribution field, and explore it in the browser.
</p>

<p align="center">
  <a href="https://github.com/zzFernando/neuroevo-vis/actions/workflows/ci.yml"><img src="https://github.com/zzFernando/neuroevo-vis/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <img src="https://img.shields.io/badge/python-3.11%20%7C%203.12-3776ab" alt="Python 3.11 and 3.12">
  <a href="https://github.com/zzFernando/neuroevo-vis/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-21918c" alt="MIT license"></a>
  <a href="https://kavinsky.net/population-field"><img src="https://img.shields.io/badge/viewer-live-5ec962" alt="Live viewer"></a>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/zzFernando/neuroevo-vis/main/.github/assets/hero.gif" width="400" alt="Joint UMAP map of a Make Moons SimpleGA run: markers coloured by generation from purple to yellow, with animated streamlines">
</p>

neuroevo-vis places every individual of every generation of a neuroevolution run in one
shared map (a joint UMAP of the raw weights), pairs consecutive generations by optimal
transport, and draws where the population moved on average in each region of the map. It
consists of a Python package and command, `neuroevo-vis`, which validates a recorded run and
computes its field, and a static web viewer that explores the result: the map, the
streamlines, the fitness curve and any individual network.

It is the companion software of the master's dissertation *Beyond Fitness Curves: Visualizing
Neuroevolutionary Search through Projected Population Redistribution Fields* (UFRGS/PPGC,
2026). The viewer at <https://kavinsky.net/population-field> holds the recorded runs of the
dissertation; the full reproduction package is
[beyond-fitness-curves](https://github.com/zzFernando/beyond-fitness-curves), and this
repository is not part of the evaluated results.

## Install

```bash
pip install neuroevo-vis          # or run it without installing: uvx neuroevo-vis --help
```

Python 3.11 or 3.12. Until the first release reaches PyPI, install from GitHub with
`pip install git+https://github.com/zzFernando/neuroevo-vis`.

## Quickstart

**1. Record** the population and the fitness of every generation from your own loop:

```python
from neuroevo_vis.record import RunRecorder

recorder = RunRecorder(
    id="sphere_es_42",
    title="Sphere objective, evolution strategy",
    algorithm={"name": "example_es"},
    seed=42,
    fitness_name="sum of squared coordinates",
    direction="minimize",
)
for _ in range(20):
    population = optimizer.ask()                       # N x d array of weights
    scores = [sum(w * w for w in ind) for ind in population]
    recorder.log(population, scores)                   # optional: parents=...
    optimizer.tell(population, scores)
recorder.save("recorded-run")                          # writes run.json and run.npz
```

**2. Build** the field (joint UMAP, optimal transport, streamlines) and **3. view** it:

```bash
neuroevo-vis validate recorded-run
neuroevo-vis build recorded-run --out out/
neuroevo-vis view out/            # serves the files on 127.0.0.1 and opens the viewer
```

The files are read by your browser from your machine; nothing is uploaded. A run can also be
dropped onto the viewer page, or opened from an address with `#url=`. The format of a
recorded run is specified in [docs/run-format.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/run-format.md), and
`examples/make_example_run.py` writes a small synthetic run to try the commands on.

## Features

<table>
  <tr>
    <td width="50%"><img src="https://raw.githubusercontent.com/zzFernando/neuroevo-vis/main/.github/assets/overview.jpg" alt="The viewer with a Make Moons run: run controls, the joint map with streamlines and the generation bar"></td>
    <td width="50%"><img src="https://raw.githubusercontent.com/zzFernando/neuroevo-vis/main/.github/assets/individual.jpg" alt="An MNIST individual selected on the map, with its hidden-layer filters and output weights in a side panel"></td>
  </tr>
  <tr>
    <td><b>Joint map and streamlines.</b> All generations in one frame, coloured by generation or by fitness rank, with the streamlines of the whole run or of its early, middle or late transitions.</td>
    <td><b>Any individual.</b> Fitness and rank, the network and its decision map for 2D tasks, and for MNIST the filters, output weights, accuracy and confusion matrix, computed in the browser.</td>
  </tr>
  <tr>
    <td><img src="https://raw.githubusercontent.com/zzFernando/neuroevo-vis/main/.github/assets/compare.jpg" alt="Comparison mode with two runs side by side and a shared generation position"></td>
    <td>
      <ul>
        <li><b>Compare two runs</b> side by side at the same relative generation.</li>
        <li><b>Recorded ancestry</b> of a selected individual, when the run records parents.</li>
        <li><b>Your own run</b> from disk, from an address or with <code>neuroevo-vis view</code>.</li>
        <li><b>Export</b> the map as SVG or PNG, and <b>link</b> to any view.</li>
        <li>Provenance of each run, light and dark themes, Portuguese and English.</li>
      </ul>
    </td>
  </tr>
</table>

**Reading limits.** The streamlines are a wind map, not the path of each network: a regional,
retrospective summary under the chosen projection and transport cost. They do not say who
descends from whom. Each run has its own joint UMAP, so positions and directions are not
comparable across runs. What the pipeline computes, its parameters and these limits are
described in [docs/method.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/method.md).

## Documentation

- [docs/method.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/method.md): the pipeline, its parameters and defaults, and how to read the outputs.
- [docs/run-format.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/run-format.md): the recorded run and the run JSON, with the JSON Schema.
- [docs/deploy.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/deploy.md): previews, staging, releases and PyPI publishing.
- The sections below: what the viewer shows in detail, the published data, and how to build them.

## Citation

If you use neuroevo-vis, please cite it with the metadata in
[CITATION.cff](https://github.com/zzFernando/neuroevo-vis/blob/main/CITATION.cff) (GitHub shows it under "Cite this repository").

## What the viewer shows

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
  display-coordinate grid is not the cell grid of the field in
  [docs/method.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/method.md), which is laid over the UMAP coordinates.
- **What the pipeline also computes:** the viewer does not draw the displacement field, the
  evidence tiers (supported, eligible and stable cells), the bootstrap or the summary
  statistics, but the pipeline computes them and the run JSON carries them. They are
  described in [docs/method.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/method.md). The streamlines drawn over the map are the
  only view of the field.
- **Periods:** the whole run, or the early, middle and late transitions (27, 26, 26). The
  streamlines of the map are those of the selected period.
- **Colour:** generation (viridis) or fitness rank over the whole run (top 30% in oranges,
  the rest in blues). Equal fitness values share the mean of the ranks they occupy.
- **Selected individual:** clicking a marker shows its fitness, its rank in the generation
  and in the run, and the recorded parent (SimpleGA only). For the 2D tasks it also draws
  the network and its decision map; for MNIST, the hidden-layer filters, the output
  weights, the confusion matrix and example digits, computed in the browser from 8-bit
  weights.
- Fitness curve with a draggable cursor, playback (space bar, arrow keys), light and dark
  themes, Portuguese and English.
- **A run from disk:** the Open run control, or a drop onto the page, reads a run JSON in
  the format of [docs/run-format.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/run-format.md) (version 1.0.0 or 1.1.0) together
  with its side files or a folder that holds them. The files are read in the browser with
  the File API and are not uploaded. The file is checked against
  [src/neuroevo_vis/run.schema.json](https://github.com/zzFernando/neuroevo-vis/blob/main/src/neuroevo_vis/run.schema.json) and the array lengths of Section 4.6 of
  the specification; a file of another major version is refused. Features whose block or
  side file is missing are hidden with a message naming the cause, and the best and worst
  individuals follow `run.fitness.direction`. Closing the local run returns to the
  published runs.
- **A run from an address:** open the viewer with `#url=` followed by the percent-encoded
  address of a run JSON. The browser fetches it and its side files from the same directory,
  applies the disk-loading checks, and shows the source address on the run card. The link
  retains that address and the view parameters. See [docs/run-format.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/run-format.md)
  for hosting requirements and limits.
- **Link to a view:** the fragment of the URL records the run, the generation, the period,
  the colour, the markers, the streamlines and the selected individual, for example
  `#run=moons_ga_7&gen=12&period=early&ind=10.4` (individuals numbered from 1, generations
  from 0). Opening the link restores that view; a value that is invalid or outside the run
  is ignored and its default is used. Links made while the viewer had a displacement field
  panel may carry the keys `bg`, `panel`, `scale` and `cell`; they are ignored. The URL is replaced
  as the view changes, without new history entries, and the Copy link control copies it.
  The language and the theme are not part of the link. A run opened from disk cannot be
  linked: its link carries `run=local` and the rest of the view, which is applied when a
  run is next opened from disk.
- **Export:** the Export controls, in the sidebar from lg up and in the controls sheet
  below it, download the joint map as SVG or as PNG at 3 times the resolution. A figure is
  drawn by the same paint function as the canvas (`web/src/lib/svgctx.js` records it as SVG
  elements), in the current theme, with a header naming the run, the period and the
  generation, the legend and a note on the reading limits; the selected individual is
  drawn, the pointer is not. File names start with the run id (`<task>_<algo>_<seed>`, or
  for a run opened from disk `run.id`, else the file name), followed by the period and the
  generation: `moons_ga_42_late_g79_map.svg`.

Reading limits: the streamlines are a regional, retrospective summary under the chosen
projection and cost. They do not say who descends from whom, and they are not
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
[docs/run-format.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/run-format.md), with the JSON Schema
[src/neuroevo_vis/run.schema.json](https://github.com/zzFernando/neuroevo-vis/blob/main/src/neuroevo_vis/run.schema.json), which the package ships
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
repository (Python 3.11 or 3.12). Until the first release reaches PyPI, install it from GitHub:

```bash
pip install git+https://github.com/zzFernando/neuroevo-vis
neuroevo-vis validate path/to/run            # rules V1 to V23 and W1 to W5 (build adds W6)
neuroevo-vis build path/to/run --out out/    # writes out/<id>.json and its side files
neuroevo-vis view out/                      # prints and opens the viewer address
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

[docs/method.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/method.md) describes, for users of their own runs, what the pipeline
computes, its parameters and defaults, the meaning of the outputs and the reading limits.
`examples/make_example_run.py` writes a small synthetic run (a toy evolution of a 2 -> 16 -> 1
network on a generated two-moons dataset, not a run of the dissertation) on which these
commands and the viewer can be tried:

```bash
PYTHONPATH=src pixi run python examples/make_example_run.py  # writes examples/toy-run/
pixi run neuroevo-vis validate examples/toy-run
pixi run neuroevo-vis build examples/toy-run --out examples/toy-run/out
```

Open the three files in `examples/toy-run/out` with the Open run control, or run
`neuroevo-vis view examples/toy-run/out`. The command binds to `127.0.0.1` and opens the
production viewer. The `#url=` link requires a viewer release that supports opening runs
by address. Use the following command once a compatible release is on staging and
while production still serves an earlier release.

```bash
neuroevo-vis view examples/toy-run/out --viewer https://kavinsky-net-staging.web.app/population-field
```

The command also accepts pull request preview addresses and HTTP addresses on
`localhost` or `127.0.0.1` for a local Vite viewer. Use `--no-browser` to print the
address without opening it. Loopback loading was verified in Chromium. Browsers may
request permission to reach a local address or block the request. Keep the command
running while the viewer loads the files. The browser reads them from your machine
and nothing is uploaded.

## Release and deploy

Each pull request that touches the viewer gets a preview URL. A merge into `main` that
touches `web/` or `data.lock` releases the next patch version as a pre-release and deploys
it to the staging site <https://kavinsky-net-staging.web.app/population-field>. Production
receives a version only when it is promoted with the Promote workflow, which commits the
release to [kavinsky.net](https://github.com/zzFernando/kavinsky.net). The steps, the role
of `data.lock`, rollback and how to publish new data are
described in [docs/deploy.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/deploy.md).
