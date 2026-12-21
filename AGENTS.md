# AGENTS.md

Guidance for coding agents working in this repository. Read README.md and docs/viewer.md for
what the viewer shows and docs/deploy.md for releases.

## Layout

- `src/neuroevo_vis/`: the installable package and command `neuroevo-vis`. `core.py` holds
  the field pipeline (joint UMAP, optimal transport, cell field, bootstrap stability,
  streamlines, decluttering); it must stay faithful to the dissertation, and any deliberate
  difference is listed in the README. `export.py` builds the run JSON and its provenance,
  `cli.py` holds `validate` and `build`, and `run.schema.json` is the only copy of the
  schema, imported by the viewer as well. The version derives from the `v*` tags.
- `build_data.py`: the list of runs and the export to `site/data/` and `weights/`. Each run
  is built from its manifest in `manifests/<id>.json` through `neuroevo_vis.cli`;
  `build_data.py --write-manifests` regenerates the manifests from the bundle. It imports
  the package from `src/`, which the pixi tasks and `pytest.ini` put on the Python path.
- `benchmarks/build_cost.py`: time and peak memory of `build` on synthetic runs; its results are in
  docs/method.md, Section 8.
- `web/`: Svelte 5, Vite and Tailwind front end. `src/App.svelte` holds the state,
  `src/lib/draw.js` the canvas rendering, `src/lib/mnist.js` the in-browser MNIST
  evaluation, `src/lib/i18n.js` every user-facing string in Portuguese and English.
- `tests/` contains pytest coverage for synthetic populations. `web/tests/` contains
  Node.js tests for the web app. Neither suite needs the run bundle. The UMAP test uses
  a small synthetic array.

## Commands

```bash
pixi install                      # Python environment, from pixi.lock
pixi run lint                     # ruff
pixi run test                     # pytest
pixi run web-install              # npm ci in web/
(cd web && npm test)               # Node.js unit tests
(cd web && npx playwright install --no-shell chromium)
(cd web && npm run test:smoke)     # Desktop and touch smoke tests against the built site
(cd web && npm run test:smoke:update-desktop) # Replace the desktop screenshot intentionally
pixi run web-dev                  # dev server; serves ../site and ../weights if present
pixi run web-build                # web/dist
pixi run neuroevo-vis validate examples/toy-run   # the command, run from src/
```

CI runs actionlint, `pixi run lint` and `pixi run test`. Its package check builds the sdist
and the wheel, installs the wheel into a fresh virtual environment outside the checkout and
runs `neuroevo-vis validate` and `neuroevo-vis build` on the example run of
`examples/make_example_run.py`, checking the output against the schema. Its web check
installs npm dependencies, builds with the data pinned in `data.lock`, and runs the unit and
browser tests. To run the browser tests locally, install Playwright's pinned Chromium and build
with recorded data in `site/data`. The smoke suite exercises desktop, iPhone 13 and Pixel 7
viewports in one browser. Set the same `VITE_WEIGHTS_BASE` for the build and smoke command to
include MNIST. Use `weights/` for local weights or the pinned Hugging Face base URL.

Run the desktop screenshot comparison and any baseline update on Ubuntu 24.04, the CI
environment. Run `npx playwright install --with-deps --no-shell chromium` there and install
`fonts-dejavu-core`, `fonts-dejavu-mono` and `fonts-noto-color-emoji` with apt. After building
with the data pinned in `data.lock`, run
`npm run test:smoke:update-desktop` from `web/`, review the change to
`tests/smoke/desktop-1280.png`, and rerun the smoke suite before committing the new image.
The comparison uses a 1280 × 900 viewport at DPR 1 and allows up to 0.1% differing pixels
after Pixelmatch excludes antialiasing and applies its 0.1 color threshold.
When the comparison fails, the test writes the screenshot it took to
`web/test-results/desktop-1280.actual.png`, and CI uploads that folder as the
`smoke-test-results` artifact, kept for seven days. An intended change can take its new baseline
from that artifact; review the image before committing it.

## Data

- `site/`, `weights/` and `site-data.tar.gz` are generated and git-ignored. Never commit
  them. Without `site/data`, the dev server shows the "could not load" state; ask for the
  data or download the release pinned in `data.lock` (`gh release download data-v1` and
  extract into `site/`).
- Regenerating data needs the Zenodo run bundle and `beyond-fitness-curves/src`. Do not
  attempt it in CI or without being asked. `build_data.py` skips runs whose JSON already
  exists (issue #10).
- A change to `core.py` or `export.py` that alters results changes the published data: say
  so in the pull request, and expect a new data release and a new `data.lock`.

## Workflow

- `main` is protected: branch, open a pull request, wait for the CI checks. No force
  pushes, no direct pushes, no rewriting of `v*` tags.
- One topic per pull request; reference the issue (`Fixes #n`).
- **Merging into `main` deploys to staging, not to production.** A merge that touches
  `web/` or `data.lock` publishes the next patch version as a pre-release and deploys it
  to <https://kavinsky-net-staging.web.app/neuroevo-vis> (docs/deploy.md). Production
  changes only through the Promote workflow. Do not merge, and never run Promote, without
  being asked; check a change on its pull request preview or on staging before asking.
- Do not create tags or releases unless asked. Never push to kavinsky.net by hand; its
  sync workflow is the only writer of `public/neuroevo-vis`.

## Writing

- User-facing strings live in `i18n.js` and must exist in both languages.
- README, docs and release notes are read as academic material: formal, precise prose;
  no em or en dashes as punctuation; no claims beyond what the code and data support;
  numbers in the docs must match `site/data` (for example the 208, 196 and 198 supported
  cells of Make Moons SimpleGA).
- Keep the reading limits intact: the field is a regional summary under a projection and
  a cost, not a lineage record, and arrows are not individual trajectories.
