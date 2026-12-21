"""Record evaluated generations through EvoTorch's problem evaluation hook."""

from neuroevo_vis.adapters import _algorithm_info
from neuroevo_vis.record import RunRecorder


def record_evotorch(searcher, folder, *, generations, config, parent_indices=None, **metadata):
    """Run and record a single-objective searcher with one evaluated batch per step.

    Pass JSON-compatible hyperparameters as config and RunRecorder metadata
    except direction, which comes from the problem. If supplied, parent_indices
    receives each evaluated batch and returns one preceding-population row
    index per individual, or None for the initial batch. Return the validated
    manifest path and remove the evaluation hook even if the search fails.
    """
    problem = searcher.problem
    if problem.objective_sense not in ("min", "max"):
        raise ValueError("recording requires a single EvoTorch objective")
    direction = "minimize" if problem.objective_sense == "min" else "maximize"
    recorder = RunRecorder(
        algorithm=_algorithm_info(searcher, "evotorch", config), direction=direction, **metadata
    )

    evaluations = 0

    def capture(batch):
        nonlocal evaluations
        evaluations += 1
        if evaluations > 1:
            raise ValueError("recording requires exactly one evaluated batch per EvoTorch step")
        parents = None if parent_indices is None else parent_indices(batch)
        if parents is not None and hasattr(parents, "detach"):
            parents = parents.detach().cpu().numpy()
        recorder.log(
            batch.values.detach().cpu().numpy(),
            batch.evals[:, 0].detach().cpu().numpy(),
            parents,
        )

    hook = problem.after_eval_hook
    hook.append(capture)
    try:
        for _ in range(generations):
            evaluations = 0
            searcher.step()
            if evaluations != 1:
                raise ValueError("recording requires exactly one evaluated batch per EvoTorch step")
    finally:
        hook.remove(capture)
    return recorder.save(folder)
