import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Flag, Loader2, Mail, MapPin, MessageCircle, Phone, Share2, Store, Truck } from "lucide-react";
import { toast } from "sonner";

import { ActionButton } from "@/components/common/ActionButton";
import { EmptyState } from "@/components/common/EmptyState";
import { useAuth } from "@/hooks/useAuth";
import { formatMoney } from "@/lib/market-rules";
import { getMarketStore, type MarketCard, type MarketStore } from "@/lib/market.functions";

import { ProductGrid, Rating, StoreStatusPill, Thumb } from "./market-ui";
import { ReportForm } from "./ProductPage";

export function StorePage({ slug, initial }: { slug: string; initial: { store: MarketStore; products: MarketCard[] } | null }) {
  const { user } = useAuth();
  const load = useServerFn(getMarketStore);
  const query = useQuery({ queryKey: ["market", "store", slug, user?.id ?? null], queryFn: () => load({ data: { slug } }), initialData: initial ?? undefined });
  const [reporting, setReporting] = useState(false);
  if (query.isPending) return <div className="flex justify-center py-16"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  if (!query.data) return <EmptyState icon={Store} title="Boutique introuvable" description="Cette boutique n'existe pas ou n'est pas encore validée." action={<Link to="/marketplace"><ActionButton variant="outline">Retour au Market</ActionButton></Link>} />;
  const { store: s, products } = query.data;
  async function share() {
    const url = `${window.location.origin}/marketplace/boutique/${s.slug}`;
    try { if (navigator.share) await navigator.share({ title: s.name, url }); else { await navigator.clipboard.writeText(url); toast.success("Adresse de la boutique copiée"); } } catch { /* partage annulé */ }
  }
  const contact = "inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-foreground";
  return (
    <div className="space-y-4 pb-6">
      <div className="relative">
        <div className="h-36 bg-surface-gradient sm:h-48">{s.cover_url ? <Thumb url={s.cover_url} alt="" /> : null}</div>
        <Link to="/marketplace" aria-label="Retour au Market" className="absolute top-3 left-3 flex size-9 items-center justify-center rounded-full bg-media-scrim text-on-media backdrop-blur-sm"><ArrowLeft className="size-5" /></Link>
        <button type="button" onClick={share} aria-label="Partager la boutique" className="absolute top-3 right-3 flex size-9 items-center justify-center rounded-full bg-media-scrim text-on-media backdrop-blur-sm"><Share2 className="size-[1.125rem]" /></button>
        <span className="absolute -bottom-8 left-4 size-20 overflow-hidden rounded-full border-4 border-background bg-muted">{s.logo_url ? <Thumb url={s.logo_url} alt={`Logo de ${s.name}`} /> : <span className="flex size-full items-center justify-center font-display text-2xl font-bold text-muted-foreground">{s.name.slice(0, 1).toUpperCase()}</span>}</span>
      </div>
      <div className="space-y-3 px-4 pt-8">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2"><h1 className="font-display text-xl font-bold text-foreground">{s.name}</h1>{s.status !== "approved" ? <StoreStatusPill status={s.status} /> : null}</div>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">{s.category ? <span>{s.category}</span> : null}{s.city ? <span className="inline-flex items-center gap-0.5"><MapPin className="size-3" />{[s.city, s.country].filter(Boolean).join(", ")}</span> : null}<Rating value={s.rating} count={s.reviews} /></p>
          <Link to="/@{$username}" params={{ username: s.owner_username }} className="text-xs text-electric">Vendeur : @{s.owner_username}</Link>
        </div>
        {s.description ? <p className="text-sm leading-relaxed whitespace-pre-line text-surface-foreground">{s.description}</p> : null}
        <div className="flex flex-wrap gap-2">
          {s.phone ? <a href={`tel:${s.phone}`} className={contact}><Phone className="size-4" /> Appeler</a> : null}
          {s.whatsapp ? <a href={`https://wa.me/${s.whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" className={contact}><MessageCircle className="size-4" /> WhatsApp</a> : null}
          {s.email ? <a href={`mailto:${s.email}`} className={contact}><Mail className="size-4" /> E-mail</a> : null}
          {s.mine ? <Link to="/marketplace/vendre" className="inline-flex h-9 items-center rounded-full bg-brand px-3 text-xs font-semibold text-primary-foreground">Gérer ma boutique</Link> : null}
        </div>
        <div className="space-y-1 rounded-2xl border border-border bg-surface p-3 text-xs leading-relaxed text-surface-foreground">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><Truck className="size-4" /> Livraison et retrait</p>
          <p>{s.delivers ? `Livraison à domicile${s.delivery_fee > 0 ? ` : ${formatMoney(s.delivery_fee, s.currency)}` : ""}.` : "Pas de livraison à domicile."} {s.pickup ? "Retrait auprès du vendeur possible." : ""}</p>
          {s.address ? <p>Adresse : {s.address}</p> : null}
          {s.delivery_info ? <p>{s.delivery_info}</p> : null}
        </div>
        <h2 className="pt-1 font-display text-base font-bold text-foreground">Produits ({products.length})</h2>
        {products.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">Cette boutique n'a pas encore de produit en vente.</p> : <ProductGrid products={products} />}
        {s.mine ? null : reporting ? <ReportForm storeId={s.id} onDone={() => setReporting(false)} /> : <button type="button" onClick={() => (user ? setReporting(true) : toast.info("Connectez-vous pour signaler une boutique."))} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground underline-offset-2 hover:underline"><Flag className="size-3.5" /> Signaler cette boutique</button>}
      </div>
    </div>
  );
}
