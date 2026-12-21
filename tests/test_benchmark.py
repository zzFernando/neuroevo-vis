"""The build cost benchmark runs end to end on a very small synthetic run."""
import csv
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def test_build_cost_benchmark(tmp_path):
    out = tmp_path / "cost.csv"
    env = {**os.environ, "PYTHONPATH": str(ROOT / "src")}
    subprocess.run([sys.executable, ROOT / "benchmarks" / "build_cost.py", "8x6x5", "--csv", out, "--tmp", tmp_path],
                   check=True, env=env, timeout=300)
    (row,) = csv.DictReader(out.open())
    assert row["status"] == "ok" and row["points"] == "48"
    assert float(row["peak_gb"]) > 0 and float(row["umap_s"]) > 0
