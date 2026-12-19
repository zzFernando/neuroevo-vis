"""Markdown tables for the issue #11/#35 report from the JSON of issue11_35_measure.py.
Usage: python issue11_35_tables.py OUT_JSON > tables.md"""
import argparse
import collections
import json

ap = argparse.ArgumentParser(description="Markdown tables for the issue #11/#35 report")
ap.add_argument("out_json", help="output of issue11_35_measure.py")
with open(ap.parse_args().out_json) as fh:
    R = json.load(fh)
B = [r for r in R if "n_resamples" in r]
print(f"windows: {len(R)}; with bootstrap: {len(B)}; tiers equal published: "
      f"{sum(r['tier_matches_published'] for r in R)}; count and n_trans equal published: "
      f"{sum(r['count_ntrans_match_published'] for r in R)}; base equals core.stable_cells: "
      f"{sum(r['base_equals_core'] for r in B)}\n")
print("windows without a bootstrap (no eligible cell or fewer than 5 transitions):",
      ", ".join(f"{r['run']}/{r['window']}" for r in R if "n_resamples" not in r), "\n")


def agg(rows):
    s = collections.Counter()
    for r in rows:
        for k in ("eligible", "n_resamples", "n_empty", "n_empty_cells", "n_cancel", "n_cancel_cells", "n_tiny",
                  "stable_base", "stable_A1", "stable_A2", "stable_B", "stable_AB", "stable_published"):
            s[k] += r.get(k, 0)
    return s


def pct(a, b):
    return f"{100 * a / b:.2f}" if b else "n/a"


print("| task | algorithm | windows | eligible cell-windows | resamples | empty (%) | cells with >= 1 empty | "
      "cancelling | stable (published) | A1 | A2 | B | A2 and B |")
print("|---|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|")
groups = collections.defaultdict(list)
for r in B:
    groups[(r["task"], r["algo"])].append(r)


def group_row(t, a, n, s):
    return (f"| {t} | {a} | {n} | {s['eligible']} | {s['n_resamples']} | "
            f"{s['n_empty']} ({pct(s['n_empty'], s['n_resamples'])}) | {s['n_empty_cells']} | {s['n_cancel']} | "
            f"{s['stable_base']} | {s['stable_A1']} | {s['stable_A2']} | {s['stable_B']} | {s['stable_AB']} |")


for (t, a), rows in sorted(groups.items()):
    print(group_row(t, a, len(rows), agg(rows)))
s = agg(B)
print(group_row("all", "all", len(B), s))
print(f"\nresamples with 0 < |mean| <= 1e-15: {s['n_tiny']}\n")

print("By window (all runs):\n")
print("| window | eligible | empty (%) | stable | A1 | A2 | B |")
print("|---|--:|--:|--:|--:|--:|--:|")
for w in ("all", "early", "middle", "late"):
    s = agg([r for r in B if r["window"] == w])
    print(f"| {w} | {s['eligible']} | {pct(s['n_empty'], s['n_resamples'])} | {s['stable_base']} | "
          f"{s['stable_A1']} | {s['stable_A2']} | {s['stable_B']} |")

# distribution of the number of empty resamples per eligible cell
hist = collections.Counter()
for r in B:
    for c in r["cells"]:
        if c["n_empty"]:
            e = c["n_empty"]
            hist["1-12" if e <= 12 else "13-25" if e <= 25 else "26-50" if e <= 50 else ">50"] += 1
n_cells = sum(r["eligible"] for r in B)
hist["0"] = n_cells - sum(hist.values())
print("\nEmpty resamples per eligible cell-window:", {k: hist[k] for k in ("0", "1-12", "13-25", "26-50", ">50")})

print("\nWhole-run window per run (supported, eligible, stable as published; stable under A1, A2, B):\n")
print("| run | supported | eligible | stable | A1 | A2 | B | empty resamples | cancelling |")
print("|---|--:|--:|--:|--:|--:|--:|--:|--:|")
for r in R:
    if r["window"] != "all":
        continue
    if "n_resamples" in r:
        print(f"| {r['run']} | {r['supported']} | {r['eligible']} | {r['stable_base']} | {r['stable_A1']} | {r['stable_A2']} | "
              f"{r['stable_B']} | {r['n_empty']} | {r['n_cancel']} |")
    else:
        print(f"| {r['run']} | {r['supported']} | {r['eligible']} | 0 | 0 | 0 | 0 | n/a | n/a |")
