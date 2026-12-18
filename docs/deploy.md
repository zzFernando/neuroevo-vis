# Release and deploy

The viewer is served at <https://kavinsky.net/population-field> from the folder
`public/population-field` of the [kavinsky.net](https://github.com/zzFernando/kavinsky.net)
repository, which Firebase Hosting deploys on every push to its `main`. This repository
never deploys directly: it publishes versioned artifacts, and kavinsky.net declares which
version is live. A change reaches production only when a pull request in kavinsky.net is
merged, so the live state is always a commit in git and a rollback is a revert.

## Artifacts

| Artifact | Built by | Where |
|---|---|---|
| Data, `site-data.tar.gz` | a person, locally (`pixi run build-data`, `pixi run pack-data`) | release `data-vN` of this repository |
| Site, `population-field-vX.Y.Z.tar.gz` and `.sha256` | the Release workflow, on a `v*` tag | release `vX.Y.Z` of this repository |
| MNIST weights, `weights/*.w8.bin` | a person, locally (`pixi run build-data`), uploaded with `hf upload` | folder `data-vN/` of the Hugging Face dataset [zzfernando/neuroevo-vis-weights](https://huggingface.co/datasets/zzfernando/neuroevo-vis-weights) |

The weights are about 600 MB, too large for git or for the site tarball. The viewer reads
one individual at a time with an HTTP range request, which the Hugging Face Hub serves
with CORS headers. The repository variable `WEIGHTS_BASE` points to the folder at a fixed
commit of the dataset (`.../resolve/<commit>/data-v1/`), so a release always reads the
same bytes, as `data.lock` does for the data.

The data cannot be built in CI: it needs the Zenodo run bundle, the MNIST loader of
beyond-fitness-curves and several minutes of UMAP per run. It is therefore an input of the
release, pinned by `data.lock` with its tag and SHA-256, in the same way a lock file pins a
dependency. The site tarball contains `web/dist` plus `VERSION` and `BUILD` (version,
commit and data tag).

## Flow

1. **Change:** branch from `main`, open a pull request. CI (`python (lint, tests)` and
   `web (build)`) must pass before merging; `main` accepts changes only through pull
   requests.
2. **Release:** tag the merged `main` with the next version and push the tag:
   `git tag -a v1.1.0 -m "v1.1.0" && git push origin v1.1.0`. The Release workflow
   downloads the pinned data, verifies its checksum, builds the site and publishes the
   GitHub release with the tarball and its checksum. The repository variable
   `WEIGHTS_BASE`, when set, becomes `VITE_WEIGHTS_BASE` in that build.
3. **Promotion:** the workflow `sync-population-field` in kavinsky.net runs daily and on
   demand. It compares the latest `v*` release with `public/population-field/VERSION`
   and, when they differ, opens a pull request that replaces the folder with the verified
   tarball. A specific version can be requested from the Actions tab (input `version`).
4. **Deploy:** merging that pull request deploys through the existing Firebase workflow
   of kavinsky.net.
5. **Rollback:** revert the merge commit in kavinsky.net, or run the sync workflow with
   the previous version.

Versions follow semantic versioning from the reader's point of view: a patch fixes the
viewer without changing what it shows, a minor adds runs, views or controls, and a major
changes the method or the meaning of what is drawn.

## Publishing new data

```bash
RUNS=/path/to/beyond-fitness-curves/runs pixi run build-data   # rm -rf site/data first to rebuild everything
pixi run pack-data                                               # prints the SHA-256
gh release create data-v2 site-data.tar.gz --latest=false --title "data-v2: ..." --notes "..."
```

If the MNIST runs changed, upload the new weights to a new folder of the dataset and point
`WEIGHTS_BASE` at the resulting commit:

```bash
mkdir -p hf/data-v2 && cp weights/*.w8.bin hf/data-v2/ && (cd hf/data-v2 && shasum -a 256 *.bin > SHA256SUMS)
uvx --from huggingface_hub hf upload zzfernando/neuroevo-vis-weights hf . --repo-type dataset --commit-message "data-v2"
gh variable set WEIGHTS_BASE --body "https://huggingface.co/datasets/zzfernando/neuroevo-vis-weights/resolve/<commit>/data-v2/"
```

Then update `data.lock` (tag and checksum) in a pull request and release a new version.
Data releases must not be marked as latest, because the sync workflow promotes the latest
release.

## One-time settings

- kavinsky.net: Settings, Actions, General, "Allow GitHub Actions to create and approve
  pull requests" must be enabled for the sync workflow to open its pull request. GitHub
  holds the Firebase preview workflow of that pull request until a maintainer clicks
  "Approve workflows to run" on it; the preview channel then shows the new version
  before merging.
- This repository: the `main` ruleset requires a pull request and both CI checks, and
  blocks force pushes and deletion; `v*` tags cannot be moved or deleted.
