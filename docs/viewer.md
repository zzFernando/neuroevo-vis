# The viewer and the published data

Reference for the web viewer and the recorded runs it publishes. The overview, installation and
quickstart are in the [README](../README.md).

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
- **The viewer of the package:** `neuroevo-vis view` serves a copy of the viewer that ships
  in the wheel, built from the same release, and opens it with `#url=` set to the run on the
  same local address, so it works offline. This copy holds no published runs and does not
  request their catalogue. Without `#url=` it shows an empty state with Open run and Open
  folder and a link to the published runs at <https://kavinsky.net/neuroevo-vis>; the
  selectors of task, algorithm and seed and the comparison of two runs are not offered; and
  closing a run returns to that empty state. Everything else (map, streamlines, individuals,
  export, links to a view of a run opened from an address) behaves as described here. See
  [docs/development.md](https://github.com/zzFernando/neuroevo-vis/blob/main/docs/development.md) for its build.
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


## Published data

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
