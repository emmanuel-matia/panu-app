# Parcours « Nouvelle vidéo » façon CapCut (31 déc., 22 h 30)
- [x] Galerie de sélection (albums disponibles, onglets, sélection numérotée, aperçu, ordre, retrait, « Suivant »), Studio réorganisé (fermer, recherche d'outil, qualité, Exporter ; plein écran, volume, retour / avance de 5 s, annuler / rétablir ; six rubriques), réglages d'export (résolution, 24 / 30 images/s, qualité), « Enregistrer sur le téléphone » et « Publier sur PANU ». Essayé à l'écran en 390 px : deux vidéos et une photo, montage de 11 s exporté (480p, 24 images/s demandées, 19 obtenues sur la machine d'essai), fichier enregistré, formulaire de publication ouvert.
- [ ] Galerie complète du téléphone avec ses albums dans PANU : demande une autorisation Android, une déclaration à Google Play et une nouvelle version de l'application — question posée au fondateur. En attendant, la galerie d'Android s'ouvre depuis PANU.
- [ ] Absents, non simulés : 2K et 4K (le moteur s'arrête à Full HD), UHD par IA (aucun service d'agrandissement vidéo branché), rotation de la séquence principale (la rotation existe pour les superpositions, textes et stickers), sous-titres automatiques.
- [ ] Non essayé : vrai téléphone Android, publication réelle jusqu'au profil (non faite pour ne pas publier une vidéo d'essai sur le compte du fondateur), plein écran, export en Full HD.
- [ ] Le rappel « Faites sonner ce téléphone » recouvre le bas de la galerie tant qu'il n'est pas fermé (autre module, à décider par le fondateur).

# Bibliothèque musicale « Ajouter un son » (31 déc., nuit)
- [x] Depuis la caméra et depuis l'outil Audio du Studio : onglets Pour toi / Favoris / Illimité / Tes sons, recherche, écoute, favoris, sélection, barre du son actuel (Découper, Favoris, Supprimer avec confirmation), import d'un son local, extraction du son d'une vidéo, découpage sur forme d'onde. Essayé à l'écran (485 et 390 px) : 12 sons recommandés et 24 au catalogue (tous réellement publiés), favori retrouvé après rechargement puis retiré, son de 6 s réellement extrait d'une vidéo, extrait de 3 s découpé, son présent dans la vidéo filmée (caméra simulée), son publié posé comme piste du Studio.
- [ ] Sons personnels (« Tes sons ») gardés sur l'appareil, rattachés au compte : ils ne suivent pas le membre sur un autre téléphone. Les synchroniser demanderait une nouvelle table et du stockage — à autoriser par le fondateur.
- [ ] Non essayé : vrai téléphone Android (sélecteurs de fichiers, extraction d'une longue vidéo, mémoire), export d'un montage avec un son de la bibliothèque, vidéo MOV d'iPhone.
- [ ] Limites : la moitié des sons publiés n'ont ni pochette ni durée enregistrée (la durée s'affiche à l'écoute) ; « Pour toi » suit le classement des tendances, pas les goûts de chaque membre ; vidéo source de 100 Mo au plus, son extrait de 5 minutes au plus ; l'ancien bloc « Ajouter un son » des écrans de publication (`AudioImport`) n'est pas remplacé.

# PANU Studio — phase 2 moteur (31 déc.)
- [x] Inventaire réutilisé ; moteur Canvas 2D / Web Audio / MediaRecorder conservé, aucun écran supplémentaire, aucune migration ni service payant. Les listes CURRENT_* gardent les commandes actuelles : nouvelle connexion générale aux écrans non commencée.
- [x] Bibliothèque professionnelle : index des 15 familles demandées, 102 effets conservés et 7 rendus supplémentaires. Paramètres et rendu utilisés par le même moteur (pas par une seconde application).
- [x] 35 transitions : durée, intensité et sens lorsqu’ils ont un effet réel ; transitions 3D en perspective, lumière, cinéma et dynamiques ; aperçu au curseur, lecture et export.
- [x] 43 sons synthétisés sur l’appareil en 10 familles, fichiers WAV standard du projet ; écoute avant ajout, arrêt/changement et volume via SfxPreview ; position, durée, découpe, fondus, images clés et export via les pistes audio existantes.
- [x] Couleurs : teinte, ombres, hautes lumières, netteté, vignetage ; filtres supplémentaires ; comparaison originale à l’aperçu uniquement. Courbes natives testées, repli pixel testé (source plafonnée à 160/320 px sur un ancien navigateur).
- [x] Textes : dégradés, contours et ombres réglables, lueur néon, relief extrudé, espacement, polices système, entrée lettre à lettre, nouvelles entrées/sorties et boucles ; dessin, sauvegarde et export dans le moteur existant.
- [x] Fond vert : reflet réglable, rognage des contours, pipette et détection de couleur de fond ; fond photo/vidéo par les calques existants. Masque dessiné normal/inversé/bord progressif testé ; le contour est composé avec un tampon alpha entier.
- [x] Images clés : volume des sons, séquences et calques, intensité des effets de séquence et de bibliothèque ; courbes, conservation de la valeur à la coupe, enregistrement et restauration. Les images clés de position, échelle, rotation et opacité d’origine restent en service.
- [x] Corrections : séquence déplacée vers une nouvelle piste recule si nécessaire pour rester visible en entier ; même correction pour le déplacement en superposition ; ajout d’une superposition à la fin recule le curseur dans sa plage pour dessiner le masque ; transitions aussi visibles au curseur.
- [x] Stabilisation : association aux horodatages des images réellement décodées + copie de l’image présentée. Vidéo synthétique 640×480 à 30 i/s : 90 images d’aperçu, écart médian 14,52 → 1,41 px, 95e percentile 26,61 → 2,24 px ; 78 images exportées, médiane 1,50 px, 95e percentile 2,69 px, aucune image à plus de 20 px ; recadrage 1,081×. Analyse 3,24 s et export 3,01 s pour 3 s de média sur la machine d’essai.
- [x] Validation : 842 tests (82 fichiers) ; pixels contrôlés pour les 35 transitions avec durée/intensité/sens, 7 nouveaux effets et 16 anciens, 10 réglages de couleur, 11 habillages, fond vert, masque et comparaison ; 43 WAV décodés ; lecteur de sons, piste déplacée et masque à la fin exercés dans le Studio.
- [x] Export composé final : 4,04 s, 640×480, MP4 VP9 + Opus, 294 644 octets, ~23,6 i/s ; couleurs, transition cube, texte extrudé/dégradé/vague, fond vert/masque animé, piste vidéo réduite, glow et son avec images clés. Projet enregistré puis rouvert dans l’écran existant. Export de stabilisation ~26,1 i/s. Pas de garantie de 30 i/s avec MediaRecorder.
- [x] Notes et tests de régression sauvegardés : `src/lib/studio-phase2.md` et `.lovable/tests/studio-phase2/` ; compilation sans erreur.
- [ ] Non vérifiable ici : téléphone Android physique et vidéo réellement filmée à la main. Stabilisation translation seulement, fond vert plafonné à 480 px, polices selon l’appareil, transitions sur la piste principale seulement, sons de nature synthétiques. Voir le rapport pour les limites.
- [x] Intégration aux écrans (31 déc., soir, demandée par le fondateur) : transitions par familles avec intensité et sens, tous les filtres et cinq réglages de couleur, polices, habillage des textes, animations et boucles, effets sonores avec écoute, points de volume, sept effets supplémentaires dans la bibliothèque, reflets et contour du fond vert.
- [x] Raccordé ensuite (31 déc., 21 h) et essayé à l'écran : points de volume des séquences, points d'intensité des effets de séquence et de la bibliothèque, détection et pipette du fond vert, décalage de l'ombre et couleur du relief des textes, durée d'un effet sonore (son refabriqué). Points de volume d'une superposition vidéo : raccordés, non essayés à l'écran.
- [ ] Arrêté à la demande du fondateur (31 déc.) : correction des rotations dans la stabilisation, transitions sur les pistes supplémentaires. Constaté pendant la mesure, non corrigé : un montage de photos sans aucun son a donné sur la machine d'essai une vidéo de 0,6 s au lieu de 4 s ; export 720p à 11–13 images/s sur cette machine (sans carte graphique).

# PANU Effect Studio — phase 1B (30 déc.)
- [x] Vitesse progressive (courbe, six préréglages, points réglables), lecture inversée (20 s au plus, son compris), stabilisation (trois niveaux, intensité, recadrage affiché), suivi d'un objet, suivi des mains et du visage (texte, sticker ou superposition accrochés), flou de mouvement (directionnel, radial, dynamique), six distorsions, parallaxe 3D à deux plans, masque dessiné (contours, bord, taille, position, animation, inversion), rythme (tempo, repères, coupes calées, zoom / flash / secousse), trois pistes vidéo supplémentaires. Essayé dans le navigateur à 485 px avec enregistrement, réouverture et export ; nouveaux outils sans débordement à 320, 360 et 412 px ; 794 tests.
- [x] Essais refaits le 30 déc. au soir (travail enregistré dans l'historique ; captures et vidéos dans les Fichiers, dossier « PANU Effect Studio — phase 1B ») : courbe « Héros » retrouvée à la réouverture et exportée (5,1 s) ; lecture inversée exportée (5,9 s) ; suivi d'un objet sur 6,1 s avec sticker accroché, flous directionnel, radial et dynamique, six distorsions ; parallaxe sur une photo avec personne, piste vidéo supplémentaire en cadre réduit, masque dessiné animé, tempo de 120 détecté et effet Zoom sur le rythme ; sticker sur l'index, la paume et le visage ; cinq nouveaux outils sans débordement à 320, 360 et 412 px.
- [x] Décalages de stabilisation repris en phase 2 : horodatages et copie de l’image décodée ; nouvelle mesure d’aperçu/export ci-dessus. Les résultats du 30 déc. étaient partiels ; ce correctif est vérifié sur une vidéo synthétique, pas sur un vrai téléphone.
- [ ] Fluidité de l'export sur la machine d'essai (sans carte graphique) : 8 à 12 images par seconde avec courbe de vitesse, parallaxe ou suivi des mains ; 27 images par seconde avec la stabilisation seule. À mesurer sur un vrai téléphone.
- [x] Deux défauts du 30 déc. corrigés et essayés : séquence entièrement visible dans la nouvelle piste, curseur ramené dans la superposition ajoutée en fin de montage pour dessiner son masque.
- [ ] Non essayé : vrai téléphone Android (durée des analyses, fluidité du suivi des mains et des distorsions animées), vidéo réellement filmée à la main (la vidéo d'essai tremblait artificiellement), parallaxe sur une photo sans personne à l'écran, masque dessiné accroché à un objet.
- [ ] Limites connues : stabilisation sans correction des rotations ; suivi d'objet sur la piste principale seulement ; « Remettre à l'endroit » seulement pendant la session (ensuite, nouvelle inversion) ; transitions sur la piste principale seulement ; rythme analysé sur les sons importés, pas sur le son d'une vidéo.
- [ ] Le rappel « Faites sonner ce téléphone » recouvre le bas des outils du Studio tant qu'il n'est pas fermé : à décider par le fondateur (autre module).

# PANU Effect Studio — phase 1 (30 déc.)
- [x] Moteur : images clés multiples avec six courbes (calques, textes, stickers), fond vert, neuf modes de fusion, cinq masques, écran partagé (2, 3, 4 cases), flou et lueur de calque, quatre transitions (balayage, masque en cercle, flou, glitch), arrêt sur image, réverbération. Essayé à l'écran (485 px) et dans la vidéo exportée : fond vert, images clés, masques, balayage, masque en cercle, son.
- [x] Modèles réutilisables : outil « Modèle » (médias remplaçables ou fixes), « Mes modèles », « Utiliser ce modèle » avec remplacement par une photo et une vidéo ; animations, transitions, calques et son conservés (vérifié dans le projet enregistré).
- [x] Projet de démonstration : trois photos, deux calques, images clés, fond vert, deux transitions, piste audio ; enregistré, rouvert, modifié, exporté (12 s, image et son).
- [x] Compléments de la phase 1 réalisés en phase 1B ; voir ses essais et la reprise de stabilisation/pistes/masques en phase 2.
- [ ] Partage des modèles entre comptes : demande une nouvelle table et du stockage — attend l'autorisation du fondateur.
- [ ] Non essayé : vrai téléphone Android (fluidité du fond vert sur vidéo), transition glitch dans un export, fond vert sur une vidéo filmée.

# Bibliothèque d'effets du Studio (29 déc.)
- [x] Étape 1 : outil « Effets » du Studio de montage — 102 effets, 11 rubriques + Mes favoris, recherche, vignettes réelles, essai dans l'aperçu, intensité, pose sur la timeline (déplacer, durée, remplacer, scinder, dupliquer, supprimer), enregistrement du projet, export. Essayé à l'écran (412 et 485 px) sur une vidéo : 100 effets modifient l'image ; export contrôlé avec « Quatre portraits ».
- [ ] « Souffle de feu » et « Pluie de bisous » : se déclenchent bouche ouverte ; non essayés sur une vraie bouche ouverte (vignette seulement).
- [ ] Essais sur de vrais téléphones Android et iPhone (fluidité du suivi, export avec effets de corps) : à faire par le fondateur après publication.
- [ ] Non réalisables sans service externe payant : vieillissement du visage, déformations avancées ; suivi des mains non branché. À décider par le fondateur.
- [x] Étape 2 (29 déc.) : bibliothèque dans la caméra PANU existante — effets en direct, intensité, favoris communs, photo et vidéo avec l'effet, changement d'effet sans quitter, « Ouvrir dans le Studio de montage ». Essayé avec une caméra simulée (412 et 485 px) : 93 effets sur 102 changent nettement l'image, 7 effets de visage discrets la changent peu, 2 attendent une bouche ouverte.
- [x] Étape 3 (30 déc.) : caméra refaite selon la maquette du fondateur — haut (fermer, « Ajouter un son », retourner), colonne Flash / Minuterie / Disposition / Micro / Retouche / Téléprompteur + flèche (Texte, Zoom), barre PHOTO · 15 s · 60 s · 10 min, Galerie, déclencheur, deux bulles d'effets rapides, « Effets », onglets CAMÉRA / CRÉER. Essais avec caméra simulée (412, 320, 360, 800 px, tablette horizontale) : 102 effets ouverts, filtres d'origine, disposition, téléprompteur qui défile, son présent dans la vidéo enregistrée, zoom, texte, photo avec éclair d'écran, retournement.
- [ ] Caméra sur vrai téléphone Android : cadrage (format natif du capteur demandé), flash matériel, caméra arrière, son dans la vidéo et écho micro — à essayer par le fondateur après publication.
- [ ] Ensuite, après validation du fondateur : modèles de montage, gestion par le fondateur (activer, tendance, premium, statistiques), finitions du Studio (sous-titres automatiques, GIF, masques, fond vert, images clés, transitions, fondus, modèles partageables).

# Filigrane PANU et partage multiplateforme (27 déc.)
- [x] Logo et nom PANU incrustés dans les exports du Studio de montage, les clips, les images et vidéos PANU IA publiées ou téléchargées ; fichiers importés jamais marqués. Essayé : vidéo verticale et horizontale, image horizontale, carrée et verticale, export du Studio.
- [x] Export sans filigrane réservé aux abonnés Premium et Pro pour leurs propres créations (réponse du fondateur).
- [x] Menu de partage vidéo : Facebook, TikTok, YouTube, Messenger, WhatsApp, lien, autres applications. Essayé à l'écran : Facebook (adresse), YouTube (lien copié), TikTok (vidéo préparée avec logo, remise par téléchargement et page TikTok ouverte).
- [x] Aperçus de liens : les vidéos publiques annoncent une vraie vidéo (adresse, type, durée, miniature). Vérifié sur l'aperçu local ; non vérifié avec l'outil de Facebook (le site doit d'abord être publié).
- [x] Application Android version 11 compilée et signée (envoi direct vers TikTok / YouTube). Non installée sur un téléphone.
- [ ] Essais sur de vrais téléphones Android : partage vers TikTok, YouTube, Messenger ; attend l'installation de la version 11 par le fondateur.
- [ ] Publication directe sur un compte TikTok ou une chaîne YouTube sans passer par leurs applications : attend un compte développeur TikTok approuvé et un projet Google autorisé pour YouTube, à créer par le fondateur.
- [ ] Anciennes vidéos PANU IA déjà publiées : le logo est ajouté au téléchargement et au partage, pas dans le lecteur PANU ni dans l'aperçu Facebook.

# PANU Assistant IA indépendant (25 déc.)
- [x] Assistant séparé des crédits : questions, dictée et écoute gratuites, même avec 0 crédit ; Studio IA et ses tarifs inchangés. Essayé à l'écran avec le compte du fondateur (0 crédit) : question, réponse, reprise, renommage, plein écran, suppression ; solde et historique des crédits inchangés.
- [x] Bouton flottant déplaçable et fenêtre de conversation sur les pages principales, aide selon la rubrique.
- [x] Rubrique « PANU Assistant IA » du fondateur : ouverture, limites par heure et par jour, modèle, membres actifs, conversations, consommation par fournisseur. Limites et fermeture contrôlées en base (essai annulé).
- [ ] Non essayés à l'écran : écoute d'une réponse, dictée au micro, bouton Désactiver.
- [ ] Coût en argent par fournisseur : non affiché, les fournisseurs ne le transmettent pas ; seuls les volumes sont suivis.

# Trésorerie PANU et système financier (22 déc.)
- [x] Rubrique « Trésorerie et revenus PANU » du fondateur : total des commissions, solde disponible, en attente, historique des commissions avec références, retrait des revenus de PANU, historique des retraits. Affichage essayé à l'écran en 412 px ; retraits et suspension essayés à blanc en base (annulés).
- [x] Gains de cadeaux disponibles sans délai (70 % / 30 %) pour les cadeaux reçus à partir du 22 déc. ; anciens gains inchangés, libérés à la fin de leurs 7 jours (réponse du fondateur). Suspension d'une transaction suspecte par le fondateur.
- [x] Retrait des gains de cadeaux sans minimum d'abonnés, de vues ni de territoire. Téléphone et e-mail vérifiés conservés (réponse du fondateur) : presque aucun compte ne peut demander un retrait tant que les SMS ne sont pas ouverts.
- [x] Retraits : approuver, bloquer, débloquer, lancer le paiement, confirmer, refuser ; versements le 15 et le dernier jour du mois.
- [x] Packs : le prix s'enregistre avec le pack, un pack actif sans prix est refusé, l'administration indique « En boutique » ou « Sans prix ».
- [ ] Sept packs actifs n'ont pas de prix et restent absents de la boutique (2500, 5000, 10000 PANU Coins, PANU FOULE, REINE PANU, PANU CERTIFIÉ, PANU MATIA) : attend leurs prix, à saisir par le fondateur dans Gestion des Coins → Packs.
- [ ] Parcours complet avec un vrai paiement d'un membre et un vrai retrait : non fait (aucun paiement réel de membre possible aujourd'hui).

# PANU MAGIC (21 déc.)
- [x] Bouton « PANU MAGIC ✨ » dans l'en-tête de l'accueil, bannière fermable en haut du fil, espace PANU MAGIC regroupant les outils IA existants, écran Créer réservé à la création et à la publication. Essayé à l'écran en 360, 412 et 1280 px.
- [x] Module vidéo : texte vers vidéo et image vers vidéo, formats 9:16 / 16:9, durée 5 ou 10 s, coût affiché, progression, aperçu, « Régénérer », « Télécharger », « Publier sur PANU », liste « Mes vidéos IA ». Refus pour crédits insuffisants et photo manquante essayés à l'écran.
- [ ] Génération réelle d'une vidéo : impossible le 21 déc. — Magic Hour (65 crédits, 120 nécessaires), Google Gemini (quota vidéo à zéro), OpenRouter (solde nul). Attend la recharge d'un de ces comptes par le fondateur ; refaire ensuite un essai complet (texte et image), y compris aperçu, enregistrement et publication.
- [ ] Sous-titrage : outil inexistant, affiché « Bientôt ».

# Audience et fréquentation (21 déc.)
- [x] Rubrique du fondateur : quatre cartes cliquables (Visiteurs, Membres inscrits, Utilisateurs actifs, Visiteurs uniques), pages détaillées avec recherche, pays, période, statut, pages, actualisation automatique (30 s) et manuelle, bouton Retour. Enregistrement réel des visites (membres par compte, anonymes par identifiant pseudonyme). Essayé à l'écran en 503 et 360 px avec le compte du fondateur ; refus d'un membre ordinaire contrôlé en base.
- [x] Présence « en ligne » réparée (elle n'était jamais enregistrée).
- [ ] Textes officiels Confidentialité et Cookies : mention de cette mesure d'audience propre à PANU, à valider par le fondateur.
- [ ] Pays des visiteurs : non essayé (visible seulement sur le site publié).

# Profil officiel (20 déc., nuit)
- [x] Nouvelle présentation pour tous les comptes : en-tête PANU, couverture et photo avec boutons caméra et recadrage, identité, pays seul, catégorie principale avec liste des autres, quatre compteurs réels (dont J'aime reçus), onglets Publications / Photos / Reels / Stories, grand bouton Créer avec son menu, accès Espace Créateur. Essayé à l'écran en 503 et 360 px avec le compte du fondateur et sans connexion.
- [x] Catalogue de catégories (13 groupes, recherche, quatre au plus), catégorie personnalisée validée par l'équipe dans l'Espace Fondateur (Modération), type de compte à l'inscription et dans « Modifier le profil », pays détecté modifiable. Règles contrôlées en base dans un essai annulé ; l'enregistrement réel depuis le formulaire et le remplacement réel d'une photo n'ont pas été faits sur le compte du fondateur.
- [ ] Paramètres et fonctionnalités propres à chaque type de compte : rien ne diffère encore entre les quatre types.
- [ ] « Créer un modèle » : affiché « Bientôt », l'outil pour les membres n'existe pas (voir Studio de création, étape 5).
- [ ] Listes d'abonnés et de suivis d'un autre profil : visibles seulement par le propriétaire ; un réglage de confidentialité reste à décider.
- [ ] Informations professionnelles supplémentaires (au-delà du site et des liens) : à préciser par le fondateur.

# Sources de monétisation (20 déc., soir)
- [x] Trois groupes (automatique, fondateur, en développement) avec l'état réel de chaque source pour le compte, et compteur global dans l'Espace Créateur. Essayé à l'écran en 503 px.
- [x] Interrupteurs du fondateur par créateur et par source (Espace Fondateur, onglet de la passerelle) ; cadeaux sur publications coupés = nouveaux cadeaux refusés avant débit, gains acquis conservés. Recherche et liste essayées à l'écran ; le changement d'état (confirmation de sécurité) et le refus d'un cadeau ne l'ont pas été.
- [x] Partage des cadeaux à 70 % créateur / 30 % PANU pour les prochains cadeaux (tous les cadeaux).
- [ ] Partage réglable source par source : seul celui des cadeaux existe ; les autres seront fixés à l'ouverture de chaque source.
- [ ] Publicités (vidéos, Lives), partenariats, ventes, abonnements, Reels, réutilisation, modèles : aucun système payant n'existe encore.

# Espace Créateur professionnel (20 déc.)
- [x] Étape 1 : accueil de l'Espace Créateur (profil, périodes 7 / 28 / 90 jours et personnalisée, revenus de la période, portefeuille, six catégories, performances, évolution, conditions), Détail des revenus par catégorie avec historique des transactions, Portefeuille avec retraits. Chiffres réels uniquement ; seuls les cadeaux portent un montant. Essayé à l'écran en 503 et 360 px avec le compte du fondateur.
- [ ] Rémunération des vues (vidéos, Reels, publications) : « Pas encore ouvert » (réponse du fondateur, 20 déc.) ; attend son tarif et ses règles. Avec elle : filtrage des vues frauduleuses, calculs conservés, plafonds.
- [ ] Temps de visionnage : non mesuré aujourd'hui.
- [ ] Abonnements payants des fans : attend le nombre de Coins par palier.
- [ ] Administration : réglages des programmes par catégorie, revenus par créateur, contestations, rapports financiers, retenues fiscales configurables (attend les taux légaux du fondateur).

# Booster — gestionnaire de campagnes (19 déc.)
- [x] Étape 1 : parcours en huit écrans (publication, 15 objectifs, bouton d'action, audiences avec plusieurs pays et audiences enregistrées, emplacements, budget et durée, résultats estimés au tarif de 1 USD pour 1 000 affichages, récapitulatif, paiement OPTGateway de test), suivi en cinq listes avec pause / reprise / arrêt, limites et tarif réglables par le fondateur. Essayé à l'écran en 503 px jusqu'à la page de paiement de test ; pause / reprise / arrêt contrôlés en base ; réglages du fondateur et retour d'un paiement de test non essayés à l'écran.
- [ ] Étape suivante (attend la validation d'Emmanuel) : diffusion réelle des publications boostées dans le fil, PANU Vidéos et Découvrir, bouton d'action cliquable, comptage des affichages et des clics.
- [ ] Facturation hybride (demandée le 19 déc., dépend de la diffusion réelle pour mesurer les dépenses) : première campagne plafonnée payée après diffusion ou crédit promotionnel du fondateur, campagnes suivantes payées d'avance, statuts d'annonceur, factures, blocage en cas d'impayé, contrôles du fondateur (plafond, activation, suspension, autorisation exceptionnelle, statistiques financières).
- [ ] Ensuite (attend la décision d'Emmanuel dans l'Espace Fondateur) : interrupteur des paiements réels pour Booster et retrait de la mention « mode test ».
- [ ] Plateformes externes : attendent les comptes publicitaires officiels de PANU (Meta, Google, TikTok, LinkedIn, X).

# Espace Communication façon WhatsApp (15 déc.)

- [x] Étape 1 — Écran Communication : en-tête, onglets Tous / Messages / Appels / Groupes, quatre raccourcis, liste réelle des conversations (photo, nom, identifiant, présence, dernier message, heure, non lus), historique des appels avec rappel, recherche (conversations, appels, membres), bouton « + » à cinq actions, menu trois points, page Paramètres. Essayé à l'écran en 360 px avec le compte fondateur ; pas sur un vrai téléphone.
- [ ] Étape 2 — Conversation : nouvel habillage, photos, vidéos, documents, réponses, réactions, transfert, suppression, états envoyé / lu, fiche du contact.
- [ ] Étape 3 — Groupes (nom, image, membres, discussion) : nouvelles tables nécessaires.
- [ ] Étape 4 — Paramètres propres à Communication (Appels, Appels vidéo, Discussions, Groupes), conversations archivées.
- [x] « Mes chaînes » : l'entrée reste et annonce que les chaînes ne sont pas ouvertes (choix du fondateur, 15 déc.).
- [ ] Appels à plusieurs et état « livré » : non construits.

# Studio de création professionnel (15 déc.)

Demande en 25 parties. Construction par étapes, chacune soumise à validation.

- [x] Étape 1 — Studio de montage `/creer/montage` : plusieurs vidéos et photos, formats 9:16 / 16:9 / 1:1 / 3:4 / 4:3, Remplir / Ajuster / Arrière-plan, scinder, dupliquer, déplacer, supprimer, découpe, vitesse, volume, zooms et panoramiques, 6 transitions, 6 effets, 7 filtres + 3 réglages, textes déplaçables, sons importés, annuler / rétablir, mode simple / avancé, sauvegarde et reprise sur l'appareil, export vers la publication. Essayé à l'écran (412 px) ; pas sur un vrai téléphone Android.
- [ ] Étape 2 — Droits d'auteur et licences (partie 22) : déclaration à la publication, 7 licences, attribution, suivi des réutilisations, réclamations examinées par l'équipe. Nouvelles tables autorisées par le fondateur le 15 déc. Attend la validation de l'étape 1.
- [ ] Étape 3 — Collage, superposition (vidéo dans la vidéo), pistes multiples, images clés, glisser-déposer sur la timeline.
- [ ] Étape 4 — Éditeur de couverture, styles de texte animés, enregistrement de voix, recherche et favoris d'outils.
- [ ] Étape 5 — Effets et modèles créés par les membres, Marketplace, suivi des réutilisations. La rémunération attend les règles du fondateur (commission, seuils, retraits).
- [ ] Dépend d'un service externe, coût à annoncer avant : suppression d'arrière-plan, suivi de visage, sous-titres automatiques, bibliothèque musicale sous licence, export 1080p / 4K (l'export actuel est fait par le téléphone en 720p, MP4 ou WebM selon l'appareil).

# PANU — Roadmap

## Centre de création — 14 décembre 2026
- [x] Optimisation visuelle du 15 décembre : cartes compactes, quatre actions sur une ligne, projets horizontaux, modèles réduits. Vérifiée à 320 / 360 / 412 / 1280 px ; quatre écrans de publication, démarrage du Studio et reprise d’un brouillon local ouverts. Navigation inchangée. Téléphone Android physique non disponible.
- [x] Page « Créer » recomposée : cartes Studio de montage, Caméra PANU, Studio IA, Marketplace Créateurs, Mes projets ; publication rapide ; Reprendre mes créations ; Tendances créatives (classements réels des modèles). Essai à l'écran 360 px et ordinateur.
- [ ] Marketplace Créateurs : la carte ouvre les Modèles PANU ; aucun effet ou modèle publié par la communauté n'existe encore (choix du fondateur en attente).
- [x] Studio de montage, moteur et timeline (27 déc.) : timeline à six pistes reliée à l'éditeur (glisser, étirer, scinder, dupliquer, supprimer, changer de piste), sélection et redimensionnement dans l'aperçu, superpositions photo / vidéo, 14 effets et 10 filtres avec vignettes réelles, intensités, transitions à durée réglable, modèles de texte, stickers avec recherche et favoris, animations d'entrée / sortie / boucle et image clé de fin, sons découpables avec fondus, voix off, qualité 480 / 720 / 1080, couverture transmise à la publication. Essayé à l'écran (412 px et ordinateur) : montage complet, sauvegarde, réouverture, export vertical et horizontal relus avec ffprobe. Pas sur un vrai téléphone ; aucune publication réelle faite pendant l'essai.
- [ ] Studio de montage, reste à construire : bibliothèque administrable (effets, sons, stickers ajoutés par le fondateur), modèles de montage partageables et « Utiliser ce modèle / cet effet / ce filtre » depuis une publication, sous-titres automatiques (service de transcription : coût à annoncer), GIF (fournisseur à choisir), masques et fond vert, images clés multiples, export 4K, projets synchronisés entre appareils.

## Espace Fondateur (OWNER) — 12 décembre 2026
- [x] Étapes 1 à 4 : tableau de bord blanc et bleu aux chiffres réels, gestion de toutes les vidéos et publications (recherche, filtres, aperçu, masquer / restaurer, suppression avec motif), commentaires, historique des suppressions, permissions cochées par administrateur. Essais : écran (fondateur) et accès refusés en base (membre, administrateur, administrateur suspendu), 541 tests.
- [ ] Étape 5, utilisateurs : fiche de compte (pays, indicatif, activité, décisions), suspension / réactivation, statuts En attente → Suspendu, permission « suspendre ».
- [ ] Étape 6, Coins et cadeaux : ventes et opérations suspectes, distribution spéciale avec motif (aujourd'hui : attribution après paiement vérifié seulement), historique des cadeaux envoyés / reçus pour le fondateur.
- [ ] Étape 7, monétisation : interrupteur général, pays (les 30 pays restent ouverts, choix du fondateur), approbation créateur par créateur avec raisons d'éligibilité.
- [ ] Étape 8, revenus par pays et par créateur, commissions réglables.
- [ ] Étape 9, pays et SMS : codes SMS par Coussema construits (RDC seule, limites, plafond 200/jour) ; attend le premier code réel vérifié par le fondateur (ouvre la connexion à tous), la recharge du solde Coussema et l'expéditeur « PANU » ; journal des SMS dans l'Espace Fondateur à faire.
- [ ] Étape 10, intégrations (états Connecté / Erreur…), historique des connexions, rapports.
- [ ] Corbeille : une suppression efface le fichier ; seul le masquage est réversible.

## Intervention minimale Google Play — 12 décembre 2026
- [x] Politique publique /child-safety sans nouveau signalement ni modification du consentement.
- [x] Adresse officielle remplacée dans les coordonnées et liens affichés.
- [x] Politique et contact publiés sur https://panu.site/child-safety ; contrôlés sans connexion à 320, 390 et 1280 px (politique, accueil, suppression). 533 tests réussis. Aucun changement de données, connexion, paiements ou signalement.

## Contacts enregistrés et rediffusion des directs — 11 décembre 2026 (après-midi)
- [x] Contacts importés enregistrés dans le compte (visibles par leur propriétaire seul), affichés sans réimport, invitation mémorisée, bouton pour tout effacer. Essai avec un répertoire simulé réussi.
- [x] Direct enregistré automatiquement, publié en « Rediffusion LIVE » à la fin, supprimable par le créateur. Essai d'un direct de 7 secondes avec caméra simulée réussi.
- [ ] Rediffusion : limite d'environ 28 minutes (200 Mo), perdue si l'application est fermée avant la fin de l'envoi ; un enregistrement côté serveur (payant) attend l'accord du fondateur.
- [ ] Essais sur un vrai téléphone (répertoire réel, direct long, invités à l'écran) : attend les appareils du fondateur.
- [x] Politique de confidentialité : contacts importés, invitations et rediffusions LIVE, finalités, conservation jusqu'à suppression, commandes d'effacement et limites des copies ; ajout demandé par le fondateur le 11 décembre.
- [x] Complément de conservation validé le 11 décembre : sauvegardes quotidiennes jusqu'à environ 14 jours sans garantie de restauration individuelle ni de purge exacte, fichiers exclus, pièces d'identité supprimables, aucune empreinte stockée ; journaux et traces de certification distincts, durées à confirmer par ETS GREEN MATIA.

## Appels audio / vidéo — 11 décembre 2026 (midi)
- [x] Appel vidéo : caméra et micro demandés dès le lancement (appelant) ou l'acceptation, aperçu plein écran pendant la sonnerie, vignette une fois le correspondant à l'image ; micro, caméra, bascule avant/arrière, haut-parleur, raccrocher actifs dès la sonnerie. Essai à deux comptes avec caméra simulée réussi.
- [x] Appel audio : photo, nom, état, commandes ; la caméra peut être allumée en cours d'appel audio.
- [ ] Ajouter un participant (appels à plusieurs) : non construit, les appels restent à deux ; attend l'accord du fondateur.
- [ ] Haut-parleur / écouteur dans l'application Android : le bouton coupe ou rétablit le son ; le vrai basculement demande une nouvelle version de l'application.
- [ ] Sonnerie en arrière-plan : en place, mais 3 membres sur 27 seulement ont autorisé la sonnerie ; essai réel sur téléphone verrouillé à faire par le fondateur.

## Connexion par numéro et contacts — 11 décembre 2026
- [x] Communication → Contacts : liste du répertoire façon WhatsApp (compteur, recherche, contacts PANU avec appel audio / vidéo par Internet, autres à inviter). Jamais de lien d'appel téléphonique.
- [x] Connexion par numéro avec code SMS : bouton sur Bienvenue et Connexion, écran pays + numéro + code. Essai réel : le service répond « aucun fournisseur SMS », message clair affiché.
- [x] 12 déc. : bouton « numéro de téléphone » masqué et envoi suspendu tant que le fournisseur SMS n'est pas complet (Twilio activé sans identifiant de compte → chaque envoi échouait).
- [ ] Fournisseur SMS (Twilio, Twilio Verify, Vonage, MessageBird ou TextLocal) à créer et à saisir par le fondateur dans Plus → Utilisateurs → Réglages → Téléphone ; ensuite essai avec un vrai numéro.
- [ ] Liste des contacts : à essayer dans l'application Android avec un vrai répertoire (testée ici avec un répertoire simulé) ; publier le site.

## Sécurité PANU — 11 décembre 2026
- [x] Audit initial : 76 tables toutes protégées (accès par ligne actif, aucun droit visiteur), 5 espaces de fichiers privés, contrôle rapide sans alerte. Analyse approfondie lancée (résultat attendu).
- [x] Analyse approfondie lue : 5 avertissements, aucun critique.
- [x] Cinq avertissements corrigés (11 déc.) : plus d'attribution de Coins à soi-même, coût réduit d'un modèle réservé au fondateur, codes de parrainage imprévisibles, date de naissance verrouillée dès une demande de certification ou de retrait, nom d'arrivée en direct nettoyé. Essai à blanc en base réussi puis annulé.
- [ ] Mettre à jour les 5 bibliothèques signalées vulnérables (source-map-js, js-yaml, @grpc/grpc-js, zod).
- [ ] Journal des événements de sécurité + niveaux de risque 1 à 4 + Centre de sécurité (fondateur), contestation et réexamen.
- [ ] Sessions et appareils connectés : liste, révocation, alerte de connexion inhabituelle.
- [x] Turnstile : refusé par le fondateur (11 déc.) ; aucun contrôle anti-robot ajouté.
- [ ] Limitation de débit « maison » en base (accord du 11 déc.) : connexions, achats, cadeaux, retraits, signalements seulement.
- [ ] Play Integrity (Android) : serveur, sept catégories, rubrique fondateur « Sécurité Android » construits le 15 décembre ; liaison Google vérifiée réellement (jeton factice refusé par Google), 10 tests de règles. Reste : envoyer l'AAB code 9 sur Play Console et confirmer un premier verdict réel depuis un téléphone.
- [ ] R8 / obfuscation Android : désactivé aujourd'hui (`minifyEnabled false`) ; à activer et compiler dans un prochain AAB.
- [x] Modération IA (11 déc.) : publications, commentaires, stories, profils, messages de direct analysés chaque heure avec la clé OpenAI (serveur) ; alertes relues dans Espace fondateur → Signalements. 114 contenus existants analysés, aucune alerte.
- [ ] Modération IA, suites : masquage automatique des cas graves, suppression d'un commentaire depuis l'alerte, analyse plus fréquente que l'heure (décision du fondateur), arnaques / liens malveillants / faux comptes (non couverts par le service), mention dans la politique de confidentialité (texte du fondateur).
- [ ] En-têtes de sécurité du site (CSP, anti-cadre) : absents.
- [ ] Essai de restauration d'une sauvegarde : à faire par le fondateur dans une base séparée.
- [ ] Essais d'accès interdit/autorisé par rôle, rapport d'audit final.

## Espace Créateur — 11 décembre 2026
- [x] Vue d'ensemble (`/espace-createur`) : paliers 100 / 500 abonnés, quatre conditions, seuils 1 000 / 3 000 vues, chiffres réels.
- [ ] Activation d'un palier par le fondateur : attend le contenu exact de chaque palier.
- [ ] Rémunération des vues, Booster, publicités, contenus sponsorisés, abonnements fans : non construits (tarifs non donnés).
- [x] Mes contenus (`/espace-createur/contenus`) : publications, vidéos, stories avec vues réelles et états ; l'état « Boosté » attend le Booster.
- [x] Paramètres créateur (`/espace-createur/parametres`) : certification, territoire détecté, moyens de réception (lecture seule).
- [ ] Rubriques restantes : Objectif du mois, Mes reçus, Export CSV.

## Activation des paiements — 10 décembre 2026 (soir)
- [x] Remboursements et contestations Google Play : lecture horaire chez Google, retrait unique des Coins, revenus créateur annulés ; essai à blanc en base réussi puis annulé, 451 tests OK. Jamais exécuté contre Google (accès non configuré).
- [x] Page Paiements : état réel de chaque rubrique (Coins, publicités, règlements), vérifiée à l'écran.
- [x] Clé du compte de service Google (`GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`) enregistrée via formulaire sécurisé le 11 déc. ; Google accepte la clé.
- [ ] Autorisations Play Console : contrôle réel refusé par Google (403), accès aux commandes de site.panu.app à accorder au compte de service par le fondateur.
- [x] Contrôle de la clé : états absente / illisible / refusée par Google / sans autorisation Play Console / application inconnue, bouton fondateur dans Espace fondateur → PANU Coins.
- [ ] Paiement des formules Panu Verified par Google Play : non construit (aucun produit ou abonnement Play Console n'existe pour elles).
- [ ] Play Console : dix produits `panu_coins_*`, profil marchand, testeurs, AAB code 6 en test interne : attend le fondateur.
- [x] Achat de validation (11 déc.) : tant que Google Play n'est pas validé, seul le fondateur peut acheter ; son premier achat réel confirmé par Google crédite ses Coins et ouvre les achats à tous. Essai à blanc en base réussi puis annulé.
- [ ] Premier achat réel du fondateur dans l'application Android (attend les autorisations Play Console, les produits et le test interne).
- [ ] Publier le site pour que la vérification horaire des remboursements et la nouvelle page Paiements soient en ligne.
- [ ] Abonnements payants aux créateurs en Coins : paliers 2/5/10/20 $ choisis par le créateur (réponse du 11 déc.) ; attend le nombre de Coins par palier et la vérification des règles Google Play.
- [x] Demandes de retrait des créateurs : minimum 20 USD, demande dans Paiements, approbation et versement manuels par le fondateur (Espace fondateur → Monétisation). Aucun prestataire automatique connecté.
- [ ] Notifications instantanées de Google (Pub/Sub) : facultatif, non construit ; la lecture horaire couvre déjà les remboursements.

## Interface LIVE plein écran — 10 décembre 2026
- [x] Préparation, Embellir (Optimiser, Beauté, Maquillage, Filtres + intensité), Effets, direct de l'hôte, écran spectateur, page LIVE sans direct.
- [x] Essai navigateur : préparation et réglages (caméra simulée), live de test hôte + spectateur ; 9 tests d'effets réussis.
- [ ] Validation du fondateur sur téléphone (maquillage sur un vrai visage, invités à l'écran non essayés ici).
- [ ] Ensuite : connexion des cadeaux réels.

## Communication type WhatsApp — 10 décembre 2026
- [x] Notifications enrichies : nom, photo, aperçu du message (réglage), regroupement par conversation, Décrocher/Refuser, arrêt de la sonnerie à la réponse/refus/annulation.
- [x] Sonnerie + vibration PANU ouvert, tonalité côté appelant.
- [x] Code natif Android : service de notification, sonnerie du téléphone, écran verrouillé, lecture du répertoire.
- [x] Configuration Firebase Android générée avec l'ID Android fourni par le fondateur et les paramètres publics existants du projet panu-d2c85.
- [x] Essai à deux comptes jetables (navigateur) : appel audio, appel vidéo décroché par lien de notification, fin synchronisée, appel sans réponse → Manqué ; compilation Android de vérification réussie.
- [x] AAB versionCode 4 compilé et signé avec la clé PANU existante ; identifiant site.panu.app, cible API 36, certificat, bundletool et configuration Firebase intégrée vérifiés. Livré sous panu-android/v1.1.0-code4/PANU-release.aab ; aucun APK généré.
- [x] Android : rappel d'autorisation après un refus avec ouverture directe du réglage, demande d'affichage plein écran (Android 14+), sonnerie de secours si l'alerte du téléphone n'arrive pas ; 20 tests de règles réussis, non essayé sur téléphone.
- [x] AAB versionCode 5 (1.1.0) compilé, signé avec la clé PANU existante et vérifié (site.panu.app, cible API 36, Firebase, plein écran) ; livré sous panu-android/v1.1.0-code5/PANU-release.aab. Remplace le code 4.
- [ ] Publier le site (corrections Android du 10 décembre après-midi non publiées).
- [ ] Play Console : déclarer l'usage plein écran (appels) et les contacts, puis envoyer l'empreinte SHA-256 de la clé de signature Google Play pour assetlinks.json.
- [ ] Essais sur deux téléphones par le fondateur après distribution et publication : inscription confirmée, application fermée, écran verrouillé, contacts.
- [ ] Publier le site après chaque correction des notifications (dernière publication vérifiée : 12c82bf, 10 décembre 12 h 35 UTC).

## Application Android Capacitor — 9 décembre 2026
- [x] Projet Capacitor `mobile/` (`site.panu.app`, cible API 36), icônes officielles, permissions, liens panu.site.
- [x] `PANU-release.aab` (site.panu.app, versionCode 2) compilé et signé avec la clé d'envoi existante le 10 décembre ; signature et contenu vérifiés (jarsigner, bundletool). Aucun APK livré.
- [x] `PANU-release.apk` (site.panu.app, extrait de validation Google inclus) compilé et signé avec la clé d'envoi le 10 décembre pour la validation de propriété Play Console ; non lancé sur un téléphone.
- [ ] Essai sur téléphone réel non effectué (aucun émulateur ici) : connexion Google, passkeys, caméra/micro, appels.
- [ ] Après création de l'app dans Play Console : ajouter l'empreinte SHA-256 de la clé Google Play à assetlinks.json.
- [x] Configuration native Firebase ajoutée pour site.panu.app ; réception en arrière-plan non vérifiée sur téléphone.

## Panel LIVE prioritaire — 6 décembre 2026
- [ ] Vérifier studio, panel, accès serveur et transport existants.
- [ ] Compléter réglages persistants, programmation, durée, plein écran et contrôles caméra fiables.
- [ ] Relier contrôle spectateurs, modération, invitations, cadeaux et statistiques réelles.
- [ ] Vérifier parcours à deux comptes, réception audio/vidéo et affichage mobile ; signaler séparément les essais physiques indisponibles.

## Finalisation Firebase tous appareils — 6 décembre 2026
- [x] Connexion Firebase acceptée par un envoi de validation sans appareil ; clé VAPID et identifiant web au format attendu.
- [x] Service de notifications : destinations autorisées, accusés de réception, ouverture de PANU et inscriptions confirmées par le serveur.
- [x] Plusieurs appareils par compte, renouvellement à l’ouverture/retour Internet/quotidien et désactivation dans Paramètres.
- [x] Événements réels : appels entrants/manqués, messages, abonnés, commentaires, mentions, invitations et démarrages LIVE, cadeaux et parrainages existants.
- [x] Expiration serveur liée à chaque appel ; deux pages fermées puis appel relu comme Manqué.
- [x] Tableau fondateur/admin : inscriptions, expirations, attentes, acceptations, réceptions, ouvertures et erreurs, sans jetons privés.
- [x] 23 tests ciblés, compilation automatique OK ; appel/message entre deux comptes et expiration serveur vérifiés. Données jetables retirées.
- [ ] Publication requise : service de notifications public encore à l’ancienne version.
- [ ] Inscription navigateur sandbox non confirmée ; aucun appareil inscrit. Réception Android, arrière-plan, écran verrouillé et navigateur fermé non vérifiés.
- [ ] Après publication : accompagner le fondateur pour les essais arrière-plan sur deux Android.

## Notifications Firebase des appels — 6 décembre 2026
- [x] Vérifier et synchroniser les réglages web push de la connexion PANU.
- [x] Relier Alertes à l’inscription privée des appareils et envoyer FCM après création autorisée d’un appel réel.
- [x] 14 tests réussis, compilation automatique OK ; compte connecté : erreur d’inscription bornée et branche aperçu intégré vérifiées sans erreur navigateur.
- [ ] Réception FCM de bout en bout sur deux téléphones : inscription du navigateur de test expirée, aucune notification livrée ; nécessite essai sur application publiée et appareils physiques.

## Communication 2.0 — 5 décembre 2026
- [x] Menu Communication : vidéo, audio, vocal, contacts et messages écrits reliés aux vraies pages.
- [x] Conversations : appel audio/vidéo, message vocal, lecture des vocaux, statut en ligne / vu il y a, alertes d’appels et messages (appareil ouvert).
- [ ] Essai à deux comptes réels sur deux appareils (appel, vocal, messages) : à faire par le fondateur ; non exécuté ici.
- [ ] Appels privés audio/vidéo : signalisation persistante, états sécurisés, réception globale, transport LiveKit existant, historique et contrôles réseau.
- [ ] Messages vocaux : enregistrement, aperçu, stockage privé, lecture et téléchargement dans les conversations existantes.
- [ ] Contacts choisis/VCF, normalisation internationale, correspondances privées, invitations personnalisables WhatsApp/SMS et lien de parrainage existant.
- [ ] Intégrer Communication, conversations et profils ; préserver LIVE, comptes et données.
- [ ] Vérifier permissions et parcours avec deux comptes ; rapport précis. Firebase connecté et code web push intégré ; réception physique non vérifiée, deux Android physiques non disponibles dans le sandbox.

## Correction des erreurs LIVE — 5 décembre 2026
- [x] Corriger les erreurs de types dans useLiveExperience, useLiveRoom et live.functions sans modifier les droits ni les données ; compilation automatique OK.
- [x] Vérifier 28 tests LIVE et l’ouverture connectée liste → studio à 360/412 px avec caméra simulée, micro coupé/rétabli, sans erreur ni débordement ; aucun direct lancé, diffusion multi-comptes et Android physique non testés.

## PANU LIVE professionnel — 4 décembre 2026
- [ ] Corriger pistes physiques micro/caméra et économie réseau.
- [ ] Unifier panel hôte/invités, dispositions automatique/grille/focus, profils réels et commentaires défilants.
- [ ] Persister les cœurs regroupés et synchroniser événements authentiques, sans toucher au portefeuille cadeaux.
- [ ] Tester diffusion, interactions, sécurité et écrans mobiles ; distinguer essais navigateur et appareils physiques.

## Lecteur vidéo, remix et partage — 3 décembre 2026
- [ ] Rendre seules les publications vidéo immersives, avec proportions réelles, actions latérales, suivi et commandes ; en-tête, navigation, photos et textes inchangés.
- [ ] Ajouter un vrai studio de remix caméra/galerie (composition, collab, fond vert, effets, son, coupe et informations techniques), puis publier une nouvelle vidéo liée à la source sans la modifier.
- [ ] Ajouter le panneau de partage avec contacts réellement suivis, messagerie privée minimale, liens externes, republication, story, téléchargement, sticker/GIF et exclusions locales honnêtes ; masquer les intégrations impossibles.
- [ ] Vérifier règles, permissions, mobile et parcours réels sans créer de faux contacts, compteurs ou publications conservés ; signaler séparément les essais physiques impossibles.

## Rose virtuelle dans PANU LIVE — 2 décembre 2026
- [x] Conserver la rose réelle du catalogue à 20 Coins et le débit atomique existant, sans faux mouvement.
- [x] Ajouter l’animation rose/pétales chez l’hôte et les spectateurs uniquement après enregistrement du cadeau ; refuser les messages cadeaux fabriqués par un participant.
- [x] Vérifier la galerie connectée, le prix, l’animation, 48 tests et la compilation ; zéro envoi/débit créé. Un vrai direct avec deux comptes réellement approvisionnés reste nécessaire pour l’essai financier de bout en bout.

## Transformation officielle de l’interface — 2 décembre 2026
- [x] Réorganiser accueil, en-tête Communication unique, stories, accès rapides, Studio IA, sport et tendances réelles.
- [x] Fixer les six destinations de navigation, préserver les raccourcis supplémentaires dans Plus.
- [x] Vérifier les trois thèmes, six destinations, cinq outils IA/Montage, commentaires et affichage 320–1280 px avec session ; 50 tests réussis.
- [x] Signaler les modules absents et les contenus sportifs non fournis sans fabriquer leur disponibilité.
- [ ] Bannière FC Barcelona administrable : attend image autorisée et publication cible du fondateur ; aucun module de bannière existant.
- [ ] PANU TV, Emploi et communication privée : modules absents, commandes explicitement indisponibles ; développement distinct requis.
- Rapport : `.lovable/reviews/home-transformation-validation.md`.

## CRÉER — finalisation par étapes, 2 décembre 2026
- [ ] Étape 1 : connecter CAMÉRA et STUDIO DE CRÉATION aux outils existants ; fiabiliser capture, pause/reprise, imports et ressources ; tester sans modifier les autres modules.
- [ ] Valider les parcours avec un compte réel et publication : bloqué tant que Lovable Cloud ne permet pas la connexion.
- [ ] Étape 2 (en cours, 2 déc. 17:15) : accessoires lunettes/couronne/oreilles/moustache et rouge à lèvres/blush suivant le visage, détection MediaPipe sur l’appareil ; à valider sur téléphone. Détection locale du visage, accessoires et maquillage réellement intégrés ; aucun fournisseur biométrique externe.
- [ ] Étape 3 après validation : éditeur photo à calques et exports PNG/JPG avec réutilisation de la publication existante.
- [ ] Étape 4 après validation : montage vidéo/audio multipiste, voix, transitions, sauvegardes et export réel.
- [ ] Étape 5 : essais physiques Android, caméra avant/arrière, sauvegarde téléphone et publication ; appareil requis. Bibliothèque musicale conditionnée à des droits vérifiés.

## PANU LIVE sur LiveKit — 2 décembre 2026
- [x] Transport vidéo LIVE migré vers LiveKit Cloud (salle par direct, jetons serveur, spectateurs en réception seule, invités publiés après acceptation, salle fermée à la fin).
- [x] Studio : aperçu caméra, retournement, micro, flash, titre, miniature, effets, arrière-plans virtuels (flou, photo galerie, modèles PANU) avec repli.
- [x] Cœurs gratuits en temps réel, cadeaux réels via `gift_send` avec animation envoyée par le serveur.
- [x] Essai navigateur deux comptes réussi (caméras simulées).
- [ ] Essais sur deux téléphones Android réels (caméra arrière, micro, son, flash, découpe de personne).
- [ ] Envoi d’une rose réelle : nécessite un solde de Coins réellement acheté.
- [ ] PANU CALL (appels privés audio/vidéo LiveKit) : étape suivante après validation.

## Finalisation PANU LIVE — 29 novembre 2026
- [ ] Conserver Cloudflare Calls et les commandes existantes ; invitations externes et membres PANU réelles, sans déclarer une arrivée avant la lecture effective.
- [ ] Étendre le panel à dix invités en plus de l’hôte, avec demandes, contrôles micro/caméra et grille dynamique réelle.
- [ ] Séparer vues totales dédupliquées et spectateurs actuellement en lecture ; notifications d’arrivée discrètes et non répétées.
- [ ] Enregistrer le flux réel de l’hôte, proposer téléchargement, copie privée autorisée, lecture, partage et publication du replay sans annoncer une sauvegarde non confirmée.
- [ ] Tester règles, sécurité, parcours navigateur et préciser les essais multi-appareils/WhatsApp/Facebook/Android restant nécessaires ; ne modifier aucun autre module.

## CRÉER — première étape, 28 novembre 2026
- [ ] Réorganiser les accès classiques selon les captures : vidéo, photos, texte, caméra, Story, Reel et brouillons ; Studio IA indépendant.
- [ ] Connecter l’import audio personnel et les réglages compatibles aux moteurs existants ; aucun catalogue musical fictif.
- [ ] Tester les parcours avec une session, les aperçus, les brouillons et les vues téléphone/ordinateur.
- [ ] Rapporter les limites : animations pigeon/roses/cadres et reconstruction caméra/éditeur différées ; PANU LIVE inchangé, arrêt pour validation.

## Priorité achats Android — 27 novembre 2026
- [x] Validation de l’étape 2 Cadeaux reçue ; étape 3 autorisée mais différée au profit des achats réels Google Play Billing (Visa gérée par Google).
- [x] Vérifier l’éligibilité géographique : Google autorise l’inscription marchande RDC (USD). Accès et secrets inspectés : aucune connexion Google ni clé de vérification ; projet Android absent du dépôt.
- [ ] Valider profil marchand, accès Play Console, produits réels et version Android compatible Billing ; dépend des informations et du projet Android demandés au fondateur.
- [x] Préparer détection réelle Billing, lecture produits, lecteur serveur Google non exposé et contrôles de preuve sans activer de prestataire. 82 tests réussis ; compte réel vérifié sur `/coins` : solde zéro, historiques vides, achat désactivé, aucune erreur navigateur ni dépassement à 390 px. Aucun encaissement simulé.
- [ ] Connecter la vérification indépendante Google, crédit unique dans le journal existant et consommation après crédit durable ; dépend des accès/produits Play, liaison compte/commande Android, preuve exacte du montant facturé absente de ProductPurchaseV2 et rapprochement net/frais pour les cadeaux. Préparation décrite dans `.lovable/reviews/google-play-billing-readiness.md`.
- [ ] Tester un achat réellement facturé sur Android, relire le solde et l’historique ; dépend du compte marchand, de l’application distribuée et d’un téléphone.
- [ ] Reprendre ensuite les boutons cadeaux profils/publications/vidéos et les animations PANU LIVE ; revenus toujours soumis au net encaissé vérifié.

## Cadeaux virtuels PANU — 26 novembre 2026, 16:11 UTC
- [x] Inspecter portefeuille, Coins, transactions, notifications, profils, publications/vidéos, Live, administration, espace créateur et schéma réel. Dix packs USD ; zéro commande, preuve, mouvement Coins ou paiement ; aucun prestataire validé ; aucun registre de revenus existant ; aucun Live actif pour un essai réel.
- [x] Base validée à 16:16 UTC : partager 50/50 le montant net réellement encaissé attribuable aux Coins dépensés, après les frais du prestataire ; aucune conversion arbitraire. Appliquer cette règle à l’étape financière.
- [x] Étape 1 : catalogue réel de 18 cadeaux aux tarifs approuvés, 18 illustrations originales, galerie `/cadeaux` reliée au portefeuille, filtres/recherche/aperçu, administration Monétisation avec configuration et imports. Partage 50/50 net enregistré. 89 tests réussis ; fondateur/membre/visiteur, 18 images et vues mobile/ordinateur vérifiés. Modification réelle retenue par la confirmation passkey du fondateur : aucun contournement. Arrêt pour validation de cette étape avant les envois.
- [x] Validation reçue à 16:25 UTC : poursuivre l’étape 2 (envoi sécurisé, notifications, revenus nets) ; recharges et tests d’envoi réellement financés restent dépendants d’un prestataire vérifié.
- [x] Étape 2 développée : envoi atomique/idempotent, prix et destinataire relus, débit du journal Coins unique, opérations immuables, historiques envoyés/reçus et admin, notification existante enrichie, réception privée par événement. Refus réel vérifié pour prix manipulé, auto-cadeau, blocage, solde nul et demandes concurrentes ; aucun envoi financé testé.
- [x] Registre de revenus manquant relié au tableau de bord créateur : provenance FIFO des achats et bonus, net après frais vérifié service-only, partage figé par envoi, revenus en attente/non retirables. Aucun portefeuille parallèle. 100 tests réussis ; circuit financier positif dépend d’un vrai encaissement vérifié.
- [ ] Intégrer bouton cadeau aux profils et publications/vidéos compatibles, puis événements et animations Live sans interrompre la lecture.
- [ ] Tester sécurité, permissions, prix, solde insuffisant et concurrence ; vérifier envoi/réception/revenus avec deux comptes réellement approvisionnés. Blocage : aucun paiement validé ni Coin disponible ; ne pas injecter de faux Coins.
- [ ] Vérifier cadeaux pendant un vrai Live et compatibilité téléphone ; blocage : Live actif et appareils nécessaires pour validation physique.
- [ ] Livrer rapport détaillé et proposer publication après validation ; ne pas prétendre à une mise en service avant encaissement et parcours financier réel vérifiés.
- [x] Rapport étape 2 rédigé ; arrêt pour validation avant les boutons profils/publications et l’intégration Live (étape 3). Canal privé du membre rejoint, canal d’un autre compte refusé, zéro mouvement/revenu/cadeau fictif confirmé.

## Monétisation PANU — 26 novembre 2026
- [ ] Google Play Billing (16:02 UTC) : accès Google proposé mais connexion refusée ; produits Play Console, partie Android d’achat et notifications Pub/Sub non configurés. Vérification serveur et webhooks restent bloqués par cet accès et ces configurations ; aucun achat ni crédit activé.
- [x] Configurer les dix packs USD validés à 15:55 UTC pour le marché RDC, sans bonus inventé ; 600 Coins mis en avant éditorialement. Dix tarifs relus via la session réelle, sélection et administration vérifiées, mobile/ordinateur sans dépassement, 27 tests Coins réussis. Achats bloqués sans prestataire.
- [ ] PANU Coins complet (demande 15:43 UTC) : réutiliser payment_methods/transactions, ajouter catalogue multi-marchés, journal Coins atomique, achat centralisé vérifié, page dédiée et administration existante ; conserver toutes les zones protégées. Prestataire marchand et tarifs attendus : aucun achat réel à prétendre opérationnel avant configuration.
- [x] Livrer `/coins`, solde dérivé, historiques, comptes existants, catalogue/prix/pays/devises et configuration des moyens dans l’administration Monétisation ; réutiliser les deux tables financières et les rôles existants.
- [x] Ajouter commandes figées, preuves uniques, journal Coins immuable, protections de solde et événements de statut ; vérifier RLS/GRANT et refus des écritures navigateur, refus administration pour un membre ordinaire.
- [x] Vérifier 62 tests, parcours fondateur/membre/visiteur et affichages 390/646/1280 px ; aucun paiement ou Coin créé. Aucun test d’encaissement, double crédit réel ou concurrence financière sans prestataire configuré.
- [ ] Activer les achats et tester crédit/idempotence/concurrence/annulations avec preuves prestataire : bloqué par contrat et service d’encaissement non identifiés, identifiants/API non fournis. Tarifs USD validés et configurés. Google Play : catalogue marchand, service de vérification et intégration Android non configurés.
- [x] Confirmation 15:51 UTC : prendre en compte M-Pesa, Orange Money, Airtel Money, Afrimoney, Visa/cartes, Google Play et virements ; configuration multi-pays et disponibilité subordonnée à une intégration validée, jamais à un simple bouton d’activation.
- [ ] Demande ciblée Portefeuille/PANU Coins : soldes serveur séparés Coins/revenus disponibles/en attente, packs administrables et prix par devise, achats vérifiés sans double crédit, historique et états d’achat ; Android Google Play et autres prestataires extensibles. Aucune autre page à modifier. Bloqué : prestataire non connecté et packs/tarifs non définis ; Cloud est de nouveau disponible.
- [x] Inspecter les pages, réglages, crédits IA, espaces réservés et références visuelles ; vérifier l’état Cloud.
- [x] Faire valider le plan du module isolé, sans changement de l’accueil, des profils ou de la navigation principale.
- [x] Reprendre la base Cloud et vérifier son schéma réel avant tout ajout financier (base relancée et disponible le 26 novembre ; achat de crédits annulé par l'utilisateur).
- [x] Créer `payment_methods` (plusieurs comptes conservés, identifiant masqué, compte par défaut) et `transactions` (direction, canal, prestataire, montant, devise, statut, référence externe), avec lecture limitée au propriétaire et écritures financières réservées au serveur ; droits trop larges détectés puis retirés, contrôle final conforme.
- [x] Confirmer le pays de l’entreprise : RDC ; vérifier l’éligibilité aux paiements intégrés (non disponibles pour ce pays et ce modèle).
- [ ] Valider tarifs Coins/cadeaux, commissions, abonnements, Boost et conditions de retrait ; choisir et connecter un service externe d’encaissement et de versement adapté à la RDC.
- [ ] Ajouter les pages dédiées, le portefeuille sécurisé et l’historique réel, séparés des crédits IA.
- [ ] Relier achats vérifiés, cadeaux, revenus, abonnements de fans, campagnes Boost et retraits selon les capacités confirmées des services.
- [ ] Tester transactions, permissions, remboursements, concurrence et parcours complets ; signaler les validations physiques et paiements restant nécessaires.

## Vues répétées — 21 novembre 2026
- [x] Enregistrer les consultations répétées réelles et dédupliquer les personnes connues sans perdre les anciennes vues.
- [x] Afficher vues totales et visiteurs uniques sur les cartes du fil et des profils.
- [x] Tester répétitions, doublons et lecture des chiffres enregistrés : photo réelle, visiteur puis membre, 49 tests passants ; relecture vidéo couverte par test de règle, pas encore par parcours navigateur.

## Phase 1 panel multi-utilisateurs — 20 novembre 2026
- [ ] Sélection réelle des spectateurs et menu invitation/profil/annuler.
- [ ] Invitations persistantes, réponses et expiration ; notifications privées en temps réel.
- [ ] Connecter les flux réels via le service WebRTC Cloudflare déjà utilisé (aucune salle LiveKit dans le projet).
- [ ] Contrôles hôte micro/caméra, capacité, départ/reconnexion ; panel visible et audible pour tous les spectateurs autorisés.
- [ ] Tests multi-comptes, sécurité et affichage mobile/ordinateur ; rapport des limites sur appareils physiques.

## Priorité corrections et panel — 19 novembre 2026
- [ ] Corriger fenêtres du Live masquées et notifications des commentaires ; vérifier démarrage et non-régression.
- [ ] Retouche IA : confirmer le blocage fournisseur (recharge ou facturation nécessaire, pas de paiement automatique).
- [ ] Reprendre commandes serveur du panel sur la table existante ; permissions membres et hôte.
- [ ] Relier demandes/invitations, caméra/micro réels, GRID/PANEL, mixage audio, exclusion et fermeture indépendante.
- [ ] Tester le parcours réel multi-comptes et préciser la validation sur téléphones restant nécessaire.

## Interactions publiques — 15 novembre 2026
- [ ] Sessions visiteurs sécurisées, likes uniques, commentaires modérables, statistiques séparées.
- [ ] Relier vidéos et directs aux interactions publiques ; inscription sans couper la lecture.
- [ ] Partages déclenchés et arrivées attribuées séparément.
- [ ] Tester visiteur et membre ; vérifier protections et signaler les essais physiques impossibles.

## Priorité Live — 13 novembre 2026
- [x] Page publique vérifiée sans compte sur un direct terminé ; présence suspendue hors lecture ; ouverture Android avec repli vers le même direct ajoutée (12 tests passent).
- [ ] Ouvrir le flux public sans compte avec sessions de visionnage sécurisées.
- [ ] Compter les lectures réelles, visiteurs et profils ; synchroniser le présentateur.
- [ ] Vérifier flux et variations du compteur pendant un direct actif : aucun direct actif disponible lors du contrôle ; ouverture Android/WhatsApp sur deux téléphones bloquée sans appareils physiques. Changements non publiés.

## Fiche Google Play et identité officielle — 9 novembre 2026
- [ ] Préparer description française, confidentialité, autorisations et déclarations à valider.
- [ ] Remplacer les icônes provisoires PWA/favicon par les fichiers officiels fournis, sans redessiner le logo.
- [ ] Décliner le logo pour Android et Play Store, conserver proportions et couleurs.
- [ ] Produire APK/AAB révisés avec la même clé et vérifier le certificat.
- [ ] Vérifier les ressources et préciser les essais sur vrais téléphones restant nécessaires.

## Mission Live et partage — 8 novembre 2026
- [ ] Finaliser diffusion existante, sessions liées au compte, présence, commentaires et signalement.
- [ ] Connecter studio caméra/fichier autorisé, lecteur et liste dynamique.
- [ ] Finaliser pages publiques et partage officiel multiplateforme.
- [ ] Tester plusieurs comptes, permissions, transmission et mobile ; préciser les essais Android restant humains.

## Étape 1 — Architecture + coquille navigable (en cours)
- [x] Design system PANU (styles.css)
- [x] Layout principal + navigation basse
- [x] Pages : Accueil, Explorer, Créer, Messages, Notifications, Profil, Paramètres
- [x] Pages Connexion / Inscription (coquille visuelle, sans logique)
- [x] Dossiers réservés pour les modules avancés
- [ ] Validation utilisateur

## Étape 2 — Authentification réelle (terminée, en attente de validation)
- [x] Lovable Cloud activé
- [x] Table `profiles` + RLS
- [x] Inscription / connexion / déconnexion / session
- [x] Mot de passe oublié + réinitialisation
- [x] Routes privées protégées (`_authenticated`)
- [ ] Validation utilisateur

## Étape 3 — Profils (terminée, en attente de validation)
- [x] Page publique /@username (avatar, bio, date d'inscription)
- [x] Envoi de photo de profil (stockage privé, 5 Mo max)
- [x] Édition nom affiché + bio, réservée au propriétaire
- [x] Suivre / ne plus suivre + compteurs abonnés / abonnements sur /@username
- [ ] Validation utilisateur

## Studio vidéo (terminé, en attente de validation)
- [x] Import depuis le téléphone, aperçu, lecture/pause, titre, légende
- [x] Découpage début/fin, volume, texte sur la vidéo
- [x] Création par IA (génération réelle)
- [x] Publication (stockage + base), fil d'accueil et profils
- [ ] Validation utilisateur

## Accueil façon maquette (terminé, en attente de validation)
- [x] En-tête (recherche, notifications, messages, profil), onglets, publications immersives
- [x] Navigation : Accueil, Explorer, +, Studio IA, Profil

## Fonctionnalités réelles avant publication (en cours)
- [ ] Base : J'aime, commentaires (+ réponses), vues, partages, stories 24 h, audio, image, remix, créations IA
- [ ] Onglets Abonnements + Tendances (classement réel)
- [ ] J'aime, Commenter, Partager (lien /p/id), Remixe sur les publications
- [ ] Image / Design + Audio (import, couverture, lecteur)
- [ ] Stories (import, texte/emojis, vues, liste des personnes ayant vu, expiration 24 h)
- [ ] Studio IA : vidéo, image, musique, voix, scénarios (Gemini) avec aperçu, téléchargement, enregistrement, publication
- [x] Champ texte du Studio IA → génération Gemini affichée dans la zone de résultat (fonction serveur, pas d'Edge Function)
- [ ] Tests réels + bilan

## Étape en cours — vérification des clés + premières corrections
- [x] Clés vérifiées : Gemini OK, FAL_API_KEY OK, ELEVENLABS_API_KEY refusée (identifiant au lieu de la clé), OPENAI_API_KEY refusée
- [x] Base : rester sur Lovable Cloud (choix utilisateur)
- [x] Fil : une seule vidéo joue à la fois, lecture auto, arrêt du son au défilement
- [x] Modifier titre/légende de ses publications (suppression déjà en place)
- [x] Profil : nom d'utilisateur modifiable, photo de couverture
- [x] Images IA enregistrées dans l'espace privé + historique (ai_creations)

## Nouvelle mission (reçue le 2 nov., à faire par priorités)
- [ ] P1 Écran A (accueil visiteur : logo, visuel africain, slogan, Google, e-mail, connexion, « Découvrir d'abord », CGU) + Écran B (réseau social), routes distinctes — maquette à recevoir (non visible dans la conversation)
- [ ] P1 Crédits de bienvenue configurables (attribués une seule fois)
- [ ] P2 Connexion Google réelle + redirection vers l'écran principal
- [x] P3 Profil : couverture, abonnés/abonnements, onglets Publications/Vidéos/Photos/Stories/Enregistrés (vérifiés sur mobile)
- [ ] P3 Profil : catégorie, liens, stats de vues
- [x] Studio IA branché : Texte (Gemini), Voix + Musique (ElevenLabs), Image (Fal.ai → Gemini → Stability → Cloudflare), Vidéo (Fal.ai → PixVerse), avec états réels
- [ ] Vidéo IA : bloquée tant que les soldes Fal.ai et PixVerse sont vides (à recharger par l'utilisateur)
- [x] P3 Paramètres réels : infos, mot de passe, confidentialité, notifications, langue, déconnexion, suppression du compte
- [ ] P4 Stories (photo/vidéo, légende, plein écran, enchaînement, vues, durée, suppression, réactions)
- [ ] P4 Studio IA complet (image, retouche/arrière-plan, vidéo, photo→vidéo, musique, voix, texte conversationnel, hashtags) + historique + publication
- [ ] P4 Tendances (vidéos, hashtags, créateurs, catégories) sur données réelles
- [ ] P4 Pages Afrique, Business, Marketplace, LIVE, Formations, Recherche
- [ ] P5 Publications texte/photo/vidéo, hashtags, J'aime, commentaires, partage, enregistrer
- [ ] P5 Abonnements Free/Premium/Pro avec paiement réel (prestataire à choisir)
- [ ] P5 Navigation : Accueil, Explorer, Créer (menu Publication/Photo/Vidéo/Story/Live/Studio IA), Live, Profil
- [ ] P6 Tables restantes (notifications, messages, marketplace, lives, abonnements, statistiques) dans la base actuelle
- [ ] P7 Tests réels complets + préparation du lancement


## Paramètres réels (terminé, en attente de validation)
- [x] Informations du compte, mot de passe, confidentialité (remix par défaut), notifications, langue, aide/légal
- [x] Suppression définitive du compte (fichiers + compte), déconnexion
- [ ] Validation utilisateur

## Étapes suivantes (à valider avant de commencer)
- [ ] Modules avancés : Studio, Live, Play, Academy, Shop, Wallet, Creator,
      Monétisation, Link, Distribution

## Règles imposées par l'utilisateur
- Routage : TanStack Router uniquement. Jamais React Router DOM.
- Aucune donnée fictive, aucun faux utilisateur, aucune fausse statistique.
- Ne pas modifier l'architecture de routage sans validation.
- S'arrêter après chaque étape et attendre validation.

## Maquettes officielles A + B (terminé, en attente de validation)
- [x] Écran de bienvenue /bienvenue (Google, e-mail, connexion, découvrir, 60 crédits)
- [x] Crédits réels : 60 offerts une fois, débit par génération, remboursement si échec
- [x] Accueil : stories réelles, raccourcis, publications immersives, barre Studio IA, nav LIVE
- [x] J'aime, commentaires + réponses, enregistrer, partager (/p/id), remixer, vues
- [x] Studio IA : texte (publication, hashtags, scénario), image, musique, voix, vidéo, historique, publier
- [x] Explorer : recherche + catégories réelles
- [ ] LIVE, Marketplace, Formations (pages vides honnêtes pour l'instant)
- [ ] Photo parlante (Sync) — à faire
- [ ] Validation utilisateur

## Mission Profil + Paramètres et confidentialité + communauté (reçue le 2 nov.)
- [x] Base : champs profil, préférences, visibilité, blocages, fondateur, parrainage, téléphone privé, notifications, temps d'utilisation, stats créateur
- [x] Fondateur @emmanuelmatia150 désigné (admin), abonnement auto + comptes existants abonnés une fois
- [x] Profil complet (site, ville/pays, réseaux, compteurs, 6 boutons, onglets)
- [x] Tableau de bord créateur (périodes, vraies stats)
- [x] Menu Paramètres et confidentialité (recherche + toutes rubriques)
- [x] Abonnés / abonnements, blocage, retrouver mes amis (contacts), invitations + parrainage
- [x] Notifications in-app réelles
- [x] Tests réels + rapport (voir réponse du 2 nov.)
- [ ] Compte administrateur distinct du fondateur — attend l'adresse e-mail du compte admin
- [ ] Espace d'administration fondateur (gestion utilisateurs, abonnements, monétisation) — étape suivante
- [ ] Paiements / monétisation réels — attend l'accord et le choix d'un prestataire

## Espace d'administration (testé, en attente de validation)
- [x] Fondateur (super admin) distinct de l'administrateur quotidien, rôles attribués par identifiant utilisateur côté base
- [x] Tableau de bord admin : aperçu, utilisateurs, signalements ; fondateur : administrateurs, abonnements (offre seulement), journal, monétisation (vide, aucun paiement branché)
- [x] Bouton « Signaler » sur les publications des autres membres
- [ ] Assistance aux utilisateurs (messagerie de support) : non développée
- [ ] Suspension de compte par la modération : non développée

## Documents juridiques (publiés)
- [x] CGU, confidentialité, cookies, règles communautaires, abonnements, politique IA (texte fourni par l'éditeur)
- [ ] Fin de la politique IA (article 8 coupé) et date d'entrée en vigueur : en attente de l'éditeur


## Documents légaux (terminé, en attente de validation)
- [x] Six documents officiels en ligne (projets v1.0 à valider)
- [x] Rubrique « Documents légaux » (paramètres + pied de page)
- [x] Case d'acceptation CGU + confidentialité à l'inscription
- [x] Preuve du consentement (version, date serveur, source, appareil) enregistrée
- [x] Signalement des contenus abusifs + contact matia@gmail.com visibles
- [ ] Date d'entrée en vigueur (en attente de l'utilisateur)

## Découvrir + Modèles IA (terminé, en attente de validation)
- [x] Explorer → Découvrir (tendances, vidéos populaires, récents, créateurs, photos/IA, hashtags, catégories, recherche)
- [x] Tendances → Modèles : 25 modèles originaux dans 5 catégories, classements réels, page détail, création guidée
- [x] Modèles reliés au Studio IA (crédits débités/rendus, compteur réel, publication)
- [x] Gestion des modèles dans l'administration (ajout, modification, publication, coût, statistiques)
- [ ] Vidéos des modèles : en attente de recharge Fal.ai ou PixVerse

## Modèles Musique (terminé, en attente de validation)
- [x] Galerie /modeles/musique, 8 modèles, chanson IA, paroles, voix chantée, clip vertical, téléchargement, publication, réglages admin
- [x] Trouver un domaine personnalisé pour PANU (liste envoyée ; achat : en attente du choix de l’utilisateur)

## PANU LIVE / CALL via LiveKit (en attente : Lovable Cloud en pause, crédits Cloud épuisés)
- [x] Clés LiveKit vérifiées, salle créée/supprimée, jeton vérifié (test serveur réel)
- [ ] Tables calls / call_participants + jetons serveur sécurisés
- [ ] Pages PANU CALL (audio, vidéo, groupe)
- [ ] Bascule de la diffusion LIVE (hôte + invités interactifs, spectateurs réception seule)
- [ ] Webhook LiveKit

## Monétisation v1 (demande du 10 déc. — retraits exclus)
- [x] Phase 1 : audit de l'existant (rapport envoyé, en attente de validation)
- [x] Catalogue : 52 cadeaux ajoutés (70 au total), dont 6 cadeaux africains, illustrations originales, rareté, scènes animées, aperçu avant envoi — animation en direct non essayée avec un envoi réel
- [ ] Catalogue : début des animaux (panda, lapin, chat) — attend la capture avec leurs prix
- [x] Prix en double tranchés : Rose 1, Bouquet 30 ajouté, Trophée/Couronne/Diamant/Palais inchangés
- [x] Packs : 5 nouveaux packs créés inactifs sans prix (500, 1 000, 2 500, 5 000, 10 000) ; références Google Play panu_coins_<quantité> posées sur les 10 prix actuels
- [ ] Packs : prix en argent des 5 nouveaux packs — attend le fondateur
- [ ] Retraits : structure inactive, modes TEST / PRODUCTION, contrôle d'âge — à faire avec l'étape Google Play
- [x] Bouton « Envoyer un cadeau » sur les publications, quantité (1 à 99) dans les directs, totaux créateur par origine (direct / publication / profil) — en attente de validation ; envoi réel non essayé faute de Coins achetés
- [ ] Google Play Billing natif (app Capacitor) + vérification serveur — attend produits Play Console et compte de service Google
- [ ] Abonnements créateurs + contenus réservés — attend tarifs, durées, conditions
- [ ] Espace créateur : abonnés et abonnements (cadeaux par origine : fait)

## Publication, Google Play Billing et attributions (10 décembre)
- [x] AAB 1.2.0 (code 6) avec Google Play Billing, signé avec la clé existante — dans Fichiers
- [x] Achat Google Play : écran natif, vérification serveur, crédit unique, net, consommation — écrit et testé par règles, jamais exécuté contre Google
- [x] Attribution de Coins par le fondateur (onglet Attribuer) — chaîne vérifiée par essai annulé en base
- [ ] Accès Google du serveur (clé de compte de service) — attend le fondateur
- [ ] Produits `panu_coins_*` dans Play Console + testeurs — attend le fondateur
- [ ] Ouverture des achats (validation du moyen Google Play) après un premier achat réel vérifié — attend la validation officielle
- [ ] Remboursements Google (notifications en temps réel) : non traités

## Règles de retrait (11 décembre)
- [x] Délai de sécurité 7 jours, 2 retraits par mois, conditions (âge, abonnés, vues, avertissements, e-mail/téléphone) vérifiées côté serveur
- [ ] Green Verified + identité (KYC, parcours Formule / Identité / Pièce / Envoi) — attend le contenu et les prix de l'étape « Formule »
- [ ] Territoires éligibles — attend la liste du fondateur
- [ ] Vérification du téléphone par SMS — aucun service SMS configuré

## Panu Verified, pays et monétisation internationale (11 déc. 2026)
- [x] Certification Panu Verified : 4 formules, parcours en 4 étapes, examen par le fondateur, badge sur les profils
- [x] Pays détecté enregistré par le serveur, liste mondiale à l'inscription, 30 pays de monétisation gérés par le fondateur
- [x] Retraits : conditions Panu Verified / territoire / identité réellement contrôlées, moyens selon le pays
- [ ] Paiement des formules Panu Verified — attend un moyen de paiement réel
- [x] Tableau de bord Revenus : gains réels par jour, sources, solde en sécurité (7 j) et disponible (affichage avec de vrais gains à contrôler dès le premier achat réel)
- [ ] Boutique Coins : Mobile Money, PayPal, carte, virement — attend le choix d'un prestataire et l'accord du fondateur
- [ ] Badge Panu Verified dans le fil, les listes et les directs — étape suivante
- [ ] Vérification en conditions réelles de la détection du pays (impossible dans l'environnement d'essai)

## Accessibilité universelle, de la 5G au bas débit (demande du 11 déc. 2026)
- [x] Détection continue : type de réseau, économiseur de données, latence (annoncée ou mesurée), appareil modeste ; la 5G n'est pas distinguable de la 4G dans un navigateur
- [x] Mode PANU Lite automatique en 2G/3G, économiseur ou appareil modeste ; qualité élevée en Wi-Fi rapide — vérifié à l'écran avec une 2G simulée
- [x] Hors-ligne : pages déjà ouvertes consultables, J'aime / enregistrements / commentaires gardés puis envoyés — service généré essayé sur une copie locale, file d'attente essayée à l'écran
- [x] Navigation aux flèches + Entrée, sélection visible, liens « Aller au contenu / au menu » — essayée sur l'accueil et le menu
- [ ] Publier, puis essayer sur panu.site : ouverture sans Internet et sonnerie des appels (le service de notifications partage désormais l'inscription du service hors ligne)
- [ ] Téléphones à touches KaiOS et Opera Mini extrême : incompatibles (navigateurs trop anciens) ; une version ultra-légère séparée serait un projet distinct, non commencé
- [ ] Publication, messages, Studio IA hors ligne : non mis en file d'attente (connexion requise)

## Moteur IA multifournisseurs et Assistant IA (11 déc. 2026)
- [x] Fal.ai et PixVerse isolés (désactivés, clés conservées, réactivables par le fondateur)
- [x] Moteur central : priorités par type de demande, secours automatique, journal des appels — essayé avec de vraies créations (texte, image, voix)
- [x] Assistant IA avec conversations conservées, photo ou PDF joint — texte et continuité essayés ; pièce jointe non essayée à l'écran
- [x] Onglet fondateur « Fournisseurs IA » : clés, tests réels, erreurs, consommation, priorités
- [x] Vidéo : Google Gemini (1er) et OpenRouter (secours) raccordés au moteur, Fal.ai et PixVerse hors circuit — refus des deux comptes vérifiés avec les vraies clés
- [ ] Vidéo : premier essai réel réussi — attend l'activation de la facturation Google par le fondateur (ou une recharge OpenRouter), et 10 crédits IA sur le compte d'essai (4 aujourd'hui)
- [ ] Musique : ElevenLabs en défaut de paiement, Gemini Lyria à quota zéro — attend le fondateur
- [ ] OpenAI : compte sans crédit ; adaptateurs texte, analyse, image et voix prêts mais jamais réussis — attend une recharge
- [ ] Hugging Face, Hedra, D-ID, Sync : clés enregistrées, non reliées (à décider)

## Lecteur vidéo et fil continu (demande du 12 déc. 2026)
- [x] Lecteur plein espace entre l'en-tête et la barre du bas, commandes à droite, badge certifié — vérifié à 412×915 et 360×640
- [x] Rediffusions LIVE : aperçu tiré de la vidéo, plus d'affiche « EN DIRECT » — vérifié sur la rediffusion existante
- [x] Fil continu : une vidéo ouverte est suivie des autres, chargement page par page, sans doublon — vérifié sur 5 vidéos
- [x] Suivre (« + »), J'aime, Enregistrer : enregistrés puis retirés, vérifiés dans la base ; Commentaires, Cadeaux, Partage, Remix : écrans ouverts
- [x] Économie de données manuelle uniquement — activée / désactivée vérifiées
- [ ] Qualité vidéo réduite en économie de données : demande un service de conversion vidéo (aucun aujourd'hui) — à décider par le fondateur
- [ ] Vidéo horizontale réelle, envoi d'un cadeau, publication d'un remix, nouveau direct enregistré : non essayés à l'écran
- [ ] Essai sur un vrai téléphone Android après publication

## PANU SPORT
- [x] Mémoire des matchs, récupération API-Football sous quota, page à cinq onglets, fiche de match, actualisation automatique et manuelle, raccourci de l’accueil (essayé à 360 px et 1280 px).
- [ ] Rubrique de gestion du sport dans l’espace Fondateur (en attente de la demande du fondateur).
- [ ] Classements et statistiques avancées (indisponibles sur l’offre gratuite du fournisseur).

## Refonte globale de l'interface (demande du 17 déc. 2026)
- [x] Accueil : stories, accès rapides compacts (Studio IA dedans), fil multiformat, tendances après deux publications ; vidéo en carte ouvrant le lecteur immersif.
- [x] Lecteur : colonne Profil +, J'aime, Commentaires, Enregistrer, Remixer, Partager, Ce son, Cadeau ; boutons en double retirés.
- [x] OPTGateway relié en mode test (clé de test, fondateur seul) : achat de PANU Coins et paiement d'une campagne Booster essayés (réussi, refusé, annulé) le 17 déc. 2026.
- [x] OPTGateway : secret de signature enregistré, adresse de confirmation ajoutée par le fondateur et test marchand reçu sur le site publié (POST du 17 déc. 2026 à 16:42:16 UTC → 200).
- [ ] OPTGateway : vérifier un nouvel achat Sandbox confirmé automatiquement, sans retour marchand ni bouton « Vérifier le paiement », puis une campagne test — attend un paiement test du fondateur ; le test marchand seul ne prouve pas le règlement d'un achat.
- [ ] Booster : diffusion des publications boostées dans le fil, statistiques réelles, bouton sur les publications, limites de budget à confirmer — non construits.
- [x] OPTGateway : confirmation automatique vérifiée le 18 déc. 2026 (achat de test payé sans retour sur PANU : crédité 1 s après le message d'OPTGateway, une seule ligne au portefeuille ; message rejoué, non signé, ancien ; paiement refusé puis annulé).
- [x] Séparation Test / Production (18 déc. 2026) : clés et historiques distincts, réglage réservé au fondateur avec confirmation de sécurité, panneau « Paiements · Test / Production », testeurs, remboursements OPTGateway. Essai à blanc en base (annulé) et 596 tests.
- [ ] Paiements réels : attendent l'autorisation du fondateur (étape 1 : son compte seul ; étape 2 : membres). Avant l'étape 1 : publier, vérifier dans l'espace marchand que l'adresse de confirmation est aussi enregistrée en mode live avec le même secret, Coins de test retirés le 18 déc. 2026 (solde fondateur 0, achats de test conservés dans l’historique).
- [ ] Jamais essayé : un paiement réel, un remboursement réel, le net encaissé d'un paiement réel (enregistré seulement si les frais sont payés par le client).
- [ ] Booster et Premium / Pro : restent en mode test ; paiements non rejoués le 18 déc. (écrans ouverts seulement).
- [x] Bouton Cadeau du lecteur : gardé en bas de la colonne (confirmé).
- [ ] Albums / carrousels photo et publications mixtes (une publication ne porte aujourd'hui qu'un seul fichier).
- [ ] Recommandations selon les intérêts et la diversité des créateurs (le fil vidéo mélange aujourd'hui suivis, populaires et récents).
- [ ] Audit de compatibilité Android / iOS / tablettes et nouvel AAB (site.panu.app) ; essais sur appareils physiques à faire par le fondateur.

## Paiements réels pour tous — 18 décembre 2026
- [x] Premium (2 USD) et Pro (5 USD) payables en réel par OPTGateway, avec les Coins ; un interrupteur par produit et choix des moyens de paiement, réservés au fondateur (confirmation de sécurité, journal).
- [x] Panneau du fondateur : trois états (désactivés / vérification sur son compte / activés pour tous), montants payés, remboursements, liste des transactions par statut, paiements réels sans confirmation.
- [x] Mentions de test retirées des écrans des membres en production ; remboursement d'un abonnement confirmé par OPTGateway.
- [x] Essai à blanc en base (annulé) et essai à l'écran du panneau ; aucun paiement réel créé.
- [ ] Attend le fondateur : autoriser sur son compte dans l'Espace Fondateur, faire un premier achat réel (100 Coins, 1 USD), puis activer pour tous.
- [ ] Après ce premier achat : vérifier la confirmation automatique en production, le crédit unique et le montant net.
- [ ] Décision du fondateur : avantages réels de Premium et de Pro (aujourd'hui : accès aux publications réservées, que seuls le fondateur et ses testeurs peuvent créer ; Pro n'ajoute rien à Premium).

## Retraits réels via pawaPay (choisi par le fondateur le 22 déc. 2026)
- [ ] Attend le fondateur : compte marchand pawaPay ouvert et validé pour la RDC, jeton d'API (sandbox puis production), portefeuille pawaPay approvisionné.
- [x] « Lancer le paiement » envoie le versement pawaPay après approbation (référence, relecture du statut, rappel signé, « Payée » seulement sur confirmation).
- [ ] Attend pawaPay : versements sortants non activés sur le compte réel, soldes à 0, rappels signés désactivés ; aucun versement réel envoyé à ce jour.
- [ ] Écran du fondateur pour suspendre tous les retraits (la commande existe côté serveur, sans bouton).
- [ ] Sans prestataire à ce jour : Afrimoney, Illicocash, virement bancaire (versés à la main), carte bancaire et retrait cash (fermés).

## PANU Market (demandé le 23 déc. 2026)
- [x] Base : boutiques, produits, photos, variantes, catégories, favoris, panier, commandes par vendeur, avis, signalements, commission (10 %, choisie par le fondateur).
- [ ] Écrans : accueil du Market, fiche produit, boutique publique, panier et commande, mes commandes, espace vendeur, administration.
- [ ] Paiement en ligne des commandes via OPTGateway (choisi par le fondateur le 23 déc. 2026) : session de paiement par commande, « Payée » seulement sur confirmation du prestataire, interrupteur du fondateur.
- [ ] Notifications des commandes dans la cloche PANU.
- [ ] Reversement aux vendeurs : attend un prestataire de versement réellement activé.

# Android version 12 (29 déc.)
- [x] Téléchargements reliés à l'enregistrement dans le dossier PANU du téléphone (PANU AI, modèles, clips, caméra, mes données, LIVE, menu de partage), avec progression, confirmation et vraie erreur. Essayé avec un faux pont Android dans le navigateur ; à prouver sur téléphone avec la version 12.
- [x] Débordement de l'accueil à 320 px corrigé ; 15 écrans sans débordement à 320, 360, 412 px et tablette (verticale, horizontale).
- [x] Rappel « Faites sonner ce téléphone » en bandeau replié, dépliable, fermable.
- [x] Qualité vidéo préférée (Automatique / 360p / 480p / 720p / 1080p) mémorisée dans le compte ; sans effet sur la lecture tant qu'une seule qualité existe par vidéo.
- [x] Réglages « Sonnerie des appels » et « Son des messages », avec l'état réel du téléphone dans l'application Android.
- [ ] Plusieurs qualités par vidéo (transcodage) : non construit.
- [ ] Essais sur de vrais téléphones Android (téléchargements, sonneries) : attendent l'installation de la version 12 par le fondateur.

# PANU LIVE — phase 1 : transmission (1 janvier 2027)
- [x] Architecture LiveKit SFU conservée ; ajustement multicouche, image réduite puis son seul, remontée lente, priorité audio, reprise de signalisation et des connexions complètes, micro séparé de la caméra, effets analysés à 320 px et cadence limitée, démarrage sans attendre la miniature, moins de requêtes pendant le direct.
- [x] Compteurs J'aime, spectateurs actuels et nouveaux abonnés séparés ; grille, intervenant et choix manuel au premier plan, sans double participant.
- [x] Essais dans Chromium avec caméras/micros simulés et vrais flux LiveKit : hôte + 1 invité + spectateur ; hôte + 3 invités + spectateur ; réception et décodage audio/vidéo, signal audio non nul, TURN relay UDP, grille/focus/retour, cœur et nouveau suivi, changement de caméra sans remplacer le micro, adaptation sur qualité réseau forcée puis retour de l'image, reprise après fermeture de la signalisation sans rouvrir la caméra. Ces essais ne sont pas des essais sur des téléphones ni une vraie 2G.
- [ ] Validation obligatoire sur plusieurs Android physiques, jusqu'à 10 invités, vrais réseaux 2G/3G/4G et coupure Internet complète : aucun téléphone physique ni émulation fidèle du trafic RTP n'est disponible ici. Écho acoustique et synchronisation labiale à mesurer sur ces appareils. La phase 1 n'est donc pas déclarée entièrement validée.
- [ ] Relais TURN TCP/TLS et appel de groupe longue durée : non exercés. Replay après adaptation : non réessayé dans cette phase, système existant conservé.

# Accueil — en-tête et barre de publication (1 janvier 2027)
- [x] Deux lignes raccordées : hamburger, logo officiel réduit, PANU IA, Accès (anciens raccourcis et Plus), recherche, Communication, notifications, avatar ; avatar réel, « Quoi de neuf ? » vers le texte, menu + à six actions vers les outils existants. Cartes de raccourcis retirées ; encart Sport retiré de l'accueil, outils conservés. Stories, publications, interactions, défilement et six destinations basses, dont Créer central, inchangés.
- [x] Essais Chromium connecté : pas de débordement à 320 / 360 / 390 / 485 / 1280 px ; menus hamburger, Accès, Plus et création ouverts ; outil de texte ouvert depuis le menu et « Quoi de neuf ? » ; avatar réel chargé ; destinations personnelles et six liens inférieurs vérifiés. TV et Emploi restent « bientôt ». Aucun contenu publié ou modifié pendant les essais.
- [ ] Validation visuelle d'Emmanuel ; confirmation du sens de « Créer un relais » (outil Reels / vidéo utilisé provisoirement). Aucun téléphone Android/iPhone physique essayé.

## Publication universelle — formats et options (1 janv. 2027)
- [x] Sondage, Article, Concours, publication-question, étiquette Réel / IA / Classique, mode calme (J'aime et vues masqués aux autres, choix d'Emmanuel), autodestruction 24 h, programmation, « Prévenir mes abonnés » ouverts dans « Créer une publication » ; champs ajoutés sans toucher aux 202 publications existantes.
- [x] Essais réels dans Chromium (compte du fondateur, publications privées supprimées ensuite) : sondage + vote, article lu, concours, question, autodestruction enregistrée puis annulée. Essais en base annulés ensuite : programmation puis mise en ligne, notification des 39 abonnés, tirage au sort, suppression à l'échéance.
- [ ] Non vérifié : le déclenchement automatique à l'heure exacte (programmation, autodestruction) sur une vraie publication, et l'affichage du mode calme vu depuis un second compte. À confirmer avec une première publication programmée réelle.
- [ ] Brouillon d'un sondage, d'un article ou d'un concours : seul le texte est gardé. Réglage « ne pas recevoir les nouvelles publications » dans Paramètres : non construit (la base le respecte déjà).

# Groupes — phase 1 (1 janv. 2027, interrompue faute de crédits)
- [x] Base et règles : groupes, membres, rôles et permissions, invitations, demandes, transfert de propriété, publications de groupe, notifications ; essais en base (annulés ensuite) réussis pour création, adhésion, invitations, rôles, confidentialité et permissions.
- [x] Écrans : rubrique Communautés du menu (Découvrir, Mes groupes, Invitations, recherche), formulaire « Créer un groupe », espace du groupe (couverture, photo, description, règles, nombre de membres, Rejoindre / Quitter, fil).
- [ ] Écrans restants : liste des membres et des administrateurs, « Inviter des personnes », demandes d'adhésion, nomination des rôles et permissions, transfert de propriété, modification du groupe.
- [ ] Publier dans un groupe depuis « Créer une publication » (la base est prête, l'écran n'envoie pas encore le groupe).
- [ ] Libellés des notifications de groupe dans la cloche ; retirer l'accès sans compte aux trois lectures de groupes ; essais réels dans le navigateur des écrans de groupes.
