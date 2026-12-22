import { z } from "zod";

const integerString = z.union([z.string().regex(/^-?\d+$/), z.number().int().safe()]).transform(String);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const giftKind = z.enum(["live", "post", "profile"]);
const count = z.number().int().nonnegative();

export const creatorDashboardSchema = z.object({
  today: day, from_day: day, to_day: day, hold_days: z.number().int(), gift_creator_percent: z.coerce.number().nullable(), followers: count,
  money: z.array(z.object({ kind: giftKind, currency: z.string(), exponent: z.number().int(), minor: integerString, held_minor: integerString, entries: count })),
  daily_money: z.array(z.object({ day, currency: z.string(), exponent: z.number().int(), minor: integerString })),
  balances: z.array(z.object({ currency: z.string(), exponent: z.number().int(), earned_minor: integerString, held_minor: integerString, reserved_minor: integerString, paid_minor: integerString, available_minor: integerString })),
  gifts: z.array(z.object({ kind: giftKind, gifts: count, coins: integerString })),
  contents: z.array(z.object({ group: z.enum(["videos", "reels", "publications"]), total: count, published: count, views: count, qualified: count })),
  stories: z.object({ count, views: count }),
  performance: z.object({ views: count, qualified: count, reach: count, likes: count, comments: count, shares: count, followers_gained: count }),
  daily_views: z.array(z.object({ day, views: count })),
  live: z.object({ sessions: count, seconds: count, viewers: count, peak: count, gifts: count,
    list: z.array(z.object({ id: z.string().uuid(), title: z.string().nullable(), started_at: z.string(), seconds: count, viewers: count, peak: count, gifts: count, coins: integerString })) }),
});
export type CreatorDashboard = z.infer<typeof creatorDashboardSchema>;

export const creatorEarningsSchema = z.array(z.object({
  id: z.string().uuid(), created_at: z.string(), kind: giftKind, gift_name: z.string(), quantity: z.number().int(), sender_username: z.string().nullable(),
  coins: integerString, currency: z.string(), exponent: z.number().int(), net_minor: integerString, creator_minor: integerString, panu_minor: integerString,
  state: z.enum(["held", "validated", "refunded", "suspended"]),
}));
export type CreatorEarning = z.infer<typeof creatorEarningsSchema>[number];

export const dashboardInputSchema = z.object({ from: z.string().datetime(), to: z.string().datetime(), timezone: z.string().trim().max(64).regex(/^[A-Za-z0-9_+\-/]*$/).default("UTC") });
export const earningsInputSchema = dashboardInputSchema.omit({ timezone: true }).extend({ kind: giftKind.optional() });

/** Periods of the Espace Créateur. */
export const DASH_PERIODS = [
  { id: "7j", label: "7 jours", days: 7 },
  { id: "28j", label: "28 jours", days: 28 },
  { id: "90j", label: "90 jours", days: 90 },
  { id: "perso", label: "Personnalisée", days: 0 },
] as const;
export type DashPeriod = (typeof DASH_PERIODS)[number]["id"];
export type PeriodSearch = { periode?: DashPeriod; du?: string; au?: string };
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Reads the period from the address; anything unknown is dropped so the default (28 days) applies. */
export function parsePeriodSearch(search: Record<string, unknown>): PeriodSearch {
  const p = search["periode"]; const du = search["du"]; const au = search["au"];
  return {
    ...(DASH_PERIODS.some((x) => x.id === p) ? { periode: p as DashPeriod } : {}),
    ...(typeof du === "string" && DAY_RE.test(du) ? { du } : {}),
    ...(typeof au === "string" && DAY_RE.test(au) ? { au } : {}),
  };
}
/** Bounds [from, to[ of a period in the member's local time; a custom period needs two ordered dates, one year at most. */
export function dashRange(period: DashPeriod, now: Date, custom?: { du?: string | undefined; au?: string | undefined }): { from: Date; to: Date } | null {
  const preset = DASH_PERIODS.find((p) => p.id === period);
  if (preset && preset.days > 0) {
    const from = new Date(now); from.setHours(0, 0, 0, 0); from.setDate(from.getDate() - (preset.days - 1));
    return { from, to: now };
  }
  if (!custom?.du || !custom.au) return null;
  const from = new Date(`${custom.du}T00:00:00`); const to = new Date(`${custom.au}T00:00:00`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return null;
  to.setDate(to.getDate() + 1);
  if (to <= from || to.getTime() - from.getTime() > 366 * 86_400_000) return null;
  return { from, to };
}

/** A Reel is a video of 60 seconds or less; the database applies the same limit. */
export const REEL_MAX_SECONDS = 60;
export const QUALIFIED_VIEW_RULE = "Une vue qualifiée = une personne, un contenu, un jour. Vos propres vues et les vues non identifiées ne comptent pas.";

/**
 * The six revenue categories. Only `cadeaux` carries money today: a category without a real paying
 * system is "not open" and never shows an amount.
 */
export const REVENUE_CATEGORIES = [
  { id: "videos", label: "Publicités sur vidéos", open: false, closed: "PANU ne diffuse pas encore de publicité dans les vidéos." },
  { id: "reels", label: "Revenus des Reels", open: false, closed: "La rémunération des vues des Reels n’est pas encore ouverte." },
  { id: "abonnements", label: "Abonnements des fans", open: false, closed: "Les abonnements payants aux créateurs ne sont pas encore ouverts." },
  { id: "cadeaux", label: "Cadeaux virtuels", open: true, closed: "" },
  { id: "lives", label: "Lives", open: false, closed: "Les cadeaux reçus en direct sont déjà comptés dans « Cadeaux virtuels ». Aucun autre revenu du direct n’est ouvert." },
  { id: "publications", label: "Publications, photos et stories", open: false, closed: "La rémunération des vues des publications n’est pas encore ouverte." },
] as const;
export type RevenueCategory = (typeof REVENUE_CATEGORIES)[number]["id"];
export function parseCategory(value: unknown): RevenueCategory | undefined {
  return REVENUE_CATEGORIES.find((c) => c.id === value)?.id;
}

export type MoneyLine = { currency: string; exponent: number; minor: bigint; held: bigint; validated: bigint; entries: number };
export function sumMoney(rows: CreatorDashboard["money"]): MoneyLine[] {
  const map = new Map<string, MoneyLine>();
  for (const r of rows) {
    const key = `${r.currency}:${r.exponent}`;
    const line = map.get(key) ?? { currency: r.currency, exponent: r.exponent, minor: 0n, held: 0n, validated: 0n, entries: 0 };
    line.minor += BigInt(r.minor); line.held += BigInt(r.held_minor); line.entries += r.entries;
    line.validated = line.minor - line.held;
    map.set(key, line);
  }
  return [...map.values()];
}
/** Money of one category for the period. Live gifts belong to `cadeaux` only, so `lives` carries no amount of its own. */
export function categoryMoney(data: Pick<CreatorDashboard, "money">, id: RevenueCategory): MoneyLine[] {
  return id === "cadeaux" ? sumMoney(data.money) : [];
}
/** Gift earnings received during lives: shown for information in Lives, already inside `cadeaux`. */
export function liveGiftMoney(data: Pick<CreatorDashboard, "money">): MoneyLine[] {
  return sumMoney(data.money.filter((m) => m.kind === "live"));
}
/** Period total: each earning counted once, through its single category. */
export function periodTotals(data: Pick<CreatorDashboard, "money">): MoneyLine[] {
  const map = new Map<string, MoneyLine>();
  for (const c of REVENUE_CATEGORIES) for (const l of categoryMoney(data, c.id)) {
    const key = `${l.currency}:${l.exponent}`; const t = map.get(key);
    map.set(key, t ? { ...t, minor: t.minor + l.minor, held: t.held + l.held, validated: t.validated + l.validated, entries: t.entries + l.entries } : { ...l });
  }
  return [...map.values()];
}

/** Interactions (likes, comments, shares) per 100 views, one decimal; unknown without a view. */
export function engagementRate(p: Pick<CreatorDashboard["performance"], "views" | "likes" | "comments" | "shares">): number | null {
  if (p.views <= 0) return null;
  return Math.round(((p.likes + p.comments + p.shares) / p.views) * 1000) / 10;
}
const compactFormat = new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 });
export function compactNumber(n: number): string { return compactFormat.format(n); }
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds)); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")} min`;
  if (m > 0) return `${m} min`;
  return `${s} s`;
}
function nextDay(d: string): string { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); }
/** One point per day of the period for one currency, zero where nothing was earned. */
export function moneySeries(rows: CreatorDashboard["daily_money"], currency: string, fromDay: string, toDay: string): { day: string; minor: bigint }[] {
  const totals = new Map<string, bigint>();
  for (const r of rows) if (r.currency === currency) totals.set(r.day, (totals.get(r.day) ?? 0n) + BigInt(r.minor));
  const out: { day: string; minor: bigint }[] = [];
  for (let d = fromDay, i = 0; d <= toDay && i < 400; d = nextDay(d), i += 1) out.push({ day: d, minor: totals.get(d) ?? 0n });
  return out;
}
export const EARNING_STATE_LABELS: Record<CreatorEarning["state"], string> = { held: "En attente", validated: "Disponible", refunded: "Annulé (achat remboursé)", suspended: "Suspendu pour vérification" };
export const GIFT_ORIGIN_LABELS: Record<z.infer<typeof giftKind>, string> = { live: "En direct", post: "Sur une publication", profile: "Sur le profil" };
