# PANU — application Android Capacitor (`site.panu.app`)

Enveloppe Android native de PANU générée avec Capacitor. Elle charge l'application publiée
`https://panu.site` (PANU est rendue côté serveur : ses pages ne peuvent pas être copiées
dans l'APK), donc toute mise à jour publiée de PANU apparaît sans nouvelle version Play.

- Identifiant : `site.panu.app` — version 1.3.1.0 (code 15)
- SDK : cible 36, compilation 37, minimum 26 (Android 8)
- Permissions : Internet, état réseau, caméra, micro, réglages audio, vibration, notifications, appel plein écran, contacts, écriture de fichiers (Android 8 et 9 seulement), photos et vidéos (Android 13+, accès partiel géré sur Android 14+ ; lecture du stockage sur Android 8 à 12)
- Signature : clé d'envoi PANU existante (`panu-cle-envoi.jks`, alias `panu-upload`), jamais stockée ici

## Recompiler
Outils : Node 22+, JDK 21, SDK Android (plateforme 37, build-tools 37).

```
npm install
npx cap sync android
cd android
PANU_KEYSTORE=/chemin/panu-cle-envoi.jks PANU_KEY_PASS=... ./gradlew bundleRelease
```
Sortie : `android/app/build/outputs/bundle/release/app-release.aab` (AAB signé uniquement).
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

## Galerie du Studio
- `PanuGalleryPlugin` lit les albums, photos et vidéos du téléphone dans MediaStore après accord (`status`, `request`, `albums`,
  `list`, `thumb`, `read`) pour l'écran « Nouvelle vidéo ». Lecture seule ; seuls les médias choisis sont remis au Studio.
- Google Play : remplir la déclaration « Autorisations pour les photos et les vidéos » (usage principal : montage vidéo) avant l'envoi.

## Téléchargements et orientation
- `PanuNativePlugin.saveFile*` enregistre un fichier remis par le site dans Films, Images, Musique ou Téléchargements
  (dossier PANU) par MediaStore, relit sa taille avant de confirmer, et `openFile` l'ouvre. Un lien https de
  téléchargement est confié au gestionnaire de téléchargement d'Android.
- Téléphones en vertical ; écrans de 600 dp et plus (tablettes) dans les deux orientations.

## Achat de PANU Coins (Google Play Billing)
- `PanuBillingPlugin` (bibliothèque Google Play Billing 8.3.0) liste les produits publiés, ouvre l'écran de paiement de Google
  lié au compte et à la commande PANU, et retrouve les achats non encore consommés.
- Il ne crédite et ne consomme rien : le site transmet le jeton d'achat au serveur PANU, qui lit l'achat et la commande
  chez Google, crédite une seule fois puis consomme. Sans accès Google côté serveur ni moyen « Google Play » vérifié,
  aucun achat n'est proposé.
