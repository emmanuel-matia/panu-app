# PANU Studio — phase 2 du moteur

## Périmètre

Les modules du Studio existant ont été complétés, sans nouvelle application, nouvelle technologie, service payant, migration, changement de compte, de crédits ou de paiement. Aucune nouvelle commande de phase 2 n'a été branchée aux écrans : leurs listes `CURRENT_*` restent celles qui étaient en service. Les seules modifications de comportement des écrans corrigent le curseur des masques et le relevé de stabilisation.

## Interfaces prêtes pour l'intégration future

| Domaine | Module | Contrat |
| --- | --- | --- |
| Effets | `pro-effects.ts`, `pro-effects-render.ts`, `fx-library.ts`, `fx-render.ts` | `PRO_FX_FAMILIES` indexe 15 familles en réutilisant les 102 effets ; 7 effets supplémentaires sont acceptés par `FX_BY_ID` et rendus par `drawFx`. Une plage est toujours `FxSpan` dans `Project.effects`. Les effets existants restent dans `FX_LIBRARY`, donc les écrans actuels sont inchangés. |
| Transitions | `transition-library.ts`, `transition-render.ts` | `TRANSITIONS` décrit 35 transitions, familles, sens autorisés et intensité réelle. Les champs de `Clip` sont `transition`, `transitionSeconds`, `transitionAmount`, `transitionDir`. `drawTransition` compose deux images entières, avec des extrémités exactes et un sens par défaut. `TimelineEngine` le fait dans l'aperçu au curseur, la lecture et l'export. |
| Sons | `sfx-library.ts` | `SFX_LIBRARY`, `searchSfx`, `renderSfx` (PCM mono déterministe), `sfxFile` (WAV), `sfxTrack` (piste classique). `SfxPreview.play/stop/setVolume/dispose` permet l'écoute avant l'ajout. Le futur écran conserve le fichier dans la liste de fichiers du brouillon et réutilise le panneau audio. |
| Couleurs | `color-grade.ts`, `editor-rules.ts` | Les champs facultatifs `tint`, `shadows`, `highlights`, `sharpness`, `vignette` complètent `Adjust`. `gradeSupported()` détecte le rendu natif ; `gradeFallback` fournit une correction sur pixels plafonnée si nécessaire. Les 20 filtres sont dans `FILTER_LABELS`. `TimelineEngine.compare` permet l'avant/après, jamais exporté. |
| Textes | `text-style.ts`, `editor-rules.ts` | `Overlay` étend `TextStyle` : dégradé, contour, ombre, lueur, extrusion, espacement, fond. `resolveText` conserve les valeurs historiques quand les champs sont absents. Nouvelles polices système, `animIn/animOut`, et boucles ; entrée lettre à lettre, vague et arc-en-ciel sont réellement dessinés. |
| Fond vert | `effect-engine.ts`, `video-editor-engine.ts` | `Chroma.spill/edge`, `applyChroma`, `pickKeyColor`, `detectKeyColor`. Le sujet est un calque sur une photo ou une vidéo existante ; pas de second système de fond. |
| Images clés | `effect-engine.ts`, `editor-rules.ts`, `fx-library.ts` | `ValueKey {at,v,ease}` ; `valueAt`, `upsertValueKey`, `removeValueKey`, `splitValueKeys`, `cleanValueKeys`. `Clip.volumeKeys/effectKeys`, `MediaLayer.volumeKeys`, `AudioTrack.volumeKeys`, `FxSpan.amountKeys` sont lus par le moteur. Les `Keyframe` de position/échelle/rotation/opacité restent inchangés. |
| Sauvegarde | `editor-rules.ts` | Les nouveaux champs sont facultatifs, conservés dans `packMontage` et nettoyés dans `unpackMontage`. Version de brouillon inchangée (`v:1`). Les WAV locaux rejoignent les fichiers existants. Aucun stockage distant supplémentaire. |

## Corrections vérifiées

- Une séquence envoyée dans une nouvelle piste reste entièrement dans la durée disponible : elle recule si sa position d'origine est devenue trop tardive. Le déplacement en superposition suit la même règle.
- Une superposition ajoutée à la fin du montage remet le curseur dans sa plage ; le dessin, les contours, l'animation et l'inversion du masque deviennent utilisables immédiatement.
- Le masque dessiné utilise un tampon alpha entier, composé par `destination-in/out`, avec bord progressif ; intérieur et extérieur contrôlés par pixels.
- La stabilisation enregistre les horodatages réellement décodés (`Stab.times`) et corrige la copie de l'image présentée. Le repli sans `requestVideoFrameCallback` garde les relevés réguliers des anciens projets.
- Les transitions disposent aussi de l'image précédente quand l'utilisateur déplace le curseur ; `refresh` conserve cette image.
- Les images clés de volume/intensité conservent leur valeur à la coupe ; les anciens brouillons restent lisibles.

## Tests exécutés le 31 décembre 2026

- **842 tests unitaires, 82 fichiers, tous réussis** : `bunx vitest run --maxWorkers=2`. Règles de sons, transitions, couleurs, textes, fond vert, images clés, compatibilité, pistes et stabilisation.
- Dans Chromium, via les exports réellement chargés par le Studio : **35 transitions** (rendu, retour à l'image finale, intensité et sens applicables), **7 nouveaux effets**, **16 effets existants**, **10 réglages de couleur**, **11 habillages de texte**, fond vert, masque normal/inversé, comparaison originale.
- Les 35 transitions ont également été essayées dans `TimelineEngine.preview`, avec rafraîchissement et comparaison.
- **43 WAV décodés**, chacun à la bonne durée. Lecteur Web Audio : fin, changement de son, volume, arrêt et fermeture exercés. Vérification de signal (non muet, borné, caractère et déterminisme).
- Repli des couleurs simulé sur un navigateur à 4 cœurs/2 Go sans filtre SVG : le gris `[128,128,128]` devient `[169,151,169]` avec ombres et teinte choisies. Ce n'est pas un test sur téléphone physique.
- Écran existant : import de deux photos, déplacement de la dernière séquence en nouvelle piste (départ 0 s, séquence entière dans les 4 s restantes), superposition ajoutée à 4 s (curseur ramené à 3,01 s), dessin, animation et inversion du masque.
- **Export composé final** : MP4 de 4,04 s, 640×480, VP9 + Opus, 294 644 octets, environ 23,6 images/s ; transition cube, couleurs, texte extrudé/dégradé/vague, fond vert, masque animé, glow, piste vidéo réduite, son avec images clés. Projet enregistré puis rouvert dans le Studio. Le son de l'export est non muet pendant sa plage (RMS 0,109 dans l'essai initial) et muet avant/après.
- **Stabilisation** sur un motif synthétique 640×480, 3 s, 30 images/s : analyse 3,24 s ; aperçu de 90 images, écart médian 14,52 → 1,41 px et 95e percentile 26,61 → 2,24 px ; export de 78 images (~26,1 i/s), médiane 1,50 px, 95e percentile 2,69 px, maximum 5,41 px, aucune image à plus de 20 px ; zoom de recadrage 1,081×.
- Dernière compilation : sans erreur. Scripts reproductibles conservés sous `.lovable/tests/studio-phase2/` ; médias d'essai artificiels, aucune publication réelle ni donnée utilisateur modifiée.

## Limites restantes

- **Pas de téléphone Android physique ni de vidéo réellement filmée à la main** dans ces essais. La compatibilité et la fluidité sur chaque appareil restent à vérifier. Le package Android et son niveau minimal n'ont pas été modifiés.
- Le moteur conserve **Canvas 2D, Web Audio et MediaRecorder** ; il exporte en temps réel, sans garantir 30 images/s. Le format dépend du navigateur. Aucun FFmpeg.wasm, WebCodecs ou WebGPU n'a été introduit.
- La stabilisation corrige **les translations**, pas la rotation, le rolling shutter, les fortes occlusions ni un changement de scène. Des relevés des anciens brouillons sans horodatages restent au mode historique ; les réanalyser bénéficie du correctif.
- Le fond vert est traité sur un tampon de **480 px au plus** : les cheveux et bords fins peuvent perdre du détail. Un fond uni et bien éclairé est nécessaire ; ce n'est pas un détourage IA universel.
- Les courbes/nette­té ont un repli pixel à **160 px sur appareil modeste, 320 px sinon** lorsque le filtre natif manque ; il est fonctionnel, mais moins net et potentiellement moins fluide.
- Le relief des textes est une **extrusion dessinée**, pas une scène 3D à caméra libre. Les polices système disponibles varient selon l'appareil. Aucun sous-titrage/transcription automatique n'a été ajouté.
- Les sons de nature sont **synthétiques**, pas des enregistrements de vrais oiseaux, vagues ou tonnerre. Les sons brefs s'étirent entre ½ et 2× ; les ambiances peuvent durer de 0,5 à 30 s. Création à la demande, pas de catalogue de fichiers chargés d'avance.
- Les transitions restent sur **la piste principale**. Une piste supplémentaire se compose par opacité/cadre ; elle ne prolonge pas le montage. Les intensités/sens non pertinents ne sont pas promis pour des transitions qui n'en ont pas.
- L'intégration des nouveaux réglages et catalogues aux écrans est **volontairement non commencée**. Les interfaces techniques sont prêtes, pas les nouvelles commandes utilisateur.
