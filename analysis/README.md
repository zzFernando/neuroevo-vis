# Analysis scripts

These read-only scripts produced the analyses posted on issues
[#11 and #35](https://github.com/zzFernando/neuroevo-vis/issues/11#issuecomment-7868404372),
[#12](https://github.com/zzFernando/neuroevo-vis/issues/12#issuecomment-7868404082) and
[#13](https://github.com/zzFernando/neuroevo-vis/issues/13#issuecomment-7868404765). They
recompute parts of the field pipeline of `core.py` for the published runs and compare the
result with the data in `site/data`. They do not modify code or published data, and they are
not part of the build, the tests or CI.

## State of the pipeline that was measured

The measurements were taken before pull requests #106 to #111 were merged, and the posted
reports describe that state. Those pull requests changed the bootstrap seed of
`stable_cells` (#106), made `hex_declutter` place each marker on the exact nearest free
lattice site (#108), gave tied fitness values their mean rank (#110) and changed the
bandwidth rule of `smoothed_flow` (#111). Against the current `core.py`, the scripts therefore
no longer reproduce the posted numbers, and some checks lose their meaning: for example,
`issue13_measure.py` replays the box search that `hex_declutter` used before #108.

To reproduce the posted reports, pass a checkout of commit `6116149`, the last commit on
`main` before #106, as `WORKTREE`. Its `core.py` and `build_data.py` are identical to the ones
the analyses ran on. The data directory must be the release pinned before the data rebuild
(`data-v1`).
The scripts import the top-level modules `core` and `build_data` of that commit, which
predates the package `neuroevo_vis` (#134), so they do not run against the current tree.

```bash
git worktree add --detach ../pre-v2 6116149
```

## Requirements

All scripts run with the Python environment of this repository (`pixi run python ...`).
`issue12_summarize.py`, `issue12_empty.py` and `issue12_extra.py` also need `pandas` and
`tabulate`, which are not in `pixi.toml`; for example,
`uv run --no-project --python 3.11 --with pandas --with tabulate --with numpy python <script> ...`.
The scripts import `common.py` from this directory, so run them by path
(`python analysis/<script>.py`), not as modules.

## Inputs

`WORKTREE` is the checkout whose `core.py` and `build_data.py` are imported. `DATA_DIR` is
the published data directory (`site/data`). `RUNS_DIR` is the Zenodo run bundle that
`build_data.py` reads. `ZCACHE` is a directory of recomputed UMAP coordinates written by
`recompute_z.py`. Every path is a command-line argument; `--help` lists them for each script.

The exported `z` in `site/data` is rounded to three decimals, and recomputing the fields from
it does not reproduce every published tier. The #11/#35 and #13 analyses therefore read
unrounded `z` from `ZCACHE`. The #12 analysis reads the exported `z` and reports the run
windows whose recomputed tiers differ from the published ones.

## Scripts

| script | issue | reads | writes |
|---|---|---|---|
| `recompute_z.py WORKTREE RUNS_DIR DATA_DIR CACHE_DIR` | all | run bundle | `CACHE_DIR/<run>.npy` |
| `issue11_35_measure.py WORKTREE DATA_DIR OUT_JSON [ZCACHE]` | #11, #35 | `z`, fields | per-window statistics (JSON) |
| `issue11_35_tables.py OUT_JSON` | #11, #35 | output above | Markdown tables |
| `issue11_35_upstream_seed.py WORKTREE DATA_DIR ZCACHE` | #11, #35 | `ZCACHE` | stable counts under the seed `20260714 + run seed` |
| `issue12_measure.py WORKTREE DATA_DIR OUT_DIR` | #12 | exported `z` | `runs_`, `cells_`, `nulls_<TAG>.json` |
| `issue12_summarize.py OUT_DIR [TAG]` | #12 | output above | Markdown tables |
| `issue12_empty.py OUT_DIR` | #12 | `cells_all.json` | empty resamples counted as failures |
| `issue12_extra.py OUT_DIR DATA_DIR` | #12 | `nulls_all.json`, summaries | null rejection rates, drift-to-spread ratios |
| `issue13_measure.py WORKTREE DATA_DIR ZCACHE OUT_JSON` | #13 | `ZCACHE` | per-run audit of `hex_declutter` (JSON) |
| `issue13_tables.py OUT_JSON` | #13 | output above | Markdown tables |
| `issue13_flow_support.py WORKTREE DATA_DIR ZCACHE` | #13 | `ZCACHE` | flow change where streamlines are drawn |

`issue12_measure.py` also reads the environment variables `N_NULL` (null replicates per
cell, default 200; 0 skips the nulls), `ONLY` (comma-separated prefixes of run names) and
`TAG` (suffix of the output files, default `all`). With `N_NULL=200`, the posted #12 report
states a running time of about 25 minutes for the 63 runs.

The posted reports name these scripts and their outputs under a local `reports/` directory.
Outputs and caches are not tracked here; `analysis/.gitignore` keeps them out of the
repository.
