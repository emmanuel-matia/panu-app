/**
 * Catalogue des catégories de profil. Pour l'étendre : ajouter un libellé dans un groupe, ou un groupe.
 * L'identifiant enregistré est dérivé du libellé ; renommer un libellé demande donc d'ajouter l'ancien identifiant dans ALIASES.
 */
import { countryFlag, findCountry } from "./countries";

const RAW: readonly (readonly [string, string])[] = [
  ["Création, médias et divertissement", "Créateur de contenu|Créateur vidéo|Vidéaste|Réalisateur|Producteur audiovisuel|Monteur vidéo|Photographe|Graphiste|Illustrateur|Animateur|Dessinateur|Infographiste|Créateur d'effets|Créateur de modèles|Influenceur|Blogueur|Vlogger|Podcasteur|Streamer|Présentateur|Journaliste|Critique culturel|Humoriste|Comédien|Acteur|Cinéaste|Scénariste|Directeur artistique"],
  ["Musique et arts", "Musicien|Chanteur|Rappeur|Compositeur|Producteur musical|DJ|Instrumentiste|Auteur|Parolier|Arrangeur musical|Ingénieur du son|Danseur|Chorégraphe|Artiste plasticien|Peintre|Sculpteur|Artisan d'art|Styliste|Mannequin|Artiste indépendant|Groupe musical|Label musical"],
  ["Entrepreneuriat et commerce", "Entrepreneur|Entreprise|Fondateur|Directeur général|Chef d'entreprise|Commerçant|E-commerçant|Vendeur|Distributeur|Importateur|Exportateur|Investisseur|Consultant|Franchiseur|Prestataire de services|Agent commercial|Responsable marketing|Responsable communication|Professionnel de la publicité|Gestionnaire de marque|Start-up|PME|Agence commerciale"],
  ["Technologie et numérique", "Développeur web|Développeur mobile|Développeur logiciel|Ingénieur informatique|Expert en intelligence artificielle|Data analyst|Data scientist|Administrateur réseau|Expert cybersécurité|Designer UI/UX|Spécialiste informatique|Consultant numérique|Créateur d'applications|Créateur de sites web|Technicien informatique|Formateur numérique|Administrateur système"],
  ["Éducation et recherche", "Enseignant|Professeur|Étudiant|Chercheur|Scientifique|Formateur|Éducateur|Coach pédagogique|Auteur scientifique|Conférencier|Universitaire|Institution éducative|Centre de formation"],
  ["Santé et bien-être", "Médecin|Infirmier|Pharmacien|Dentiste|Psychologue|Nutritionniste|Kinésithérapeute|Vétérinaire|Professionnel de santé|Coach sportif|Coach bien-être|Centre médical|Clinique|Laboratoire"],
  ["Sport", "Sportif|Footballeur|Basketteur|Boxeur|Athlète|Entraîneur|Arbitre|Préparateur physique|Journaliste sportif|Commentateur sportif|Club sportif|Académie sportive|Organisateur d'événements sportifs"],
  ["Administration, droit et finance", "Avocat|Juriste|Magistrat|Comptable|Auditeur|Fiscaliste|Banquier|Analyste financier|Économiste|Gestionnaire|Administrateur|Fonctionnaire|Consultant juridique|Expert en assurance|Agent immobilier"],
  ["Construction, industrie et environnement", "Architecte|Ingénieur civil|Ingénieur industriel|Entrepreneur en construction|Maçon|Électricien|Plombier|Menuisier|Mécanicien|Technicien|Agriculteur|Éleveur|Pêcheur|Ingénieur agronome|Expert environnemental|Énergie renouvelable|Artisan|Entrepreneur agricole"],
  ["Communication et vie publique", "Personnalité publique|Artiste public|Politique|Diplomate|Activiste|Défenseur des droits|Responsable associatif|Leader communautaire|Conférencier public|Influenceur social|Ambassadeur de marque|Porte-parole|Organisateur d'événements"],
  ["Tourisme, restauration et services", "Hôtelier|Restaurateur|Chef cuisinier|Pâtissier|Traiteur|Guide touristique|Agent de voyage|Professionnel de l'hôtellerie|Chauffeur|Transporteur|Logisticien|Agent de sécurité|Professionnel de beauté|Coiffeur|Esthéticien|Décorateur"],
  ["Associations et organisations", "Association|ONG|Fondation|Organisation communautaire|Organisation humanitaire|Organisation culturelle|Organisation religieuse|Organisation sportive|Institution publique|Organisation internationale|Média|Entreprise sociale"],
  ["Autres catégories", "Passionné|Amateur|Collectionneur|Voyageur|Explorateur|Bénévole|Retraité|Parent|Étudiant indépendant|Citoyen|Autre profession|Autre activité"],
];
/** Anciens identifiants conservés après un renommage : ancien → nouveau. */
const ALIASES: Record<string, string> = {};

export const MAX_CATEGORIES = 4;
/** Marqueur enregistré à la place d'une catégorie du catalogue pour la catégorie personnalisée du membre. */
export const CUSTOM_CATEGORY_ID = "personnalisee";
export const CUSTOM_CATEGORY_MAX = 40;

function fold(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
export function categoryId(label: string): string {
  return fold(label).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export type ProfileCategory = { id: string; label: string; group: string };
export type CategoryGroup = { label: string; items: ProfileCategory[] };
export const CATEGORY_GROUPS: readonly CategoryGroup[] = RAW.map(([group, items]) => ({
  label: group,
  items: items.split("|").map((label) => ({ id: categoryId(label), label, group })),
}));
const BY_ID = new Map(CATEGORY_GROUPS.flatMap((g) => g.items).map((c) => [c.id, c]));

export function findCategory(id: string): ProfileCategory | null {
  return BY_ID.get(ALIASES[id] ?? id) ?? null;
}

/** Recherche sans tenir compte des accents ni des majuscules ; une recherche vide renvoie tout le catalogue. */
export function searchCategories(query: string): CategoryGroup[] {
  const q = fold(query.trim());
  if (!q) return [...CATEGORY_GROUPS];
  return CATEGORY_GROUPS.map((g) => ({ label: g.label, items: g.items.filter((c) => fold(c.label).includes(q)) })).filter((g) => g.items.length > 0);
}

/** Ne garde que des catégories connues (ou le marqueur personnalisé), sans doublon, quatre au plus. */
export function cleanCategories(ids: readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of ids) {
    const id = raw === CUSTOM_CATEGORY_ID ? raw : findCategory(raw)?.id;
    if (id && !out.includes(id)) out.push(id);
    if (out.length === MAX_CATEGORIES) break;
  }
  return out;
}

/** Ajoute ou retire une catégorie ; refuse la cinquième. La première de la liste est la principale. */
export function toggleCategory(selected: readonly string[], id: string): string[] {
  if (selected.includes(id)) return selected.filter((x) => x !== id);
  return selected.length >= MAX_CATEGORIES ? [...selected] : [...selected, id];
}
export function makePrimaryCategory(selected: readonly string[], id: string): string[] {
  return selected.includes(id) ? [id, ...selected.filter((x) => x !== id)] : [...selected];
}

/** Catégories à afficher, dans l'ordre choisi. La catégorie personnalisée n'apparaît que si son libellé est fourni (donc validée, côté public). */
export function resolveCategories(ids: readonly string[], customLabel: string | null | undefined): { id: string; label: string }[] {
  const out: { id: string; label: string }[] = [];
  for (const id of cleanCategories(ids)) {
    if (id === CUSTOM_CATEGORY_ID) {
      const label = customLabel?.trim();
      if (label) out.push({ id, label });
    } else {
      const found = findCategory(id);
      if (found) out.push({ id: found.id, label: found.label });
    }
  }
  return out;
}

/** Retourne un message d'erreur, ou null si la catégorie personnalisée peut être soumise à validation. */
export function validateCustomCategory(text: string): string | null {
  const value = text.trim();
  if (value.length < 2) return "La catégorie personnalisée doit contenir au moins 2 caractères.";
  if (value.length > CUSTOM_CATEGORY_MAX) return `La catégorie personnalisée ne doit pas dépasser ${CUSTOM_CATEGORY_MAX} caractères.`;
  if (!/^[\p{L}][\p{L} '’\-/&]*$/u.test(value)) return "La catégorie personnalisée ne peut contenir que des lettres, des espaces et « ' - / & ».";
  return null;
}

export const ACCOUNT_TYPES = [
  { value: "personnel", label: "Compte personnel", description: "Pour partager avec vos proches et suivre vos créateurs." },
  { value: "createur", label: "Compte créateur", description: "Pour publier régulièrement et développer une audience." },
  { value: "professionnel", label: "Compte professionnel", description: "Pour présenter votre métier et vos services." },
  { value: "entreprise", label: "Compte entreprise", description: "Pour une marque, une société ou une organisation." },
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number]["value"];
export function parseAccountType(value: unknown): AccountType {
  return ACCOUNT_TYPES.find((t) => t.value === value)?.value ?? "personnel";
}
export function accountTypeLabel(value: unknown): string {
  const type = parseAccountType(value);
  return ACCOUNT_TYPES.find((t) => t.value === type)?.label ?? "Compte personnel";
}

const PUBLIC_COUNTRY_NAMES: Record<string, string> = { CD: "Congo-Kinshasa" };
/** Pays affiché sur le profil public : drapeau et nom, jamais la ville. */
export function publicCountry(code: string | null | undefined): { code: string; flag: string; name: string } | null {
  const country = findCountry(code);
  if (!country) return null;
  return { code: country.code, flag: countryFlag(country.code), name: PUBLIC_COUNTRY_NAMES[country.code] ?? country.name };
}
