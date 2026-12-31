/** Catalogue professionnel du Studio : index des familles demandées, effets déjà présents réutilisés,
 * six rendus supplémentaires. Les écrans actuels gardent leur liste ; ce module est prêt à être branché plus tard. */
import type { FxDef } from "./fx-library";

export type ProFxFamily = "cinema" | "lumiere" | "glow" | "flou-artistique" | "flou-directionnel" | "mouvement" | "zoom" | "glitch" | "retro" | "distorsion" | "particules" | "couleur" | "vintage" | "camera" | "transition-lumineuse";
export const PRO_FX_FAMILIES: { id: ProFxFamily; label: string; ids: readonly string[] }[] = [
  { id: "cinema", label: "Cinéma", ids: ["cine-large", "noir", "golden", "nuit", "rayons", "bokeh"] },
  { id: "lumiere", label: "Lumière", ids: ["flare", "fuites", "rayons", "lasers", "disco", "eclairs"] },
  { id: "glow", label: "Glow et néon", ids: ["pro-glow", "pro-neon", "cadre-neon", "contour-neon", "aura-energie"] },
  { id: "flou-artistique", label: "Flou artistique", ids: ["pro-soft", "reve", "bokeh", "flou-fond"] },
  { id: "flou-directionnel", label: "Flou directionnel", ids: ["pro-file-horizontal", "pro-file-vertical"] },
  { id: "mouvement", label: "Mouvement", ids: ["pro-tremblement", "vitesse", "zoom-vivant", "vhs"] },
  { id: "zoom", label: "Zoom dynamique", ids: ["zoom-vivant", "pro-zoom-pulse"] },
  { id: "glitch", label: "Glitch", ids: ["glitch-pro", "rgb", "hologramme", "vhs"] },
  { id: "retro", label: "VHS et rétro", ids: ["vhs", "vieux-film", "pellicule", "polaroids"] },
  { id: "distorsion", label: "Distorsion", ids: ["rgb", "kaleido", "mosaique", "gros-yeux", "grande-bouche"] },
  { id: "particules", label: "Particules", ids: ["lucioles", "braises", "etoiles", "confettis", "bulles", "petales", "neige", "pluie"] },
  { id: "couleur", label: "Couleur", ids: ["pop-art", "duotone", "fond-nb", "golden", "nuit", "noir"] },
  { id: "vintage", label: "Vintage", ids: ["vieux-film", "vhs", "pellicule", "polaroids"] },
  { id: "camera", label: "Caméra et secousses", ids: ["pro-tremblement", "flash-photo", "flare", "vitesse"] },
  { id: "transition-lumineuse", label: "Transition lumineuse", ids: ["fuites", "flash-photo", "flare", "pro-neon"] },
];

/** Effets supplémentaires, sans nouveau suivi ni service (rendus dans `pro-effects-render.ts`). */
export const PRO_FX: FxDef[] = [
  { id: "pro-glow", label: "Glow diffus", cats: ["cinema"], needs: "aucun", words: "lueur glow halo lumineux" },
  { id: "pro-neon", label: "Néon électrique", cats: ["speciaux"], needs: "aucun", words: "neon électrique bleu violet" },
  { id: "pro-soft", label: "Flou artistique", cats: ["cinema"], needs: "aucun", words: "soft focus flou doux" },
  { id: "pro-file-horizontal", label: "Flou directionnel horizontal", cats: ["speciaux"], needs: "aucun", words: "motion blur filé horizontal" },
  { id: "pro-file-vertical", label: "Flou directionnel vertical", cats: ["speciaux"], needs: "aucun", words: "motion blur filé vertical" },
  { id: "pro-tremblement", label: "Tremblement contrôlé", cats: ["animation"], needs: "aucun", words: "camera secousse vibration shake" },
  { id: "pro-zoom-pulse", label: "Zoom dynamique", cats: ["animation"], needs: "aucun", words: "zoom pulse dynamique mouvement" },
];
