import { z } from "zod";
import { sumMoney, type CreatorDashboard, type MoneyLine } from "./creator-dashboard-rules";

/** The founder's classification of revenue sources (20 Dec. 2026). */
export const SOURCE_GROUPS = [
  { id: "auto", label: "Activation automatique", intro: "Ces sources n’attendent aucune autorisation : elles s’ouvrent d’elles-mêmes dès que leurs conditions sont réunies." },
  { id: "fondateur", label: "Activation par le fondateur", intro: "Le fondateur de PANU active et désactive lui-même chacune de ces sources. Vous ne pouvez pas les activer vous-même." },
  { id: "dev", label: "En développement", intro: "Ces programmes ne sont pas encore en service et ne rapportent rien pour l’instant." },
] as const;
export type SourceGroup = (typeof SOURCE_GROUPS)[number]["id"];

/**
 * `earning` is true only where a real paying system exists today; it is the single place that says so.
 * `open` marks an automatic source the member can already use (no money attached by itself).
 */
export const MONETIZATION_SOURCES = [
  { id: "live_acces", group: "auto", label: "Accès à PANU Live", earning: false, open: true, note: "Ouvert dès la création du compte : vous pouvez lancer un direct à tout moment." },
  { id: "pub_lives", group: "auto", label: "Publicités pendant les Lives", earning: false, open: false, note: "Se déclenchera d’elle-même quand les conditions de diffusion seront réunies. PANU ne diffuse pas encore de publicité : aucun gain pour l’instant." },
  { id: "partenariats", group: "auto", label: "Partenariats et contenus sponsorisés", earning: false, open: true, note: "Accès libre. PANU n’enregistre encore aucun paiement de partenariat : aucun gain n’est compté ici pour l’instant." },
  { id: "ventes", group: "auto", label: "Ventes commerciales et commissions", earning: false, open: false, note: "S’activera d’elle-même pour les transactions éligibles. Aucune vente n’est encore traitée par PANU." },
  { id: "cadeaux_publications", group: "fondateur", label: "Cadeaux virtuels reçus sur les publications", earning: true, open: false, note: "Cadeaux reçus sur vos publications et votre profil. Activée par défaut ; le fondateur peut la désactiver." },
  { id: "abonnements", group: "fondateur", label: "Abonnements des fans", earning: false, open: false, note: "Les abonnements payants aux créateurs ne sont pas encore ouverts." },
  { id: "pub_videos", group: "fondateur", label: "Publicités sur les vidéos", earning: false, open: false, note: "PANU ne diffuse pas encore de publicité dans les vidéos." },
  { id: "reels", group: "fondateur", label: "Revenus des Reels et relais", earning: false, open: false, note: "La rémunération des Reels et des relais n’est pas encore ouverte." },
  { id: "reutilisation", group: "fondateur", label: "Monétisation de la réutilisation des contenus", earning: false, open: false, note: "La réutilisation de vos sons et contenus est possible, mais elle n’est pas encore rémunérée." },
  { id: "modeles", group: "fondateur", label: "Modèles créés par les utilisateurs", earning: false, open: false, note: "Les modèles créés par les membres ne sont pas encore rémunérés." },
  { id: "photos", group: "dev", label: "Rémunération des photos", earning: false, open: false, note: "" },
  { id: "publications_simples", group: "dev", label: "Rémunération des publications simples", earning: false, open: false, note: "" },
  { id: "recompenses", group: "dev", label: "Récompenses liées aux interactions", earning: false, open: false, note: "" },
  { id: "effets", group: "dev", label: "Effets créés et réutilisés", earning: false, open: false, note: "" },
] as const;
export type MonetizationSource = (typeof MONETIZATION_SOURCES)[number];
export type SourceId = MonetizationSource["id"];

/** The six sources the founder switches account by account; the database holds the same list. */
export const FOUNDER_SOURCE_IDS = ["cadeaux_publications", "abonnements", "pub_videos", "reels", "reutilisation", "modeles"] as const;
export type FounderSourceId = (typeof FOUNDER_SOURCE_IDS)[number];
/** The sources the founder switches on or off for the whole platform; the database holds the same list. Dev sources and Live access are not switches. */
export const SWITCH_SOURCE_IDS = ["cadeaux_publications", "abonnements", "pub_videos", "pub_lives", "reels", "reutilisation", "modeles", "partenariats", "ventes"] as const;
export type SwitchSourceId = (typeof SWITCH_SOURCE_IDS)[number];
export const isSwitchSource = (id: string): id is SwitchSourceId => (SWITCH_SOURCE_IDS as readonly string[]).includes(id);
export const sourceSwitchesSchema = z.array(z.object({ source: z.enum(SWITCH_SOURCE_IDS), enabled: z.boolean() }));
export type SourceSwitch = z.infer<typeof sourceSwitchesSchema>[number];
export const switchSetInputSchema = z.object({ source: z.enum(SWITCH_SOURCE_IDS), enabled: z.boolean() });
export const FOUNDER_STATES = ["active", "inactive", "suspended"] as const;
export type FounderState = (typeof FOUNDER_STATES)[number];
export const FOUNDER_STATE_LABELS: Record<FounderState, string> = { active: "Activée", inactive: "Désactivée", suspended: "Suspendue" };
/** `decided` is false while the founder has never ruled on this source for this account. */
export const creatorSourcesSchema = z.array(z.object({ source: z.enum(FOUNDER_SOURCE_IDS), status: z.enum(FOUNDER_STATES), decided: z.boolean() }));
export type CreatorSourceState = z.infer<typeof creatorSourcesSchema>[number];
export const sourceSetInputSchema = z.object({ userId: z.string().uuid(), source: z.enum(FOUNDER_SOURCE_IDS), status: z.enum(FOUNDER_STATES), reason: z.string().trim().max(300).default("") });
export const sourceAdminSchema = z.array(z.object({ id: z.string().uuid(), username: z.string().nullable(), display_name: z.string().nullable(), sources: creatorSourcesSchema }));

export type SourceStatus = "accessible" | "automatique" | "active" | "autorisee" | "desactivee" | "suspendue" | "developpement";
export const SOURCE_STATUS_LABELS: Record<SourceStatus, string> = {
  accessible: "Accessible",
  automatique: "Automatique",
  active: "Activée pour votre compte",
  autorisee: "Autorisée · pas encore ouverte",
  desactivee: "Désactivée par le fondateur",
  suspendue: "Suspendue par le fondateur",
  developpement: "En développement",
};
/**
 * What the member sees for one source. The founder's general switch comes first (`enabled`), then his decision for this account;
 * a source reads "activée" only when a real paying system stands behind it, and never reads as on while its state is unknown.
 */
export function sourceStatus(s: Pick<MonetizationSource, "group" | "earning" | "open">, state?: Pick<CreatorSourceState, "status"> & { decided?: boolean }, enabled?: boolean): SourceStatus {
  if (s.group === "dev") return "developpement";
  if (s.group === "auto") return enabled === false ? "desactivee" : s.open ? "accessible" : "automatique";
  if (!state || enabled === false) return "desactivee";
  if (state.status === "suspended") return "suspendue";
  if (state.status === "inactive") return "desactivee";
  return s.earning ? "active" : "autorisee";
}

type GiftKind = CreatorDashboard["money"][number]["kind"];
/** The global counter: every real earning belongs to exactly one line (through its origin), so nothing is counted twice. */
export const COUNTER_LINES: readonly { id: string; label: string; kinds: readonly GiftKind[]; source?: SourceId }[] = [
  { id: "cadeaux_live", label: "Cadeaux Live", kinds: ["live"] },
  { id: "cadeaux_hors_live", label: "Cadeaux hors Live", kinds: ["post", "profile"], source: "cadeaux_publications" },
  { id: "abonnements", label: "Abonnements", kinds: [], source: "abonnements" },
  { id: "pub_videos", label: "Publicités des vidéos", kinds: [], source: "pub_videos" },
  { id: "pub_lives", label: "Publicités des Lives", kinds: [], source: "pub_lives" },
  { id: "reels", label: "Reels et relais", kinds: [], source: "reels" },
  { id: "modeles", label: "Modèles", kinds: [], source: "modeles" },
  { id: "partenariats", label: "Partenariats", kinds: [], source: "partenariats" },
  { id: "ventes", label: "Ventes et commissions", kinds: [], source: "ventes" },
];
export type CounterLine = (typeof COUNTER_LINES)[number];
export function counterMoney(data: Pick<CreatorDashboard, "money">, line: CounterLine): MoneyLine[] {
  return line.kinds.length ? sumMoney(data.money.filter((m) => line.kinds.includes(m.kind))) : [];
}
/** Text of a counter line without any amount: never a zero in an invented currency. */
export function counterEmpty(line: CounterLine, states: readonly CreatorSourceState[] = [], switches: readonly SourceSwitch[] = []): string {
  const source = MONETIZATION_SOURCES.find((s) => s.id === line.source);
  if (!source) return "Aucun gain";
  const status = sourceStatus(source, states.find((x) => x.source === source.id), switches.find((x) => x.source === source.id)?.enabled);
  if (status === "suspendue") return "Suspendue";
  if (status === "desactivee") return "Désactivée";
  if (line.kinds.length) return "Aucun gain";
  return status === "autorisee" ? "Pas encore ouvert" : "Aucun gain";
}
