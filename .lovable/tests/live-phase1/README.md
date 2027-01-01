# Essais LIVE — 1 janvier 2027

Les scripts pair.py, group.py et relay.py correspondent aux essais de la demande ; ils ne sont pas exécutables en production.

1. Copier les scripts dans un répertoire `/tmp/browser/live`.
2. Créer des comptes d'essai temporaires avec la commande de connexion d'essai Lovable, puis ouvrir `signed_in_context` et sauvegarder leur `storage_state` sous `/tmp/browser/live` uniquement (host.json, g1.json, g2.json, g3.json). Ne jamais les ajouter au projet ni afficher leurs jetons.
3. Lancer pair.py (hôte, un invité, spectateur), group.py (hôte, trois invités, spectateur) ou relay.py (hôte, invité, spectateur via TURN UDP). Chaque script démarre un direct réel ; il le termine par le bouton de l'application à la fin et aussi en cas d'échec.
4. Les images et microphones sont ceux de Chromium `--use-fake-device-for-media-stream`. Les pistes, le serveur de diffusion, les invitations, commentaires, cœurs et suivis sont réels. Ce ne sont pas des essais sur Android.
5. Le test d'adaptation force la qualité annoncée via `window.__panuLiveNet` (développement seulement), pas les paquets WebRTC. Ne pas le présenter comme un essai réseau 2G/3G/4G.
6. Les tests de règles automatisés vivent dans `src/lib/live-network-rules.test.ts` et les tests existants `live-*.test.ts`.

Résultats et limites : `.lovable/reviews/live-phase1.md`.
