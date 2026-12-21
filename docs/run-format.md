# Run format, version 1

This document specifies the two formats through which a recorded neuroevolution run reaches
the viewer: the recorded run that a researcher supplies (an NPZ archive and a `run.json`
manifest) and the run JSON that the viewer reads (`site/data/<id>.json`). It also fixes the
validation rules between them, the versioning policy and the limits within which a field
computed from either format may be read. The machine-readable form of the output is
[`src/neuroevo_vis/run.schema.json`](../src/neuroevo_vis/run.schema.json), a JSON Schema (draft
2020-12), shipped with the package `neuroevo_vis` and imported by the viewer.

The specification is step 1 of issue #107. The command line tool (`validate` and `build`,
Section 3.1) implements Sections 2 to 4; the viewer opens a run from disk as Sections 4.4
and 6 specify (issue #116). Throughout the document, *today* refers to the behaviour of
`build_data.py`, the package `src/neuroevo_vis` and `web/src` at the commit of this specification; *specified*
refers to behaviour that the viewer must implement.

## 1. Purpose and scope

A researcher who has recorded a run computes its field locally with the pipeline of
`core.py` and opens the result in the viewer, which draws the joint map with its
streamlines; the cell field, the evidence tiers and the summary stay in the file. Nothing is uploaded and the site stays
static. The computation runs in Python because a reimplementation of UMAP, optimal
transport and the bootstrap in JavaScript would not reproduce the published results.

Version 1 covers runs that satisfy all of the following conditions:

- the genome is a real-valued vector of fixed dimension `d`;
- every generation has the same number `N` of individuals, and the whole population of
  every generation is recorded, not only its survivors or its elite;
- the fitness is one real number per individual.

The following extensions are left out of version 1, for the reasons given:

- *Variable topology (NEAT and similar methods).* The joint UMAP is fitted to the raw
  weight vectors of all generations, which presupposes one Euclidean space of dimension `d`
  shared by every individual. Genomes of different sizes would need a distance between
  networks or an embedding, neither of which the dissertation evaluates.
- *Non-real genomes and other metrics.* Binary strings, permutations or programs need
  another metric for the projection. The dissertation defaults (Euclidean metric on raw
  weights, squared Euclidean transport cost in the map) were evaluated only for real
  weight vectors.
- *Variable `N`.* `core.ot_pairs` computes a uniform assignment between two point sets of
  equal size. Unequal sizes need unbalanced or partial transport, which changes what a
  displacement count means. The input cannot express variable `N` (Section 2.1).
- *Multiple objectives.* The fitness rank, the best-fitness curve and the fitness colour
  require a total order of the individuals by one scalar.
- *MNIST subsets of other sizes.* The MNIST evaluation uses a training subset of exactly
  3,000 examples, because `readMnist` in `web/src/lib/mnist.js` assumes that size and the
  side file does not record it. A run evaluated on another subset can be built and opened,
  but its `mnist` dataset block is rejected (V22), so the MNIST evaluation is not shown.
- *Very large networks.* The joint UMAP holds `T × N × d` values in memory; the MNIST runs
  with 16 hidden units already hold 80 × 50 × 12,704, about 50.8 million weights. The
  [measured cost](method.md#8-cost-of-a-build) gives the time and memory of larger runs. When a
  run does not fit in memory, a researcher may subsample generations or reduce the weights with PCA before
  building. Both choices change the input of the pipeline: a transition then joins
  recorded generations that are not consecutive, or the map is fitted to principal
  components instead of weights. Version 1 does not record either choice
  (`parameters.umap.input` admits only `raw_weights`), so the field of such a run is not
  comparable to a field computed from raw weights.

## 2. Input: the recorded run

A recorded run is a directory that holds a manifest named `run.json` and the NPZ archive
it names. HDF5 input may be accepted in a later minor version of the manifest; version 1
reads NPZ only. JSON is not used for the arrays because a single MNIST run holds about
50 million weights.

### 2.1 Arrays of the NPZ archive

The archive is read with `numpy.load(path, allow_pickle=False)`; archives that need pickled
objects are rejected. Array names are case-sensitive.

| Array | Shape | Type | Status | Meaning |
|---|---|---|---|---|
| `populations` | `T × N × d` | floating point (`float32` or `float64`) | required | weights of individual `i` of generation `g` at `[g, i, :]` |
| `fitnesses` | `T × N` | floating point | required | recorded fitness of the same individual |
| `parent_index` | `T × N` | integer | optional | row, in generation `g - 1`, of the parent of individual `i` of generation `g`; `-1` throughout generation 0 |

Row `i` of `populations[g]` and row `i` of `fitnesses[g]` describe the same individual.
The order of rows within a generation carries no meaning for the field, since the
transport orders both sets by their coordinates before matching, but it must be the same
in all arrays and in `parent_index`.

Because `populations` is one rectangular array, a run with variable `N` cannot be stored.
Padding a smaller generation with `NaN` is rejected by the finiteness rule (V12), and
padding with copies of individuals would be read as real individuals.

`parent_index` records one parent per individual. It is meaningful for algorithms that
create each individual from one sampled parent (in the dissertation, SimpleGA with a
crossover rate of 0). Distribution-based algorithms (OpenES, CMA-ES, sep-CMA-ES) have no
recorded parent and leave the array out. The viewer shows the parent and lets the user
select it. On request (off by default) it also draws the recorded ancestry of the selected
individual as one thin line through the positions of its ancestors; this line is the recorded
parentage of that individual only, and the streamlines remain a regional summary, not
trajectories of individuals. The field does not use the array.

Any other array is ignored with warning W3. The dissertation bundle contains such arrays,
listed below.

**Contents of the dissertation bundle.** The bundle of Zenodo record
[10.5281/zenodo.24443810](https://doi.org/10.5281/zenodo.24443810), extracted into
`beyond-fitness-curves/runs`, was read with numpy for this specification. All 156 run archives
contain `populations` (`float32`, `80 × 50 × d`, with `d` = 48, 3,176 or 12,704; finite
throughout), `fitnesses` (`float32`, `80 × 50`; finite throughout) and `metadata_json`, a
zero-dimensional Unicode string holding a JSON object. That object has at least the keys
`algorithm`, `algorithm_config`, `dimensions`, `generations`, `population_size`, `purpose`,
`schema_version` (the integer 1, the version of the bundle's own metadata, unrelated to the
versions of this specification) and `task`; the archives of the canonical runs also have
`seed`, and those of the mutation diagnostic have further keys of their protocol
(`condition_id`, `data_seed`, `search_seed`, `sigma`, `phase` and others). The 114 SimpleGA
archives, of which 99 belong to the mutation diagnostic, also contain `parent_index` (`int64`, `80 × 50`, `-1` in generation 0 and in `[0, 49]`
afterwards), `individual_id` and `parent_id` (`int64`, `80 × 50`), `ask_keys` (`uint32`,
`80 × 2`), and a `lineage` entry in `metadata_json` whose `semantics` is
`unique_sampled_parent_before_gaussian_mutation`. These statements were checked on every
archive. Version 1 reads `populations`,
`fitnesses` and `parent_index`, and ignores `individual_id`, `parent_id`, `ask_keys` and
`metadata_json`. The datasets of the 2D tasks are separate archives
(`<task>_data_seed<seed>.npz`, 12 archives) with `X` (`float32`, `1000 × 2`) and `y`
(`float32`, values 0 and 1).

### 2.2 The manifest `run.json`

The manifest is a JSON object encoded in UTF-8. Paths in it are relative to the directory
of the manifest. Unknown fields are ignored, so that a manifest written for a later minor
version can be read by an earlier tool.

| Field | Type | Status | Meaning |
|---|---|---|---|
| `schema_version` | string `MAJOR.MINOR.PATCH` | required | version of the manifest format; `1.0.0` for this document |
| `id` | string matching `^[a-z0-9][a-z0-9_-]{0,63}$` | required | identifier of the run and stem of the output files (`<id>.json`) |
| `title` | string | required | title shown by the viewer |
| `description` | string | optional | free text |
| `data` | string | required | path of the NPZ archive |
| `task` | string | optional | task label, for example `moons` |
| `algorithm.name` | string | required | algorithm, for example `simple_ga` |
| `algorithm.config` | object | optional | hyperparameters, copied to the output unchanged |
| `seed` | integer ≥ 0 | required | seed of the run; the stability bootstrap uses `20260714 + seed` by default |
| `generations` | integer | optional | `T`; when present it must agree with the arrays |
| `population_size` | integer | optional | `N`; when present it must agree with the arrays |
| `fitness.name` | string | required | what the fitness measures, for example `negative binary cross-entropy` |
| `fitness.direction` | `maximize` or `minimize` | required | which values are better |
| `genome.kind` | `real` | required | the only kind of version 1 |
| `genome.dimension` | integer ≥ 1 | required | `d`; must agree with the arrays |
| `network` | object | optional | architecture of the network encoded by the genome (below) |
| `dataset` | object | optional | data on which the fitness is computed (below) |
| `parameters` | object | optional | overrides of pipeline parameters, with the names of Section 4.5 |
| `record` | string | optional | persistent identifier of the recorded data, for example a DOI |

**`network`.** The block describes a fully connected network without biases whose weights
are the genome, layer after layer:

| Field | Type | Meaning |
|---|---|---|
| `layers` | array of integers ≥ 1 | units per layer, input first, for example `[2, 16, 1]` |
| `activation` | `tanh` | hidden activation |
| `output` | `logit` or `softmax` | how the last layer is read: one logit passed through a sigmoid, or a softmax over classes |
| `bias` | `false` | version 1 has no biases |
| `input_scaling` | `none` or `fan_in` | `fan_in` multiplies the pre-activation of each layer by `1 / sqrt(fan-in)` |

The weights of layer `l` occupy `layers[l] × layers[l + 1]` consecutive entries of the
genome in input-major order: the weight from unit `p` of layer `l` to unit `j` of layer
`l + 1` is at offset `p × layers[l + 1] + j` within the block of that layer. This is the
layout used today by `forward` in `web/src/lib/draw.js` (2 → 16 → 1, entry `k × 16 + h`
from input `k` to hidden unit `h`, then entry `32 + h` to the output) and by `evaluate` in
`web/src/lib/mnist.js` (784 → h → 10, entry `p × h + j`, then `784 h + j × 10 + c`).

The viewer renders two architectures today, and version 1 specifies only those two:
`[2, 16, 1]` with `tanh`, `logit` and `input_scaling` `none` (network diagram and decision
map), and `[784, h, 10]` with `tanh`, `softmax`, `input_scaling` `fan_in` and `h` = 4 or
16 (MNIST evaluation). A valid `network` block with another architecture is copied to the
output, raises warning W4 and enables no feature.

**`dataset`.** The block has a `kind` and a `file`, the path of an NPZ archive with the
arrays `X` and `y`:

| `kind` | `X` | `y` | Enables |
|---|---|---|---|
| `points2d` | floating point, `M × 2` | `M` values, each 0 or 1 | decision map of a `[2, 16, 1]` network |
| `mnist` | `uint8`, `3000 × 784`, pixels in row-major 28 × 28 order | `uint8`, `3000`, labels 0 to 9 | MNIST evaluation of a `[784, h, 10]` network |

The MNIST size is fixed at 3,000 examples because `readMnist` in `web/src/lib/mnist.js`
assumes it. The inputs are standardised per pixel with the mean and standard deviation of
the 3,000 examples (a standard deviation of 0 is replaced by 1), as in
`build_data.export_mnist_data`.

**Manifests of the published runs.** Each of the 63 published runs has its manifest in
`manifests/<id>.json` of this repository. `build_data.py --write-manifests` generates them
from the tables of `build_data.py` (task, algorithm key, seed, title, fitness, network and
dataset) and from the `metadata_json` of each archive (`algorithm`, `algorithm_config`,
`dimensions`, `generations` and `population_size`), and `build_data.py` builds every
published run from its manifest through `neuroevo_vis.cli.validate` and `neuroevo_vis.cli.build`.
Their paths are base names of files in the bundle's `runs/` directory, which the tool reads
with `--data-dir` (Section 3.1), except the MNIST dataset `mnist_subset_seed<seed>.npz`. The
bundle holds no archive of the 3,000-example subset, so `build_data.write_mnist_subset(seed,
folder)` writes it, drawn from MNIST with the sampling of the run generator, and
`build_data.py` builds each run from a temporary folder that holds the subset and links the
archives of `runs/`. The titles omit the seed, which the viewer shows next to the title. The
fitness names follow Eqs. (3.13) and (3.14) of the dissertation. No manifest has a
`description`.

**Example.** The manifest of the published run `moons_ga_42`, as in
`manifests/moons_ga_42.json`:

```json
{
  "schema_version": "1.0.0",
  "id": "moons_ga_42",
  "title": "Make Moons, SimpleGA",
  "data": "moons_simple_ga_tuned_seed42.npz",
  "task": "moons",
  "algorithm": {
    "name": "simple_ga_tuned",
    "config": {"crossover_rate": 0.0, "elite_ratio": 0.5, "engine": "evosax",
               "evosax_version": "0.2.0",
               "generation_zero": "iid_initial_population_evaluated_before_selection",
               "implementation": "evosax.algorithms.population_based.simple_ga.SimpleGA",
               "init_std": 0.5, "mutation_std": 0.1, "preserves_elites": false}
  },
  "seed": 42,
  "generations": 80,
  "population_size": 50,
  "fitness": {"name": "negative mean binary cross-entropy", "direction": "maximize"},
  "genome": {"kind": "real", "dimension": 48},
  "network": {"layers": [2, 16, 1], "activation": "tanh", "output": "logit",
              "bias": false, "input_scaling": "none"},
  "dataset": {"kind": "points2d", "file": "moons_data_seed42.npz"},
  "record": "10.5281/zenodo.24443810"
}
```

### 2.3 Recording a run in Python

`neuroevo_vis.record.RunRecorder` takes snapshots of complete evaluated
generations. Pass a NumPy array or array-like of shape `N × d` and a vector of
`N` scalar fitness values in the same order. The recorder holds the snapshots
in memory until the caller saves the run.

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
    population = optimizer.ask()
    scores = [sum(value * value for value in individual) for individual in population]
    recorder.log(population, scores)
    optimizer.tell(population, scores)

manifest = recorder.save("recorded-run")
```

For single-parent algorithms, pass `parents` with one index into the previous
population per row in every generation after the first. For generation 0, omit
the `parents` argument or pass a vector of `-1` values. Omit `parents` throughout
for algorithms without recorded parents.

Optional `network` and `dataset` arguments use the blocks in Section 2.2.
Write the dataset archive in the output folder at the relative path named by
`dataset["file"]` before calling `save`. The recorder writes `run.npz` and
`run.json`, validates them and returns the manifest path. Validation errors
raise `ValueError` containing the validator's error and warning messages. The
written files remain available for inspection.
Warning-only runs can be saved and inspected with `neuroevo-vis validate`.
Use `neuroevo-vis build recorded-run --out out` to produce the viewer input.

**Evosax sketch.** This example is untested. It assumes an initialized
distribution-based strategy `es` with `state`, `params` and a JAX random key
`key`. Configure the recorder for the strategy and the scalar objective. See
the [evosax ask and tell example](https://github.com/RobertTLange/evosax#basic-evosax-api-usage-).

```python
from jax import random

for _ in range(20):
    key, ask_key, tell_key = random.split(key, 3)
    population, state = es.ask(ask_key, state, params)
    scores = (population ** 2).sum(axis=1)
    recorder.log(population, scores)
    state, _ = es.tell(tell_key, population, scores, state, params)
recorder.save("evosax-run")
```

**Pycma sketch.** This example is untested. Set the recorder's fitness direction
to `minimize` and its algorithm name to `cma_es`. See the
[pycma strategy documentation](https://cma-es.github.io/apidocs-pycma/cma.evolution_strategy.CMAEvolutionStrategy.html).

```python
import cma

es = cma.CMAEvolutionStrategy([1.0, 1.0, 1.0], 0.3, {"seed": 42})
for _ in range(20):
    population = es.ask()
    scores = [sum(value * value for value in individual) for individual in population]
    recorder.log(population, scores)
    es.tell(population, scores)
recorder.save("pycma-run")
```

## 3. Validation rules

The tool's `validate` command applies the rules below in order and reports every violation
it finds, not only the first. The exceptions are V1 and V2, which stop the validation: a
manifest that is not a JSON object, or whose major version is not 1, gets no further checks.
A rule marked *error* stops `build`; a *warning* is printed and the build continues. Text in
braces is replaced by the value found. The prefix `run.json:` stands for the file name of
the manifest, which the tool prints as it is, for example `moons_ga_42.json:`. `{file}` is
the path as written in the manifest. The minimums follow from the code: `neuroevo_vis.export.windows_for`
needs at least 3 transitions; `core.window_field` runs the stability test only in windows
of at least 5 transitions, and a cell is eligible only with displacements from at least
5 transitions; umap-learn reduces `n_neighbors` with a warning when the number of points
does not exceed it, which would make the recorded parameter false.

| Rule | Severity | Condition | Message |
|---|---|---|---|
| V1 | error | the manifest is not a JSON object | `run.json: not a JSON object ({detail})` |
| V2 | error | `schema_version` has a major version other than 1 | `run.json: schema_version {version} is not supported; this tool reads major version 1` |
| V3 | error | a required field is missing | `run.json: missing required field {field}` |
| V4 | error | a field has the wrong type or a value outside its set | `run.json: {field} must be {expected}, got {value}` |
| V5 | error | `id` does not match its pattern | `run.json: id must match ^[a-z0-9][a-z0-9_-]{0,63}$, got {id}` |
| V6 | error | a file named in the manifest does not exist | `{file}: file not found` |
| V7 | error | the archive cannot be read without pickled objects | `{file}: not a readable NPZ archive without pickled objects` |
| V8 | error | `populations` or `fitnesses` is missing | `{file}: missing required array {name}` |
| V9 | error | `populations` or `fitnesses` is not floating point | `{file}: {name} must be a floating-point array, got {dtype}` |
| V10 | error | `populations` is not three-dimensional | `{file}: populations must have shape T x N x d, got {shape}` |
| V11 | error | `fitnesses` does not have shape `T × N` | `{file}: fitnesses must have shape {T} x {N}, got {shape}` |
| V12 | error | an array value is `NaN` or infinite | `{file}: {name} contains {count} non-finite values, the first at generation {g}, individual {i}` |
| V13 | error | `T < 4` | `{file}: T = {T} generations; at least 4 (3 transitions) are needed for the early, middle and late periods` |
| V14 | error | `N < 2` | `{file}: N = {N} individuals per generation; at least 2 are needed` |
| V15 | error | `T × N ≤ n_neighbors` | `{file}: T x N = {points} points; UMAP with n_neighbors = {k} needs more than {k}` |
| V16 | error | `genome.dimension`, `generations` or `population_size` disagrees with `populations` | `run.json: {field} is {value}, but populations has {symbol} = {actual}` |
| V17 | error | `parent_index` is not integer or not `T × N` | `{file}: parent_index must be an integer array of shape {T} x {N}, got {dtype} {shape}` |
| V18 | error | `parent_index` is not `-1` in generation 0 or not in `[0, N)` afterwards | `{file}: parent_index must be -1 in generation 0 and in [0, {N}) afterwards; the first violation is at generation {g}, individual {i}` |
| V19 | error | `network.layers` implies another number of weights | `run.json: network.layers {layers} imply {count} weights without biases, but d = {d}` |
| V20 | error | the dataset lacks `X` or `y`, or their row counts differ | `{file}: a dataset needs arrays X and y with the same number of rows` |
| V21 | error | a `points2d` dataset has the wrong shape or labels | `{file}: a points2d dataset needs X of shape M x 2 and labels 0 and 1 in y` |
| V22 | error | an `mnist` dataset has the wrong shape, type or labels | `{file}: an mnist dataset needs X of type uint8 and shape 3000 x 784 and labels 0 to 9 in y of type uint8` |
| V23 | error | a parameter override is unknown or outside the range of the schema | `run.json: parameters.{path} must be {expected}, got {value}` |
| W1 | warning | `T < 6` | `{file}: T = {T}; no window has the 5 transitions that eligibility and the stability test need, so no cell can be eligible or stable` |
| W2 | warning | `6 ≤ T < 16` | `{file}: T = {T}; the periods {names} have fewer than 5 transitions and cannot have eligible or stable cells` |
| W3 | warning | the archive holds arrays that version 1 does not read | `{file}: arrays {names} are not used by version 1 and are ignored` |
| W4 | warning | the `network` block describes an architecture that the viewer does not render | `run.json: the viewer renders the networks [2, 16, 1] and [784, h, 10] only; the network block is kept, but no network feature is shown` |
| W5 | warning | a `dataset` block is present without a matching `network` block, and V19 does not apply | `run.json: the dataset block needs a network block of a matching architecture to enable a feature` |
| W6 | warning | raised by `build` only: the decluttering lattice was padded beyond 0.25 of the extent on each side (the lattice starts at 0.12 and grows until it has three sites per point) | `run.json: the decluttering lattice was padded to {pad} of the extent on each side (0.12 by default; threshold 0.25), so the hexagon positions are displaced from the UMAP positions by {mean} of the extent on average; a smaller parameters.declutter.marker_frac (now {value}) reduces it` |

W6 depends on the computed layout, so `validate` does not report it. `build` prints, for every run,
the mean and the maximum distance between `z` and `hex` as fractions of the extent of `z` (the larger
side of its bounding box) and the lattice padding, computed from the exported values.

The thresholds 4, 5, 6 and 16 assume the default parameters (`min_transitions` 5 and
`min_window_transitions` 5); with overrides, the tool computes them from the values used.
With `k` the larger of `min_transitions` and `min_window_transitions`, W1 applies when the
`T - 1` transitions of the period `all` are fewer than `k`, and W2 otherwise names the
periods that have fewer than `k` transitions; the number 5 in both messages is replaced by
`k`, and the threshold 4 of V13 does not change. When the two parameters differ, a cell
can be eligible in a period that is too short for the stability test, so the messages then
overstate the restriction on eligibility. With 79 transitions, the default split gives 27,
26 and 26 transitions to the early, middle and late periods.

The wording of V4 and V23 fills `{expected}` from the manifest table above or from the
range of the schema, for example `an integer >= 2`, `a number >= 0 and <= 1` or
`maximize or minimize`. An unknown key of `parameters` is reported as
`parameters.{path} must be one of the keys {keys}, got an unknown key`. The window spans
and `stability.seed` are derived from `T` and `seed`; an override may only repeat the
derived value, and any other value is reported by V23. V23 also requires
`decimals.fitness` and `decimals.best_fitness` to be equal, since `best_fitness[g]` must be
the best exported value of `fitness` in generation `g` (Section 4.6).

The `build` command also validates its own output against the schema and the invariants of
Section 4.6 before writing it.

### 3.1 The command line tool

The tool is the command `neuroevo-vis` of the package `neuroevo_vis` (`src/neuroevo_vis/cli.py`),
which ships the schema as package data. It is installed with
`pip install git+https://github.com/zzFernando/neuroevo-vis`, run without an installation with
`uvx --from git+https://github.com/zzFernando/neuroevo-vis neuroevo-vis`, and available in a
checkout as `pixi run neuroevo-vis`. Its argument `RUN` is a manifest or the folder that holds
`run.json`. Pixi runs its tasks from the root of the repository, so with
`pixi run neuroevo-vis` a relative path is read from there.

```bash
neuroevo-vis validate RUN [--data-dir DATA]
neuroevo-vis build RUN --out DIR [--data-dir DATA]
```

With `--data-dir`, the paths of the manifest are read from the folder `DATA` instead of the
folder of the manifest. For example, `neuroevo-vis build manifests/moons_ga_42.json
--data-dir beyond-fitness-curves/runs --out DIR` builds a published 2D run from the bundle.
`examples/make_example_run.py` writes a small synthetic run on which both commands can be
tried (method.md, Section 6).

`validate` prints each violation to the standard error as `error V12: {message}` or
`warning W3: {message}`, in the order of the table, and exits with status 1 when there is at
least one error. Its last line is `{manifest}: {e} error(s), {w} warning(s)` on the standard
error when there are errors, and `{manifest}: valid, {w} warning(s)` on the standard output
otherwise, where `{manifest}` is the path of the manifest.
`build` runs the same validation, with the same lines on the standard error, and stops on
an error. Otherwise it computes the run JSON with `neuroevo_vis.export.build_run`, the
function that builds the published runs, using the parameters of Section 4.5 with the
overrides of the manifest, and validates the result with
JSON Schema and the invariants of Section 4.6. Only when both checks pass does it write
`DIR/<id>.json` and the side files of Section 4.4, named after `id`. It writes the `run` and
`files` blocks and `provenance.input.manifest_sha256`, and leaves out `provenance.created`.
The output keys that the manifest does not determine directly are filled as follows:
`task` is the manifest's `task`, or its `id` when `task` is absent; `algo` is
`algorithm.name`; `source` is the base name of the archive. The side files are written only
for a network that the viewer renders: `<id>.w.bin` for `[2, 16, 1]`, `<id>.w8.bin` for
`[784, h, 10]`, and `<id>.data.json` or `<id>.mnist.bin` when a dataset of the matching kind
is present (W4, W5). `parent` is written when the archive holds `parent_index`.

### 3.2 Opening a built run

Run `neuroevo-vis view DIR` with a build output directory containing one run JSON. When `DIR`
holds no built run but a recorded run (`run.json`), the command validates it, builds it into a
temporary directory that is removed when the command stops, and serves that. `DIR` defaults to
the current directory.
The command serves the run and its declared side files on `127.0.0.1` using an available
port. It prints the viewer address and opens it unless `--no-browser` is given.
By default the page is the viewer included in the package, served from the same local address
as the run, so no network access is needed. With `--viewer URL`, the command opens a hosted
viewer instead, which reads the run from the local address. The option accepts HTTPS addresses
on the production, staging and pull request preview origins and HTTP addresses on `localhost`
or `127.0.0.1` for `npm run dev` or `npm run preview`.

With a hosted viewer, loopback loading was verified in Chromium. Browsers may request permission to reach a
local address or block the request. Keep the server running while the files load.
The viewer fetches the files from your machine and nothing is uploaded. Stop the server
with Ctrl+C.

For a run published independently, put the run JSON and its side files in the same
directory and configure the host to allow cross-origin reads from the viewer origin
using CORS. For example, open the viewer with the fragment
`#url=https%3A%2F%2Fexample.org%2Fresults%2Frun.json&gen=12`.
The address is percent-encoded as a fragment parameter. The viewer accepts HTTPS and
HTTP on `localhost` or `127.0.0.1`. Requests omit credentials and require direct file
addresses. The download limits are 16 MiB per file, with 128 MiB for the int8 weights.
The viewer applies the same validation and feature detection as for files opened from
disk. The run card shows the source address, and the copied link retains that address
and the view parameters. A loopback link works on the machine serving the files.

## 4. Output: the run JSON

The output is one JSON object per run, written compactly (`separators=(",", ":")`) to
`site/data/<id>.json`, plus the side files of Section 4.4. Version 1.0.0 is the format of
the 63 published runs of data release `data-v1`; they carry no `schema_version`. The
values of `data-v1` were computed before pull requests #108, #110 and #111, so its `hex`,
`fitness_rank` (ordinal ranks, ties ordered by `numpy.argsort`) and `flow` differ from what
the current code produces; the format is the same. Version
1.1.0 adds the keys of Section 4.5. Data release `data-v2` holds the same 63 runs in
version 1.1.0, built with the current code, including the bootstrap seed of #106. The schema accepts both: the keys added in 1.1.0 are
required only when `schema_version` is present.

### 4.1 Conventions

Per-individual arrays are flat and generation-major: individual `i` of generation `g` is at
index `g × N + i`, and a coordinate pair at `2 (g × N + i)` (x) and `2 (g × N + i) + 1`
(y). Cell arrays have `grid × grid` entries, row-major from the lowest `y`: cell
`(iy, ix)` is at `iy × grid + ix`. Flow arrays have `n × n` entries in the same order over
the flow lattice. A transition `t` joins generations `t` and `t + 1`; windows are
half-open ranges of transitions. `null` marks a value that is undefined, never a missing
key. Numbers are rounded at export (Section 4.5, `parameters.decimals`); the field is
computed from unrounded coordinates. With the 3 decimals of `z` in version 1.0.0, a marker
drawn from the rounded `z` near a cell edge can lie in the neighbouring cell, and a field
recomputed from it does not reproduce every tier; the 6 decimals of `z` written by
`build_data.py` from version 1.1.0 reproduce them for the 63 published runs (Section 4.5).

### 4.2 Keys of version 1.0.0

| Key | Type | Length or range | Meaning |
|---|---|---|---|
| `task` | string | | task label (`moons`, `blobs`, `circles`, `mnist`, `mnist-h4` in `data-v1`) |
| `algo` | string | | algorithm key (`ga`, `openes`, `cma`, `sepcma`, `ga-low`, `ga-high` in `data-v1`) |
| `seed` | integer | ≥ 0 | seed of the run |
| `source` | string | | file name of the recorded archive |
| `T` | integer | ≥ 4 | generations |
| `N` | integer | ≥ 2 | individuals per generation |
| `grid` | integer | | cells per side of the field grid (22) |
| `z` | numbers | 2TN | joint UMAP coordinates |
| `hex` | numbers | 2TN | hexagonally decluttered display coordinates |
| `fitness_rank` | numbers | TN, in [0, 1] | rank over the whole run, from 0 for the worst to 1 for the best fitness according to the fitness direction, divided by `TN - 1`; equal values share the mean of the ranks they occupy (`neuroevo_vis.export.fitness_rank`, `scipy.stats.rankdata` with `method="average"`) |
| `best_fitness` | numbers | T | best fitness of each generation according to the fitness direction: the maximum, or the minimum when the direction is `minimize` |
| `mean_fitness` | numbers | T | mean fitness of each generation |
| `xc`, `yc` | numbers | grid | cell centres |
| `edges_x`, `edges_y` | numbers | grid + 1 | cell edges, evenly spaced over the extent of `z` |
| `windows` | object | | cell field of each period (below) |
| `flow` | object | | smoothed flow for the streamlines (below) |
| `summary` | object | | run summary (below) |
| `fitness` | numbers | TN | recorded fitness; present in every published run |
| `parent` | integers | TN | `parent_index` of the input; present only when recorded (SimpleGA) |
| `wscale` | number | > 0 | 2 → 16 → 1 networks only: scale of `<id>.w.bin` |
| `hid` | integer | | 784 → h → 10 networks only: hidden units `h` |
| `wq` | numbers | 2TN | 784 → h → 10 networks only: int8 scales of layer 1 and layer 2 of each individual, at `2k` and `2k + 1` for `k = g × N + i` |

**Fitness direction.** The direction is `run.fitness.direction` (Section 4.5); it is
`maximize` when `run` is absent, which holds for every 1.0.0 file. The output keeps the
recorded values unchanged in `fitness` and `mean_fitness`, and never negates them.
Everything ordered by quality follows the direction: `fitness_rank` is 1 for the best
individual of the run in both directions, `best_fitness` is the best value of each
generation, and the viewer's best and worst individual of a generation are the best and
worst according to the direction. The viewer labels show the raw values together with
`run.fitness.name`, so that a minimised loss is shown as a loss and not as its negation.
`build_data.build_one` implements both directions; the viewer follows the direction for the
best and worst individual and the rank within a generation, and shows `run.fitness.name`
and the direction under the fitness of the selected individual.

`hid` and `wq` occur together. In `data-v1`, `parent` is present exactly when `algo` starts
with `ga`, `hid` exactly when `task` starts with `mnist`, and `wscale` exactly otherwise;
the test checks these relations for the published runs.

**`windows`** has the keys `all`, `early`, `middle` and `late`. `all` spans every
transition; the other three split the `T - 1` transitions into thirds, giving the
remainder to the earliest periods (`neuroevo_vis.export.windows_for`). Each period holds:

| Key | Type | Meaning |
|---|---|---|
| `count` | integers | displacements whose midpoint falls in the cell |
| `n_trans` | integers | distinct transitions contributing to the cell |
| `u`, `v` | numbers or `null` | mean displacement in UMAP units; `null` where `count` is 0 |
| `disp` | numbers or `null` | 1 minus the mean resultant length of the unit directions of the non-zero displacements; `null` where there are none |
| `tier` | integers 0 to 3 | 0 empty, 1 supported, 2 eligible, 3 stable |

**`flow`** holds `n` (32), `gx` and `gy` (lattice coordinates, length `n`, over the extent
of `hex`), `bandwidth` (the Gaussian kernel bandwidth in display units: 1.35 times the
mean of the two cell sides of a `grid × grid` grid over the extent of `hex`) and `fields`, which
has the four periods, each with `u`, `v` (kernel averages of the displacements, 0 where
there is no support) and `s` (kernel support divided by its maximum, in [0, 1]).

**`summary`** holds `mean_displacement` (mean transport displacement length over the run,
in UMAP units), `spread` (mean over generations of the root mean square distance to the
generation centroid), `occupied` (fraction of the `grid × grid` cells that contain at least
one projected individual) and `supported_cells`, `eligible_cells` and `stable_cells`, the
numbers of cells of tier at least 1, 2 and 3 in the period `all`.

### 4.3 Run list

`site/data/index.json` lists the runs of a published data release as an array of objects
with the keys `id`, `task`, `algo` and `seed`. It belongs to the release, not to a run, and
a run opened from disk does not need it.

### 4.4 Side files

Some features read files next to the run JSON. Today their names are derived from `id`,
`task` and `seed`:

| File | Present when | Layout |
|---|---|---|
| `<id>.w.bin` | `wscale` | `T × N × 48` little-endian `int16`, generation-major; weight = value × `wscale`; `wscale` is the largest absolute weight of the run divided by 32767 (1 when all weights are 0) |
| `weights/<id>.w8.bin` | `hid` | `T × N` records of `794 h` `int8` values, generation-major; layer 1 (`784 h` values) is multiplied by `wq[2k]`, layer 2 (`10 h` values) by `wq[2k + 1]`; each scale is the largest absolute weight of that layer divided by 127 (1 when the layer is 0). The viewer reads one record with an HTTP range request from `VITE_WEIGHTS_BASE` |
| `data_<task>_<seed>.json` | 2D tasks | `{"X": [x0, y0, x1, y1, ...], "y": [0 or 1, ...]}`, coordinates rounded to 3 decimals |
| `mnist_data_<seed>.bin` | MNIST tasks | per-pixel mean (784 `float32`), per-pixel standard deviation (784 `float32`), 3,000 labels (`uint8`), 3,000 × 784 pixels (`uint8`) |

Specified: for a run built by the tool, the side files are named after `id`
(`<id>.w.bin`, `<id>.w8.bin`, `<id>.data.json`, `<id>.mnist.bin`), so that runs from
different sources cannot collide, and a 1.1.0 file declares them in its `files` block
(Section 4.5). `build_data.py` writes the `files` block with the names of the table above,
which the published runs keep. For a file without `files`, the viewer derives the names of
the table above, which remain valid for version 1.0.0 files.

**Opening a run from disk.** The user selects, or drops onto the page, the run JSON
together with its side files, or a folder that contains them. The viewer matches the
selected files by the names the JSON declares (by base name, ignoring the folder), reads
the JSON and the dataset files with the File API, and reads one record of the weights with
`File.slice` in place of the HTTP range request. A missing side file disables only the
features that need it (Section 6), and the viewer states which file is missing; the map,
the field and the fitness curve need no side file. Version 1 reads no archive formats such
as zip.

### 4.5 Additions of version 1.1.0

Files of version 1.1.0 must contain `schema_version`, `parameters`, `provenance` and
`summary.by_window`; `run` is optional. A reader of 1.0.0 ignores all of them.

**`schema_version`** is the string `"1.1.0"`. A 1.0.0 file never carries the key, and the
schema rejects an explicit `"1.0.0"`: every declared version has a minor version of at
least 1.

**`summary.by_window`** has the four periods, each an object with `supported_cells`,
`eligible_cells` and `stable_cells` computed from the tiers of that period, as issue #49
proposes. The existing counts of `summary` remain those of `all`, so a 1.0.0 reader reads
the same numbers as before. In `data-v2`, `moons_ga_42` has 18, 15 and 9 stable cells in
the early, middle and late periods (17, 15 and 5 with the tiers of `data-v1`).

**`neighbourhood_preservation`** is optional. It records `trustworthiness` and
`continuity` in `[0, 1]`, the neighbourhood size `k` from `parameters.umap.n_neighbors`,
the actual `sample_size` and the fixed `sample_seed` (42). The builder uses every point
when `T × N ≤ 5000`. For larger runs, it selects 5000 generation-major indices without
replacement using NumPy's `default_rng(sample_seed)` and sorts the indices before scoring.
It omits the block when `2 × k ≥ sample_size`, since the normalization used by
scikit-learn requires `k < sample_size / 2`. Earlier files remain valid without the
block. See [Method, Section 2](method.md#2-pipeline) for interpretation.

**`parameters`** records every pipeline parameter used. The dissertation default of each
is listed; the tool uses these defaults unless the manifest overrides them.

| Key | Default | Source |
|---|---|---|
| `umap.n_neighbors` | 15 | `core.joint_umap` |
| `umap.min_dist` | 0.1 | `core.joint_umap` |
| `umap.metric` | `euclidean` | `core.joint_umap` |
| `umap.random_state` | 42 | `build_data.build_one` |
| `umap.input` | `raw_weights` | the only value of version 1 |
| `transport.coupling` | `uniform_assignment` | `core.ot_pairs` (`linear_sum_assignment`) |
| `transport.cost` | `sqeuclidean` | `core.ot_pairs` |
| `transport.space` | `umap` | transport between UMAP coordinates |
| `transport.order` | `lexicographic_xy` | both sets sorted by x, then y, before matching |
| `field.grid` | 22 | `neuroevo_vis.export.GRID` |
| `field.anchor` | `midpoint` | `core.collect_transitions` |
| `field.extent` | `umap_bounding_box` | grid over the extent of `z` |
| `field.min_count` | 10 | `core.window_field` |
| `field.min_transitions` | 5 | `core.window_field` |
| `field.windows.rule` | `thirds_earliest_first` | `neuroevo_vis.export.windows_for` |
| `field.windows.<period>` | `[0, 79]`, `[0, 27]`, `[27, 53]`, `[53, 79]` for `T` = 80 | half-open spans actually used |
| `stability.method` | `circular_block_bootstrap` | `core.stable_cells` |
| `stability.n_boot` | 500 | `core.stable_cells` |
| `stability.block` | 5 | `core.stable_cells` |
| `stability.seed_base` | 20260714 | `core.BOOTSTRAP_RANDOM_STATE` |
| `stability.seed` | `seed_base + seed` | value passed to `numpy.random.default_rng` |
| `stability.min_window_transitions` | 5 | `core.window_field` |
| `stability.lower_percentile` | 2.5 | `core.stable_cells` |
| `stability.same_sign_fraction` | 0.95 | `core.stable_cells` |
| `stability.angle_percentile` | 95 | `core.stable_cells` |
| `stability.max_angle_deg` | 45 | `core.stable_cells` |
| `declutter.method` | `hex_lattice_densest_first` | `core.hex_declutter` |
| `declutter.marker_frac` | 0.0105 for `T × N` ≤ 4000; above it `0.0105 · sqrt(4000 / (T × N))`, rounded to 6 decimals, unless the manifest sets it | `core.hex_declutter` (each anchor takes the exact nearest free lattice site, found with a k-d tree); the scaling is `export.parameters` and keeps the number of lattice sites per point of the calibrated size |
| `declutter.density_neighbours` | 12 | `core.hex_declutter` |
| `flow.n` | 32 | `build_data.build_one` |
| `flow.bandwidth_cells` | 1.35 | `core.smoothed_flow`: bandwidth in mean cell sides |
| `flow.bandwidth_grid` | 22 | `core.smoothed_flow`: cells per side of the display grid that defines the cell side |
| `flow.space` | `hex` | kernel over the decluttered coordinates |
| `fitness_rank.scope` | `run` | rank over all individuals of the run |
| `fitness_rank.ties` | `average` | `neuroevo_vis.export.fitness_rank`; `data-v1` used `ordinal` |
| `decimals.<key>` | see below | the rounding of `build_data.build_one` and `export_extras` |

`decimals` maps each exported array or value to the number of decimal places to which it is
rounded. Its keys are dotted paths in the run JSON, where a path through `windows` or
`flow.fields` stands for all four periods. All of them are required in 1.1.0; the values
used for `data-v1` are listed below. From version 1.1.0, `build_data.py` writes `z` with 6
decimals and every other key as listed.

| Key | Decimals | Key | Decimals |
|---|---|---|---|
| `z` | 3 | `windows.u` | 4 |
| `hex` | 3 | `windows.v` | 4 |
| `fitness_rank` | 3 | `windows.disp` | 3 |
| `best_fitness` | 4 | `flow.gx` | 3 |
| `mean_fitness` | 4 | `flow.gy` | 3 |
| `fitness` | 4 | `flow.bandwidth` | 3 |
| `xc` | 3 | `flow.fields.u` | 4 |
| `yc` | 3 | `flow.fields.v` | 4 |
| `edges_x` | 3 | `flow.fields.s` | 3 |
| `edges_y` | 3 | `summary` | 3 (`mean_displacement`, `spread`, `occupied`) |

`wscale` is not rounded, and `wq` follows its own rule (7 decimals when at least 1e-3,
7 significant digits otherwise), so neither has a key. The schema requires the keys but
does not fix their values, so that the precision may change within version 1.

Issue #49 raised the precision of `z` from 3 to 6 decimals, so that the field can be
recomputed from the exported `z`. For the 63 published runs, the field of each of the 252
periods (63 runs, four periods) was computed with the `core.py` of #49 from the unrounded
joint UMAP coordinates and from the same coordinates rounded to 3, 4, 5 and 6 decimals. The
counts, transition counts or tiers differed in 181, 39, 6 and 0 periods, and 56, 3, 0 and
0 cells changed tier. At 6 decimals, `u`, `v` or `disp` still differ at their exported
precision in 55 periods, which is consistent with values near a rounding boundary. This is a
property of these runs, not a guarantee for other inputs.

**`provenance`** records what produced the file:

| Key | Status | Meaning |
|---|---|---|
| `generator.name` | required | `neuroevo-vis` |
| `generator.version` | required | in a checkout of this repository, `git describe` of the latest `v*` tag, or `unknown` when no such tag is reachable; otherwise the version of the installed package, derived from the same tags (`0.0.0+unknown` when it was built without git metadata) |
| `generator.commit` | optional | git commit of the generator, 7 to 40 hexadecimal digits; omitted when the tool does not run from a checkout |
| `software` | required | versions of `python`, `numpy`, `scipy`, `umap-learn` and `numba`; further packages may be added |
| `input.file` | required | file name of the recorded archive |
| `input.sha256` | required | SHA-256 of the archive |
| `input.manifest_sha256` | optional | SHA-256 of `run.json` |
| `input.record` | optional | persistent identifier of the recorded data |
| `created` | optional | UTC time of the build (RFC 3339); leave it out when byte-identical rebuilds are wanted |

The software versions are recorded because the UMAP coordinates may differ between
library versions and platforms; a field is reproduced exactly only under the same versions.

**`run`** is optional in 1.1.0. It copies the metadata of the validated manifest (`id`,
`title`, `description`, `task`, `algorithm`, `seed`, `fitness`, `genome`, `network`,
`dataset`), so that the viewer can detect optional features and the fitness direction
from the output alone (Sections 4.2 and 6). It carries metadata only: the paths of the
manifest are removed, so `run` has no `data` and `run.dataset` has no `file`, and
`record` is moved to `provenance.input.record`. The tool writes it, and so does
`build_data.py`, which builds each published run from its manifest (Section 2.2) and
therefore also records `provenance.input.manifest_sha256`.

**`files`** is optional in 1.1.0 and declares the side files of Section 4.4 by base name,
without a folder: `weights` (`int16`, with `wscale`), `weights_int8` (`int8`, with `hid`
and `wq`), `dataset` (the 2D dataset JSON) and `mnist` (the MNIST subset). A key is present
only when its file was written.

**Example** of the 1.1.0 additions for `moons_ga_42`, with the software versions of the
current environment (`pixi.lock`):

```json
{
  "schema_version": "1.1.0",
  "summary": {
    "by_window": {
      "all": {"supported_cells": 208, "eligible_cells": 107, "stable_cells": 42},
      "early": {"supported_cells": 71, "eligible_cells": 32, "stable_cells": 18},
      "middle": {"supported_cells": 97, "eligible_cells": 34, "stable_cells": 15},
      "late": {"supported_cells": 76, "eligible_cells": 36, "stable_cells": 9}
    }
  },
  "parameters": {
    "umap": {"n_neighbors": 15, "min_dist": 0.1, "metric": "euclidean", "random_state": 42,
             "input": "raw_weights"},
    "stability": {"method": "circular_block_bootstrap", "n_boot": 500, "block": 5,
                  "seed_base": 20260714, "seed": 20260756, "min_window_transitions": 5,
                  "lower_percentile": 2.5, "same_sign_fraction": 0.95,
                  "angle_percentile": 95, "max_angle_deg": 45}
  },
  "provenance": {
    "generator": {"name": "neuroevo-vis", "version": "1.0.29-4-ga1217e3", "commit": "a1217e3"},
    "software": {"python": "3.11.15", "numpy": "1.26.4", "scipy": "1.17.1",
                 "umap-learn": "0.5.7", "numba": "0.64.0"},
    "input": {"file": "moons_simple_ga_tuned_seed42.npz",
              "sha256": "78bcf439d54b0fd268ad2b9ca5faa89efdd0205abf6cf8bea04296468d6987a4",
              "record": "10.5281/zenodo.24443810"}
  }
}
```

The values are those of `moons_ga_42` in `data-v2`, except that `commit` is abbreviated. The example is
abridged: `summary` shows only `by_window`, and `parameters` shows two of its eight
blocks. A complete synthetic file is
`tests/fixtures/run_v1_1.json`.

### 4.6 Invariants beyond the schema

JSON Schema cannot relate lengths to `T`, `N` and `grid`. A valid file also satisfies the
following rules, which `neuroevo_vis.cli.invariant_errors` checks for the tool's output and for
the published runs in `tests/test_run_schema.py`:

- the lengths of Section 4.2, and `n × n` for the flow arrays;
- in each period, the counts sum to `N` times the number of transitions of the period;
- `tier ≥ 1` exactly where `count > 0`, and `tier ≥ 2` exactly where
  `count ≥ min_count` and `n_trans ≥ min_transitions`;
- `u` and `v` are `null` exactly where `count` is 0;
- the counts of `summary`, and of each period in `summary.by_window`, equal the numbers of
  cells of tier at least 1, 2 and 3;
- `parent` is `-1` in generation 0 and in `[0, N)` afterwards;
- with `fitness` present, each `best_fitness[g]` is the best value of `fitness` in
  generation `g` according to the direction (maximum for `maximize`, minimum for
  `minimize`), and an individual whose fitness is strictly better than another's never has
  a lower `fitness_rank`;
- `run` has no `data` key and `run.dataset` has no `file` key;
- in 1.1.0, `parameters.field.grid` equals `grid`, `parameters.flow.n` equals `flow.n`, the
  spans of `parameters.field.windows` are those of the rule, and `parameters.stability.seed`
  equals `seed_base + seed`.

## 5. Versioning

The manifest and the run JSON have separate versions, both written as
`MAJOR.MINOR.PATCH` strings. Neither is related to the integer `schema_version` inside the
bundle's `metadata_json`.

- A *patch* version clarifies the specification without changing what a valid file
  contains or means.
- A *minor* version adds keys, or makes keys required for files that declare that minor
  version. A reader of an earlier minor version of the same major version ignores keys it
  does not know and still reads the file correctly.
- A *major* version removes or renames a key, or changes the meaning, the units or the
  layout of an existing one.

A run JSON without `schema_version` is version 1.0.0. The viewer opens any file of major
version 1 and ignores unknown keys. A file of another major version is not opened: the
viewer states the file's version and the major version it supports, and does not attempt a
partial reading. The schema enforces the same rule by accepting only `1.x.y` with `x ≥ 1`.

A change of version does not change results. A change to `core.py` that alters results
changes the published data, requires a new data release and a new `data.lock`, and is
recorded in `parameters` or `provenance` when it introduces a new parameter or method.

## 6. Optional features

The viewer shows a feature only when the blocks it depends on are present. For a 1.1.0 file
with `run`, the detection uses `run`; for a file without `run`, the viewer keeps today's
inference from the keys of the output.

| Feature | Specified condition | Inference today |
|---|---|---|
| network diagram | `run.network` is `[2, 16, 1]`, `tanh`, `logit`, no bias, no input scaling; `wscale` present and the `weights` file available | `hid` is absent and `wscale` is present; the URLs of the side files are built from `task`, `algo` and `seed` |
| decision map | the network diagram's condition, `run.dataset.kind` is `points2d` and the `dataset` file is available | as above, and `data_<task>_<seed>.json` loads |
| MNIST evaluation (accuracy, confusion matrix, filters, examples) | `run.network` is `[784, h, 10]` with `h` 4 or 16, `tanh`, `softmax`, `fan_in`; `run.dataset.kind` is `mnist`; `hid` and `wq` present; the `weights_int8` and `mnist` files available (by range request when served, by `File.slice` when opened from disk) | `hid` is present (panel) and `wq` is present (weights request, sent when `task` starts with `mnist`) |
| recorded parent | `parent` is present | `parent` is present |
| best and worst of a generation, fitness colour and curve | always, ordered by `run.fitness.direction` | always, by maximisation |
| joint map and streamlines | always | always |

When a feature is hidden, the viewer says so in the panel of the selected individual
rather than showing an empty panel, as it does today for a run without a recorded parent;
when the cause is a missing side file, the message names the file.

## 7. Reading limits

[method.md](method.md) explains what the pipeline computes and develops these limits for
users of their own runs.

Each run has its own joint UMAP, fitted to that run only. Positions, distances, directions
and cell coordinates of two runs are therefore not comparable, even for the same task, and
overlaying or subtracting the maps of different runs has no meaning. Scalar summaries
(`mean_displacement`, `spread`) are in the units of each run's map and share this limit.

The field is a regional, retrospective summary of how the projected population
redistributes between consecutive generations, under the chosen projection and the
squared Euclidean transport cost. Transport pairs individuals by proximity in the map, not
by descent: it is not a lineage record, and its arrows are not individual trajectories.
A recorded parent, where present, is shown as recorded and is not used by the field.
Supported, eligible and stable cells grade the evidence for a regional mean direction;
they do not indicate that the algorithm moves its population along that direction in
weight space.

## 8. Decisions and open points

The following decisions were taken on this specification:

1. The output carries the manifest as the optional `run` block of 1.1.0, with metadata
   only and the paths removed (Section 4.5).
2. The output keeps the recorded fitness values unchanged; `fitness_rank`, `best_fitness`
   and the best and worst individual of a generation follow `run.fitness.direction`, and
   the viewer labels show the raw values with the fitness name (Sections 4.2 and 4.6).
3. A run opened from disk is selected or dropped together with its side files or a folder;
   the viewer matches the files by the names in `files`, reads weights with `File.slice`,
   and disables only the features whose side file is missing, with a message. Version 1
   reads no zip archives (Sections 4.4 and 6).
4. The per-window counts are `summary.by_window`; issue #104 implements them.
5. The MNIST subset is fixed at 3,000 examples in version 1 (Section 1).
6. `jsonschema` is a development dependency of the pixi environment, added with the
   command line tool, and replaces the validator that `tests/test_run_schema.py` carried
   before. The tool validates its output with it, so `pyproject.toml` lists it among the
   dependencies of the installed command.

The following points remain open:

- whether a later minor version requires `run` and `files`, so that the viewer can drop
  the inference from `task`, `hid` and `wscale`;
- HDF5 input for recorded runs (Section 2).
