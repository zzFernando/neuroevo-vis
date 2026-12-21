"""Build hooks of the package; the metadata is in pyproject.toml.

The wheel and the sdist carry the built viewer, src/neuroevo_vis/viewer/, which `neuroevo-vis view`
serves. It is generated and git-ignored (cd web && npm ci && npm run build:package). A build with
NEUROEVO_VIS_REQUIRE_VIEWER=1, as in CI and in the release workflow, fails when it is missing; a
build in a developer checkout without it succeeds, and `view` then asks for the viewer to be built
or for --viewer.
"""
import os
from pathlib import Path

from setuptools import setup
from setuptools.command.build_py import build_py
from setuptools.command.sdist import sdist

INDEX = Path(__file__).resolve().parent / "src" / "neuroevo_vis" / "viewer" / "index.html"


def require_viewer():
    if os.environ.get("NEUROEVO_VIS_REQUIRE_VIEWER") == "1" and not INDEX.is_file():
        raise SystemExit(f"error: {INDEX} is missing; build the viewer first with "
                         "`cd web && npm ci && npm run build:package`")


class BuildPy(build_py):
    def run(self):
        require_viewer()
        super().run()


class Sdist(sdist):
    def run(self):
        require_viewer()
        super().run()


setup(cmdclass={"build_py": BuildPy, "sdist": Sdist})
