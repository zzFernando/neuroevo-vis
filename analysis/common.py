"""Helpers shared by the analysis scripts: loading core.py and build_data.py from a given
checkout, and listing the runs of a data directory."""
import glob
import importlib
import os
import sys


def load_pipeline(worktree):
    """Import core and build_data from WORKTREE, the checkout whose pipeline is analysed
    (see README.md for the commit that reproduces the posted reports). The modules are those
    before the package neuroevo_vis (#134), so WORKTREE must be such a checkout, e.g. 6116149."""
    sys.path.insert(0, os.path.abspath(worktree))
    return importlib.import_module("core"), importlib.import_module("build_data")


def run_names(data_dir):
    """Names of the published runs in DATA_DIR (site/data), sorted."""
    return sorted(os.path.basename(p)[:-5] for p in glob.glob(os.path.join(data_dir, "*.json"))
                  if not os.path.basename(p).startswith(("data_", "index")))
