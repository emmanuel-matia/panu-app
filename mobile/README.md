# PANU — application Android Capacitor (`site.panu.app`)

Enveloppe Android native de PANU générée avec Capacitor. Elle charge l'application publiée
`https://panu.site` (PANU est rendue côté serveur : ses pages ne peuvent pas être copiées
dans l'APK), donc toute mise à jour publiée de PANU apparaît sans nouvelle version Play.

- Identifiant : `site.panu.app` — version 1.0.0 (code 2)
- SDK : cible 36, compilation 37, minimum 26 (Android 8)
- Permissions : Internet, état réseau, caméra, micro, réglages audio, vibration
- Signature : clé d'envoi PANU existante (`panu-cle-envoi.jks`, alias `panu-upload`), jamais stockée ici

## Recompiler
Outils : Node 22+, JDK 21, SDK Android (plateforme 37, build-tools 37).

```
npm install
npx cap sync android
cd android
PANU_KEYSTORE=/chemin/panu-cle-envoi.jks PANU_KEY_PASS=... ./gradlew bundleRelease assembleRelease
```
Sorties : `android/app/build/outputs/bundle/release/app-release.aab` et `.../apk/release/app-release.apk`.
Augmenter `versionCode` dans `android/app/build.gradle` à chaque envoi sur Google Play.

## Non inclus (nécessite du code natif et des réglages supplémentaires)
- Notifications en arrière-plan : le web push n'existe pas dans une WebView Android ; il faut
  Firebase natif (`google-services.json` pour `site.panu.app`).
- Google Play Billing natif.
