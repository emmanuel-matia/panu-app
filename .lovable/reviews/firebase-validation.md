# PANU — Vérification Firebase, 6 décembre 2026

## Livré
- Inscription FCM confirmée uniquement après stockage serveur, renouvellement à l’ouverture/retour réseau et quotidien lorsque PANU reste ouvert.
- Gestion de plusieurs appareils et désactivation depuis Paramètres → Notifications.
- Événements réels : appels, messages, notifications existantes, mentions et démarrages LIVE.
- Délais ponctuels d’appels non répondus, supprimés à la réponse ou expiration ; aucun contrôle permanent toutes les minutes.
- Journal privé, tableau Administration → Aperçu, acceptation Firebase séparée de réception et ouverture confirmées.
- Destinations autorisées et accusés de réception protégés ; aucun jeton dans l’administration.

## Vérifié
- Connexion PANU liée, format VAPID public valide ; validation FCM HTTP 200 avec validate_only, aucune livraison.
- 23 tests ciblés réussis ; compilation automatique OK.
- Deux comptes jetables : appel audio réellement reçu dans PANU ouvert, refus et message envoyé/relu.
- Deux pages fermées : appel automatiquement enregistré comme manqué, événement push correspondant créé ; tâche de délai retirée (aucune tâche restante).
- Traitement serveur des événements réels de test : statut no_devices, jamais annoncé comme livré.
- Appel non autorisé et faux accusé rejetés HTTP 401.
- Tableau fondateur connecté et accès administration refusé au compte ordinaire.
- Données de test retirées.

## Non confirmé / bloqueurs
- Inscription FCM de Chromium sandbox expirée : aucun appareil inscrit, aucun push livré.
- Le service worker publié est encore l’ancienne version : publication nécessaire avant essais physiques.
- Android physiques non accessibles : arrière-plan, écran verrouillé, navigateur fermé, audio/vidéo entre téléphones et ouverture depuis une vraie notification non vérifiés.
- Activités de compte ne produisant aucun événement PANU existant ne sont pas inventées.
- Réceptions hors connexion non confirmées non comptées ; erreurs visibles, aucune fausse garantie de livraison.

## Après publication — deux Android
1. Ouvrir https://panu.site avec deux comptes qui se suivent, sur Chrome ou PANU installée.
2. Paramètres → Notifications → Activer sur ce téléphone ; autoriser Android/Chrome. Attendre « Appareil inscrit » et vérifier Mes appareils.
3. Vérifier Administration → Aperçu : au moins deux inscriptions actives.
4. Sur B, mettre PANU en arrière-plan ; A appelle B. Toucher la notification et accepter dans PANU.
5. Inverser A/B ; tester audio puis vidéo, et Wi-Fi/données mobiles.
6. Verrouiller B et répéter ; laisser un appel sans réponse puis vérifier notification et historique Manqué.
7. Tester navigateur fermé sans forcer l’arrêt de Chrome ; Android peut suspendre les applications forcées à l’arrêt ou restreintes par batterie.
8. Comparer Acceptées par Firebase / Réceptions confirmées / Notifications touchées. Noter modèle Android, navigateur, heure et résultat exact si échec.
9. Désactiver un appareil dans Paramètres et confirmer qu’il ne reçoit plus d’alertes.

Ne pas déclarer finalisé tant que ces essais de réception ne sont pas concluants.
