# Staging site

Firebase Hosting configuration of the homologation site `kavinsky-net-staging`
(project `kavinsky-net`), used by `.github/workflows/preview.yml`. The viewer is
deployed under `/population-field`, with the URL rules and cache headers of the
production site (`firebase.json` of kavinsky.net), so that a preview exercises the same
relative paths. One deliberate difference: the viewer's HTML is served with
`Cache-Control: no-cache`, because previews and staging are redeployed often and a cached
page would point to hashed assets that no longer exist. Every response carries
`X-Robots-Tag: noindex`. See docs/deploy.md.
