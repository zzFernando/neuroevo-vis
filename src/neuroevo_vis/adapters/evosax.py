"""Record evaluated generations at the evosax tell boundary."""

from neuroevo_vis.adapters import _algorithm_info
from neuroevo_vis.record import RunRecorder


class EvosaxRecorder(RunRecorder):
    """Wrap an evosax strategy's tell call and save through RunRecorder.

    Pass JSON-compatible hyperparameters as config and the usual run metadata
    as keyword arguments. The caller retains control of ask, evaluation, the
    random keys and strategy state. Call tell outside JAX transformations.
    """

    def __init__(self, strategy, *, config, **metadata):
        super().__init__(algorithm=_algorithm_info(strategy, "evosax", config), **metadata)
        self._strategy = strategy

    def tell(self, key, population, fitness, state, params, *, parents=None):
        """Forward tell and record the evaluated flat population and scalar fitness.

        Supply parents if the strategy exposes one parent row index per
        individual from the preceding evaluated population. Omit it for
        strategies without that information. Return the strategy's tell result.
        """
        result = self._strategy.tell(key, population, fitness, state, params)
        self.log(population, fitness, parents)
        return result
