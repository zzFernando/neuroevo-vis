"""Optional recorders for third-party evolutionary algorithms."""

from importlib.metadata import version


def _algorithm_info(algorithm, library, config):
    cls = type(algorithm)
    return {
        "name": cls.__name__,
        "config": {
            **config,
            "engine": library,
            f"{library}_version": version(library),
            "implementation": f"{cls.__module__}.{cls.__qualname__}",
        },
    }
