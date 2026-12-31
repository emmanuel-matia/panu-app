# Banc d'essai du moteur PANU Studio

Ces scripts utilisent Python Playwright et les exports réellement chargés du Studio (`__rolldown_runtime__.moduleCache`) ; ils ne créent aucun écran permanent dans l'application. À exécuter dans le sandbox Lovable avec sa session de test, le serveur à localhost:8080 et Python/Playwright/Chromium, Pillow, NumPy, SciPy et ffmpeg disponibles.

1. Copier ce dossier sous `/tmp/browser/p2/` (les sorties ne doivent pas être dans le projet pendant l'exécution).
2. `lovable auth-session --json --self` (ne pas imprimer ni conserver de secret dans le projet).
3. `python3 /tmp/browser/p2/make_fixture.py`, puis `ffmpeg -y -loglevel error -framerate 30 -i /tmp/p2-media/frames/%03d.png -c:v libx264 -pix_fmt yuv420p -crf 15 /tmp/p2-media/shake.mp4`.
4. `python3 /tmp/browser/p2/check_render.py` : rendus individuels, WAV, export composé, sauvegarde/réouverture et stabilisation (fichiers/captures dans /tmp).
5. `python3 /tmp/browser/p2/check_preview.py` : 35 transitions au curseur et repli de couleurs sur un navigateur simulé modeste.
6. `python3 /tmp/browser/p2/check_fixes.py` : lecteur Web Audio, piste déplacée et masque à la fin dans les commandes existantes.
7. `python3 /tmp/browser/p2/measure_stab.py` : corrélation de phase sur les images de l'aperçu ; `ffprobe` vérifie le format, les pistes, la durée et la cadence des exports.

Les brouillons sont des essais dans le contexte isolé du navigateur, sans publication réelle ni changement de compte. Chaque échec imprime la page et son contexte ; ne pas supprimer une assertion pour obtenir un résultat vert.

Tests unitaires conservés dans `src/lib/*test.ts` : `bunx vitest run --maxWorkers=2` (842 tests au 31 décembre).
