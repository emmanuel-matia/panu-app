/** Transitions du Studio PANU : catalogue, familles et réglages (durée, intensité, sens). Règles pures ;
 * le dessin est dans `video-editor-engine.ts` (transitions d'origine) et `transition-render.ts` (transitions composées). */

export type Transition =
  | "aucune" | "fondu" | "glissement" | "glissement-haut" | "zoom" | "rotation" | "flash" | "balayage" | "masque" | "flou" | "glitch"
  | "dissolution" | "fondu-noir" | "fondu-blanc" | "pousse" | "elastique" | "zoom-avant" | "zoom-arriere" | "tourbillon"
  | "pivot" | "volet" | "horloge" | "diagonale" | "iris" | "rideau" | "fuite-lumiere" | "eclat" | "rayon"
  | "cube" | "retournement" | "porte" | "fouet" | "zoom-flou" | "secousse" | "bandes" | "film-brule";

export type TransitionFamily = "fondu" | "glissement" | "zoom" | "rotation" | "balayage" | "lumiere" | "3d" | "dynamique" | "cinema";
export const TRANSITION_FAMILIES: { id: TransitionFamily; label: string }[] = [
  { id: "fondu", label: "Fondus" }, { id: "glissement", label: "Glissements" }, { id: "zoom", label: "Zooms" }, { id: "rotation", label: "Rotations" },
  { id: "balayage", label: "Balayages" }, { id: "lumiere", label: "Lumière" }, { id: "3d", label: "3D" }, { id: "dynamique", label: "Dynamiques" },
  { id: "cinema", label: "Cinéma" },
];

export type TransitionDir = "gauche" | "droite" | "haut" | "bas";
export const DIR_LABELS: Record<TransitionDir, string> = { gauche: "Vers la gauche", droite: "Vers la droite", haut: "Vers le haut", bas: "Vers le bas" };

export interface TransitionDef {
  id: Exclude<Transition, "aucune">;
  label: string;
  family: TransitionFamily;
  /** Sens proposés ; le premier est celui utilisé quand aucun n'est choisi. Vide = transition sans sens. */
  dirs: readonly TransitionDir[];
  /** Vrai quand l'intensité change réellement le rendu. */
  amount: boolean;
  /** Composée à partir des deux images entières (rendu dans `transition-render.ts`). */
  composite: boolean;
}

const ALL = ["gauche", "droite", "haut", "bas"] as const;
const H = ["gauche", "droite"] as const;
const d = (
  id: TransitionDef["id"], label: string, family: TransitionFamily, dirs: readonly TransitionDir[] = [], amount = true, composite = true,
): TransitionDef => ({ id, label, family, dirs, amount, composite });

export const TRANSITIONS: TransitionDef[] = [
  d("fondu", "Fondu enchaîné", "fondu", [], false, false),
  d("dissolution", "Dissolution", "fondu"),
  d("fondu-noir", "Fondu au noir", "fondu", [], false),
  d("fondu-blanc", "Fondu au blanc", "fondu", [], false),
  d("flou", "Flou", "fondu", [], true, false),
  d("glissement", "Glissement", "glissement", H, false, false),
  d("glissement-haut", "Glissement vertical", "glissement", ["haut", "bas"], false, false),
  d("pousse", "Poussée", "glissement", ALL, false),
  d("elastique", "Élastique", "glissement", ALL),
  d("zoom", "Zoom", "zoom", [], true, false),
  d("zoom-avant", "Zoom avant", "zoom"),
  d("zoom-arriere", "Zoom arrière", "zoom"),
  d("zoom-flou", "Zoom éclair", "zoom"),
  d("rotation", "Rotation", "rotation", H, true, false),
  d("tourbillon", "Tourbillon", "rotation", H),
  d("pivot", "Pivot", "rotation", H),
  d("balayage", "Balayage", "balayage", ["droite", "gauche", "bas", "haut"], false, false),
  d("masque", "Masque en cercle", "balayage", [], false, false),
  d("volet", "Volets", "balayage", ["droite", "gauche", "bas", "haut"]),
  d("horloge", "Horloge", "balayage", ["droite", "gauche"], false),
  d("diagonale", "Diagonale", "balayage", ["droite", "gauche"]),
  d("rideau", "Rideau", "balayage", ["gauche", "haut"], false),
  d("flash", "Flash", "lumiere", [], false, false),
  d("fuite-lumiere", "Fuite de lumière", "lumiere", ALL),
  d("eclat", "Éclat lumineux", "lumiere"),
  d("rayon", "Rayon de lumière", "lumiere", ["droite", "gauche", "bas", "haut"]),
  d("cube", "Cube 3D", "3d", ALL),
  d("retournement", "Retournement 3D", "3d", ["gauche", "droite", "haut", "bas"]),
  d("porte", "Porte 3D", "3d"),
  d("fouet", "Coup de fouet", "dynamique", ALL),
  d("secousse", "Secousse", "dynamique"),
  d("glitch", "Glitch", "dynamique", [], false, false),
  d("iris", "Iris", "cinema", [], false),
  d("bandes", "Rideau de cinéma", "cinema", [], false),
  d("film-brule", "Pellicule brûlée", "cinema"),
];
export const TRANSITION_BY_ID: ReadonlyMap<string, TransitionDef> = new Map(TRANSITIONS.map((t) => [t.id, t]));
export const TRANSITION_LABELS = Object.fromEntries([["aucune", "Aucune"], ...TRANSITIONS.map((t) => [t.id, t.label])]) as Record<Transition, string>;

export function isTransition(v: unknown): v is Transition {
  return v === "aucune" || (typeof v === "string" && TRANSITION_BY_ID.has(v));
}
export function transitionsOf(family: TransitionFamily): TransitionDef[] {
  return TRANSITIONS.filter((t) => t.family === family);
}

/** Sens réellement utilisé : celui choisi s'il est proposé par la transition, sinon son sens par défaut ; null si elle n'en a pas. */
export function transitionDir(id: Transition, wanted?: TransitionDir): TransitionDir | null {
  const def = TRANSITION_BY_ID.get(id);
  if (!def?.dirs.length) return null;
  return wanted && def.dirs.includes(wanted) ? wanted : def.dirs[0]!;
}
/** Vecteur unitaire du mouvement pour un sens (x vers la droite, y vers le bas). */
export function dirVector(dir: TransitionDir | null): { x: number; y: number } {
  return dir === "gauche" ? { x: -1, y: 0 } : dir === "droite" ? { x: 1, y: 0 } : dir === "haut" ? { x: 0, y: -1 } : dir === "bas" ? { x: 0, y: 1 } : { x: 0, y: 0 };
}
/** Intensité bornée 0,2 – 1 (absente = 1, le rendu d'origine). */
export function transitionAmount(v?: number): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0.2, v)) : 1;
}

/** Avancement adouci 0…1 d'une transition. */
export function smooth(p: number): number {
  const x = Math.min(1, Math.max(0, p));
  return x * x * (3 - 2 * x);
}

/** Cases d'une dissolution : part 0…1 de la nouvelle image visible dans la case `seed` (0…1, tirage stable) à l'avancement p. */
export function dissolveAlpha(seed: number, p: number, softness = 0.25): number {
  const edge = seed * (1 - softness);
  return Math.min(1, Math.max(0, (p - edge) / softness));
}

/** Arête commune et hauteurs des deux faces d'un cube qui tourne (fractions du cadre) : la perspective rapetisse le bord qui s'éloigne. */
export function cubeFaces(p: number, amount: number): { joint: number; near: number; prevFar: number; nextFar: number; prevShade: number; nextShade: number } {
  const q = smooth(p);
  const depth = 0.12 + 0.2 * amount;
  return {
    joint: 1 - q, near: 1 + 0.1 * amount * Math.sin(Math.PI * q), prevFar: 1 - depth * q, nextFar: 1 - depth * (1 - q),
    prevShade: 0.55 * q, nextShade: 0.55 * (1 - q),
  };
}

/** Carte qui se retourne : demi-largeur visible (fraction), face montrée et écart de hauteur entre ses deux bords. */
export function flipFace(p: number, amount: number): { half: number; front: boolean; skew: number } {
  const a = Math.PI * Math.min(1, Math.max(0, p));
  return { half: Math.abs(Math.cos(a)) / 2, front: p < 0.5, skew: (0.1 + 0.2 * amount) * Math.sin(a) };
}
