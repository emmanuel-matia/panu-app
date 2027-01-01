# PANU LIVE — phase 1, état de validation

## Architecture examinée

Une salle LiveKit par direct, et non un maillage WebRTC entre téléphones. L'hôte et les invités publient vers le SFU ; les spectateurs reçoivent seulement. Les droits de publication restent vérifiés côté serveur par les invitations et les fonctions du panel. Les serveurs ICE et relais sont fournis par LiveKit ; aucun serveur STUN/TURN parallèle n'a été ajouté.

## Causes trouvées dans le code avant correction

- L'hôte rouvrait caméra **et** microphone lors d'un changement de caméra, d'où une perte temporaire de voix possible.
- Le changement de qualité republiait toutes les pistes, alors que LiveKit sait adapter les couches en place.
- La miniature et son envoi devaient finir avant le lancement : blocage évitable sur connexion lente.
- L'hôte analysait visage et segmentation sur chaque image de taille complète, même pendant la diffusion.
- Les coupures complètes demandaient une reprise manuelle ; un retour « online » du spectateur redémarrait aussi une connexion qui fonctionnait encore.
- L'en-tête affichait le total d'abonnés sous le nom, même si le compteur du cœur séparé utilisait déjà les vrais cœurs du direct.
- Des requêtes répétaient les lectures de commentaires/statistiques à chaque réaction.

## Changements

Diffusion multicouche de l'hôte jusqu'à 720×1280, invité jusqu'à 640×480. Dégradation en place vers la couche basse puis son seul ; remontée avec temporisation ; Opus avec DTX/RED et priorité audio. Le réseau n'altère pas le mode économie de données choisi dans le reste de PANU. Micro de l'hôte indépendant du changement de caméra. Reprise LiveKit puis, si nécessaire, reconnexion au même direct avec les pistes de l'hôte gardées. Caméra ouverte avant les ressources secondaires, miniature envoyée après lancement. Analyse locale des effets sur une image réduite avec dernier masque/visage réutilisé. Grille, intervenant et choix manuel au premier plan sans doublon. Cœur = J'aime depuis le début, spectateurs actuels conservés, nouveaux suivis depuis started_at séparés.

## Essais effectués

| Essai | Résultat | Limite de preuve |
|---|---|---|
| Préparation, démarrage, arrêt de l'hôte | Réussi | Caméra et microphone simulés |
| Hôte + 1 invité + spectateur sans compte | Réussi, flux RTP audio et images décodées dans les trois contextes | Navigateurs de la même machine |
| Hôte + 3 invités + spectateur | Réussi, chaque membre reçoit au moins trois flux audio et trois flux vidéo ; le spectateur reçoit les quatre | Pas quatre téléphones physiques |
| J'aime et nouveau suivi | 1 cœur affiché comme 1 J'aime ; 1 nouveau suivi affiché séparément | Comptes temporaires, pas de données de démonstration conservées dans le fil |
| Grille, participant choisi, retour | Réussi sur les participants et le spectateur | Le basculement automatique par la parole reste à vérifier avec de vraies personnes |
| Retourner la caméra | Même identifiant de piste microphone avant/après, audio toujours reçu | Caméra arrière simulée |
| Dégradation vers image basse puis son seul, retour | Réussi sur flux réels | Qualité annoncée forcée dans le navigateur de développement, **pas** débit ou pertes de paquets réellement dégradés |
| Fermeture de la signalisation | Nouvelle connexion de signalisation, caméra non rouverte, images encore reçues | Pas une coupure Internet mobile complète |
| TURN UDP en mode relay forcé | Candidats locaux relay confirmés chez hôte, invité, spectateur, image reçue et signal audio décodé non nul | TCP/TLS non exercés |

## Validation manquante

- Plusieurs appareils Android physiques, frontale/arrière et appareils modestes.
- Jusqu'à dix invités plus l'hôte. La limite et la grille sont conservées/testées dans les tests de règles, mais une transmission réelle avec onze émetteurs n'a pas été réalisée.
- Réseaux réels 2G/3G/4G/5G, pertes de paquets, coupure complète et retour, itinérance Wi-Fi/mobile. Le navigateur ne distingue pas fiablement 4G et 5G ; la qualité effective de la liaison est utilisée.
- Écho réel entre téléphones, synchronisation labiale, longues sessions, rediffusion après adaptation.

**La phase 1 n'est pas déclarée intégralement terminée : la condition multiappareils Android n'est pas satisfaite.**

Aucune migration, suppression de données existantes, nouvelle passerelle, modification de paiement, changement du package Android ou reconstruction d'interface. Les directs d'essai ont été arrêtés via l'application et leurs comptes sont temporaires.
