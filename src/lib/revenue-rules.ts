import { z } from "zod";

const integerString = z.union([z.string().regex(/^-?\d+$/), z.number().int().safe()]).transform(String);
const kind = z.enum(["live", "post", "profile"]);
export const revenueDashboardSchema = z.object({
  days: z.number().int(), today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  daily: z.array(z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), kind, currency: z.string(), exponent: z.number().int(), minor: integerString })),
  sources: z.array(z.object({ kind, currency: z.string(), exponent: z.number().int(), minor: integerString, sends: z.number().int() })),
  balances: z.array(z.object({ currency: z.string(), exponent: z.number().int(), earned_minor: integerString, held_minor: integerString, reserved_minor: integerString, paid_minor: integerString, available_minor: integerString })),
  hold_days: z.number().int(), gift_creator_percent: z.coerce.number().nullable(),
  territory: z.object({ country: z.string().nullable(), detected: z.boolean(), active: z.boolean() }),
});
export type RevenueDashboard = z.infer<typeof revenueDashboardSchema>;
export const revenueInputSchema = z.object({ days: z.number().int().min(1).max(90).default(30), timezone: z.string().trim().max(64).regex(/^[A-Za-z0-9_+\-/]*$/).default("UTC") });

/** Share of fan subscriptions announced by the founder; subscriptions are not open yet, so no amount ever uses it. */
export const FAN_SUBSCRIPTION_CREATOR_PERCENT = 70;
export const REVENUE_SOURCE_LABELS = { live: "Cadeaux en direct", profile: "Cadeaux profil", post: "Cadeaux sur publications" } as const;

export type DayPoint = { day: string; minor: bigint };
function addDays(day: string, delta: number): string {
  const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + delta); return d.toISOString().slice(0, 10);
}
/** One point per day ending today, zero where nothing was earned, for one currency. Days outside the window are ignored. */
export function dailySeries(rows: RevenueDashboard["daily"], currency: string, today: string, days: number): DayPoint[] {
  const totals = new Map<string, bigint>();
  for (const r of rows) if (r.currency === currency) totals.set(r.day, (totals.get(r.day) ?? 0n) + BigInt(r.minor));
  return Array.from({ length: days }, (_, i) => { const day = addDays(today, i - days + 1); return { day, minor: totals.get(day) ?? 0n }; });
}
export function seriesTotal(points: readonly DayPoint[]): bigint { return points.reduce((sum, p) => sum + p.minor, 0n); }
/** Bar height in percent of the best day; a non-zero day always stays visible. */
export function barPercent(minor: bigint, max: bigint): number {
  if (minor <= 0n || max <= 0n) return 0;
  return Math.max(4, Number((minor * 100n) / max));
}
/** Never show a negative available balance (possible after a refund): it reads as zero until new earnings cover it. */
export function shownAvailable(minor: string): string { return BigInt(minor) < 0n ? "0" : minor; }
export function revenueCurrencies(data: Pick<RevenueDashboard, "balances" | "daily" | "sources">): { currency: string; exponent: number }[] {
  const seen = new Map<string, number>();
  for (const r of [...data.balances, ...data.sources, ...data.daily]) if (!seen.has(r.currency)) seen.set(r.currency, r.exponent);
  return [...seen].map(([currency, exponent]) => ({ currency, exponent }));
}
