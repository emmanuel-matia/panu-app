import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, CreditCard, MapPin, Phone, Store } from "lucide-react";
import { toast } from "sonner";

import { ActionButton } from "@/components/common/ActionButton";
import { supabase } from "@/integrations/supabase/client";
import { buyerActions, formatMoney, ORDER_ACTION_LABELS, orderStatusLabel, sellerActions, type OrderAction } from "@/lib/market-rules";
import { startMarketPayment, type MarketOrder } from "@/lib/market.functions";
import { cn } from "@/lib/utils";

import { areaClass, marketRpc, OrderStatusPill, Thumb } from "./market-ui";

/** Une commande, vue par l'acheteur ou par le vendeur ; l'administration l'affiche sans action. */
export function OrderCard({ order: o, role }: { order: MarketOrder; role: "buyer" | "seller" | "admin" }) {
  const cache = useQueryClient();
  const pay = useServerFn(startMarketPayment);
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<OrderAction | null>(null);
  const [note, setNote] = useState("");
  const pickup = o.delivery_method === "pickup";
  const paid = Boolean(o.paid_at);
  const actions = role === "seller" ? sellerActions(o.status, paid) : role === "buyer" ? buyerActions(o.status === "payment_pending" ? "pending" : o.status, paid) : [];
  const act = useMutation({
    mutationFn: (input: { action: OrderAction; note: string }) => marketRpc(supabase.rpc("market_order_action", { _id: o.id, _action: input.action, _note: input.note })),
    onSuccess: () => { setAsking(null); setNote(""); void cache.invalidateQueries({ queryKey: ["market"] }); toast.success("Commande mise à jour"); },
    onError: (e: Error) => toast.error(e.message),
  });
  const payNow = useMutation({
    mutationFn: () => pay({ data: { orderId: o.id } }),
    onSuccess: (r) => { window.location.assign(r.url); }, onError: (e: Error) => toast.error(e.message),
  });
  function run(action: OrderAction) {
    if (action === "cancel" || action === "ship") { setAsking(action); return; }
    act.mutate({ action, note: "" });
  }
  return (
    <article className="overflow-hidden rounded-2xl border border-border bg-surface">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3 text-left">
        <span className="min-w-0 space-y-1">
          <span className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold text-foreground">{o.number}</span><OrderStatusPill status={o.status} pickup={pickup} /></span>
          <span className="block truncate text-xs text-muted-foreground">{role === "buyer" ? o.store_name : `${o.recipient_name}${o.buyer_username ? ` · @${o.buyer_username}` : ""}`}{role === "admin" ? ` · ${o.store_name}` : ""} · {new Date(o.created_at).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })}</span>
          <span className="block text-sm font-bold text-foreground">{formatMoney(o.total, o.currency)} <span className="text-xs font-normal text-muted-foreground">· {o.items.reduce((n, i) => n + i.quantity, 0)} article{o.items.reduce((n, i) => n + i.quantity, 0) > 1 ? "s" : ""}</span></span>
        </span>
        <ChevronDown className={cn("size-5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>

      {open ? (
        <div className="space-y-3 border-t border-border p-3">
          <ul className="space-y-2">
            {o.items.map((i) => (
              <li key={i.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
                <span className="size-12 overflow-hidden rounded-lg bg-muted"><Thumb url={i.image_url} alt="" /></span>
                <span className="min-w-0"><span className="block truncate text-sm text-foreground">{i.name}</span><span className="block truncate text-xs text-muted-foreground">{[i.variant, i.color, i.size].filter(Boolean).join(" · ") || "—"} · × {i.quantity}</span></span>
                <span className="shrink-0 text-sm font-semibold text-foreground">{formatMoney(i.unit * i.quantity, o.currency)}</span>
              </li>
            ))}
          </ul>
          <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-y-1 text-xs text-muted-foreground">
            <dt>Sous-total</dt><dd className="text-foreground">{formatMoney(o.subtotal, o.currency)}</dd>
            <dt>{pickup ? "Retrait auprès du vendeur" : "Frais de livraison"}</dt><dd className="text-foreground">{formatMoney(o.delivery_fee, o.currency)}</dd>
            <dt className="font-semibold text-foreground">Total</dt><dd className="font-bold text-foreground">{formatMoney(o.total, o.currency)}</dd>
            {role !== "buyer" ? <><dt>Commission PANU ({o.commission_bps / 100} %)</dt><dd className="text-foreground">{formatMoney(o.commission, o.currency)}</dd></> : null}
            <dt>Paiement</dt><dd className="text-foreground">{o.payment_method === "online" ? (paid ? "En ligne · confirmé" : "En ligne · non reçu") : "À la livraison, au vendeur"}</dd>
          </dl>
          <div className="space-y-1 rounded-xl border border-border bg-background p-2.5 text-xs leading-relaxed text-surface-foreground">
            <p className="font-semibold text-foreground">{pickup ? "Retrait par" : "Livraison à"} {o.recipient_name}</p>
            <p className="flex items-center gap-1"><Phone className="size-3" /> {o.recipient_phone}</p>
            {!pickup ? <p className="flex items-center gap-1"><MapPin className="size-3" /> {[o.recipient_address, o.recipient_city].filter(Boolean).join(", ")}</p> : o.store_address ? <p className="flex items-center gap-1"><Store className="size-3" /> {[o.store_address, o.store_city].filter(Boolean).join(", ")}</p> : null}
            {o.buyer_note ? <p>Note : {o.buyer_note}</p> : null}
            {o.tracking ? <p>Suivi : {o.tracking}</p> : null}
            {role === "buyer" && o.store_phone ? <p>Vendeur : <a href={`tel:${o.store_phone}`} className="text-electric">{o.store_phone}</a>{o.store_slug ? <> · <Link to="/marketplace/boutique/$slug" params={{ slug: o.store_slug }} className="text-electric">Voir la boutique</Link></> : null}</p> : null}
          </div>
          <ol className="space-y-1.5 border-l border-border pl-3">
            {o.events.map((e, i) => <li key={i} className="text-xs text-muted-foreground"><span className="font-semibold text-foreground">{orderStatusLabel(e.status, pickup)}</span> · {new Date(e.at).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{e.note ? <span className="block">{e.note}</span> : null}</li>)}
          </ol>

          {role === "buyer" && o.status === "payment_pending" ? <ActionButton onClick={() => payNow.mutate()} disabled={payNow.isPending} className="w-full gap-2"><CreditCard className="size-4" /> {payNow.isPending ? "Ouverture du paiement…" : `Payer ${formatMoney(o.total, o.currency)}`}</ActionButton> : null}
          {role === "seller" && o.status === "payment_pending" ? <p className="text-xs text-muted-foreground">En attente du paiement de l'acheteur. Ne préparez rien avant le statut « Payée ».</p> : null}
          {role === "seller" && o.status === "shipped" ? <p className="text-xs text-muted-foreground">En attente de la confirmation de réception par l'acheteur.</p> : null}

          {asking ? (
            <form onSubmit={(e) => { e.preventDefault(); act.mutate({ action: asking, note }); }} className="space-y-2">
              <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} required={asking === "cancel" && role === "seller"} aria-label={asking === "cancel" ? "Motif de l'annulation" : "Informations de suivi"}
                placeholder={asking === "cancel" ? (role === "seller" ? "Motif de l'annulation (obligatoire)" : "Motif (facultatif)") : "Transporteur, numéro de suivi ou consigne de retrait (facultatif)"} className={areaClass} />
              <div className="flex flex-wrap gap-2"><ActionButton type="submit" disabled={act.isPending}>{ORDER_ACTION_LABELS[asking]}</ActionButton><ActionButton type="button" variant="ghost" onClick={() => setAsking(null)}>Retour</ActionButton></div>
            </form>
          ) : actions.length ? (
            <div className="flex flex-wrap gap-2">{actions.map((a) => <ActionButton key={a} variant={a === "cancel" ? "outline" : "brand"} disabled={act.isPending} onClick={() => run(a)}>{role === "seller" && a === "ship" && pickup ? "Marquer prête à retirer" : ORDER_ACTION_LABELS[a]}</ActionButton>)}</div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
