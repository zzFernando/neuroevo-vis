# Recording runs with evosax and EvoTorch

Run the following commands from the repository root in a Python 3.12
virtual environment. Both examples minimise the sum of squared coordinates of
a six-dimensional vector. Each uses a fixed seed and records 16 generations of
16 candidates on the CPU. The first build may take longer while Numba compiles
the UMAP routines.

## evosax OpenES

```bash
python -m pip install '.[evosax]'
python examples/record_evosax.py --out evosax-run
neuroevo-vis validate evosax-run
neuroevo-vis build evosax-run --out evosax-view
neuroevo-vis view evosax-view
```

[The evosax example](../examples/record_evosax.py) initialises the strategy and
calls `ask` in its existing loop. Create an `EvosaxRecorder(strategy, config=...,
**metadata)` and replace the strategy's `tell` call with `recorder.tell`. It takes
the same arguments and returns the strategy's state and metrics. Call it outside
JAX transformations and use `recorder.save(folder)` after the last generation.
Supply the evaluated flat array and the scalar fitness values in matching row
order. Record the direction of those supplied values in the run metadata.

## EvoTorch CMA-ES

```bash
python -m pip install '.[evotorch]'
python examples/record_evotorch.py --out evotorch-run
neuroevo-vis validate evotorch-run
neuroevo-vis build evotorch-run --out evotorch-view
neuroevo-vis view evotorch-view
```

On Linux, to use the CPU-only PyTorch distribution, install
[`torch` from the PyTorch CPU index](https://pytorch.org/get-started/locally/)
before installing the extra with the same version range.

```bash
python -m pip install 'torch>=2.5,<2.16' --index-url https://download.pytorch.org/whl/cpu
```

[The EvoTorch example](../examples/record_evotorch.py)
constructs a single-objective `Problem` and a `CMAES` searcher. Call
`record_evotorch(searcher, folder, generations=..., config=..., **metadata)` in
place of `searcher.run`. The adapter records through the problem's evaluation
hook and reads the objective direction from the problem. Each search step must
evaluate exactly one full batch. Searchers that split evaluation across several
batches or perform multiple evaluations in a step are outside this interface.

## Provenance and scope

Pass the hyperparameters of the experiment as a JSON-compatible `config`
mapping. Each adapter adds the library name, installed version and qualified
algorithm class to the manifest's `algorithm.config`. The class name supplies
`algorithm.name`.

Both tutorial algorithms sample from distributions and produce no
`parent_index` array. For algorithms that expose a single parent for each
individual, pass `parents=` to evosax's recording `tell`, or pass a
`parent_indices` callback that receives each evaluated batch to EvoTorch.
Omit parents for generation zero and supply one row index per candidate for
every subsequent generation. Indices refer to the preceding evaluated batch
in its recorded row order. This requires explicit parentage from the
algorithm or its instrumentation. Multiple parents per individual and
lineage through unrecorded populations are outside the format.

The [recorded run format](run-format.md) requires a fixed population size,
a flat real-valued genome of fixed dimension and one scalar fitness per
individual. Variable sizes, variable dimensions and multi-objective fitness
are outside the adapters' scope. The viewer's field summarises regional
redistribution under the joint projection and transport cost. Its arrows
show regional displacements.
