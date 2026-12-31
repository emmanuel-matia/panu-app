/** Bibliothèque d'effets PANU : catalogue, rubriques, recherche et plages sur la timeline.
 * Chaque effet listé ici a un rendu réel dans `fx-render.ts` (vérifié par les tests) ; aucun n'est une simple vignette. */
import { cleanValueKeys, valueAt, type ValueKey } from "./effect-engine";
import { PRO_FX } from "./pro-effects";
import { matchesQuery } from "./studio-library";

/** Suivi nécessaire : aucun, silhouette de la personne, ou points du visage (calculés sur l'appareil). */
export type FxNeeds = "aucun" | "corps" | "visage";
export type FxCategory =
  | "tendance" | "nouveautes" | "corps" | "visage" | "beaute" | "speciaux" | "transformation" | "cinema" | "animation" | "arriere-plans" | "photo";
export const FX_CATEGORIES: { id: FxCategory | "favoris"; label: string }[] = [
  { id: "tendance", label: "Tendance" }, { id: "nouveautes", label: "Nouveautés" }, { id: "corps", label: "Effets corporels" },
  { id: "visage", label: "Effets du visage" }, { id: "beaute", label: "Beauté" }, { id: "speciaux", label: "Effets spéciaux" },
  { id: "transformation", label: "Transformation" }, { id: "cinema", label: "Cinématographique" }, { id: "animation", label: "Animation" },
  { id: "arriere-plans", label: "Arrière-plans" }, { id: "photo", label: "Effets photo" }, { id: "favoris", label: "Mes favoris" },
];
export const FX_CATEGORY_LABELS = Object.fromEntries(FX_CATEGORIES.map((c) => [c.id, c.label])) as Record<FxCategory | "favoris", string>;

export interface FxDef {
  id: string;
  label: string;
  /** Rubriques ; la première est la rubrique principale affichée sur la fiche. */
  cats: FxCategory[];
  needs: FxNeeds;
  /** Mots de recherche. */
  words: string;
  trend?: true;
  fresh?: true;
  /** Sans réglage d'intensité (l'effet est une mise en page). */
  fixed?: true;
}

const d = (id: string, label: string, cats: FxCategory[], needs: FxNeeds, words: string, flags = ""): FxDef => ({
  id, label, cats, needs, words,
  ...(flags.includes("t") ? { trend: true as const } : {}), ...(flags.includes("n") ? { fresh: true as const } : {}), ...(flags.includes("f") ? { fixed: true as const } : {}),
});

export const FX_LIBRARY: FxDef[] = [
  // Effets corporels (silhouette suivie)
  d("ailes-papillon", "Ailes de papillon", ["corps", "transformation"], "corps", "butterfly wings papillon ailes", "tn"),
  d("ailes-ange", "Ailes d'ange", ["corps", "transformation"], "corps", "ange angel wings plumes", "t"),
  d("fantome", "Fantôme", ["corps", "transformation"], "corps", "ghost apparition esprit", "t"),
  d("feu-infernal", "Feu infernal", ["corps", "speciaux"], "corps", "hellfire flammes enfer feu", "tn"),
  d("flammes-bleues", "Flammes bleues", ["corps", "speciaux"], "corps", "feu bleu énergie flamme", "n"),
  d("aura-energie", "Aura d'énergie", ["corps"], "corps", "aura énergie lumière pouvoir", "t"),
  d("aura-doree", "Aura dorée", ["corps"], "corps", "aura or lumière divine"),
  d("halo", "Auréole", ["corps"], "corps", "halo auréole ange lumière", "n"),
  d("phantom", "Disparition", ["corps", "transformation"], "corps", "phantom disparaître transparence invisible", "n"),
  d("mecanique", "Mécanique", ["corps", "transformation"], "corps", "mechanical robot cyborg machine", "n"),
  d("enveloppement", "Enveloppement lumineux", ["corps"], "corps", "enveloping rubans lumière spirale", "t"),
  d("particules-corps", "Poussière d'étoiles", ["corps", "animation"], "corps", "particules magie corps étoiles"),
  d("contour-neon", "Contour néon", ["corps"], "corps", "néon contour silhouette lumière", "t"),
  d("duplication", "Duplication", ["corps", "transformation"], "corps", "clones doubles duplication copies", "t"),
  d("statue-or", "Statue d'or", ["transformation", "corps"], "corps", "or statue transformation doré"),
  d("hologramme-corps", "Corps hologramme", ["transformation", "corps"], "corps", "hologramme futur transformation"),
  d("silhouette", "Ombre vivante", ["transformation", "corps"], "corps", "ombre silhouette noir mystère"),
  // Arrière-plans et environnement (silhouette suivie)
  d("flou-fond", "Flou d'arrière-plan", ["arriere-plans", "cinema"], "corps", "profondeur portrait bokeh flou", "t"),
  d("fond-nb", "Couleur isolée", ["arriere-plans", "cinema"], "corps", "noir blanc fond couleur sujet"),
  d("projecteur", "Projecteur", ["arriere-plans", "cinema"], "corps", "éclairage scène spot lumière"),
  d("decor-sunset", "Coucher de soleil", ["arriere-plans"], "corps", "décor soleil ciel remplacement fond", "t"),
  d("decor-espace", "Espace étoilé", ["arriere-plans"], "corps", "décor galaxie étoiles cosmos fond", "n"),
  d("decor-neon", "Studio néon", ["arriere-plans"], "corps", "décor néon studio fond virtuel"),
  d("decor-ville", "Ville la nuit", ["arriere-plans"], "corps", "décor ville immeubles nuit fond", "n"),
  d("decor-aurore", "Aurore boréale", ["arriere-plans"], "corps", "décor aurore ciel nature fond"),
  d("decor-plage", "Plage tropicale", ["arriere-plans"], "corps", "décor plage mer palmier fond"),
  // Visage et beauté (points du visage suivis)
  d("beaute-naturelle", "Beauté naturelle", ["beaute", "visage"], "visage", "peau lisse naturel beauté", "t"),
  d("peau-lisse", "Peau de velours", ["beaute", "visage"], "visage", "lissage rajeunir jeune peau"),
  d("eclat", "Éclat du teint", ["beaute", "visage"], "visage", "teint lumière éclat glow"),
  d("rouge-levres", "Rouge à lèvres", ["beaute", "visage"], "visage", "maquillage lèvres rouge"),
  d("maquillage", "Maquillage complet", ["beaute", "visage"], "visage", "maquillage fard blush lèvres yeux", "tn"),
  d("paillettes", "Paillettes", ["beaute", "visage"], "visage", "paillettes joues brillant glitter", "n"),
  d("yeux-lumineux", "Yeux lumineux", ["visage", "transformation"], "visage", "yeux lumière pouvoir brillants", "t"),
  d("yeux-laser", "Yeux laser", ["visage", "speciaux"], "visage", "laser yeux rayons héros", "n"),
  d("gros-yeux", "Grands yeux", ["visage", "transformation"], "visage", "yeux agrandis transformation visage drôle", "t"),
  d("grande-bouche", "Grande bouche", ["visage", "transformation"], "visage", "bouche agrandie drôle transformation"),
  d("couronne-royale", "Couronne royale", ["visage"], "visage", "couronne roi reine or accessoire", "t"),
  d("couronne-fleurs", "Couronne de fleurs", ["visage", "beaute"], "visage", "fleurs couronne accessoire printemps", "t"),
  d("lunettes-soleil", "Lunettes de soleil", ["visage"], "visage", "lunettes accessoire style"),
  d("lunettes-coeur", "Lunettes cœur", ["visage"], "visage", "lunettes coeur amour accessoire", "n"),
  d("chat", "Chat", ["visage", "animation"], "visage", "oreilles chat museau moustaches"),
  d("lapin", "Lapin", ["visage", "animation"], "visage", "oreilles lapin nez"),
  d("masque-or", "Masque doré", ["visage", "transformation"], "visage", "masque carnaval or mystère", "n"),
  d("moustache", "Moustache", ["visage"], "visage", "moustache accessoire drôle"),
  d("peinture", "Peinture de fête", ["visage"], "visage", "peinture visage artistique points couleurs"),
  d("etoiles-tete", "Étoiles tournantes", ["visage", "animation"], "visage", "étoiles tête tourne animation"),
  d("souffle-feu", "Souffle de feu", ["visage", "speciaux"], "visage", "bouche ouverte feu expression dragon", "tn"),
  d("bisous", "Pluie de bisous", ["visage", "animation"], "visage", "bouche coeurs bisous expression amour"),
  // Effets spéciaux
  d("feu", "Feu", ["speciaux"], "aucun", "feu flammes chaleur", "t"),
  d("braises", "Braises", ["speciaux", "cinema"], "aucun", "braises étincelles feu"),
  d("eclairs", "Éclairs", ["speciaux"], "aucun", "éclairs électricité orage foudre", "t"),
  d("explosion", "Onde de choc", ["speciaux"], "aucun", "explosion onde choc impact", "n"),
  d("fumee", "Fumée", ["speciaux"], "aucun", "fumée sombre mystère"),
  d("brouillard", "Brouillard", ["speciaux", "cinema"], "aucun", "brouillard brume nappe"),
  d("etoiles", "Étoiles", ["speciaux", "animation"], "aucun", "étoiles scintillement nuit"),
  d("filantes", "Étoiles filantes", ["speciaux", "animation"], "aucun", "étoiles filantes voeu ciel", "n"),
  d("lucioles", "Particules lumineuses", ["speciaux"], "aucun", "lucioles particules lumière bokeh", "t"),
  d("magie", "Énergie magique", ["speciaux"], "aucun", "magie spirale étincelles sort", "t"),
  d("portail", "Portail", ["speciaux"], "aucun", "portail dimension vortex", "n"),
  d("hologramme", "Hologramme", ["speciaux", "transformation"], "aucun", "hologramme futur lignes cyan"),
  d("vitesse", "Vitesse", ["speciaux", "animation"], "aucun", "vitesse lignes mouvement rapide", "t"),
  d("energie", "Arcs électriques", ["speciaux"], "aucun", "électricité arcs bord énergie"),
  d("artifice", "Feu d'artifice", ["speciaux", "animation"], "aucun", "feu artifice fête nouvel an", "tn"),
  d("lasers", "Lasers", ["speciaux"], "aucun", "lasers club concert rayons"),
  d("disco", "Lumières disco", ["speciaux", "animation"], "aucun", "disco club couleurs fête"),
  d("glitch-pro", "Glitch", ["speciaux"], "aucun", "glitch bug numérique"),
  // Animation
  d("neige", "Neige", ["animation"], "aucun", "neige hiver flocons"),
  d("pluie", "Pluie", ["animation", "cinema"], "aucun", "pluie gouttes orage"),
  d("confettis", "Confettis", ["animation"], "aucun", "confettis fête anniversaire", "t"),
  d("bulles", "Bulles", ["animation"], "aucun", "bulles savon légèreté"),
  d("petales", "Pétales", ["animation"], "aucun", "pétales fleurs romantique rose"),
  d("papillons", "Papillons", ["animation"], "aucun", "papillons envol nature", "n"),
  d("coeurs-flottants", "Cœurs flottants", ["animation"], "aucun", "coeurs amour saint valentin"),
  d("zoom-vivant", "Photo vivante", ["animation", "photo"], "aucun", "animation photo zoom mouvement vivante", "t"),
  // Cinématographique
  d("cine-large", "Cinéma grand écran", ["cinema"], "aucun", "bandes noires film étalonnage teal orange", "t"),
  d("flare", "Reflet d'objectif", ["cinema"], "aucun", "lens flare reflet lumière anamorphique"),
  d("vieux-film", "Vieux film", ["cinema"], "aucun", "ancien rayures sépia pellicule"),
  d("fuites", "Fuites de lumière", ["cinema"], "aucun", "light leaks lumière chaude"),
  d("noir", "Film noir", ["cinema"], "aucun", "noir blanc contraste grain"),
  d("golden", "Heure dorée", ["cinema"], "aucun", "golden hour soleil chaud", "t"),
  d("nuit", "Nuit américaine", ["cinema"], "aucun", "nuit bleu sombre lune"),
  d("rayons", "Rayons de soleil", ["cinema"], "aucun", "rayons lumière soleil divin"),
  d("bokeh", "Bokeh", ["cinema"], "aucun", "bokeh lumières floues ville"),
  d("reve", "Rêve lumineux", ["cinema", "beaute"], "aucun", "rêve doux lueur glow", "n"),
  d("vhs", "Cassette VHS", ["cinema"], "aucun", "vhs rétro années 90"),
  // Effets photo et créatifs
  d("miroir-h", "Miroir", ["photo"], "aucun", "miroir symétrie reflet", "f"),
  d("miroir-v", "Miroir haut-bas", ["photo"], "aucun", "miroir vertical reflet eau", "f"),
  d("kaleido", "Kaléidoscope", ["photo"], "aucun", "kaléidoscope symétrie quatre", "fn"),
  d("grille4", "Quatre portraits", ["photo"], "aucun", "diviser four quatre multiplication portraits", "ft"),
  d("grille6", "Six portraits", ["photo"], "aucun", "diviser six multiplication portraits", "f"),
  d("grille9", "Neuf portraits", ["photo"], "aucun", "diviser nine neuf multiplication portraits", "f"),
  d("triptyque", "Triptyque", ["photo"], "aucun", "trois bandes portraits collage", "f"),
  d("polaroids", "Collage polaroïd", ["photo"], "aucun", "collage polaroid photos cadres", "ft"),
  d("cadre-neon", "Cadre néon", ["photo", "animation"], "aucun", "cadre néon animé encadrement"),
  d("cadre-or", "Cadre doré", ["photo"], "aucun", "cadre or élégant encadrement"),
  d("pellicule", "Pellicule photo", ["photo"], "aucun", "pellicule film perforations cadre", "f"),
  d("avant-apres", "Avant / après", ["photo"], "aucun", "avant après comparaison transformation", "fn"),
  d("pop-art", "Pop art", ["photo"], "aucun", "pop art couleurs warhol portrait artistique", "f"),
  d("duotone", "Bichromie PANU", ["photo"], "aucun", "duotone violet bleu artistique"),
  d("rgb", "Dédoublement RVB", ["photo", "speciaux"], "aucun", "rgb chromatique décalage"),
  d("mosaique", "Mosaïque", ["photo"], "aucun", "pixels mosaïque pixel art"),
  d("flash-photo", "Séance photo", ["photo", "animation"], "aucun", "flash appareil photo cadre"),
];

/** Favoris du Studio et de la caméra (même liste sur l'appareil) ; les effets de la bibliothèque y sont notés `lib:<id>`. */
export const STUDIO_FAV_KEY = "panu-studio-favoris";
export const FX_BY_ID: ReadonlyMap<string, FxDef> = new Map([...FX_LIBRARY, ...PRO_FX].map((f) => [f.id, f]));
export const NEEDS_LABELS: Record<FxNeeds, string> = { aucun: "Photo et vidéo", corps: "Suivi du corps", visage: "Suivi du visage" };

/** Effets d'une rubrique, filtrés par la recherche ; « favoris » lit les clés `lib:<id>`. */
export function searchFx(category: FxCategory | "favoris" | null, query: string, favorites: ReadonlySet<string>): FxDef[] {
  const q = query.trim();
  return [...FX_LIBRARY, ...PRO_FX].filter((f) => {
    if (q && !matchesQuery(`${f.label} ${f.words} ${FX_CATEGORY_LABELS[f.cats[0]!]}`, q)) return false;
    if (q || category === null) return true;
    if (category === "favoris") return favorites.has(`lib:${f.id}`);
    if (category === "tendance") return Boolean(f.trend);
    if (category === "nouveautes") return Boolean(f.fresh);
    return f.cats.includes(category);
  });
}

/** Effet posé sur la timeline. */
export interface FxSpan {
  id: string;
  fx: string;
  start: number;
  end: number;
  /** Intensité 0.2…1. */
  amount: number;
  /** Images clés de l'intensité (secondes depuis le début de la plage) ; remplacent `amount`. */
  amountKeys?: ValueKey[];
}

/** Intensité d'une plage au temps t de la timeline. */
export function fxAmountAt(s: Pick<FxSpan, "start" | "amount" | "amountKeys">, t: number): number {
  return Math.min(1, Math.max(0.2, valueAt(s.amountKeys, t - s.start, s.amount)));
}
export const FX_DEFAULT_SECONDS = 3;

/** Nouvelle plage à la position du curseur : 3 s, raccourcie à la fin du montage. */
export function newFxSpan(id: string, fx: string, at: number, total: number): FxSpan {
  const start = Math.max(0, Math.min(at, Math.max(0, total - 0.3)));
  return { id, fx, start, end: Math.min(Math.max(total, start + 0.3), start + FX_DEFAULT_SECONDS), amount: 1 };
}

/** Plages actives au temps t, dans l'ordre de la piste ; les effets inconnus (retirés du catalogue) sont ignorés. */
export function activeFx(spans: readonly FxSpan[] | undefined, t: number): FxSpan[] {
  return (spans ?? []).filter((s) => t >= s.start && t < s.end && FX_BY_ID.has(s.fx));
}

/** Suivis nécessaires pour une liste d'effets. */
export function fxNeeds(ids: Iterable<string>): { corps: boolean; visage: boolean } {
  const out = { corps: false, visage: false };
  for (const id of ids) {
    const n = FX_BY_ID.get(id)?.needs;
    if (n === "corps") out.corps = true;
    if (n === "visage") out.visage = true;
  }
  return out;
}

/** Relit les plages d'un projet enregistré : écarte les entrées illisibles ou d'effets disparus. */
export function cleanFxSpans(raw: unknown): FxSpan[] {
  if (!Array.isArray(raw)) return [];
  const out: FxSpan[] = [];
  for (const r of raw as Partial<FxSpan>[]) {
    if (!r || typeof r.id !== "string" || typeof r.fx !== "string" || !FX_BY_ID.has(r.fx)) continue;
    if (typeof r.start !== "number" || typeof r.end !== "number" || !(r.end > r.start)) continue;
    const amountKeys = cleanValueKeys(r.amountKeys, 0.2, 1);
    out.push({
      id: r.id, fx: r.fx, start: Math.max(0, r.start), end: r.end, amount: Math.min(1, Math.max(0.2, typeof r.amount === "number" ? r.amount : 1)),
      ...(amountKeys.length ? { amountKeys } : {}),
    });
  }
  return out;
}
