# mobile/ — Capacitor Android shell
- Own package.json; loads the published site via `server.url`, no web bundle — why: the SSR app cannot be bundled and the web build must stay free of native deps.
- Signing key and password come only from env (`PANU_KEYSTORE`, `PANU_KEY_PASS`), never the repo.
- The only package id is `site.panu.app` (founder's Play Console id), listed in `public/.well-known/assetlinks.json`; never introduce another id.
- Deliver only the signed AAB; bump `versionCode` for every new bundle.
- `assets/adi-registration.properties` holds Google's ownership-verification snippet; keep it. A signed APK is built only when the founder asks for that verification — why: Play Console's ownership check takes an APK, releases take the AAB.
- `PanuBillingPlugin` only lists Play products, launches Google's purchase screen bound to the PANU account/order (obfuscated ids) and reports unconsumed purchases; it never credits, acknowledges or consumes — why: the server alone verifies with Google, credits once, then consumes, so an unverified purchase is auto-refunded by Google.
- Native code is otherwise limited to `PanuNativePlugin` (push registration, Android settings shortcuts, call state, contacts), `PanuMessagingService`/`PanuNotifications` (system notifications, phone ringtone via the calls channel) and `CallActionReceiver`; it calls only PANU public routes with the delivery proof — why: the site stays the single source of account and call logic.
- Firebase uses `android/app/google-services.json`; validate its Android app id, package and project with `python3 -B -m unittest discover -s mobile/tests` before release — why: a Web app id or another package cannot configure the native messaging client.
