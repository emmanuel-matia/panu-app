# mobile/ — Capacitor Android shell
- Own package.json; loads the published site via `server.url`, no web bundle — why: the SSR app cannot be bundled and the web build must stay free of native deps.
- Signing key and password come only from env (`PANU_KEYSTORE`, `PANU_KEY_PASS`), never the repo.
- The only package id is `site.panu.app` (founder's Play Console id), listed in `public/.well-known/assetlinks.json`; never introduce another id.
- Deliver only the signed AAB; bump `versionCode` for every new bundle.
