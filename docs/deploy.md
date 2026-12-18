# Release and deploy

The viewer is served at <https://kavinsky.net/population-field> from the folder
`public/population-field` of the [kavinsky.net](https://github.com/zzFernando/kavinsky.net)
repository, which Firebase Hosting deploys from its `main`. Deployment is fully automatic:
**a merge into `main` here that touches `web/` or `data.lock` is live a few minutes
later.** This repository never deploys directly. It publishes a versioned release, and a
workflow in kavinsky.net commits that release to its `main` and deploys it, so the live
state is always one commit in the kavinsky.net history.

## Artifacts

| Artifact | Built by | Where |
|---|---|---|
| Data, `site-data.tar.gz` | a person, locally (`pixi run build-data`, `pixi run pack-data`) | release `data-vN` of this repository |
| Site, `population-field-vX.Y.Z.tar.gz` and `.sha256` | the Release workflow | release `vX.Y.Z` of this repository |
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
2. **Release:** when the merge touches `web/` or `data.lock`, the Release workflow takes
   the latest release, increments the patch number, downloads the pinned data, verifies
   its checksum, builds the site (with `WEIGHTS_BASE` as `VITE_WEIGHTS_BASE`) and
   publishes release `vX.Y.Z` with the tarball and its checksum. Changes elsewhere (docs,
   `core.py`, workflows) release nothing. For a minor or major version, push the tag by
   hand: `git tag -a v1.1.0 -m "v1.1.0" && git push origin v1.1.0`. To release without a
   code change, for example after `WEIGHTS_BASE` changes, run the Release workflow from
   the Actions tab.
3. **Promotion:** the Release workflow dispatches `sync-population-field` in kavinsky.net
   with the new version, using the secret `KAVINSKY_NET_DISPATCH`. The sync downloads
   the release, verifies its checksum, replaces `public/population-field` and commits it
   to `main` as github-actions[bot]. Without the secret, the daily run of the sync
   (06:17 UTC) promotes the latest release instead.
4. **Deploy:** the sync then dispatches the Firebase workflow of kavinsky.net (its own
   commit starts no workflow, because it is pushed with `GITHUB_TOKEN`). That workflow
   runs one production deploy at a time, so the latest `main` always ends up live.
5. **Rollback:** revert the change here; the merge of the revert releases a new patch
   version that deploys itself. A revert in kavinsky.net does not last, because the next
   sync promotes the latest release again. To withdraw a release immediately, mark it as
   a pre-release (`gh release edit vX.Y.Z --prerelease`) and run the sync without a
   version: the previous release becomes the latest and goes live.

Versions follow semantic versioning from the reader's point of view: a patch fixes the
viewer without changing what it shows, a minor adds runs, views or controls, and a major
changes the method or the meaning of what is drawn.

## Preview of a pull request

A pull request that touches `web/`, `data.lock`, `staging/` or the build is deployed by the
Preview workflow to a preview channel `pr-N` of the Firebase Hosting site
`kavinsky-net-staging` (project `kavinsky-net`), which is separate from the production
site. The build is the one a release would produce: the data pinned in `data.lock`,
checksum verified, and `WEIGHTS_BASE` as `VITE_WEIGHTS_BASE`. The files are served under
`/population-field` with the URL rules and cache headers of the production site
(`staging/firebase.json` mirrors `firebase.json` of kavinsky.net), so relative paths and
the trailing-slash handling behave as in production. The viewer's HTML is the one
exception: it is served with `no-cache`, because these environments are redeployed often; the root redirects to the viewer and
every response carries `X-Robots-Tag: noindex`. The workflow comments the channel URL on
the pull request; the channel expires seven days after the last deploy.

Pull requests from forks and from Dependabot receive no secrets and get no preview. Without
the secret `FIREBASE_SERVICE_ACCOUNT_STAGING`, the workflow builds the site and ends with a
warning. The preview is not a required check.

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

- This repository: secret `FIREBASE_SERVICE_ACCOUNT_STAGING`, the JSON key of a service
  account of the project `kavinsky-net` with the roles Firebase Hosting Admin, Firebase
  Authentication Admin, API Keys Viewer and Cloud Run Viewer (the roles that
  `firebase init hosting:github` grants). IAM
  cannot restrict the role to one Hosting site, so the key could also deploy the
  production site; keep it only in this repository's secrets.
- This repository: secret `KAVINSKY_NET_DISPATCH`, a fine-grained personal access token
  limited to the kavinsky.net repository with the permission Actions: read and write.
  It expires; when it does, the release still succeeds with a warning and the daily sync
  deploys it. Renew it with `gh secret set KAVINSKY_NET_DISPATCH --repo zzFernando/neuroevo-vis`.
- This repository: the `main` ruleset requires a pull request and both CI checks, and
  blocks force pushes and deletion; `v*` and `data-v*` tags cannot be moved or deleted.
- kavinsky.net: `main` is not protected, which lets the sync push to it.
