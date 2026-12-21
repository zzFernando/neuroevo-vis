# Development

Building the published data and the viewer, the command `neuroevo-vis` in detail, and releases.
The overview, installation and quickstart are in the [README](../README.md).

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

## The command in detail

`neuroevo-vis` computes the field of a run recorded outside the dissertation with the same
pipeline and the same output code as `build_data.py`. It installs without a clone of this
repository (the development version supports Python 3.11 through 3.14):

```bash
pip install neuroevo-vis
neuroevo-vis validate path/to/run            # rules V1 to V23 and W1 to W5 (build adds W6)
neuroevo-vis build path/to/run --out out/    # writes out/<id>.json and its side files
neuroevo-vis view out/                      # prints and opens the viewer address
```

or runs without an installation with `uvx neuroevo-vis validate path/to/run`. To install the
development version from GitHub instead of PyPI, use
`pip install git+https://github.com/zzFernando/neuroevo-vis`.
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
installs as version `0.0.0+unknown`. The pixi environment pins the versions used to
compute the published data. The package accepts tested dependency ranges for Python 3.11
through 3.14, retaining NumPy 1.26.4, scikit-learn 1.4.2 and UMAP 0.5.7 for Python 3.11 and
3.12. Use `pixi run build-data` to reproduce the published data.

The joint UMAP differs between the pixi environment and an installation from PyPI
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

The tested ranges were also compared on the example run of `examples/make_example_run.py`
(1200 points in the joint embedding, written once and read by every build), on macOS arm64.
The versions resolved were NumPy 1.26.4, SciPy 1.17.1, scikit-learn 1.4.2 and UMAP 0.5.7 on
Python 3.11 and 3.12, and NumPy 2.5.5, SciPy 1.17.1, scikit-learn 1.10.0 and UMAP 0.6.1 on Python
3.13 and 3.14, with numba 0.68.1 and llvmlite 0.50.0 in all four. Python 3.11 and 3.12 gave the
same output, and so did 3.13 and 3.14. Against the pixi environment, the joint UMAP coordinates
differ by at most 6.4 (3.11 and 3.12) and 9.6 (3.13 and 3.14) in the largest coordinate
difference, for an embedding extent of about 28.9, and by 5.0 and 7.6 after a rigid alignment.
The supported cells of the field were 85 in the pixi environment, 93 on Python 3.11 and 3.12 and
88 on Python 3.13 and 3.14, and the eligible and stable cells also changed. The field, the
flow field and the neighbourhood preservation are therefore not reproduced by any installation
from wheels, in the Python versions that kept the pinned libraries as well as in the others. The
quantized weight file of the example was byte-identical between the pixi environment and Python
3.14. The test suite also passed at the lower bounds of the ranges (NumPy 1.26.4 with numba 0.60.0 on Python 3.11, NumPy 2.3.3 with numba 0.62.0 on 3.13, NumPy 2.3.3 with numba 0.64.0 on 3.14). NumPy 2.1.0 was rejected on Python 3.13 because matrix products overflowed on macOS arm64, which raised the lower bound. The comparison covers one small synthetic run, not a published run, since the Zenodo bundle
was not available; no equality of published fields is claimed for any of the wheel installations.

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
`neuroevo-vis view examples/toy-run/out`. The command binds to `127.0.0.1`, serves the
viewer bundled in the package and the run from the same local origin, and opens
`http://127.0.0.1:<port>/#url=<run>`. It needs no network access and triggers no local network
permission prompt, since the page and the run share an origin. Pass `--viewer` to open a hosted
viewer instead, such as production or a pull request preview:

```bash
neuroevo-vis view examples/toy-run/out --viewer https://kavinsky.net/neuroevo-vis
```

`--viewer` also accepts the staging address, pull request preview addresses and HTTP
addresses on `localhost` or `127.0.0.1` for a local Vite viewer. With it, the browser loads the
run from a public page, so it may request permission to reach a local address or block the
request; the server answers the Private Network Access preflight, and when the request fails
the viewer names the permission and the stopped server as the likely causes. Loopback loading
with a hosted viewer was verified in Chromium only. Use `--no-browser` to print the address
without opening it. Keep the command running while the viewer loads the files. The browser
reads them from your machine and nothing is uploaded.

### The viewer inside the package

The wheel and the sdist carry the built viewer in `src/neuroevo_vis/viewer/`, which is
generated and git-ignored. It is built with `npm run build:package` in `web/`, that is,
`vite build --mode standalone`: relative URLs, no published runs (`site/data` is not copied)
and no weights. The result is a few hundred kilobytes (the wheel measured about 130 kB and the sdist about 215 kB). In this mode the viewer does not request `data/index.json`; without a
`#url=` it shows an empty state with the Open run and Open folder controls and a link to the
published runs, the controls of the published runs and the comparison mode are hidden, and
closing a run returns to the empty state.

```bash
(cd web && npm ci && npm run build:package)   # before `neuroevo-vis view` in a checkout
NEUROEVO_VIS_REQUIRE_VIEWER=1 python -m build  # as CI and the release workflow do
```

`setup.py` fails a build (sdist or wheel) when `NEUROEVO_VIS_REQUIRE_VIEWER=1` and the viewer is
missing; CI and `pypi.yml` set it after `npm ci` and `npm run build:package`. Without the
variable, a build in a developer checkout succeeds without the viewer, and `neuroevo-vis view`
then reports that the installation has no bundled viewer and names the two remedies: building
it as above, or passing `--viewer`.

## Release and deploy

Each pull request that touches the viewer gets a preview URL. A merge into `main` that
touches `web/` or `data.lock` releases the next patch version as a pre-release and deploys
it to the staging site <https://kavinsky-net-staging.web.app/neuroevo-vis>. Production
receives a version only when it is promoted with the Promote workflow, which commits the
release to [kavinsky.net](https://github.com/zzFernando/kavinsky.net). The steps, the role
of `data.lock`, rollback and how to publish new data are
described in [docs/deploy.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/deploy.md).
