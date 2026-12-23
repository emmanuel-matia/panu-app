import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { ActionButton } from "@/components/common/ActionButton";
import { useStepUp } from "@/components/security/StepUp";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney, ORDER_STATUSES, orderStatusLabel, STORE_STATUS_LABELS } from "@/lib/market-rules";
import { getMarketAdmin, type AdminStore, type MarketAdminPayments } from "@/lib/market.functions";
import { isStepUpRequiredError } from "@/lib/passkey-rules";
import { cn } from "@/lib/utils";

import { fieldClass, marketRpc, Price, StatusPill, StoreStatusPill, Thumb } from "./market-ui";
import { OrderCard } from "./OrderCard";

const VIEWS = [{ id: "overview", label: "Vue d'ensemble" }, { id: "stores", label: "Boutiques" }, { id: "products", label: "Produits" }, { id: "orders", label: "Commandes" }, { id: "payments", label: "Transactions" }, { id: "reports", label: "Signalements" }, { id: "categories", label: "Catégories" }] as const;
type View = (typeof VIEWS)[number]["id"];
const KEY = ["market", "admin"] as const;
const Spinner = () => <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
const Failed = ({ error }: { error: Error }) => <p className="py-8 text-center text-sm text-destructive">{error.message}</p>;
const Card = ({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string | undefined }) => <div className="rounded-2xl border border-border bg-surface p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-0.5 font-display text-xl font-bold text-foreground">{value}</p>{hint ? <p className="text-[0.6875rem] leading-snug text-muted-foreground">{hint}</p> : null}</div>;

function useAdmin(kind: Exclude<View, "payments">, status?: string) {
  const load = useServerFn(getMarketAdmin);
  return useQuery({ queryKey: [...KEY, kind, status ?? ""], queryFn: () => load({ data: { kind, ...(status ? { status } : {}) } }) });
}
/** Action d'administration : la base vérifie le droit ; une confirmation de sécurité est demandée quand elle l'exige. */
function useAdminAction<T>(fn: (input: T) => PromiseLike<{ data: unknown; error: { message: string } | null }>, done: string) {
  const cache = useQueryClient();
  const stepUp = useStepUp();
  const m = useMutation({
    mutationFn: (input: T) => marketRpc(fn(input)),
    onSuccess: () => { void cache.invalidateQueries({ queryKey: ["market"] }); toast.success(done); },
    onError: (e: Error, input: T) => { if (isStepUpRequiredError(e.message)) stepUp.request(() => m.mutate(input)); else toast.error(e.message); },
  });
  return { m, dialog: stepUp.dialog };
}

export function MarketAdmin({ founder }: { founder: boolean }) {
  const [view, setView] = useState<View>("overview");
  return (
    <div className="space-y-4">
      <nav aria-label="Rubriques de PANU Market" className="flex gap-2 overflow-x-auto pb-1">
        {VIEWS.filter((v) => founder || v.id !== "payments").map((v) => <button key={v.id} type="button" onClick={() => setView(v.id)} aria-current={view === v.id ? "page" : undefined} className={cn("inline-flex h-9 shrink-0 items-center rounded-full border px-3 text-xs font-semibold", view === v.id ? "border-primary bg-primary/15 text-foreground" : "border-border bg-surface text-surface-foreground")}>{v.label}</button>)}
      </nav>
      {view === "overview" ? <Overview founder={founder} /> : null}
      {view === "stores" ? <Stores /> : null}
      {view === "products" ? <Products /> : null}
      {view === "orders" ? <Orders /> : null}
      {view === "payments" && founder ? <Payments /> : null}
      {view === "reports" ? <Reports /> : null}
      {view === "categories" ? <Categories founder={founder} /> : null}
    </div>
  );
}

function Overview({ founder }: { founder: boolean }) {
  const q = useAdmin("overview");
  const [pct, setPct] = useState("");
  const save = useAdminAction((bps: number) => supabase.rpc("market_admin_commission", { _bps: bps }), "Commission enregistrée");
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Failed error={q.error} />;
  const o = q.data.overview;
  if (!o) return null;
  const orders = Object.values(o.orders).reduce((a, b) => a + b, 0);
  return (
    <div className="space-y-4">
      {save.dialog}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card label="Boutiques validées" value={o.stores["approved"] ?? 0} />
        <Card label="Boutiques à valider" value={o.stores["pending"] ?? 0} />
        <Card label="Boutiques suspendues" value={o.stores["suspended"] ?? 0} />
        <Card label="Produits" value={o.products} hint={`${o.products_hidden} masqué(s)`} />
        <Card label="Commandes" value={orders} hint={`${o.orders["delivered"] ?? 0} livrée(s) · ${o.orders["cancelled"] ?? 0} annulée(s)`} />
        <Card label="Signalements ouverts" value={o.reports_open} />
        {Object.entries(o.delivered).map(([currency, total]) => <Card key={currency} label={`Ventes livrées (${currency})`} value={formatMoney(total, currency)} hint="Réception confirmée par l'acheteur" />)}
        <Card label="Commandes payées en ligne" value={o.paid_online} hint="Confirmées par le prestataire" />
        <Card label="Commission PANU" value={`${o.commission_bps / 100} %`} hint="Appliquée aux nouvelles commandes" />
      </div>
      {founder ? (
        <form onSubmit={(e) => { e.preventDefault(); const n = Number(pct.replace(",", ".")); if (!Number.isFinite(n) || n < 0 || n > 50) { toast.error("Entre 0 et 50 %"); return; } save.m.mutate(Math.round(n * 100)); }} className="space-y-2 rounded-2xl border border-border bg-surface p-3">
          <p className="text-sm font-semibold text-foreground">Modifier la commission</p>
          <p className="text-xs leading-relaxed text-muted-foreground">Le taux s'applique aux commandes passées après le changement ; les commandes existantes gardent le taux de leur création.</p>
          <div className="flex gap-2"><input value={pct} onChange={(e) => setPct(e.target.value)} inputMode="decimal" placeholder={`${o.commission_bps / 100}`} aria-label="Commission en pourcentage" className={cn(fieldClass, "w-28")} /><ActionButton type="submit" disabled={save.m.isPending || !pct.trim()}>Enregistrer</ActionButton></div>
        </form>
      ) : null}
    </div>
  );
}

function Stores() {
  const [status, setStatus] = useState("");
  const q = useAdmin("stores", status || undefined);
  if (q.isError) return <Failed error={q.error} />;
  return (
    <div className="space-y-3">
      <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filtrer les boutiques" className={fieldClass}><option value="">Toutes les boutiques</option>{Object.entries(STORE_STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      {q.isPending ? <Spinner /> : q.data.stores.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">Aucune boutique.</p> : q.data.stores.map((s) => <StoreRow key={s.id} s={s} />)}
    </div>
  );
}
function StoreRow({ s }: { s: AdminStore }) {
  const [reason, setReason] = useState("");
  const act = useAdminAction((input: { action: string; reason: string }) => supabase.rpc("market_admin_store", { _id: s.id, _action: input.action, _reason: input.reason }), "Boutique mise à jour");
  const run = (action: string) => act.m.mutate({ action, reason });
  return (
    <article className="space-y-2 rounded-2xl border border-border bg-surface p-3">
      {act.dialog}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0"><p className="truncate text-sm font-semibold text-foreground">{s.name}</p><p className="truncate text-xs text-muted-foreground">@{s.owner_username} · {s.category ?? "Sans catégorie"} · {s.products} produit(s) · {s.orders} commande(s)</p></div>
        <StoreStatusPill status={s.status} />
      </div>
      <p className="text-xs leading-relaxed text-surface-foreground">{[s.phone, s.email, s.address, s.city, s.country].filter(Boolean).join(" · ") || "Aucune coordonnée"}</p>
      {s.description ? <p className="line-clamp-3 text-xs text-muted-foreground">{s.description}</p> : null}
      {s.status_reason ? <p className="text-xs text-destructive">Motif : {s.status_reason}</p> : null}
      <Link to="/marketplace/boutique/$slug" params={{ slug: s.slug }} className="inline-block text-xs font-semibold text-electric">Voir la boutique</Link>
      {s.status !== "approved" || true ? <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Motif (obligatoire pour refuser ou suspendre)" aria-label={`Motif pour ${s.name}`} className={fieldClass} /> : null}
      <div className="flex flex-wrap gap-2">
        {s.status === "pending" || s.status === "rejected" ? <ActionButton disabled={act.m.isPending} onClick={() => run("approve")}>Valider</ActionButton> : null}
        {s.status === "pending" ? <ActionButton variant="outline" disabled={act.m.isPending} onClick={() => run("reject")}>Refuser</ActionButton> : null}
        {s.status === "approved" ? <ActionButton variant="outline" disabled={act.m.isPending} onClick={() => run("suspend")}>Suspendre</ActionButton> : null}
        {s.status === "suspended" ? <ActionButton disabled={act.m.isPending} onClick={() => run("restore")}>Rétablir</ActionButton> : null}
      </div>
    </article>
  );
}

function Products() {
  const [status, setStatus] = useState("");
  const q = useAdmin("products", status || undefined);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const act = useAdminAction((input: { id: string; hidden: boolean }) => supabase.rpc("market_admin_product", { _id: input.id, _hidden: input.hidden, _reason: reasons[input.id] ?? "" }), "Produit mis à jour");
  if (q.isError) return <Failed error={q.error} />;
  return (
    <div className="space-y-3">
      {act.dialog}
      <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filtrer les produits" className={fieldClass}><option value="">Tous les produits</option><option value="visible">Non masqués</option><option value="hidden">Masqués</option></select>
      {q.isPending ? <Spinner /> : q.data.products.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">Aucun produit.</p> : q.data.products.map((p) => (
        <article key={p.id} className="space-y-2 rounded-2xl border border-border bg-surface p-3">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
            <Link to="/marketplace/produit/$id" params={{ id: p.id }} className="size-14 overflow-hidden rounded-xl bg-muted"><Thumb url={p.image_url} alt={p.name} /></Link>
            <div className="min-w-0 space-y-0.5"><p className="truncate text-sm font-semibold text-foreground">{p.name}</p><Price price={p.price} promo={p.promo} currency={p.currency} /><p className="truncate text-xs text-muted-foreground">{p.store_name} · stock {p.stock}</p></div>
          </div>
          <div className="flex flex-wrap gap-2">{p.hidden ? <StatusPill tone="bad">Masqué</StatusPill> : null}{p.status === "paused" ? <StatusPill tone="wait">En pause</StatusPill> : null}{p.store_status !== "approved" ? <StatusPill tone="wait">Boutique non validée</StatusPill> : null}</div>
          {p.hidden ? <><p className="text-xs text-destructive">Motif : {p.hidden_reason}</p><ActionButton variant="outline" disabled={act.m.isPending} onClick={() => act.m.mutate({ id: p.id, hidden: false })}>Rétablir</ActionButton></> : (
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"><input value={reasons[p.id] ?? ""} onChange={(e) => setReasons((c) => ({ ...c, [p.id]: e.target.value }))} maxLength={300} placeholder="Motif du masquage" aria-label={`Motif pour ${p.name}`} className={fieldClass} /><ActionButton variant="outline" disabled={act.m.isPending} onClick={() => act.m.mutate({ id: p.id, hidden: true })}>Masquer</ActionButton></div>
          )}
        </article>
      ))}
    </div>
  );
}

function Orders() {
  const [status, setStatus] = useState("");
  const q = useAdmin("orders", status || undefined);
  if (q.isError) return <Failed error={q.error} />;
  return (
    <div className="space-y-3">
      <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filtrer les commandes" className={fieldClass}><option value="">Toutes les commandes</option>{ORDER_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
      {q.isPending ? <Spinner /> : q.data.orders.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">Aucune commande.</p> : q.data.orders.map((o) => <OrderCard key={o.id} order={o} role="admin" />)}
    </div>
  );
}

function Payments() {
  const q = useQuery({ queryKey: [...KEY, "payments"], queryFn: async () => (await marketRpc(supabase.rpc("market_admin_payments"))) as unknown as MarketAdminPayments });
  const toggle = useAdminAction((on: boolean) => supabase.rpc("market_admin_online", { _on: on }), "Réglage enregistré");
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Failed error={q.error} />;
  const d = q.data;
  const realOpen = d.online_enabled && d.gateway.live_enabled;
  return (
    <div className="space-y-3">
      {toggle.dialog}
      <div className="space-y-2 rounded-2xl border border-border bg-surface p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold text-foreground">Paiement en ligne des commandes</p><StatusPill tone={d.online_enabled ? "ok" : "wait"}>{d.online_enabled ? "Ouvert" : "Fermé aux membres"}</StatusPill></div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {d.online_enabled
            ? realOpen ? `Les commandes en dollars peuvent être payées en argent réel via OPTGateway ${d.gateway.live_public ? "par tous les membres" : "par votre compte seulement (paiements réels non ouverts aux membres)"}.` : "Ouvert, mais les paiements réels OPTGateway sont désactivés : seuls vous et vos testeurs payez, en mode test."
            : "Fermé : les membres règlent à la livraison. Vous et vos testeurs pouvez essayer le paiement en mode test, sans argent réel."}
        </p>
        <p className="text-xs leading-relaxed text-gold">Avant d'ouvrir : PANU encaissera l'argent des acheteurs pour le compte des vendeurs, alors qu'aucun reversement automatique aux vendeurs n'existe encore.</p>
        <ActionButton variant={d.online_enabled ? "outline" : "brand"} disabled={toggle.m.isPending} onClick={() => toggle.m.mutate(!d.online_enabled)}>{d.online_enabled ? "Fermer le paiement en ligne" : "Ouvrir le paiement en ligne"}</ActionButton>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Card label="Encaissé en réel" value={formatMoney(d.live.collected, "USD")} hint={`${d.live.count} paiement(s) confirmé(s)`} />
        <Card label="Commission PANU (réel)" value={formatMoney(d.live.commission, "USD")} />
      </div>
      {d.rows.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">Aucun paiement en ligne enregistré.</p> : (
        <ul className="space-y-2">{d.rows.map((r) => (
          <li key={r.id} className="space-y-1 rounded-xl border border-border bg-surface p-3 text-xs">
            <p className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold text-foreground">{r.order} · {formatMoney(r.amount, r.currency)}</span><span className="flex gap-1.5">{r.test ? <StatusPill tone="info">Test</StatusPill> : null}<StatusPill tone={r.status === "succeeded" ? "ok" : r.status === "pending" || r.status === "processing" ? "wait" : "bad"}>{{ pending: "En attente", processing: "En vérification", succeeded: "Confirmé", failed: "Échoué", cancelled: "Annulé", refunded: "Remboursé" }[r.status] ?? r.status}</StatusPill></span></p>
            <p className="text-muted-foreground">{r.store} · acheteur @{r.buyer ?? "supprimé"} · {new Date(r.created_at).toLocaleString("fr-FR")}</p>
            {r.reference ? <p className="break-all text-muted-foreground">Référence prestataire : {r.reference} · commission {formatMoney(r.commission, r.currency)}</p> : null}
          </li>
        ))}</ul>
      )}
    </div>
  );
}

function Reports() {
  const [status, setStatus] = useState("open");
  const q = useAdmin("reports", status || undefined);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const act = useAdminAction((id: string) => supabase.rpc("market_admin_report", { _id: id, _note: notes[id] ?? "" }), "Signalement traité");
  if (q.isError) return <Failed error={q.error} />;
  return (
    <div className="space-y-3">
      {act.dialog}
      <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filtrer les signalements" className={fieldClass}><option value="open">À traiter</option><option value="resolved">Traités</option><option value="">Tous</option></select>
      {q.isPending ? <Spinner /> : q.data.reports.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">Aucun signalement.</p> : q.data.reports.map((r) => (
        <article key={r.id} className="space-y-2 rounded-2xl border border-border bg-surface p-3 text-xs">
          <p className="text-sm font-semibold text-foreground">{r.reason}</p>
          <p className="text-muted-foreground">{r.product ? `Produit : ${r.product} · ` : ""}Boutique : {r.store ?? "—"} · par @{r.reporter ?? "supprimé"} · {new Date(r.created_at).toLocaleDateString("fr-FR")}</p>
          {r.details ? <p className="text-surface-foreground">{r.details}</p> : null}
          <div className="flex flex-wrap gap-3">{r.product_id ? <Link to="/marketplace/produit/$id" params={{ id: r.product_id }} className="font-semibold text-electric">Voir le produit</Link> : null}{r.store_slug ? <Link to="/marketplace/boutique/$slug" params={{ slug: r.store_slug }} className="font-semibold text-electric">Voir la boutique</Link> : null}</div>
          {r.status === "open" ? <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"><input value={notes[r.id] ?? ""} onChange={(e) => setNotes((c) => ({ ...c, [r.id]: e.target.value }))} maxLength={300} placeholder="Suite donnée" aria-label="Suite donnée" className={fieldClass} /><ActionButton disabled={act.m.isPending} onClick={() => act.m.mutate(r.id)}>Clore</ActionButton></div> : <p className="text-muted-foreground">Traité : {r.note}</p>}
        </article>
      ))}
    </div>
  );
}

function Categories({ founder }: { founder: boolean }) {
  const q = useAdmin("categories");
  const [name, setName] = useState("");
  const save = useAdminAction((input: { id: string | null; name: string; active: boolean }) => supabase.rpc("market_admin_category", { _id: input.id as unknown as string, _name: input.name, _position: null as unknown as number, _active: input.active }), "Catégorie enregistrée");
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Failed error={q.error} />;
  return (
    <div className="space-y-3">
      {save.dialog}
      {founder ? <form onSubmit={(e) => { e.preventDefault(); save.m.mutate({ id: null, name, active: true }, { onSuccess: () => setName("") }); }} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"><input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={40} placeholder="Nouvelle catégorie" aria-label="Nouvelle catégorie" className={fieldClass} /><ActionButton type="submit" disabled={save.m.isPending}>Ajouter</ActionButton></form> : <p className="text-xs text-muted-foreground">Seul le fondateur modifie les catégories.</p>}
      <ul className="space-y-2">{q.data.categories.map((c) => (
        <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border bg-surface p-3">
          <span className="min-w-0"><span className="block truncate text-sm text-foreground">{c.name}</span><span className="block text-xs text-muted-foreground">{c.products} produit(s) · {c.active ? "Active" : "Désactivée"}</span></span>
          {founder ? <ActionButton variant="outline" disabled={save.m.isPending} onClick={() => save.m.mutate({ id: c.id, name: c.name, active: !c.active })}>{c.active ? "Désactiver" : "Activer"}</ActionButton> : null}
        </li>
      ))}</ul>
    </div>
  );
}
void orderStatusLabel;
