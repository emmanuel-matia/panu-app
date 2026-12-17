# PANU SPORT
- Source : API-Football (`FOOTBALL_API_KEY`), appelée uniquement par `src/lib/sport.server.ts` ; le navigateur lit la mémoire `sport_matches` via `sport.functions.ts` — why: clé jamais exposée, quota de 100 demandes/jour.
- Toute demande au fournisseur passe par `sport_claim_sync` (délais de `sport-rules.ts`, arrêt à 96/jour) ; aucune tâche planifiée : la mémoire n'est rafraîchie que lorsqu'un visiteur consulte — why: ne pas dépenser le quota sans lecteur.
- L'écran relit la mémoire (1 min avec un match en cours, 5 min sinon) ; cela ne coûte aucune demande au fournisseur.
- Aucune vidéo, aucun classement ni donnée inventée : seul ce que le fournisseur renvoie est affiché.
