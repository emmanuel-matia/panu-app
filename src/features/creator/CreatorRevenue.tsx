import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/hooks/useAuth";
import { categoryMoney, EARNING_STATE_LABELS, formatDuration, GIFT_ORIGIN_LABELS, liveGiftMoney, moneySeries, QUALIFIED_VIEW_RULE, REEL_MAX_SECONDS, REVENUE_CATEGORIES, type CreatorDashboard, type CreatorEarning, type PeriodSearch, type RevenueCategory } from "@/lib/creator-dashboard-rules";
import { getCreatorDashboard, getCreatorEarnings } from "@/lib/creator.functions";
import { BOOST_RULE } from "@/lib/creator-rules";
import { FAN_SUBSCRIPTION_CREATOR_PERCENT } from "@/lib/revenue-rules";
import { cn } from "@/lib/utils";
import { MoneyChart, MoneyLines, moneyText, PeriodPicker, usePeriodRange } from "./dashboard-parts";

const nf = (n: number) => n.toLocaleString("fr-FR");
const CLOSED = "Non ouvert";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 py-2 text-sm"><dt className="min-w-0 text-muted-foreground">{label}</dt><dd className="shrink-0 text-right font-semibold text-foreground">{children}</dd></div>;
}
function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="rounded-2xl border border-border bg-surface p-4"><h3 className="text-sm font-semibold text-foreground">{title}</h3>{children}</section>;
}
function ClosedMoney() {
  return <><Row label="Revenus générés">{<span className="font-normal text-muted-foreground">{CLOSED}</span>}</Row><Row label="Revenus en attente">{<span className="font-normal text-muted-foreground">{CLOSED}</span>}</Row><Row label="Revenus validés">{<span className="font-normal text-muted-foreground">{CLOSED}</span>}</Row></>;
}

function History({ rows }: { rows: readonly CreatorEarning[] }) {
  if (!rows.length) return <p className="mt-2 text-sm text-muted-foreground">Aucune transaction sur cette période.</p>;
  return <ul aria-label="Historique des transactions" className="mt-1 divide-y divide-border">{rows.map((r) => <li key={r.id} className="space-y-0.5 py-2.5 text-sm">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
      <span className="min-w-0 truncate font-medium text-foreground">{r.gift_name}{r.quantity > 1 ? ` × ${r.quantity}` : ""}</span>
      <span className={cn("shrink-0 font-semibold", r.state === "refunded" ? "text-muted-foreground line-through" : "text-foreground")}>{moneyText(r.creator_minor, r.exponent, r.currency)}</span>
    </div>
    <p className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })} · {GIFT_ORIGIN_LABELS[r.kind]}{r.sender_username ? ` · de @${r.sender_username}` : ""}</p>
    <p className="text-xs text-muted-foreground">Net encaissé : {moneyText(r.net_minor, r.exponent, r.currency)} · part PANU : {moneyText(r.panu_minor, r.exponent, r.currency)} · <span className={r.state === "validated" ? "font-semibold text-emerald-500" : r.state === "held" ? "font-semibold text-gold" : ""}>{EARNING_STATE_LABELS[r.state]}</span></p>
  </li>)}</ul>;
}

function ContentStats({ d, group }: { d: CreatorDashboard; group: "videos" | "reels" | "publications" }) {
  const c = d.contents.find((x) => x.group === group);
  return <>
    <Row label="Contenus concernés">{nf(c?.total ?? 0)}</Row>
    <Row label="Publiés sur la période">{nf(c?.published ?? 0)}</Row>
    <Row label="Vues sur la période">{nf(c?.views ?? 0)}</Row>
    <Row label="Vues qualifiées">{nf(c?.qualified ?? 0)}</Row>
    {group === "publications" ? <><Row label="Stories créées sur la période">{nf(d.stories.count)}</Row><Row label="Vues des stories">{nf(d.stories.views)}</Row></> : null}
  </>;
}

/** One revenue category in detail: real amounts where a paying system exists, real audience figures everywhere, and each transaction. */
export function CreatorRevenue({ search, category, onChange }: { search: PeriodSearch; category: RevenueCategory; onChange: (next: PeriodSearch & { categorie: RevenueCategory }) => void }) {
  const { user } = useAuth();
  const { period, range, timezone } = usePeriodRange(search);
  const fetch = useServerFn(getCreatorDashboard);
  const fetchHistory = useServerFn(getCreatorEarnings);
  const q = useQuery({ queryKey: ["creator-dashboard", user?.id, range?.from, period === "perso" ? range?.to : period], enabled: Boolean(user && range), queryFn: () => fetch({ data: { from: range!.from, to: range!.to, timezone } }) });
  const withHistory = category === "cadeaux" || category === "lives";
  const history = useQuery({ queryKey: ["creator-earnings", user?.id, category, range?.from, period === "perso" ? range?.to : period], enabled: Boolean(user && range && withHistory), queryFn: () => fetchHistory({ data: { from: range!.from, to: range!.to, ...(category === "lives" ? { kind: "live" as const } : {}) } }) });
  const def = REVENUE_CATEGORIES.find((c) => c.id === category) ?? REVENUE_CATEGORIES[0];
  const d = q.data;

  return <div className="space-y-4">
    <div role="tablist" aria-label="Catégories de revenus" className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
      {REVENUE_CATEGORIES.map((c) => <button key={c.id} type="button" role="tab" aria-selected={c.id === category} onClick={() => onChange({ ...search, categorie: c.id })}
        className={cn("h-10 shrink-0 rounded-full border px-3.5 text-sm font-semibold", c.id === category ? "border-transparent bg-brand text-primary-foreground" : "border-border bg-surface text-muted-foreground")}>{c.label}</button>)}
    </div>
    <PeriodPicker search={search} onChange={(next) => onChange({ ...next, categorie: category })} />
    {!def.open ? <p role="status" className="rounded-2xl border border-gold/50 p-3 text-sm text-foreground"><b>{CLOSED}.</b> {def.closed}</p> : null}

    {!range ? null : q.isPending ? <div className="h-40 animate-pulse rounded-2xl border border-border bg-surface" /> : q.isError || !d ? <p role="alert" className="text-sm text-destructive">Vos revenus ne peuvent pas être chargés pour l’instant.</p> : <>
      {category === "videos" || category === "reels" || category === "publications" ? <Card title={def.label}>
        <dl className="mt-1 divide-y divide-border"><ClosedMoney /><ContentStats d={d} group={category} /></dl>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{category === "publications" ? "Photos, textes et sons publiés. " : category === "reels" ? `Un Reel est une vidéo de ${REEL_MAX_SECONDS} secondes ou moins. ` : `Vidéos de plus de ${REEL_MAX_SECONDS} secondes. `}{QUALIFIED_VIEW_RULE} {BOOST_RULE}</p>
      </Card> : null}

      {category === "abonnements" ? <Card title={def.label}>
        <dl className="mt-1 divide-y divide-border">
          <Row label="Abonnés payants"><span className="font-normal text-muted-foreground">{CLOSED}</span></Row>
          <Row label="Formule d’abonnement"><span className="font-normal text-muted-foreground">{CLOSED}</span></Row>
          <Row label="Montants encaissés"><span className="font-normal text-muted-foreground">{CLOSED}</span></Row>
          <Row label="Part prévue pour le créateur">{FAN_SUBSCRIPTION_CREATOR_PERCENT} %</Row>
          <Row label="Part prévue pour PANU">{100 - FAN_SUBSCRIPTION_CREATOR_PERCENT} %</Row>
        </dl>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Le partage s’appliquera à l’ouverture des abonnements payants ; aucun montant n’est calculé avant.</p>
      </Card> : null}

      {category === "cadeaux" ? (() => {
        const lines = categoryMoney(d, "cadeaux"); const main = lines[0];
        const total = d.gifts.reduce((s, g) => s + g.gifts, 0); const coins = d.gifts.reduce((s, g) => s + BigInt(g.coins), 0n);
        return <>
          <Card title="Cadeaux virtuels reçus">
            <dl className="mt-1 divide-y divide-border">
              <Row label="Revenus générés"><MoneyLines lines={lines} empty="Aucun gain" className="font-normal" /></Row>
              <Row label={`Revenus en attente (sécurité ${d.hold_days} j)`}><MoneyLines lines={lines} pick="held" empty="Aucun gain" className="font-normal" /></Row>
              <Row label="Revenus validés"><MoneyLines lines={lines} pick="validated" empty="Aucun gain" className="font-normal" /></Row>
              <Row label="Cadeaux reçus">{nf(total)}</Row>
              <Row label="Valeur des cadeaux">{coins.toLocaleString("fr-FR")} Coins</Row>
              {(["post", "profile", "live"] as const).map((k) => { const g = d.gifts.find((x) => x.kind === k); return <Row key={k} label={GIFT_ORIGIN_LABELS[k]}>{nf(g?.gifts ?? 0)} cadeau{(g?.gifts ?? 0) > 1 ? "x" : ""}</Row>; })}
              <Row label="Part du créateur">{d.gift_creator_percent !== null ? `${d.gift_creator_percent.toLocaleString("fr-FR")} %` : "Non définie"}</Row>
              <Row label="Part de PANU">{d.gift_creator_percent !== null ? `${(100 - d.gift_creator_percent).toLocaleString("fr-FR")} %` : "Non définie"}</Row>
            </dl>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Un cadeau devient un revenu seulement s’il a été payé avec des Coins achetés : le gain est calculé sur l’argent réellement encaissé après frais, jamais sur une conversion des Coins. Un achat remboursé annule les gains correspondants.</p>
          </Card>
          <Card title="Évolution sur la période">{main ? <MoneyChart points={moneySeries(d.daily_money, main.currency, d.from_day, d.to_day)} exponent={main.exponent} currency={main.currency} /> : <p className="py-4 text-sm text-muted-foreground">Aucun gain sur cette période.</p>}</Card>
        </>;
      })() : null}

      {category === "lives" ? <>
        <Card title="PANU Live">
          <dl className="mt-1 divide-y divide-border">
            <Row label="Directs réalisés">{nf(d.live.sessions)}</Row>
            <Row label="Durée totale">{formatDuration(d.live.seconds)}</Row>
            <Row label="Spectateurs">{nf(d.live.viewers)}</Row>
            <Row label="Pic de spectateurs simultanés">{nf(d.live.peak)}</Row>
            <Row label="Cadeaux reçus pendant les directs">{nf(d.live.gifts)}</Row>
            <Row label="Gains de ces cadeaux (déjà comptés dans Cadeaux virtuels)"><MoneyLines lines={liveGiftMoney(d)} empty="Aucun gain" className="font-normal" /></Row>
            <Row label="Autres revenus du direct"><span className="font-normal text-muted-foreground">{CLOSED}</span></Row>
          </dl>
        </Card>
        <Card title="Historique par session">
          {!d.live.list.length ? <p className="mt-2 text-sm text-muted-foreground">Aucun direct sur cette période.</p> : <ul className="mt-1 divide-y divide-border">{d.live.list.map((l) => <li key={l.id} className="py-2.5 text-sm">
            <p className="truncate font-medium text-foreground">{l.title?.trim() || "Direct sans titre"}</p>
            <p className="text-xs text-muted-foreground">{new Date(l.started_at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })} · {formatDuration(l.seconds)} · {nf(l.viewers)} spectateur{l.viewers > 1 ? "s" : ""} · {nf(l.gifts)} cadeau{l.gifts > 1 ? "x" : ""}{BigInt(l.coins) > 0n ? ` (${BigInt(l.coins).toLocaleString("fr-FR")} Coins)` : ""}</p>
          </li>)}</ul>}
        </Card>
      </> : null}

      {withHistory ? <Card title={category === "lives" ? "Transactions des cadeaux en direct" : "Historique des transactions"}>
        {history.isPending ? <p className="mt-2 text-sm text-muted-foreground">Chargement de l’historique…</p> : history.isError || !history.data ? <p role="alert" className="mt-2 text-sm text-destructive">L’historique ne peut pas être chargé pour l’instant.</p> : <History rows={history.data} />}
      </Card> : null}
    </>}
    <Link to="/espace-createur/portefeuille" className="block text-sm font-semibold text-accent underline">Voir mon portefeuille et mes retraits</Link>
  </div>;
}
