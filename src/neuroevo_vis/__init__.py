"""neuroevo-vis: the population field of a recorded neuroevolution run (docs/method.md).

core holds the field pipeline, export the run JSON and its provenance, and cli the command
neuroevo-vis, which validates a recorded run and builds the run JSON that the viewer reads."""
from importlib import metadata

try:
    __version__ = metadata.version("neuroevo-vis")
except metadata.PackageNotFoundError:  # imported from a checkout without installing it
    __version__ = "unknown"
