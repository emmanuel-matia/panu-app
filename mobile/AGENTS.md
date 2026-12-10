# mobile/ — Capacitor Android shell
- Own package.json; loads the published site via `server.url`, no web bundle — why: the SSR app cannot be bundled and the web build must stay free of native deps.
- Signing key and password come only from env (`PANU_KEYSTORE`, `PANU_KEY_PASS`), never the repo.
- The only package id is `site.panu.app` (founder's Play Console id), listed in `public/.well-known/assetlinks.json`; never introduce another id.
- Deliver only the signed AAB; bump `versionCode` for every new bundle.
- `assets/adi-registration.properties` holds Google's ownership-verification snippet; keep it. A signed APK is built only when the founder asks for that verification — why: Play Console's ownership check takes an APK, releases take the AAB.
- Native code is limited to `PanuNativePlugin` (push registration, call state, contacts), `PanuMessagingService`/`PanuNotifications` (system notifications, phone ringtone via the calls channel) and `CallActionReceiver`; it calls only PANU public routes with the delivery proof — why: the site stays the single source of account and call logic.
- Firebase needs `android/app/google-services.json` for `site.panu.app`; without it the build still succeeds and the plugin reports push as unavailable.
