# Release and deploy

The viewer is served at <https://kavinsky.net/neuroevo-vis> from the folder
`public/neuroevo-vis` of the [kavinsky.net](https://github.com/zzFernando/kavinsky.net)
repository, which Firebase Hosting deploys from its `main`. There are three environments:

| Environment | URL | Receives |
|---|---|---|
| Preview | `https://kavinsky-net-staging--pr-N-<hash>.web.app/neuroevo-vis`, commented on the pull request | every pull request that touches the viewer, before the merge |
| Staging | <https://kavinsky-net-staging.web.app/neuroevo-vis> | every release, right after a merge into `main` that touches `web/` or `data.lock` |
| Production | <https://kavinsky.net/neuroevo-vis> | the release promoted by hand with the Promote workflow |

Preview and staging are the Firebase Hosting site `kavinsky-net-staging` of the project
`kavinsky-net`, separate from the production site. **A merge into `main` does not reach
production;** it publishes a pre-release and deploys it to staging. This repository never
deploys production directly: the Promote workflow marks a release as the latest, and a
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
   requests. The Preview workflow deploys the pull request to its own preview channel
   (below).
2. **Release:** when the merge touches `web/` or `data.lock`, the Release workflow takes
   the highest `v*` tag, increments the patch number, downloads the pinned data, verifies
   its checksum, builds the site (with `WEIGHTS_BASE` as `VITE_WEIGHTS_BASE`; an empty
   variable fails the build) and publishes **pre-release** `vX.Y.Z` with the tarball and
   its checksum. The build runs with a read-only token; a separate job publishes. When
   the highest release tag points to a descendant of the run's commit, a fresh build
   attempt exits successfully as superseded and skips publishing and staging.
   Otherwise, a re-run can republish the version already tagged at its commit. The publish
   job retries GitHub operations up to three attempts and checks the tag's commit before
   replacing assets of an existing release. Changes elsewhere (docs, `core.py`,
   workflows) release nothing. For a minor or major version, push the tag by hand on a
   commit of `main`: `git tag -a v1.1.0 -m "v1.1.0" && git push origin v1.1.0`. To
   release without a code change, for example after `WEIGHTS_BASE` changes, run the
   Release workflow on `main` from the Actions tab.
3. **Staging:** the same build is deployed to the live channel of `kavinsky-net-staging`
   (GitHub environment `staging`). Check it at
   <https://kavinsky-net-staging.web.app/neuroevo-vis>; its `VERSION` file names the
   release.
4. **Promotion:** run the Promote workflow (Actions tab, input `version`; empty means the
   newest `v*` release). It verifies the tarball checksum, marks the release as the latest
   and dispatches `sync-population-field` in kavinsky.net with that version, using the
   secret `KAVINSKY_NET_DISPATCH`. The sync downloads the release, verifies its checksum,
   replaces `public/neuroevo-vis` and opens or updates the pull request
   `sync/neuroevo-vis` in kavinsky.net. Without the secret, or if the dispatch fails,
   the daily run of the sync (06:17 UTC) opens that pull request for the latest release
   instead; to open it at once, dispatch the sync by hand:
   `gh workflow run sync-population-field.yml --repo zzFernando/kavinsky.net -f version=vX.Y.Z`. The job runs in the GitHub environment `production`, which can require a
   reviewer, and its summary lists the next two steps.
5. **Deploy:** merge the pull request `sync/neuroevo-vis` in kavinsky.net. Its merge
   to `main` starts the Firebase workflow of kavinsky.net, which runs one production
   deploy at a time, so the latest `main` always ends up live. Production's `VERSION`
   file then names the release.
6. **PyPI:** when <https://kavinsky.net/neuroevo-vis/VERSION> names the release, run
   the PyPI workflow (`pypi.yml`) with `version` set to its tag and `kind` set to `final`.
   It checks that the tag is a promoted release and that production serves it, builds the
   viewer of the package (`npm ci` and `npm run build:package` in `web/`), builds the sdist
   and the wheel from the tag with `NEUROEVO_VIS_REQUIRE_VIEWER=1`, so that a build without
   the viewer fails, checks that their version is the tag, and publishes them to
   <https://pypi.org/project/neuroevo-vis/> by trusted publishing, in the GitHub
   environment `pypi`. Only promoted releases reach PyPI as final versions. A change to the
   package alone creates no release (step 2), so it is published with the next promoted
   release. Before promoting, a staging release can be published as a release candidate:
   run the PyPI workflow with `version` set to its tag and `kind` set to `rc`. It
   publishes `<version>rcN`, where N is one more than the candidates of that version
   already on PyPI, from the same commit. pip installs a candidate only when asked
   (`pip install --pre neuroevo-vis`, or `neuroevo-vis==<version>rcN`). Every version of the
   package, candidate or final, serves the viewer built into it with `neuroevo-vis view`, so
   the command no longer depends on the viewer deployed to staging or production; a hosted
   viewer is used only with `--viewer`. The built viewer holds no published runs and no
   weights, and adds a few hundred kilobytes to the wheel.
7. **Rollback:** promote the previous version (Promote with `version` set to it) and
   merge the pull request that the sync opens for it in kavinsky.net. It becomes the latest
   release, so the daily sync keeps proposing it. PyPI keeps every published version; a
   faulty one can be yanked on PyPI, and the fix is published with the next promotion. Version numbers are never
   reused, because the next release follows the highest tag. Revert the faulty change
   here as usual; its release goes to staging and waits for promotion.

Pre-releases are never "latest" on GitHub, so the daily sync of kavinsky.net cannot propose
a version that was not promoted.

Versions follow semantic versioning from the reader's point of view: a patch fixes the
viewer without changing what it shows, a minor adds runs, views or controls, and a major
changes the method or the meaning of what is drawn.

## Asset paths

The viewer is served at `/neuroevo-vis` without a trailing slash, so a relative asset
path would resolve against the host root in the browser's preload scanner, which runs before
the inline script of `web/index.html` inserts its `<base>` element. The release and preview
builds therefore pass `base: /neuroevo-vis/` to the `build-site` action, which sets
`VITE_BASE` and makes Vite emit absolute asset URLs. Data and weights keep relative URLs and
still resolve through the `<base>` element. Local builds, `vite dev`, `vite preview` and the
smoke tests leave `VITE_BASE` unset and serve at `/`. A host that serves the release build
under another prefix must set `base` to that prefix. The viewer of the Python package is a
separate build (`vite build --mode standalone`, `npm run build:package`) with relative
URLs, written to `src/neuroevo_vis/viewer/`; it is not deployed to Firebase.

## The former path

The viewer was first published at `/population-field` and moved to `/neuroevo-vis` to match
the package name. The old path remains served as a permanent redirect (HTTP 301) that keeps
the rest of the URL and the query string: `/population-field` and `/population-field/**`
lead to the same path under `/neuroevo-vis`, and the browser carries a `#run=` or `#url=`
fragment across the redirect. The rule is in `firebase.json` of kavinsky.net for production
and in `staging/firebase.json` for staging and previews, and it must not be removed. Packages
already installed (neuroevo-vis 1.0.72 and earlier) open `/population-field` by default, and
links shared before the move use that path, so both would break without it.

The release assets keep the name `population-field-vX.Y.Z.tar.gz`, and the sync workflow of
kavinsky.net keeps the name `sync-population-field.yml`, because the Promote workflow, the
sync and every earlier release refer to them by name. A release built before the move has
absolute asset URLs under `/population-field/`; promoted into `public/neuroevo-vis`, it still
loads, with each asset request answered by the redirect. The PyPI workflow reads `VERSION` at
the new path and, if that is not yet served, at the old one, so a final publish of such a
release is not blocked.

**Order.** Merge the kavinsky.net pull request that moves the folder and adds the redirect
first, and let its deploy finish. Then merge this pull request. The first release made from
it deploys staging at the new path, and its promotion writes `public/neuroevo-vis`, which
production already serves.

## Recovering staging after a failed release

If a release or staging deployment fails and staging is behind, open **Actions**,
select **Release**, choose **Run workflow**, and select the `main` branch. This publishes
a new patch pre-release from the current tip of `main` and deploys it to staging. Check
the staging viewer's `VERSION` file once the run completes.

## Preview of a pull request

A pull request that touches `web/`, `data.lock`, `staging/` or the build is deployed by the
Preview workflow to a preview channel `pr-N` of the Firebase Hosting site
`kavinsky-net-staging` (project `kavinsky-net`), which is separate from the production
site. The build is the one a release would produce: the data pinned in `data.lock`,
checksum verified, and `WEIGHTS_BASE` as `VITE_WEIGHTS_BASE`. The files are served under
`/neuroevo-vis` with the URL rules and cache headers of the production site
(`staging/firebase.json` mirrors `firebase.json` of kavinsky.net), so relative paths and
the trailing-slash handling behave as in production. The viewer's HTML is the one
exception: it is served with `no-cache`, because these environments are redeployed often; the root redirects to the viewer and
every response carries `X-Robots-Tag: noindex`. The workflow comments the channel URL on
the pull request; the channel expires seven days after the last deploy, and the cleanup job of
the same workflow deletes it when the pull request is closed, because the site holds at most 50
channels and a new pull request gets no preview once they are all in use.

Pull requests from forks and from Dependabot receive no secrets and get no preview. Without
the secret `FIREBASE_SERVICE_ACCOUNT_STAGING`, the workflow builds the site and ends with a
warning. The preview is not a required check.

## Publishing new data

```bash
RUNS=/path/to/beyond-fitness-curves/runs pixi run build-data --force
RUNS=/path/to/beyond-fitness-curves/runs pixi run pack-data        # verifies the data and prints the SHA-256
gh release create data-v2 site-data.tar.gz --latest=false --title "data-v2: ..." --notes "..."
```

`pixi run verify-data` checks the release without writing artifacts. It reads the original
populations from `RUNS`, the run exports from `site/data/` and the MNIST binaries from
`weights/`. It checks index coverage and metadata, field counts and tiers, the documented
Make Moons support counts, and the weight reconstruction error against the quantization
step and scale precision. The packing task runs this verification before creating the archive.

If the MNIST runs changed, upload the new weights to a new folder of the dataset and point
`WEIGHTS_BASE` at the resulting commit:

```bash
mkdir -p hf/data-v2 && cp weights/*.w8.bin hf/data-v2/ && (cd hf/data-v2 && shasum -a 256 *.bin > SHA256SUMS)
uvx --from huggingface_hub hf upload zzfernando/neuroevo-vis-weights hf . --repo-type dataset --commit-message "data-v2"
gh variable set WEIGHTS_BASE --body "https://huggingface.co/datasets/zzfernando/neuroevo-vis-weights/resolve/<commit>/data-v2/"
```

Then update `data.lock` (tag and checksum) in a pull request; its merge releases a new
version to staging, to be promoted as above.
Data releases must not be marked as latest, because the sync workflow deploys the latest
release.

## One-time settings

- This repository: secret `FIREBASE_SERVICE_ACCOUNT_STAGING`, the JSON key of a service
  account of the project `kavinsky-net` (`gh-staging-deploy`) with the roles Firebase
  Hosting Admin, Firebase Authentication Admin, API Keys Viewer, Service Usage Consumer
  and Cloud Run Viewer (those of the production deploy account, without Cloud Functions
  Developer). IAM
  cannot restrict the role to one Hosting site, so the key could also deploy the
  production site; keep it only in this repository's secrets.
- This repository: secret `KAVINSKY_NET_DISPATCH`, a fine-grained personal access token
  limited to the kavinsky.net repository with the permission Actions: read and write.
  It expires; when it does, or while it is not set, Promote still marks the release as the
  latest and warns; the sync then runs by hand (step 4) or on its daily schedule, and
  production changes when its pull request is merged. Renew it with `gh secret set KAVINSKY_NET_DISPATCH --repo zzFernando/neuroevo-vis`.
- This repository: the GitHub environments `staging` and `production`, created by the
  first run of Release and Promote. Add a required reviewer to `production`
  (Settings, Environments) to make each promotion wait for an approval.
- PyPI: the project `neuroevo-vis` trusts this repository's workflow `pypi.yml` in the
  environment `pypi` (a pending publisher until the first upload creates the project). No
  token is stored. The environment `pypi` is created by the first run.
- This repository: the `main` ruleset requires a pull request and both CI checks, and
  blocks force pushes and deletion; `v*` and `data-v*` tags cannot be moved or deleted.
- kavinsky.net: `main` is not protected, which lets the sync push to it.
