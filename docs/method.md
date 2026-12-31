# Method: what the field of a run computes

This page describes, for a researcher who builds the field of a run of their own with
`neuroevo-vis`, what the pipeline of `core.py` computes, which parameters it uses, what
the exported values mean and within which limits they may be read. The input and output
formats, the validation rules and the complete list of parameters are specified in
[run-format.md](run-format.md); this page refers to its sections instead of repeating them.
The pipeline is that of the dissertation *Beyond Fitness Curves* (UFRGS/PPGC, 2026), with
the presentation differences listed in Section 7.

## 1. Input

A recorded run consists of the weight vectors `populations` (`T × N × d`) and the fitnesses
`fitnesses` (`T × N`) of every individual of every generation, stored in an NPZ archive and
described by a `run.json` manifest (run-format.md, Section 2). The field uses only the
weights. The fitness enters the colour, the rank and the fitness curve of the viewer, and
an optional `parent_index` is shown as recorded but is never used by the field.

## 2. Pipeline

**Joint projection.** One UMAP is fitted to all `T × N` weight vectors of the run at once
(`core.joint_umap`), so that every generation is placed in the same two-dimensional frame.
The input is the raw weights, with the Euclidean metric, `n_neighbors = 15`,
`min_dist = 0.1` and `random_state = 42`. The result is one point `z` per individual. The
projection is fitted to this run alone, and nothing in it relates the frame of one run to
the frame of another.

**Neighbourhood preservation.** The diagnostic compares Euclidean nearest-neighbour
ranks in the raw weight vectors and in the joint UMAP coordinates before rounding.
At neighbourhood size `k = n_neighbors`, trustworthiness penalizes neighbours
introduced by the projection according to their ranks in weight space. Continuity
penalizes weight-space neighbours lost in the projection according to their ranks
in the projection. Both use the normalized rank penalty of
[Venna and Kaski (2006)](https://doi.org/10.1016/j.neunet.2006.05.014).
Continuity is computed by reversing the two inputs to scikit-learn's trustworthiness
function. Both scores range from 0 to 1. A score of 1 indicates zero rank penalty in
that direction, and the scores are not proportions of preserved neighbours. Tied
distances follow scikit-learn's neighbour ordering.

For runs larger than 5000 points, both scores rank neighbours within the same uniform
sample of 5000 points without replacement. The sample is drawn after UMAP is fitted to
the full run. The diagnostic uses Euclidean distance even if the manifest sets a
different UMAP metric. It summarizes local agreement at the reported scale and can
conceal variation across regions or generations. It provides no assessment of global
geometry, stability across fits, the transport field or lineage.

**Transport between consecutive generations.** For each transition `t`, which joins
generations `t` and `t + 1`, the `N` points of the two generations are paired by uniform
optimal transport in the map (`core.ot_pairs`): an assignment that minimises the sum of
squared Euclidean distances, computed with `scipy.optimize.linear_sum_assignment`. Both
point sets are first sorted by `x` and then by `y`, so the pairing does not depend on the
order in which individuals are stored. Each pair gives one displacement `q - p`, from the
point `p` of generation `t` to the point `q` of generation `t + 1`, anchored at its
midpoint `(p + q) / 2`. A run of `T` generations therefore yields `N (T - 1)`
displacements.

**Cell field.** A `22 × 22` grid is laid over the bounding box of all projected points, and
each displacement is assigned to the cell that contains its midpoint
(`core.collect_transitions`). For a set of transitions, each cell records the number of
displacements (`count`), the number of distinct transitions that contribute to it
(`n_trans`), the mean displacement vector (`u`, `v`) and the disagreement of its
directions, 1 minus the mean resultant length of the unit directions (`core.window_field`).
The count, the number of transitions and the mean vector use every displacement; the
disagreement uses only displacements of non-zero length, since a zero displacement has no
direction.

**Periods.** The field is computed for the whole run (`all`) and for three consecutive
periods, `early`, `middle` and `late`, which split the `T - 1` transitions into thirds and
give the remainder to the earliest periods (`neuroevo_vis.export.windows_for`). With 80 generations
the periods have 27, 26 and 26 transitions.

**Evidence tiers.** Each cell of a period receives one of four tiers, each contained in the
previous one:

1. *supported*: at least one displacement;
2. *eligible*: at least 10 displacements from at least 5 distinct transitions;
3. *stable*: eligible, and its mean vector passes the bootstrap test below;
4. cells without displacements are *empty* (tier 0).

**Bootstrap stability.** The stability test (`core.stable_cells`) is a circular block
bootstrap over the `A` transitions of the period. Each of 500 resamples draws
`ceil(A / 5)` starting transitions uniformly, takes 5 consecutive transitions from each
start, wrapping around the end of the period, and keeps the first `A` of them. All
displacements of a transition stay together. For each eligible cell, the mean vector of the
resample is projected on the direction of the observed mean vector. The cell is stable when
the 2.5th percentile of these projections is positive, at least 95% of them are positive,
and the 95th percentile of the angle between the resampled and the observed mean vector is
at most 45 degrees. A resample in which the cell receives no displacement has no mean
vector and is left out of all three statistics. A resample whose mean vector is exactly
zero has a projection of zero, which counts as a failure in the 95% fraction and enters the
2.5th percentile, but it has no angle and is left out of the angular percentile. The
generator is `numpy.random.default_rng(20260714 + seed)`, where `seed` is the seed of the
manifest, so the result is reproducible for a given run. Both zero-vector rules are those of
`bootstrap_cell_uncertainty` in `src/visualizations/field_postmatching_audit.py` of
beyond-fitness-curves, which treats a mean vector shorter than 1e-15 as zero. No non-empty
resample of the 63 published runs, in any period, has a mean vector shorter than 1e-15. The
displacement count, the number of transitions and the mean vector of a cell use all its
displacements; the disagreement (`disp`), 1 minus the mean resultant length of the unit
directions, uses only the displacements of non-zero length, since a zero displacement has
no direction. The test is run only in periods
of more than 5 transitions, the block length; in a shorter period no cell is stable, because
every circular resample of a period no longer than one block is a rotation of the period and
has the same mean.

**Decluttering.** The projected points often overlap. For display only, every individual is
moved to its own site of a regular hexagonal lattice (`core.hex_declutter`). The lattice
spacing is 0.0105 times the larger side of the bounding box of the points (for runs with more than 4000 points, scaled by the square root of 4000 divided by the number of points, and recorded in `parameters.declutter`). Points are
processed in order of the density of their neighbourhood, measured by the distance to the
twelfth nearest point (counting the point itself), densest first; each takes the free
lattice site nearest to it. The assignment is greedy and does not consult generation,
fitness or lineage. The decluttered positions (`hex`) are used for the markers and the
streamlines, never for the cell field.

**Streamlines.** The streamlines are drawn from a smoothed flow (`core.smoothed_flow`),
evaluated on a `32 × 32` lattice that spans the decluttered positions. At each lattice
point, the flow is the Gaussian-kernel average of the displacements of the period. The
displacements are those measured in the UMAP coordinates, but the kernel is centred at the
midpoints of the decluttered positions of the paired individuals. The kernel is isotropic,
with a bandwidth of 1.35 times the mean of the two cell sides of a `22 × 22` grid over the
decluttered positions. The total kernel weight, divided by its maximum, is the support `s`
in `[0, 1]`, which weights the drawing. The streamlines serve presentation only; the
evidence tiers come from the cell field alone.

**Summary.** For the whole run, `summary` gives the mean length of the transport
displacements (`mean_displacement`), the mean over generations of the root mean square
distance of the points to their generation centroid (`spread`), the fraction of the
`22 × 22` cells that contain at least one projected individual (`occupied`), and the
numbers of supported, eligible and stable cells. `summary.by_window` gives the three counts
for each period. The viewer does not display the cell field, the tiers or the summary; they
remain part of the method and of the run JSON. `occupied` counts positions, whereas supported cells count displacement
midpoints, so the two measure different things.

## 3. Parameters

The defaults above are those of the dissertation. The tool uses them unless the manifest
overrides a parameter in its `parameters` block, with the names of run-format.md,
Section 4.5, where every parameter is listed with its default and the function that uses
it. An override must lie within the range of [run.schema.json](../src/neuroevo_vis/run.schema.json),
otherwise rule V23 rejects the manifest (run-format.md, Section 3). The numeric parameters
can be changed: the UMAP settings, the grid size, `min_count` and `min_transitions`, the
number of resamples, the block length and the four stability thresholds, the decluttering
spacing and neighbourhood, and the size and bandwidth of the flow lattice. The methods
themselves cannot: the schema admits only raw weights as UMAP input, uniform assignment
with squared Euclidean cost in the map as transport, midpoint anchoring over the bounding
box of the map, the circular block bootstrap and the hexagonal decluttering. The period
spans and the bootstrap seed `stability.seed` are derived from `T` and from the seed of the
manifest; an override may only repeat the derived value.

The output records every parameter used in its `parameters` block, together with the
versions of Python, numpy, scipy, umap-learn and numba in `provenance.software`. UMAP
coordinates may differ between library versions and platforms, so a field is reproduced
exactly only under the same versions (run-format.md, Section 4.5).

**Variability under the UMAP random state.** The published runs all use `random_state` 42. To
measure how much the cell counts depend on that choice, six SimpleGA runs (Make Moons and
MNIST 784-16-10, seeds 42, 7 and 123) and one MNIST OpenES run (seed 42) were rebuilt with 20
random states each, the published one included, with every other parameter at its default
(`analysis/umap_seed_sensitivity.py`, issue #137). For the whole run, the standard deviation of
the supported cells was 5% to 8% of the mean on the SimpleGA runs, that of the eligible cells
3% to 8%, and that of the stable cells 11% to 19%; for example, Make Moons seed 42 gave 184 to
228 supported, 101 to 119 eligible and 32 to 55 stable cells (published: 208, 107 and 42). The
per-period counts vary by a similar proportion, and the ordering of the three periods by a
given count is not preserved across random states, so a comparison between periods that rests
on a difference of a few cells should not be read as a property of the run. In the OpenES run
the eligible cells numbered 0 to 6 (published: 4) and equalled the stable cells in all 20
states. These figures describe the sensitivity to the random state on these seven runs only;
they are not confidence intervals for the counts.

The minimum sizes follow from the pipeline (run-format.md, Section 3). A run needs at least
4 generations (3 transitions, one per period) and at least 2 individuals per generation,
and `T × N` must exceed `n_neighbors`. With the default parameters, a run of fewer than 6
generations can have no eligible or stable cell (W1), and a run of fewer than 16
generations has at least one period of fewer than 5 transitions, in which no cell can be
eligible or stable (W2).

## 4. Outputs

`neuroevo-vis build` writes the run JSON `<id>.json` and, for a network the viewer renders,
its side files (run-format.md, Sections 3.1 and 4.4). The main keys are:

- `z`, the joint UMAP coordinates, and `hex`, the decluttered display positions, one pair
  per individual;
- `xc`, `yc`, `edges_x` and `edges_y`, the centres and edges of the grid cells, in UMAP
  units;
- `windows`, with the four periods, each holding per cell `count`, `n_trans`, `u`, `v`,
  `disp` (the disagreement) and `tier` (0 empty, 1 supported, 2 eligible, 3 stable);
- `flow`, the lattice, the bandwidth and the smoothed flow of each period for the
  streamlines;
- `summary`, `fitness`, `best_fitness`, `mean_fitness` and `fitness_rank`, the rank of
  every individual over the whole run, from 0 for the worst to 1 for the best according
  to `fitness.direction`;
- `parameters`, `provenance` and `run`, which record how the file was produced and copy the
  metadata of the manifest.

All lengths, vectors and summary distances are in the units of the run's own UMAP map. The
viewer no longer displays the cell grid; it draws only the streamlines of the map.

## 5. Reading limits

Each run has its own joint UMAP, fitted to that run only. Positions, distances, directions
and cell coordinates of two runs are therefore not comparable, even for the same task and
algorithm, and overlaying or subtracting the maps of different runs has no meaning. The
scalar summaries `mean_displacement` and `spread` are in the units of each run's map and
share this limit.

The field is a regional, retrospective summary of how the projected population is
redistributed between consecutive generations, under the chosen projection and the squared
Euclidean transport cost. Transport pairs individuals by proximity in the map, not by
descent. The field is therefore not a lineage record: it does not say who descends from
whom, and its arrows are not individual trajectories. A recorded parent, where present, is
shown as recorded and is not used by the field.

The tiers grade the evidence for a regional mean direction in the map. A stable cell is one
whose mean displacement keeps its direction when the transitions of the period are
resampled; it does not indicate that the algorithm moves its population along that
direction in weight space, and the absence of stable cells in a region does not show that
the population is static there. The bootstrap seed, the grid and the thresholds are
choices of the pipeline, and the tiers may change with them.

## 6. A synthetic example run

`examples/make_example_run.py` writes a small synthetic run in a few seconds, with numpy
only and a fixed seed: 20 generations of 30 individuals of a toy evolution of a
`[2, 16, 1]` tanh network without biases on a generated two-moons dataset of 200 points.
Each individual of a generation is a mutated copy of one parent drawn from the better half
of the previous generation, and the fitness is the negative mean binary cross-entropy. The
run is not one of the dissertation's recorded runs and has no scientific standing; it
exists so that the tool and the viewer, including the network diagram and the decision
map, can be tried end to end. From the root of the repository:

```bash
pixi run python examples/make_example_run.py               # writes examples/toy-run/{run.json,run.npz,data.npz}
pixi run neuroevo-vis validate examples/toy-run            # valid, 0 warnings
pixi run neuroevo-vis build examples/toy-run --out examples/toy-run/out
pixi run web-dev                                           # then Open run and select the files of examples/toy-run/out
```

The build writes `toy_moons_ga_0.json`, `toy_moons_ga_0.w.bin` and
`toy_moons_ga_0.data.json`. In the viewer, the Open run control, or a drop onto the page,
reads the three files together, or the folder that holds them ([docs/viewer.md](viewer.md)).
`examples/toy-run/` is ignored by git.

## 7. Differences from the dissertation

The differences are those listed in the README. The
hexagonal decluttering omits the flood-fill of internal cavities and the component-wise
minimum-cost reassignment of the dissertation: individuals are placed one at a time,
densest neighbourhoods first, each on the nearest free lattice site. The streamline kernel
is evaluated on a `32 × 32` lattice spanning the display extent rather than at the centres
of the `22 × 22` cells, and its support is divided by its maximum rather than by its 75th
percentile clipped to 1. A period no longer than one bootstrap block has no stable cell in
the tool; no period of the published runs is that short. The dissertation applies the bootstrap to the whole run only; the
tool applies the same test, with the same seed, to the early, middle and late periods as
well.

## 8. Cost of a build

The table reports one measurement per size of `neuroevo-vis build` on synthetic runs, with
the script `benchmarks/build_cost.py`, on a MacBook with an Apple M4 processor and 16 GB of
memory (macOS 27.2.1, the pixi environment with UMAP 0.5.7). The time includes the
validation, the start of the process and the compilation of the numba functions. The memory
is the peak physical footprint of the process, which counts compressed and swapped pages.
The input is the size of `populations` in float32.

| `T × N × d` | Points `T × N` | Input | Time | of which UMAP | Peak memory |
|---|---|---|---|---|---|
| 100 × 50 × 100 | 5,000 | 2 MB | 14 s | 10 s | 0.9 GB |
| 100 × 50 × 1,000 | 5,000 | 19 MB | 19 s | 16 s | 1.0 GB |
| 100 × 50 × 10,000 | 5,000 | 0.19 GB | 24 s | 18 s | 1.5 GB |
| 100 × 50 × 30,000 | 5,000 | 0.56 GB | 36 s | 22 s | 2.6 GB |
| 100 × 50 × 100,000 | 5,000 | 1.86 GB | 3.4 min | 2.7 min | 7.9 GB |
| 100 × 200 × 1,000 | 20,000 | 0.07 GB | 30 s | 25 s | 1.0 GB |
| 100 × 200 × 10,000 | 20,000 | 0.75 GB | 41 s | 33 s | 3.9 GB |
| 100 × 500 × 1,000 | 50,000 | 0.19 GB | 1.7 min | 1.6 min | 1.6 GB |
| 1,000 × 50 × 1,000 | 50,000 | 0.19 GB | 2.9 min | 2.8 min | 1.6 GB |
| 100 × 500 × 10,000 | 50,000 | 1.86 GB | stopped | | above 11 GB |
| 100 × 1,000 × 1,000 | 100,000 | 0.37 GB | 5.1 min | 4.8 min | 3.2 GB |
| 100 × 2,000 × 100 | 200,000 | 0.07 GB | stopped after 20 min | | not recorded |

In these measurements the joint UMAP takes most of the time, and the number of points
affects the time more than the dimension does: at 5,000 points, going from 100 to 30,000
weights multiplied the time by 2.6. The dimension mainly affects the memory. For inputs
above 0.5 GB that completed, the peak was between 4 and 6 times the size of the input. The
run with 100,000 weights was measured on a machine with other programs open, and paging may
account for part of its time.

As a guide for a machine with 16 GB, runs of up to 20,000 points with 10,000 weights, or
100,000 points with 1,000 weights, completed in about 5 minutes or less. Beyond the measured
sizes, the options are a machine with more memory or a recorded run with fewer generations,
which changes the meaning of a transition ([docs/run-format.md](run-format.md), Section 1).
The tool has no reduction of the weights before UMAP.

The synthetic populations follow a toy evolution, in which each child copies a parent and
adds Gaussian noise. The cost of a recorded run of the same size can differ, since the
neighbour search and the assignment depend on the data. To measure other sizes or another
machine, run from the root of the repository:

```bash
PYTHONPATH=src pixi run python benchmarks/build_cost.py 100x50x1000 100x200x10000 --csv cost.csv
```
