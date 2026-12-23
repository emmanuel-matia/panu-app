import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Loader2, Package, Pause, Pencil, Play, Plus, Star, Store, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ActionButton } from "@/components/common/ActionButton";
import { EmptyState } from "@/components/common/EmptyState";
import { supabase } from "@/integrations/supabase/client";
import { discountPercent, formatMoney, ORDER_STATUSES } from "@/lib/market-rules";
import { getMarketHome, getMarketOrders, getMarketSeller, type SellerProduct, type SellerSpaceData } from "@/lib/market.functions";
import { cn } from "@/lib/utils";

import { fieldClass, marketRpc, Price, StatusPill, StoreStatusPill, Thumb } from "./market-ui";
import { OrderCard } from "./OrderCard";
import { StoreForm } from "./StoreForm";

export const SELLER_TABS = [
  { id: "tableau", label: "Tableau de bord" }, { id: "boutique", label: "Ma boutique" }, { id: "produits", label: "Mes produits" }, { id: "commandes", label: "Mes commandes" },
  { id: "stock", label: "Gestion du stock" }, { id: "ventes", label: "Mes ventes" }, { id: "revenus", label: "Mes revenus" }, { id: "promotions", label: "Promotions" },
  { id: "avis", label: "Avis clients" }, { id: "parametres", label: "Paramètres" },
] as const;
export type SellerTab = (typeof SELLER_TABS)[number]["id"];
type Seller = NonNullable<SellerSpaceData>;

const Stat = ({ label, value, hint }: { label: string; value: ReactNode; hint?: string | undefined }) => (
  <div className="rounded-2xl border border-border bg-surface p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-0.5 font-display text-xl font-bold text-foreground">{value}</p>{hint ? <p className="mt-0.5 text-[0.6875rem] leading-snug text-muted-foreground">{hint}</p> : null}</div>
);

export function SellerSpace({ tab }: { tab: SellerTab }) {
  const loadSeller = useServerFn(getMarketSeller);
  const loadHome = useServerFn(getMarketHome);
  const seller = useQuery({ queryKey: ["market", "seller"], queryFn: () => loadSeller() });
  const home = useQuery({ queryKey: ["market", "home", "form"], queryFn: () => loadHome() });
  if (seller.isPending || home.isPending) return <div className="flex justify-center py-16"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  if (seller.isError) return <EmptyState icon={Store} title="Espace vendeur indisponible" description="Vos données n'ont pas pu être chargées." action={<ActionButton onClick={() => void seller.refetch()}>Réessayer</ActionButton>} />;
  const categories = home.data?.overview.categories ?? [];
  if (!seller.data) {
    return (
      <div className="space-y-4 px-4 py-4">
        <div className="space-y-1"><h2 className="font-display text-xl font-bold text-foreground">Ouvrir ma boutique</h2><p className="text-sm leading-relaxed text-muted-foreground">Créez votre boutique sur PANU Market. Elle obtient sa propre adresse publique et devient visible après validation par l'équipe PANU. Vous pouvez préparer vos produits en attendant.</p></div>
        <StoreForm store={null} categories={categories} />
      </div>
    );
  }
  const d = seller.data;
  return (
    <div className="space-y-4 py-3">
      <nav aria-label="Rubriques de l'espace vendeur" className="flex gap-2 overflow-x-auto px-4 pb-1">
        {SELLER_TABS.map((t) => <Link key={t.id} to="/marketplace/vendre" search={t.id === "tableau" ? {} : { onglet: t.id }} aria-current={tab === t.id ? "page" : undefined} className={cn("inline-flex h-9 shrink-0 items-center rounded-full border px-3 text-xs font-semibold", tab === t.id ? "border-primary bg-primary/15 text-foreground" : "border-border bg-surface text-surface-foreground")}>{t.label}</Link>)}
        <Link to="/marketplace/vendre/produit" className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-brand px-3 text-xs font-semibold text-primary-foreground"><Plus className="size-4" /> Ajouter un produit</Link>
      </nav>
      <div className="space-y-4 px-4">
        <StoreBanner store={d.store} />
        {tab === "tableau" ? <Dashboard d={d} /> : null}
        {tab === "boutique" ? <StoreForm store={d.store} categories={categories} part="identity" hasProducts={d.products.length > 0} /> : null}
        {tab === "parametres" ? <StoreForm store={d.store} categories={categories} part="settings" hasProducts={d.products.length > 0} /> : null}
        {tab === "produits" ? <Products products={d.products} /> : null}
        {tab === "stock" ? <Stock products={d.products} /> : null}
        {tab === "commandes" ? <SellerOrders /> : null}
        {tab === "ventes" ? <Sales d={d} /> : null}
        {tab === "revenus" ? <Revenue d={d} /> : null}
        {tab === "promotions" ? <Promotions products={d.products} /> : null}
        {tab === "avis" ? <Reviews d={d} /> : null}
      </div>
    </div>
  );
}

function StoreBanner({ store: s }: { store: Seller["store"] }) {
  return (
    <div className="space-y-2 rounded-2xl border border-border bg-surface p-3">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
        <span className="size-11 overflow-hidden rounded-full bg-muted">{s.logo_url ? <Thumb url={s.logo_url} alt="" /> : <span className="flex size-full items-center justify-center"><Store className="size-5 text-muted-foreground" /></span>}</span>
        <span className="min-w-0"><span className="block truncate text-sm font-semibold text-foreground">{s.name}</span><span className="block truncate text-xs text-muted-foreground">panu.site/marketplace/boutique/{s.slug}</span></span>
        <StoreStatusPill status={s.status} />
      </div>
      {s.status === "pending" ? <p className="text-xs leading-relaxed text-muted-foreground">Votre boutique attend la validation de l'équipe PANU. Vos produits seront visibles des acheteurs dès qu'elle sera validée.</p> : null}
      {s.status === "rejected" ? <p className="text-xs leading-relaxed text-destructive">Boutique refusée{s.status_reason ? ` : ${s.status_reason}` : ""}. Corrigez-la dans « Ma boutique » puis enregistrez pour la soumettre à nouveau.</p> : null}
      {s.status === "suspended" ? <p className="text-xs leading-relaxed text-destructive">Boutique suspendue{s.status_reason ? ` : ${s.status_reason}` : ""}. Vos produits ne sont plus visibles.</p> : null}
      {s.status === "approved" ? <Link to="/marketplace/boutique/$slug" params={{ slug: s.slug }} className="inline-flex items-center gap-1 text-xs font-semibold text-electric"><ExternalLink className="size-3.5" /> Voir ma boutique publique</Link> : null}
    </div>
  );
}

function Dashboard({ d }: { d: Seller }) {
  const open = (d.orders["pending"] ?? 0) + (d.orders["paid"] ?? 0);
  const active = d.products.filter((p) => p.status === "active" && !p.hidden).length;
  const low = d.products.filter((p) => p.stock <= 5).length;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Commandes à traiter" value={open} />
        <Stat label="Produits en vente" value={active} hint={`${d.products.length} au total`} />
        <Stat label="Ventes livrées" value={formatMoney(d.delivered_total, d.store.currency)} hint={`${d.orders["delivered"] ?? 0} commande(s) reçue(s) par l'acheteur`} />
        <Stat label="Stock faible" value={low} hint="5 unités ou moins" />
      </div>
      {open > 0 ? <Link to="/marketplace/vendre" search={{ onglet: "commandes" }}><ActionButton className="w-full">Traiter mes commandes</ActionButton></Link> : null}
      {d.products.length === 0 ? <EmptyState icon={Package} title="Aucun produit" description="Ajoutez votre premier produit pour commencer à vendre." action={<Link to="/marketplace/vendre/produit"><ActionButton>Ajouter un produit</ActionButton></Link>} /> : null}
    </div>
  );
}

function useProductAction() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; action: "pause" | "resume" | "delete" | "stock"; value?: number }) => marketRpc(supabase.rpc("market_product_set", { _id: input.id, _action: input.action, ...(input.value !== undefined ? { _value: input.value } : {}) })),
    onSuccess: (_d, input) => { void cache.invalidateQueries({ queryKey: ["market"] }); toast.success(input.action === "delete" ? "Produit supprimé" : input.action === "pause" ? "Produit mis en pause" : input.action === "resume" ? "Produit réactivé" : "Stock mis à jour"); },
    onError: (e: Error) => toast.error(e.message),
  });
}

function ProductState({ p }: { p: SellerProduct }) {
  if (p.hidden) return <StatusPill tone="bad">Masqué par la modération</StatusPill>;
  if (p.status === "paused") return <StatusPill tone="wait">En pause</StatusPill>;
  if (p.stock <= 0) return <StatusPill tone="bad">Rupture</StatusPill>;
  return <StatusPill tone="ok">En vente</StatusPill>;
}

function Products({ products }: { products: SellerProduct[] }) {
  const act = useProductAction();
  const [confirm, setConfirm] = useState<string | null>(null);
  if (products.length === 0) return <EmptyState icon={Package} title="Aucun produit" description="Ajoutez un produit : il apparaîtra dans le catalogue dès que votre boutique sera validée." action={<Link to="/marketplace/vendre/produit"><ActionButton>Ajouter un produit</ActionButton></Link>} />;
  const icon = "flex size-9 items-center justify-center rounded-full border border-border text-foreground hover:bg-muted disabled:opacity-40";
  return (
    <ul className="space-y-3">
      {products.map((p) => (
        <li key={p.id} className="space-y-2 rounded-2xl border border-border bg-surface p-3">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
            <Link to="/marketplace/produit/$id" params={{ id: p.id }} className="size-16 overflow-hidden rounded-xl bg-muted"><Thumb url={p.image_url} alt={p.name} /></Link>
            <div className="min-w-0 space-y-1">
              <p className="truncate text-sm font-semibold text-foreground">{p.name}</p>
              <Price price={p.price} promo={p.promo} currency={p.currency} />
              <div className="flex flex-wrap items-center gap-2"><ProductState p={p} /><span className="text-[0.6875rem] text-muted-foreground">Stock : {p.stock}</span></div>
            </div>
          </div>
          <p className="text-[0.6875rem] text-muted-foreground">{p.views} vue{p.views > 1 ? "s" : ""} de la fiche · {p.favorites} favori{p.favorites > 1 ? "s" : ""} · {p.ordered} commandé{p.ordered > 1 ? "s" : ""} · {p.sold} livré{p.sold > 1 ? "s" : ""}</p>
          {p.hidden && p.hidden_reason ? <p className="text-xs text-destructive">Motif : {p.hidden_reason}</p> : null}
          {confirm === p.id ? (
            <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-foreground">Supprimer définitivement ce produit ?</span><ActionButton variant="outline" disabled={act.isPending} onClick={() => act.mutate({ id: p.id, action: "delete" })}>Supprimer</ActionButton><ActionButton variant="ghost" onClick={() => setConfirm(null)}>Annuler</ActionButton></div>
          ) : (
            <div className="flex gap-2">
              <Link to="/marketplace/vendre/produit" search={{ id: p.id }} aria-label={`Modifier ${p.name}`} className={icon}><Pencil className="size-4" /></Link>
              {p.status === "paused" ? <button type="button" aria-label={`Réactiver ${p.name}`} disabled={act.isPending} onClick={() => act.mutate({ id: p.id, action: "resume" })} className={icon}><Play className="size-4" /></button>
                : <button type="button" aria-label={`Mettre en pause ${p.name}`} disabled={act.isPending} onClick={() => act.mutate({ id: p.id, action: "pause" })} className={icon}><Pause className="size-4" /></button>}
              <button type="button" aria-label={`Supprimer ${p.name}`} onClick={() => setConfirm(p.id)} className={icon}><Trash2 className="size-4" /></button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function Stock({ products }: { products: SellerProduct[] }) {
  if (products.length === 0) return <EmptyState icon={Package} title="Aucun stock à gérer" description="Vos produits et leurs quantités apparaîtront ici." />;
  return <ul className="space-y-2">{[...products].sort((a, b) => a.stock - b.stock).map((p) => <StockRow key={p.id} p={p} />)}</ul>;
}
function StockRow({ p }: { p: SellerProduct }) {
  const act = useProductAction();
  const [value, setValue] = useState(String(p.stock));
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-border bg-surface p-3">
      <span className="min-w-0"><span className="block truncate text-sm text-foreground">{p.name}</span><span className={cn("block text-xs", p.stock <= 0 ? "text-destructive" : p.stock <= 5 ? "text-gold" : "text-muted-foreground")}>{p.stock <= 0 ? "Rupture de stock" : p.stock <= 5 ? "Stock faible" : "En stock"}{p.sku ? ` · Réf. ${p.sku}` : ""}</span></span>
      {p.has_variants ? <Link to="/marketplace/vendre/produit" search={{ id: p.id }} className="shrink-0 text-xs font-semibold text-electric">{p.stock} · par variante</Link> : (
        <form onSubmit={(e) => { e.preventDefault(); const n = Math.floor(Number(value)); if (!Number.isFinite(n) || n < 0) { toast.error("Quantité invalide"); return; } act.mutate({ id: p.id, action: "stock", value: n }); }} className="flex shrink-0 items-center gap-2">
          <input value={value} onChange={(e) => setValue(e.target.value)} inputMode="numeric" aria-label={`Stock de ${p.name}`} className={cn(fieldClass, "h-9 w-16 text-center")} />
          <ActionButton type="submit" variant="outline" disabled={act.isPending || value === String(p.stock)} className="h-9 px-3">OK</ActionButton>
        </form>
      )}
    </li>
  );
}

function SellerOrders() {
  const load = useServerFn(getMarketOrders);
  const [status, setStatus] = useState("");
  const orders = useQuery({ queryKey: ["market", "orders", "seller"], queryFn: () => load({ data: { role: "seller" } }) });
  if (orders.isPending) return <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  if (orders.isError) return <p className="py-8 text-center text-sm text-destructive">Commandes indisponibles. Réessayez.</p>;
  if (orders.data.length === 0) return <EmptyState icon={Package} title="Aucune commande reçue" description="Les commandes de vos clients apparaîtront ici dès le premier achat." />;
  const shown = orders.data.filter((o) => !status || o.status === status);
  return (
    <div className="space-y-3">
      <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filtrer par statut" className={fieldClass}><option value="">Tous les statuts ({orders.data.length})</option>{ORDER_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
      {shown.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">Aucune commande avec ce statut.</p> : shown.map((o) => <OrderCard key={o.id} order={o} role="seller" />)}
    </div>
  );
}

function Sales({ d }: { d: Seller }) {
  const sold = d.products.filter((p) => p.ordered > 0).sort((a, b) => b.ordered - a.ordered);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Commandes livrées" value={d.orders["delivered"] ?? 0} hint="Réception confirmée par l'acheteur" />
        <Stat label="Montant des ventes livrées" value={formatMoney(d.delivered_total, d.store.currency)} hint="Hors frais de livraison" />
        <Stat label="En cours" value={(d.orders["pending"] ?? 0) + (d.orders["paid"] ?? 0) + (d.orders["confirmed"] ?? 0) + (d.orders["preparing"] ?? 0) + (d.orders["shipped"] ?? 0)} />
        <Stat label="Annulées" value={d.orders["cancelled"] ?? 0} />
      </div>
      <h3 className="text-sm font-semibold text-foreground">Performances par produit</h3>
      {sold.length === 0 ? <p className="text-sm text-muted-foreground">Aucun produit commandé pour le moment.</p> : (
        <ul className="space-y-2">{sold.map((p) => <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 rounded-xl border border-border bg-surface p-3 text-sm"><span className="min-w-0 truncate text-foreground">{p.name}</span><span className="shrink-0 text-muted-foreground">{p.ordered} commandé{p.ordered > 1 ? "s" : ""} · {p.sold} livré{p.sold > 1 ? "s" : ""}</span></li>)}</ul>
      )}
    </div>
  );
}

function Revenue({ d }: { d: Seller }) {
  const revenue = useQuery({ queryKey: ["market", "revenue"], queryFn: async () => (await marketRpc(supabase.rpc("market_seller_revenue"))) as { confirmed: number; commission: number; orders: number; test_orders: number } });
  const r = revenue.data;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Revenus confirmés" value={r ? formatMoney(r.confirmed, "USD") : "…"} hint="Commandes payées en ligne et confirmées par le prestataire, commission déduite" />
        <Stat label="Commission PANU" value={`${d.commission_bps / 100} %`} hint={r ? `${formatMoney(r.commission, "USD")} sur ${r.orders} commande(s) payée(s) en ligne` : undefined} />
      </div>
      <div className="space-y-1.5 rounded-2xl border border-border bg-surface p-3 text-xs leading-relaxed text-surface-foreground">
        <p className="text-sm font-semibold text-foreground">Comment vous êtes payé</p>
        <p>Paiement à la livraison : l'acheteur vous règle directement à la remise. PANU n'encaisse rien et ces montants n'apparaissent pas dans vos revenus confirmés.</p>
        <p>Paiement en ligne : PANU encaisse pour vous. Un revenu n'est inscrit qu'après confirmation du paiement par le prestataire.</p>
        <p className="font-semibold text-gold">Reversement aux vendeurs : pas encore ouvert. Aucun retrait n'est proposé tant qu'un prestataire de versement n'est pas activé et testé.</p>
        {r && r.test_orders > 0 ? <p>{r.test_orders} commande(s) payée(s) en mode test : aucun argent réel, non comptée(s).</p> : null}
      </div>
    </div>
  );
}

function Promotions({ products }: { products: SellerProduct[] }) {
  const promos = products.filter((p) => discountPercent(p.price, p.promo));
  return (
    <div className="space-y-3">
      <p className="text-xs leading-relaxed text-muted-foreground">Un produit est en promotion dès qu'il a un prix promotionnel inférieur à son prix. Il apparaît alors dans le rayon « Promotions » du Market.</p>
      {promos.length === 0 ? <p className="rounded-2xl border border-border bg-surface p-4 text-center text-sm text-muted-foreground">Aucune promotion en cours.</p> : (
        <ul className="space-y-2">{promos.map((p) => <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border bg-surface p-3"><span className="min-w-0"><span className="block truncate text-sm text-foreground">{p.name}</span><Price price={p.price} promo={p.promo} currency={p.currency} /></span><Link to="/marketplace/vendre/produit" search={{ id: p.id }} className="shrink-0 text-xs font-semibold text-electric">Modifier</Link></li>)}</ul>
      )}
      {products.filter((p) => !discountPercent(p.price, p.promo)).length > 0 ? <>
        <h3 className="text-sm font-semibold text-foreground">Mettre un produit en promotion</h3>
        <ul className="space-y-2">{products.filter((p) => !discountPercent(p.price, p.promo)).map((p) => <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border bg-surface p-3"><span className="min-w-0 truncate text-sm text-foreground">{p.name} · {formatMoney(p.price, p.currency)}</span><Link to="/marketplace/vendre/produit" search={{ id: p.id }} className="shrink-0 text-xs font-semibold text-electric">Ajouter un prix promo</Link></li>)}</ul>
      </> : null}
    </div>
  );
}

function Reviews({ d }: { d: Seller }) {
  if (d.reviews.length === 0) return <EmptyState icon={Star} title="Aucun avis pour le moment" description="Seuls les acheteurs ayant confirmé la réception d'un produit peuvent laisser un avis." />;
  const avg = d.reviews.reduce((n, r) => n + r.rating, 0) / d.reviews.length;
  return (
    <div className="space-y-3">
      <Stat label="Note moyenne" value={`${avg.toFixed(1).replace(".", ",")} / 5`} hint={`${d.reviews.length} avis`} />
      <ul className="space-y-2">{d.reviews.map((r, i) => <li key={i} className="rounded-2xl border border-border bg-surface p-3"><p className="flex items-center justify-between gap-2 text-xs"><span className="min-w-0 truncate font-semibold text-foreground">{r.author} · {r.product}</span><span className="flex shrink-0 items-center gap-0.5 text-muted-foreground"><Star className="size-3 fill-gold text-gold" />{r.rating}/5</span></p>{r.comment ? <p className="mt-1 text-sm leading-relaxed text-surface-foreground">{r.comment}</p> : null}</li>)}</ul>
    </div>
  );
}
