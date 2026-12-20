import { CalendarDays } from "lucide-react";
import { useMemo, useState } from "react";
import { DASH_PERIODS, dashRange, type DashPeriod, type MoneyLine, type PeriodSearch } from "@/lib/creator-dashboard-rules";
import { formatGiftMoney } from "@/lib/gifts-data";
import { cn } from "@/lib/utils";

export const moneyText = (minor: bigint | string, exponent: number, currency: string) => formatGiftMoney(minor.toString(), exponent, currency);
export const shortDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });

/** The chosen period and its bounds; `range` is null while a custom period is incomplete. */
export function usePeriodRange(search: PeriodSearch) {
  const period: DashPeriod = search.periode ?? "28j";
  const range = useMemo(() => {
    const r = dashRange(period, new Date(), { du: search.du, au: search.au });
    return r ? { from: r.from.toISOString(), to: r.to.toISOString() } : null;
  }, [period, search.du, search.au]);
  return { period, range, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" };
}

export function PeriodPicker({ search, onChange }: { search: PeriodSearch; onChange: (next: PeriodSearch) => void }) {
  const period = search.periode ?? "28j";
  // Dates are kept here too: the address updates a moment after typing, and the second date must not erase the first.
  const [dates, setDates] = useState({ du: search.du ?? "", au: search.au ?? "" });
  const withDates = (d: { du: string; au: string }): PeriodSearch => ({ periode: "perso", ...(d.du ? { du: d.du } : {}), ...(d.au ? { au: d.au } : {}) });
  const pick = (id: DashPeriod) => onChange(id === "perso" ? withDates(dates) : { periode: id });
  const setDate = (key: "du" | "au", value: string) => { const next = { ...dates, [key]: value }; setDates(next); onChange(withDates(next)); };
  const field = "mt-1 h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm text-foreground";
  return <div className="space-y-3">
    <div role="group" aria-label="Période de consultation" className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
      {DASH_PERIODS.map((p) => <button key={p.id} type="button" aria-pressed={period === p.id} onClick={() => pick(p.id)}
        className={cn("inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold", period === p.id ? "border-transparent bg-brand text-primary-foreground" : "border-border bg-surface text-muted-foreground")}>
        <CalendarDays className="size-4" aria-hidden="true" />{p.label}
      </button>)}
    </div>
    {period === "perso" ? <div className="grid grid-cols-2 gap-3">
      <label className="text-xs text-muted-foreground">Du<input type="date" value={dates.du} max={dates.au || undefined} onChange={(e) => setDate("du", e.target.value)} className={field} /></label>
      <label className="text-xs text-muted-foreground">Au<input type="date" value={dates.au} min={dates.du || undefined} onChange={(e) => setDate("au", e.target.value)} className={field} /></label>
      {dashRange("perso", new Date(), dates) ? null : <p className="col-span-2 text-xs text-muted-foreground">Choisissez deux dates, le début avant la fin, sur un an au plus.</p>}
    </div> : null}
  </div>;
}

/** Amounts of one line set, one per currency; an empty set shows the given fallback, never a zero in an invented currency. */
export function MoneyLines({ lines, pick = "minor", empty, className }: { lines: readonly MoneyLine[]; pick?: "minor" | "held" | "validated"; empty: string; className?: string }) {
  if (!lines.length) return <span className={cn("text-muted-foreground", className)}>{empty}</span>;
  return <>{lines.map((l) => <span key={l.currency} className={cn("block", className)}>{moneyText(l[pick], l.exponent, l.currency)}</span>)}</>;
}

/** Area chart of daily earnings in one currency; the figures are the database's, the drawing only scales them. */
export function MoneyChart({ points, exponent, currency }: { points: readonly { day: string; minor: bigint }[]; exponent: number; currency: string }) {
  const max = points.reduce((m, p) => (p.minor > m ? p.minor : m), 0n);
  const total = points.reduce((s, p) => s + p.minor, 0n);
  const first = points[0]; const last = points[points.length - 1];
  if (!first || !last || max <= 0n) return <p className="py-4 text-sm text-muted-foreground">Aucun gain sur cette période.</p>;
  const step = points.length > 1 ? 100 / (points.length - 1) : 0;
  const xy = points.map((p, i) => `${(points.length > 1 ? i * step : 50).toFixed(2)},${(38 - Number((p.minor * 1000n) / max) * 0.034).toFixed(2)}`);
  return <figure className="mt-3">
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={`Gains par jour en ${currency}, total ${moneyText(total, exponent, currency)}, meilleur jour ${moneyText(max, exponent, currency)}`} className="h-32 w-full">
      <polygon points={`0,40 ${xy.join(" ")} 100,40`} className="fill-accent/20" />
      <polyline points={xy.join(" ")} fill="none" strokeWidth="1.2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" className="stroke-accent" />
    </svg>
    <figcaption className="mt-1 flex justify-between gap-3 text-[0.6875rem] text-muted-foreground"><span>{shortDay(first.day)}</span><span>Meilleur jour : {moneyText(max, exponent, currency)}</span><span>{shortDay(last.day)}</span></figcaption>
  </figure>;
}
