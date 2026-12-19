"""Validate run JSON files against schema/run.schema.json (docs/run-format.md).

jsonschema is not a dependency of this repository, so the test carries a validator for the
subset of JSON Schema draft 2020-12 that the schema uses, and fails if the schema uses any
other keyword. The pull request of the command line tool (#107) adds jsonschema as a
development dependency and replaces this validator with it. The published runs in
site/data are checked when that folder exists; the synthetic fixture is checked always.
"""

import copy
import json
import re
from pathlib import Path

import pytest

from build_data import windows_for

ROOT = Path(__file__).resolve().parent.parent
SCHEMA = json.loads((ROOT / "schema" / "run.schema.json").read_text())
FIXTURE = json.loads((ROOT / "tests" / "fixtures" / "run_v1_1.json").read_text())
DATA = ROOT / "site" / "data"
PERIODS = ("all", "early", "middle", "late")

ANNOTATIONS = {"$schema", "$id", "title", "description"}
KEYWORDS = ANNOTATIONS | {
    "$ref", "$defs", "type", "enum", "required", "properties", "additionalProperties",
    "dependentRequired", "if", "then", "items", "minItems", "maxItems", "minLength", "pattern",
    "minimum", "maximum", "exclusiveMinimum",
}
TYPES = {
    "object": lambda x: isinstance(x, dict),
    "array": lambda x: isinstance(x, list),
    "string": lambda x: isinstance(x, str),
    "integer": lambda x: isinstance(x, int) and not isinstance(x, bool),
    "number": lambda x: isinstance(x, (int, float)) and not isinstance(x, bool),
    "null": lambda x: x is None,
}


def _resolve(ref):
    assert ref.startswith("#/"), ref
    node = SCHEMA
    for part in ref[2:].split("/"):
        node = node[part]
    return node


def _errors(value, schema, path="$"):
    """Errors of value against schema, limited to KEYWORDS."""
    out = []
    if "$ref" in schema:
        out += _errors(value, _resolve(schema["$ref"]), path)
    if "type" in schema:
        types = schema["type"] if isinstance(schema["type"], list) else [schema["type"]]
        if not any(TYPES[t](value) for t in types):
            return out + [f"{path}: expected {schema['type']}, got {type(value).__name__}"]
    if "enum" in schema and value not in schema["enum"]:
        out.append(f"{path}: {value!r} not in {schema['enum']}")
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if "minimum" in schema and value < schema["minimum"]:
            out.append(f"{path}: {value} < minimum {schema['minimum']}")
        if "maximum" in schema and value > schema["maximum"]:
            out.append(f"{path}: {value} > maximum {schema['maximum']}")
        if "exclusiveMinimum" in schema and value <= schema["exclusiveMinimum"]:
            out.append(f"{path}: {value} <= exclusiveMinimum {schema['exclusiveMinimum']}")
    if isinstance(value, str):
        if len(value) < schema.get("minLength", 0):
            out.append(f"{path}: shorter than {schema['minLength']}")
        if "pattern" in schema and not re.search(schema["pattern"], value):
            out.append(f"{path}: {value!r} does not match {schema['pattern']}")
    if isinstance(value, list):
        if len(value) < schema.get("minItems", 0):
            out.append(f"{path}: fewer than {schema['minItems']} items")
        if "maxItems" in schema and len(value) > schema["maxItems"]:
            out.append(f"{path}: more than {schema['maxItems']} items")
        if "items" in schema:
            for i, item in enumerate(value):
                out += _errors(item, schema["items"], f"{path}[{i}]")
                if len(out) > 20:
                    return out
    if isinstance(value, dict):
        for key in schema.get("required", []):
            if key not in value:
                out.append(f"{path}: missing {key}")
        props = schema.get("properties", {})
        for key, item in value.items():
            if key in props:
                out += _errors(item, props[key], f"{path}.{key}")
            elif "additionalProperties" in schema:
                out += _errors(item, schema["additionalProperties"], f"{path}.{key}")
        for key, needed in schema.get("dependentRequired", {}).items():
            if key in value:
                out += [f"{path}: {key} requires {k}" for k in needed if k not in value]
    if "if" in schema and not _errors(value, schema["if"], path):
        out += _errors(value, schema.get("then", {}), path)
    return out


def _consistency(run):
    """Rules that JSON Schema cannot express: lengths, invariants and agreement between keys."""
    out = []
    T, N, G = run["T"], run["N"], run["grid"]
    lengths = {"z": 2 * T * N, "hex": 2 * T * N, "fitness_rank": T * N, "fitness": T * N, "parent": T * N,
               "wq": 2 * T * N, "best_fitness": T, "mean_fitness": T, "xc": G, "yc": G,
               "edges_x": G + 1, "edges_y": G + 1}
    out += [f"{k}: length {len(run[k])}, expected {n}" for k, n in lengths.items() if k in run and len(run[k]) != n]
    spans = windows_for(T - 1)
    params = run.get("parameters", {})
    min_count = params.get("field", {}).get("min_count", 10)
    min_nt = params.get("field", {}).get("min_transitions", 5)
    for name in PERIODS:
        w, span = run["windows"][name], spans[name] or (0, T - 1)
        out += [f"windows.{name}.{k}: length {len(a)}, expected {G * G}" for k, a in w.items() if len(a) != G * G]
        if sum(w["count"]) != N * (span[1] - span[0]):
            out.append(f"windows.{name}: {sum(w['count'])} displacements, expected {N * (span[1] - span[0])}")
        for k in range(G * G):
            c, nt, tier = w["count"][k], w["n_trans"][k], w["tier"][k]
            if (c > 0) != (tier >= 1) or (c >= min_count and nt >= min_nt) != (tier >= 2):
                out.append(f"windows.{name}: tier of cell {k} disagrees with its counts")
            if (c > 0) != (w["u"][k] is not None) or (c > 0) != (w["v"][k] is not None):
                out.append(f"windows.{name}: u and v of cell {k} must be null exactly when count is 0")
        counts = {key: sum(t >= level for t in w["tier"])
                  for level, key in enumerate(("supported_cells", "eligible_cells", "stable_cells"), 1)}
        if name == "all":
            out += [f"summary.{k} disagrees with the tiers" for k, v in counts.items() if run["summary"][k] != v]
        if "by_window" in run["summary"] and run["summary"]["by_window"][name] != counts:
            out.append(f"summary.by_window.{name} disagrees with the tiers")
        if params and params["field"]["windows"][name] != list(span):
            out.append(f"parameters.field.windows.{name} is not {list(span)}")
    n = run["flow"]["n"]
    out += [f"flow.{k}: length {len(run['flow'][k])}, expected {n}" for k in ("gx", "gy") if len(run["flow"][k]) != n]
    for name in PERIODS:
        f = run["flow"]["fields"][name]
        out += [f"flow.fields.{name}.{k}: length {len(a)}, expected {n * n}" for k, a in f.items() if len(a) != n * n]
    if "parent" in run:
        if any(p != -1 for p in run["parent"][:N]) or any(not 0 <= p < N for p in run["parent"][N:]):
            out.append("parent: generation 0 must be -1 and later generations in [0, N)")
    run_block = run.get("run", {})
    if "data" in run_block or "file" in run_block.get("dataset", {}):
        out.append("run must not carry the paths of the manifest")
    if "fitness" in run:
        out += _fitness_order(run, run_block.get("fitness", {}).get("direction", "maximize"))
    if params:
        if params["field"]["grid"] != G or params["flow"]["n"] != n:
            out.append("parameters disagree with grid or flow.n")
        st = params["stability"]
        if st["seed"] != st["seed_base"] + run["seed"]:
            out.append("parameters.stability.seed is not seed_base + seed")
    return out


def _fitness_order(run, direction):
    """best_fitness and fitness_rank follow the direction; fitness keeps the recorded values."""
    T, N, fit, rank = run["T"], run["N"], run["fitness"], run["fitness_rank"]
    best = max if direction == "maximize" else min
    out = [f"best_fitness[{g}] is not the best fitness of generation {g}"
           for g in range(T) if run["best_fitness"][g] != best(fit[g * N:(g + 1) * N])]
    sign = 1 if direction == "maximize" else -1
    groups = {}
    for k in range(T * N):
        groups.setdefault(sign * fit[k], []).append(rank[k])
    highest = None
    for value in sorted(groups):  # from the worst fitness to the best
        if highest is not None and min(groups[value]) < highest:
            return out + ["fitness_rank is lower for a strictly better fitness"]
        highest = max(groups[value]) if highest is None else max(highest, max(groups[value]))
    return out


def _validate(run):
    return _errors(run, SCHEMA) + (_consistency(run) if isinstance(run, dict) and not _errors(run, SCHEMA) else [])


def _keywords(node):
    if isinstance(node, dict):
        for key, value in node.items():
            yield key
            if key in ("properties", "$defs", "dependentRequired"):
                for sub in value.values():
                    yield from _keywords(sub)
            elif key not in ANNOTATIONS | {"required", "enum"}:
                yield from _keywords(value)
    elif isinstance(node, list):
        for item in node:
            yield from _keywords(item)


def test_schema_uses_only_supported_keywords():
    assert set(_keywords(SCHEMA)) <= KEYWORDS, set(_keywords(SCHEMA)) - KEYWORDS
    assert SCHEMA["$schema"] == "https://json-schema.org/draft/2020-12/schema"


def _legacy(run):
    old = copy.deepcopy(run)
    for key in ("schema_version", "parameters", "provenance", "run", "files"):
        del old[key]
    del old["summary"]["by_window"]
    return old


def test_fixture_is_valid_in_both_versions():
    assert _validate(FIXTURE) == []
    assert _validate(_legacy(FIXTURE)) == []


def _minimized(run):
    """The fixture as a run whose recorded fitness is a loss to be minimised."""
    run = copy.deepcopy(run)
    run["run"]["fitness"]["direction"] = "minimize"
    run["fitness"] = [-f for f in run["fitness"]]
    run["mean_fitness"] = [-f for f in run["mean_fitness"]]
    N = run["N"]
    run["best_fitness"] = [min(run["fitness"][g * N:(g + 1) * N]) for g in range(run["T"])]
    return run


def test_minimized_fitness_keeps_values_and_orders_by_direction():
    run = _minimized(FIXTURE)
    assert _validate(run) == []
    wrong = copy.deepcopy(run)
    N = run["N"]
    wrong["best_fitness"] = [max(run["fitness"][g * N:(g + 1) * N]) for g in range(run["T"])]  # highest loss
    assert any("best_fitness[0]" in e for e in _validate(wrong))
    wrong = copy.deepcopy(run)
    wrong["fitness_rank"] = [1 - r for r in run["fitness_rank"]]  # 1 for the highest loss
    assert any("fitness_rank is lower" in e for e in _validate(wrong))


def _without(key):
    def change(run):
        del run[key]
    return change


def _set(path, value):
    def change(run):
        node = run
        for part in path[:-1]:
            node = node[part]
        node[path[-1]] = value
    return change


@pytest.mark.parametrize(("change", "message"), [
    (_without("provenance"), "missing provenance"),
    (_without("parameters"), "missing parameters"),
    (lambda run: run["summary"].pop("by_window"), "missing by_window"),
    (_set(["schema_version"], "2.0.0"), "does not match"),
    (_set(["schema_version"], 1), "expected string"),
    (_set(["schema_version"], "1.0.0"), "does not match"),
    (lambda run: run["parameters"]["decimals"].pop("z"), "missing z"),
    (_set(["T"], "80"), "expected integer"),
    (_set(["hid"], 16), "hid requires wq"),
    (_set(["windows", "all", "tier", 0], 4), "not in [0, 1, 2, 3]"),
    (_set(["windows", "all", "u", 0], None), "null exactly when count is 0"),
    (_set(["z"], [0.0] * 4), "z: length 4, expected 16"),
    (_set(["parent", 0], 0), "generation 0 must be -1"),
    (_set(["summary", "supported_cells"], 3), "summary.supported_cells disagrees"),
    (_set(["summary", "by_window", "late", "supported_cells"], 1), "by_window.late disagrees"),
    (_set(["parameters", "stability", "seed"], 1), "seed_base + seed"),
    (_set(["provenance", "input", "sha256"], "abc"), "does not match"),
    (_set(["run", "fitness", "direction"], "up"), "not in ['maximize', 'minimize']"),
    (_set(["run", "data"], "run.npz"), "paths of the manifest"),
    (_set(["files", "weights"], "data/x.w.bin"), "does not match"),
    (_set(["best_fitness", 1], -0.75), "best_fitness[1]"),
])
def test_fixture_corruptions_are_rejected(change, message):
    run = copy.deepcopy(FIXTURE)
    change(run)
    errors = _validate(run)
    assert any(message in e for e in errors), errors


RUN_FILES = sorted(p for p in DATA.glob("*.json") if p.name != "index.json" and not p.name.startswith("data_")) \
    if DATA.is_dir() else []


@pytest.mark.skipif(not RUN_FILES, reason="site/data is not present")
@pytest.mark.parametrize("path", RUN_FILES, ids=lambda p: p.stem)
def test_published_run_is_valid(path):
    run = json.loads(path.read_text())
    assert _validate(run) == []
    # Optional keys of version 1.0.0 follow the run's network and algorithm.
    assert ("parent" in run) == run["algo"].startswith("ga")
    mnist = run["task"].startswith("mnist")
    assert ("hid" in run) == mnist and ("wscale" in run) == (not mnist)
