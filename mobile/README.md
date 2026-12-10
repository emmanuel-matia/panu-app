# PANU — application Android Capacitor (`site.panu.app`)

Enveloppe Android native de PANU générée avec Capacitor. Elle charge l'application publiée
`https://panu.site` (PANU est rendue côté serveur : ses pages ne peuvent pas être copiées
dans l'APK), donc toute mise à jour publiée de PANU apparaît sans nouvelle version Play.

- Identifiant : `site.panu.app` — version 1.1.0 (code 5)
- SDK : cible 36, compilation 37, minimum 26 (Android 8)
- Permissions : Internet, état réseau, caméra, micro, réglages audio, vibration, notifications, appel plein écran, contacts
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

## Notifications et appels (code natif)
- `PanuMessagingService` reçoit les alertes Firebase même application fermée : appel entrant (sonnerie du téléphone,
  Décrocher / Refuser, écran verrouillé), appel manqué, messages regroupés par conversation, autres activités.
- `PanuNativePlugin` inscrit l'appareil au compte connecté, ouvre les réglages Android de PANU (notifications,
  affichage plein écran des appels sur Android 14+), indique si la sonnerie du téléphone est en cours et lit le
  répertoire après autorisation.
- Configuration : `android/app/google-services.json` contient l'identifiant Android fourni par le fondateur
  et la clé publique existante du projet Firebase PANU. La réception doit être vérifiée sur deux téléphones
  après distribution de cette version et publication du site ; une compilation ne prouve pas la livraison FCM.

## Non inclus
- Google Play Billing natif.
