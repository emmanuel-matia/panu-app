/** Règles pures de l'écran Communication (onglets, tri, aperçus). */
export const HUB_TABS = ["tous", "messages", "appels", "groupes"] as const;
export type HubTab = (typeof HUB_TABS)[number];
export const HUB_TAB_LABELS: Record<HubTab, string> = { tous: "Tous", messages: "Messages", appels: "Appels", groupes: "Groupes" };
export const HUB_MODES = ["audio", "video", "voice", "contacts"] as const;
export type HubMode = (typeof HUB_MODES)[number];

export function hubTab(value: unknown): HubTab {
  return HUB_TABS.find((tab) => tab === value) ?? "tous";
}
export function hubMode(value: unknown): HubMode | undefined {
  return HUB_MODES.find((mode) => mode === value);
}

/** Activité la plus récente d'abord ; les conversations sans message restent à la fin. */
export function sortByActivity<T extends { lastAt: string | null }>(items: T[]): T[] {
  return [...items].sort((a, b) => (b.lastAt ? Date.parse(b.lastAt) : 0) - (a.lastAt ? Date.parse(a.lastAt) : 0));
}

const two = (n: number) => String(n).padStart(2, "0");
/** Heure du jour, « Hier », puis date courte, comme dans une messagerie. */
export function listTime(iso: string | null, now: number): string {
  if (!iso) return "";
  const date = new Date(iso), today = new Date(now);
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(today) - startOfDay(date)) / 86_400_000);
  if (days <= 0) return `${two(date.getHours())}:${two(date.getMinutes())}`;
  if (days === 1) return "Hier";
  return `${two(date.getDate())}/${two(date.getMonth() + 1)}${date.getFullYear() === today.getFullYear() ? "" : `/${String(date.getFullYear()).slice(2)}`}`;
}

export function conversationPreview(item: { lastBody: string | null; lastPostId: string | null; lastSenderId: string | null; lastAt: string | null }, me: string | undefined): string {
  if (!item.lastAt) return "Commencez la conversation";
  const text = item.lastPostId ? "Publication partagée" : (item.lastBody?.trim() || "Message");
  return item.lastSenderId && item.lastSenderId === me ? `Vous : ${text}` : text;
}

const CALL_STATUS: Record<string, string> = { ringing: "Sonnerie", accepted: "Connexion", connected: "En cours", declined: "Refusé", cancelled: "Annulé", ended: "Terminé", missed: "Manqué" };
export function callSummary(call: { caller_id: string; status: string; kind: string }, me: string | undefined): { label: string; missed: boolean; outgoing: boolean } {
  const outgoing = call.caller_id === me;
  const missed = call.status === "missed" && !outgoing;
  const kind = call.kind === "video" ? "vidéo" : "audio";
  return { outgoing, missed, label: `${outgoing ? "Sortant" : "Entrant"} ${kind} · ${CALL_STATUS[call.status] ?? call.status}` };
}

export function matchesHubQuery(query: string, ...fields: (string | null | undefined)[]): boolean {
  const q = query.trim().toLowerCase().replace(/^@/, "");
  return !q || fields.some((field) => field?.toLowerCase().includes(q));
}
