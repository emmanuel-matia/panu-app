import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Heart, Loader2, Package, ShoppingCart, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ActionButton } from "@/components/common/ActionButton";
import { EmptyState } from "@/components/common/EmptyState";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney, splitByStore } from "@/lib/market-rules";
import { checkMarketPayment, getMarketCart, getMarketOrders, getMarketPayAccess, searchMarket, type MarketCartLine } from "@/lib/market.functions";
import { paymentCheckMessage } from "@/lib/optgateway-rules";
import { cn } from "@/lib/utils";

import { Field, fieldClass, areaClass, GridSkeleton, marketRpc, ProductGrid, Thumb } from "./market-ui";
import { OrderCard } from "./OrderCard";

const Loading = () => <div className="flex justify-center py-16"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
const BackToMarket = () => <Link to="/marketplace"><ActionButton variant="outline">Parcourir le Market</ActionButton></Link>;

export function CartPage() {
  const { profile } = useAuth();
  const cache = useQueryClient();
  const navigate = useNavigate();
  const load = useServerFn(getMarketCart);
  const access = useServerFn(getMarketPayAccess);
  const cart = useQuery({ queryKey: ["market", "cart"], queryFn: () => load() });
  const pay = useQuery({ queryKey: ["market", "pay-access"], queryFn: () => access() });
  const [methods, setMethods] = useState<Record<string, "delivery" | "pickup">>({});
  const [form, setForm] = useState({ name: profile?.display_name ?? "", phone: "", address: "", city: "", note: "" });
  const [payment, setPayment] = useState<"online" | "on_delivery">("on_delivery");
  const setQty = useMutation({
    mutationFn: (input: { line: MarketCartLine; quantity: number }) => marketRpc(supabase.rpc("market_cart_set", { _product: input.line.product_id, _variant: input.line.variant_id as unknown as string, _color: input.line.color, _size: input.line.size, _quantity: input.quantity })),
    onSuccess: () => void cache.invalidateQueries({ queryKey: ["market"] }), onError: (e: Error) => toast.error(e.message),
  });
  const groups = splitByStore(cart.data ?? []);
  const methodOf = (g: (typeof groups)[number]) => methods[g.storeId] ?? (g.lines[0]!.delivers ? "delivery" : "pickup");
  const feeOf = (g: (typeof groups)[number]) => (methodOf(g) === "delivery" ? g.lines[0]!.delivery_fee : 0);
  const needsAddress = groups.some((g) => methodOf(g) === "delivery");
  const onlineOpen = Boolean(pay.data?.mode) && groups.length > 0 && groups.every((g) => g.currency === "USD" && g.subtotal + feeOf(g) >= 100);
  const online = payment === "online" && onlineOpen;
  const totals = new Map<string, number>();
  for (const g of groups) totals.set(g.currency, (totals.get(g.currency) ?? 0) + g.subtotal + feeOf(g));
  const order = useMutation({
    mutationFn: async () => {
      const payload = { ...form, methods: Object.fromEntries(groups.map((g) => [g.storeId, methodOf(g)])) };
      return marketRpc(online ? supabase.rpc("market_checkout_online", { _p: payload }) : supabase.rpc("market_checkout", { _p: payload }));
    },
    onSuccess: (created) => {
      void cache.invalidateQueries({ queryKey: ["market"] });
      const count = Array.isArray(created) ? created.length : 1;
      toast.success(online ? `${count} commande${count > 1 ? "s" : ""} créée${count > 1 ? "s" : ""} : réglez-${count > 1 ? "les" : "la"} pour ${count > 1 ? "les" : "la"} confirmer` : `${count} commande${count > 1 ? "s" : ""} envoyée${count > 1 ? "s" : ""} ${count > 1 ? "aux vendeurs" : "au vendeur"}`);
      void navigate({ to: "/marketplace/commandes" });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (cart.isPending) return <Loading />;
  if (cart.isError) return <EmptyState icon={ShoppingCart} title="Panier indisponible" description="Votre panier n'a pas pu être chargé." action={<ActionButton onClick={() => void cart.refetch()}>Réessayer</ActionButton>} />;
  if (groups.length === 0) return <EmptyState icon={ShoppingCart} title="Votre panier est vide" description="Ajoutez des produits de différentes boutiques : chaque vendeur recevra sa propre commande." action={<BackToMarket />} />;
  const blocked = groups.some((g) => g.blocked);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); order.mutate(); }} className="space-y-4 px-4 py-4">
      {groups.length > 1 ? <p className="rounded-xl border border-border bg-surface p-3 text-xs leading-relaxed text-surface-foreground">Votre panier contient des articles de {groups.length} boutiques : {groups.length} commandes séparées seront créées, une par vendeur.</p> : null}
      {groups.map((g) => (
        <section key={g.storeId} className="space-y-3 rounded-2xl border border-border bg-surface p-3">
          <h2 className="flex items-center justify-between gap-2 text-sm font-semibold text-foreground"><Link to="/marketplace/boutique/$slug" params={{ slug: g.lines[0]!.store_slug }} className="min-w-0 truncate">{g.storeName}</Link><span className="shrink-0">{formatMoney(g.subtotal, g.currency)}</span></h2>
          <ul className="space-y-3">
            {g.lines.map((l) => (
              <li key={l.line} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
                <Link to="/marketplace/produit/$id" params={{ id: l.product_id }} className="size-16 overflow-hidden rounded-xl bg-muted"><Thumb url={l.image_url} alt={l.name} /></Link>
                <div className="min-w-0 space-y-1">
                  <p className="truncate text-sm text-foreground">{l.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{[l.variant, l.color, l.size].filter(Boolean).join(" · ") || formatMoney(l.unit, l.currency)}</p>
                  {l.available < l.quantity ? <p className="text-xs font-semibold text-destructive">{l.available <= 0 ? "Plus disponible : retirez cet article" : `Il n'en reste que ${l.available}`}</p> : null}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center rounded-full border border-border">
                      <button type="button" aria-label="Diminuer" disabled={setQty.isPending || l.quantity <= 1} onClick={() => setQty.mutate({ line: l, quantity: l.quantity - 1 })} className="flex size-8 items-center justify-center text-foreground disabled:opacity-40">−</button>
                      <span className="w-6 text-center text-xs font-semibold text-foreground">{l.quantity}</span>
                      <button type="button" aria-label="Augmenter" disabled={setQty.isPending || l.quantity >= Math.min(l.available, 99)} onClick={() => setQty.mutate({ line: l, quantity: l.quantity + 1 })} className="flex size-8 items-center justify-center text-foreground disabled:opacity-40">+</button>
                    </div>
                    <span className="text-sm font-bold text-foreground">{formatMoney(l.unit * l.quantity, l.currency)}</span>
                    <button type="button" aria-label={`Retirer ${l.name}`} disabled={setQty.isPending} onClick={() => setQty.mutate({ line: l, quantity: 0 })} className="flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><Trash2 className="size-4" /></button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`Mode de réception pour ${g.storeName}`}>
            {(["delivery", "pickup"] as const).filter((m) => (m === "delivery" ? g.lines[0]!.delivers : g.lines[0]!.pickup)).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={methodOf(g) === m} onClick={() => setMethods((cur) => ({ ...cur, [g.storeId]: m }))}
                className={cn("inline-flex h-9 items-center rounded-full border px-3 text-xs font-medium", methodOf(g) === m ? "border-primary bg-primary/15 text-foreground" : "border-border text-surface-foreground")}>
                {m === "delivery" ? `Livraison à domicile${g.lines[0]!.delivery_fee > 0 ? ` · ${formatMoney(g.lines[0]!.delivery_fee, g.currency)}` : ""}` : "Retrait auprès du vendeur"}
              </button>
            ))}
          </div>
        </section>
      ))}

      <section className="space-y-3 rounded-2xl border border-border bg-surface p-3">
        <h2 className="text-sm font-semibold text-foreground">Informations de livraison</h2>
        <Field label="Nom du destinataire"><input value={form.name} onChange={set("name")} required minLength={2} maxLength={80} autoComplete="name" className={fieldClass} /></Field>
        <Field label="Téléphone" hint="Le vendeur vous appelle sur ce numéro pour la remise."><input value={form.phone} onChange={set("phone")} required type="tel" inputMode="tel" autoComplete="tel" placeholder="+243…" className={fieldClass} /></Field>
        {needsAddress ? <>
          <Field label="Adresse de livraison"><input value={form.address} onChange={set("address")} required minLength={5} maxLength={300} autoComplete="street-address" className={fieldClass} /></Field>
          <Field label="Ville"><input value={form.city} onChange={set("city")} required minLength={2} maxLength={80} autoComplete="address-level2" className={fieldClass} /></Field>
        </> : null}
        <Field label="Note pour le vendeur (facultatif)"><textarea value={form.note} onChange={set("note")} maxLength={500} className={areaClass} /></Field>
      </section>

      <section className="space-y-2 rounded-2xl border border-border bg-surface p-3">
        <h2 className="text-sm font-semibold text-foreground">Paiement</h2>
        <div className="space-y-2" role="radiogroup" aria-label="Moyen de paiement">
          {onlineOpen ? <PayChoice on={online} onClick={() => setPayment("online")} title={pay.data?.mode === "test" ? "Paiement en ligne (mode test)" : "Paiement sécurisé en ligne"} text={pay.data?.mode === "test" ? "Réservé au fondateur et à ses testeurs : aucun argent réel n'est débité." : "Mobile Money ou carte via OPTGateway. La commande est confirmée dès que le paiement est validé."} /> : null}
          <PayChoice on={!online} onClick={() => setPayment("on_delivery")} title="Paiement à la livraison" text="Vous réglez directement le vendeur à la remise ou au retrait. PANU n'encaisse rien." />
        </div>
        {!onlineOpen && pay.data ? <p className="text-[0.6875rem] leading-snug text-muted-foreground">{pay.data.mode ? "Le paiement en ligne est proposé pour les commandes en dollars d'au moins 1 $." : "Le paiement en ligne n'est pas encore ouvert sur PANU Market."}</p> : null}
        <dl className="space-y-1 border-t border-border pt-2">{[...totals.entries()].map(([currency, total]) => <div key={currency} className="flex items-center justify-between text-sm"><dt className="text-muted-foreground">Total {totals.size > 1 ? `(${currency})` : ""}</dt><dd className="text-lg font-bold text-foreground">{formatMoney(total, currency)}</dd></div>)}</dl>
        <ActionButton type="submit" disabled={order.isPending || blocked} className="h-11 w-full">{order.isPending ? "Envoi de la commande…" : blocked ? "Corrigez votre panier" : online ? "Commander et payer" : `Passer ${groups.length > 1 ? `${groups.length} commandes` : "la commande"}`}</ActionButton>
      </section>
    </form>
  );
}

function PayChoice({ on, onClick, title, text }: { on: boolean; onClick: () => void; title: string; text: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick} className={cn("block w-full rounded-xl border p-3 text-left", on ? "border-primary bg-primary/10" : "border-border")}>
      <span className="block text-sm font-semibold text-foreground">{title}</span><span className="block text-xs leading-snug text-muted-foreground">{text}</span>
    </button>
  );
}

export function OrdersPage({ paymentId }: { paymentId?: string | undefined }) {
  const cache = useQueryClient();
  const load = useServerFn(getMarketOrders);
  const check = useServerFn(checkMarketPayment);
  const orders = useQuery({ queryKey: ["market", "orders", "buyer"], queryFn: () => load({ data: { role: "buyer" } }) });
  const checked = useRef(false);
  useEffect(() => {
    if (!paymentId || checked.current) return;
    checked.current = true;
    check({ data: { paymentId } }).then((r) => {
      const m = paymentCheckMessage(r.state, r.lastAttemptFailed);
      const text = r.state === "succeeded" ? "Paiement confirmé : votre commande est payée." : m.text.replace(" : rien n’a été crédité ni activé.", " : la commande reste à régler.");
      (m.tone === "success" ? toast.success : m.tone === "error" ? toast.error : toast.info)(text);
      void cache.invalidateQueries({ queryKey: ["market"] });
    }).catch((e: Error) => toast.error(e.message));
  }, [paymentId, check, cache]);
  if (orders.isPending) return <Loading />;
  if (orders.isError) return <EmptyState icon={Package} title="Commandes indisponibles" description="Vos commandes n'ont pas pu être chargées." action={<ActionButton onClick={() => void orders.refetch()}>Réessayer</ActionButton>} />;
  if (orders.data.length === 0) return <EmptyState icon={Package} title="Aucune commande pour le moment" description="Vos achats sur PANU Market et leur suivi apparaîtront ici." action={<BackToMarket />} />;
  return <div className="space-y-3 px-4 py-4">{orders.data.map((o) => <OrderCard key={o.id} order={o} role="buyer" />)}</div>;
}

export function FavoritesPage() {
  const run = useServerFn(searchMarket);
  const favorites = useQuery({ queryKey: ["market", "favorites"], queryFn: () => run({ data: { favorites: true, limit: 40 } }) });
  if (favorites.isPending) return <div className="px-4 py-4"><GridSkeleton /></div>;
  if (favorites.isError) return <EmptyState icon={Heart} title="Favoris indisponibles" description="Vos favoris n'ont pas pu être chargés." action={<ActionButton onClick={() => void favorites.refetch()}>Réessayer</ActionButton>} />;
  if (favorites.data.length === 0) return <EmptyState icon={Heart} title="Aucun favori" description="Touchez le cœur d'un produit pour le retrouver ici." action={<BackToMarket />} />;
  return <div className="px-4 py-4"><ProductGrid products={favorites.data} /></div>;
}
