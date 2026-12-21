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
  <a href="https://pypi.org/project/neuroevo-vis/"><img src="https://img.shields.io/pypi/v/neuroevo-vis?color=3b528b" alt="PyPI version"></a>
  <img src="https://img.shields.io/badge/python-3.11%20to%203.14-3776ab" alt="Python 3.11 to 3.14">
  <a href="https://github.com/zzFernando/neuroevo-vis/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-21918c" alt="MIT license"></a>
  <a href="https://kavinsky.net/neuroevo-vis"><img src="https://img.shields.io/badge/viewer-live-5ec962" alt="Live viewer"></a>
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
2026). The viewer at <https://kavinsky.net/neuroevo-vis> holds the recorded runs of the
dissertation. The reproduction package of the dissertation is a separate repository, and
this one is not part of the evaluated results.

## Install

```bash
pip install neuroevo-vis          # or run it without installing: uvx neuroevo-vis --help
```

The package supports Python 3.11 through 3.14. To install the development version from GitHub, run
`pip install git+https://github.com/zzFernando/neuroevo-vis`.

## Quickstart

**1. Record** the population and fitness of every generation. This example minimises
the sphere objective by sampling Gaussian perturbations of the current elite.

```python
import numpy as np
from neuroevo_vis.record import RunRecorder

rng = np.random.default_rng(42)
elite = np.ones(6)
recorder = RunRecorder(
    id="sphere_es_42",
    title="Sphere objective, evolution strategy",
    algorithm={"name": "example_es"},
    seed=42,
    fitness_name="sum of squared coordinates",
    direction="minimize",
)
for _ in range(20):
    population = elite + rng.normal(scale=0.25, size=(12, elite.size))
    population[0] = elite
    scores = np.sum(population**2, axis=1)
    recorder.log(population, scores)
    elite = population[scores.argmin()]
recorder.save("recorded-run")
```

**2. Build** the field (joint UMAP, optimal transport, streamlines) and **3. view** it:

```bash
neuroevo-vis validate recorded-run
neuroevo-vis build recorded-run --out out/
neuroevo-vis view out/            # serves the viewer and the run on 127.0.0.1 and opens them
```

The package includes the viewer, built from the same release, so `view` serves the page
and the run from one local address (`http://127.0.0.1:<port>/`) and needs no network access.
Because both come from the same origin, the browser asks for no permission to reach the local
network. Use `--viewer URL` to open a hosted viewer instead, such as
`https://kavinsky.net/neuroevo-vis`; the browser may then ask for access to devices on the
local network, which you should allow since the hosted page reads the run from your machine.
`neuroevo-vis view recorded-run` also accepts the recorded run and builds it first.

The files are read by your browser from your machine; nothing is uploaded. A run can also be
dropped onto the viewer page, or opened from an address with `#url=`. The viewer served by the
package holds no published runs and no comparison of two runs; it shows the run that `view`
opens, or one that you open from disk. The format of a
recorded run is specified in [docs/run-format.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/run-format.md), and
`examples/make_example_run.py` writes a small synthetic run to try the commands on.

The [CartPole tutorial](https://github.com/zzFernando/neuroevo-vis/wiki/CartPole-Tutorial) records and
reads a small neuroevolution run on a control task. For existing experiments, see the [evosax and EvoTorch recording tutorials](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/recording-adapters.md).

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
        <li><b>Compare two runs</b> at the same relative generation. The runs appear side by side on desktop and stack vertically on phones.</li>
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

The [wiki](https://github.com/zzFernando/neuroevo-vis/wiki) is the user guide: getting started,
recording a run, using the viewer, reading the map and troubleshooting. The specifications are
versioned with the code:

- [docs/method.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/method.md): the pipeline, its parameters and defaults, and how to read the outputs.
- [docs/run-format.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/run-format.md): the recorded run and the run JSON, with the JSON Schema.
- [docs/deploy.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/deploy.md): previews, staging, releases and PyPI publishing.
- [docs/viewer.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/viewer.md): every control of the viewer, link and export formats, and the published runs.
- [docs/development.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/development.md): building the data and the viewer, reproducibility of the package, releases.

## Published runs and differences from the dissertation

The viewer at kavinsky.net holds the recorded runs of the dissertation (seeds 42, 7 and
123), listed in
[docs/viewer.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/viewer.md#published-data).
The pipeline matches the dissertation's supported-cell counts: the Make Moons SimpleGA runs
give 208, 196 and 198 cells with support for seeds 42, 7 and 123 (196 to 208 in the text).
The viewer differs from the dissertation as follows: hexagonal decluttering omits the
flood-fill of internal cavities and the component-wise minimum-cost reassignment
(individuals are placed one at a time, densest neighbourhoods first, each on the nearest
lattice site not yet taken); the streamline kernel is evaluated on a 32 x 32 grid spanning
the display extent rather than at the centres of the 22 x 22 cells, and its support is
divided by its maximum rather than by its 75th percentile clipped to 1; the
mutation-diagnostic rule, the controls and the lineage comparison are not included.

## Citation

If you use neuroevo-vis, please cite it, with the version that you used
(`pip show neuroevo-vis`):

```bibtex
@misc{neuroevovis,
  author       = {da Silveira, Fernando Souza},
  title        = {{neuroevo-vis}: interactive viewer of projected population redistribution fields for neuroevolution runs},
  year         = {2026},
  howpublished = {\url{https://github.com/zzFernando/neuroevo-vis}},
  note         = {Version 1.0.80}
}
```

If you use the recorded runs of the published viewer, please also cite the dataset on Zenodo.
It is distributed under CC BY 4.0, except the MNIST files, which remain under their original
terms.

```bibtex
@misc{neuroevovisdata,
  author       = {da Silveira, Fernando Souza},
  title        = {{Beyond Fitness Curves}: input runs and scaling embeddings for the {MSc} dissertation},
  year         = {2026},
  howpublished = {Zenodo, \url{https://doi.org/10.5281/zenodo.24443810}},
  note         = {Data set, version v1},
  doi          = {10.5281/zenodo.24443810}
}
```

The same metadata for the software are in
[CITATION.cff](https://github.com/zzFernando/neuroevo-vis/blob/main/CITATION.cff) (GitHub shows
them under "Cite this repository"). The entries use `\url`, which needs the LaTeX package `url` or
`hyperref`.
