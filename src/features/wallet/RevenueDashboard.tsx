import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { TrendingUp } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { formatGiftMoney } from "@/lib/gifts-data";
import { PAYOUT_TERRITORY_SOON } from "@/lib/payouts-rules";
import { getRevenueDashboard } from "@/lib/revenue.functions";
import { barPercent, dailySeries, FAN_SUBSCRIPTION_CREATOR_PERCENT, REVENUE_SOURCE_LABELS, revenueCurrencies, seriesTotal, shownAvailable } from "@/lib/revenue-rules";

const PERIODS = [7, 30, 90] as const;
const shortDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });

function Source({ label, state, children }: { label: string; state?: string; children: React.ReactNode }) {
  return <li className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-2 text-sm"><span className="min-w-0">{label}{state ? <span className="block text-xs text-muted-foreground">{state}</span> : null}</span><span className="shrink-0 text-right">{children}</span></li>;
}

/** Revenus: real daily earnings, sources, security hold and withdrawable balance. Empty states instead of invented figures. */
export function RevenueDashboard() {
  const { user } = useAuth();
  const fetch = useServerFn(getRevenueDashboard);
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30);
  const q = useQuery({ queryKey: ["revenue-dashboard", user?.id, days], enabled: Boolean(user), queryFn: () => fetch({ data: { days, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" } }) });
  return <section aria-labelledby="revenus-titre" className="space-y-4 rounded-2xl border border-border bg-surface p-4">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
      <h3 id="revenus-titre" className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground"><TrendingUp className="size-5 shrink-0 text-gold" aria-hidden="true" />Revenus</h3>
      <div role="group" aria-label="Période" className="flex shrink-0 gap-1">{PERIODS.map((p) => <button key={p} type="button" aria-pressed={days === p} onClick={() => setDays(p)} className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${days === p ? "border-transparent bg-brand text-primary-foreground" : "border-border text-muted-foreground"}`}>{p} j</button>)}</div>
    </div>
    {q.isPending ? <p className="text-sm text-muted-foreground">Chargement de vos revenus…</p> : q.isError || !q.data ? <p role="alert" className="text-sm text-destructive">Vos revenus ne peuvent pas être confirmés pour l’instant.</p> : (() => {
      const d = q.data;
      const currencies = revenueCurrencies(d);
      return <>
        {d.territory.detected && !d.territory.active ? <p role="status" className="rounded-xl border border-gold/50 p-3 text-sm text-foreground">{PAYOUT_TERRITORY_SOON}. <span className="text-xs text-muted-foreground">Vous gardez l’accès complet à PANU.</span></p> : null}
        {!currencies.length ? <p className="text-sm text-muted-foreground">Aucun revenu enregistré pour l’instant. Vos gains apparaîtront ici dès qu’un cadeau payé avec des Coins achetés vous sera envoyé.</p> : currencies.map(({ currency, exponent }) => {
          const b = d.balances.find((x) => x.currency === currency);
          const points = dailySeries(d.daily, currency, d.today, d.days);
          const total = seriesTotal(points);
          const max = points.reduce((m, p) => (p.minor > m ? p.minor : m), 0n);
          const money = (minor: string | bigint) => formatGiftMoney(minor.toString(), exponent, currency);
          return <div key={currency} className="space-y-3">
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl border border-border p-3"><dt className="text-xs text-muted-foreground">Solde disponible au retrait</dt><dd className="text-lg font-semibold text-gold">{money(shownAvailable(b?.available_minor ?? "0"))}</dd></div>
              <div className="rounded-xl border border-border p-3"><dt className="text-xs text-muted-foreground">En attente</dt><dd className="text-lg font-semibold text-foreground">{money(b?.held_minor ?? "0")}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Total gagné</dt><dd className="font-semibold">{money(b?.earned_minor ?? "0")}</dd></div>
              <div><dt className="text-xs text-muted-foreground">En cours de retrait · déjà versé</dt><dd className="font-semibold">{money(b?.reserved_minor ?? "0")} · {money(b?.paid_minor ?? "0")}</dd></div>
            </dl>
            <div>
              <h4 className="text-xs font-semibold text-muted-foreground">Gains par jour · {d.days} derniers jours · total {money(total)}</h4>
              {total === 0n ? <p className="py-3 text-sm text-muted-foreground">Aucun gain sur cette période.</p> : <>
                <div role="img" aria-label={`Gains par jour en ${currency} sur ${d.days} jours, total ${money(total)}`} className="mt-2 flex h-28 items-end gap-px">{points.map((p) => <div key={p.day} title={`${shortDay(p.day)} : ${money(p.minor)}`} className="flex h-full min-w-0 flex-1 items-end"><div className="w-full rounded-t-sm bg-linear-to-t from-indigo-500 to-blue-400" style={{ height: `${barPercent(p.minor, max)}%` }} /></div>)}</div>
                <div className="mt-1 flex justify-between text-[0.625rem] text-muted-foreground"><span>{shortDay(points[0]?.day ?? d.today)}</span><span>{shortDay(d.today)}</span></div>
                <ul aria-label={`Jours avec gains en ${currency}`} className="mt-2 divide-y divide-border">{points.filter((p) => p.minor > 0n).reverse().slice(0, 10).map((p) => <li key={p.day} className="flex justify-between gap-3 py-1.5 text-sm"><span>{shortDay(p.day)}</span><span className="font-semibold">{money(p.minor)}</span></li>)}</ul>
              </>}
            </div>
          </div>;
        })}
        <div>
          <h4 className="text-xs font-semibold text-muted-foreground">Sources de revenus</h4>
          <ul aria-label="Sources de revenus" className="divide-y divide-border">
            {(["live", "profile", "post"] as const).map((kind) => { const rows = d.sources.filter((s) => s.kind === kind); return <Source key={kind} label={REVENUE_SOURCE_LABELS[kind]}>{rows.length ? rows.map((s) => <span key={s.currency} className="block font-semibold">{formatGiftMoney(s.minor, s.exponent, s.currency)}</span>) : <span className="text-xs text-muted-foreground">Aucun gain</span>}</Source>; })}
            <Source label="Abonnés fans" state="Les abonnements payants ne sont pas encore ouverts"><span className="text-xs text-muted-foreground">Non ouvert</span></Source>
            <Source label="Part des pubs du fil" state="PANU ne diffuse pas encore de publicité"><span className="text-xs text-muted-foreground">Non ouvert</span></Source>
          </ul>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">Partage : {d.gift_creator_percent !== null ? `${d.gift_creator_percent.toLocaleString("fr-FR")} % des cadeaux pour vous` : "part des cadeaux non définie"}, calculés sur l’argent réellement encaissé après frais ; {FAN_SUBSCRIPTION_CREATOR_PERCENT} % des abonnements fans à leur ouverture. Un gain confirmé est retirable sans délai, sauf s’il est affiché « en attente » ou suspendu pour vérification. Un achat remboursé retire les gains correspondants.</p>
        <Button asChild size="sm" variant="outline"><Link to="/parametres/$section" params={{ section: "paiements" }}>Retirer mes gains</Link></Button>
      </>;
    })()}
  </section>;
}
