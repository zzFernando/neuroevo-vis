import json

import numpy as np
import pytest

import verify_data


def test_index_rejects_extra_run_file(tmp_path, monkeypatch):
    monkeypatch.setattr(verify_data, "TASKS", ["moons"])
    monkeypatch.setattr(verify_data, "SEEDS", [42])
    monkeypatch.setattr(verify_data, "task_algos", lambda task: ["ga"])
    entries = [{"id": "moons_ga_42", "task": "moons", "algo": "ga", "seed": 42}]
    (tmp_path / "index.json").write_text(json.dumps(entries))
    (tmp_path / "moons_ga_42.json").touch()
    assert verify_data.verify_index(tmp_path) == entries
    (tmp_path / "moons_ga_7.json").touch()
    with pytest.raises(ValueError, match="unexpected.*moons_ga_7"):
        verify_data.verify_index(tmp_path)


@pytest.mark.parametrize(
    ("key", "value", "message"),
    [("count", 149, "expected 150 displacements"), ("tier", 3, "tiers do not match")],
)
def test_fields_reject_corruption(monkeypatch, key, value, message):
    monkeypatch.setattr(verify_data, "T", 4)
    monkeypatch.setattr(verify_data, "GRID", 1)
    run = {
        "task": "circles",
        "algo": "ga",
        "seed": 42,
        "windows": {
            "all": {"count": [150], "n_trans": [3], "tier": [1]},
            **{name: {"count": [50], "n_trans": [1], "tier": [1]} for name in ("early", "middle", "late")},
        },
        "summary": {"supported_cells": 1, "eligible_cells": 0, "stable_cells": 0},
    }
    verify_data.verify_fields(run)
    run["windows"]["all"][key] = [value]
    with pytest.raises(ValueError, match=message):
        verify_data.verify_fields(run)


def test_weight_verifier_detects_in_range_binary_corruption(tmp_path, monkeypatch):
    monkeypatch.setattr(verify_data, "T", 1)
    monkeypatch.setattr(verify_data, "N", 1)
    original = np.linspace(-1, 1, 48, dtype=np.float32).reshape(1, 1, 48)
    source = tmp_path / "source.npz"
    np.savez(source, populations=original)
    run = {"task": "moons", "algo": "ga", "seed": 42, "wscale": 1 / 32767}
    binary = tmp_path / "moons_ga_42.w.bin"
    codes = np.round(original * 32767).astype("<i2")
    binary.write_bytes(codes.tobytes())
    assert verify_data.verify_weights(run, source, tmp_path, tmp_path) < run["wscale"] / 2

    codes[0, 0, 0] += 2
    corrupted = codes.tobytes()
    binary.write_bytes(corrupted)
    with pytest.raises(ValueError, match="quantization error exceeds"):
        verify_data.verify_weights(run, source, tmp_path, tmp_path)
    assert binary.read_bytes() == corrupted
