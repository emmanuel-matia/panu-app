import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Flag, Loader2, MapPin, Pencil, ShoppingCart, Star, Store, Truck } from "lucide-react";
import { toast } from "sonner";

import { ActionButton } from "@/components/common/ActionButton";
import { EmptyState } from "@/components/common/EmptyState";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { availabilityLabel, conditionLabel, formatMoney, MARKET_REPORT_REASONS } from "@/lib/market-rules";
import { getMarketProduct, type MarketProductDetail } from "@/lib/market.functions";
import { cn } from "@/lib/utils";

import { areaClass, FavoriteButton, fieldClass, marketRpc, Price, Rating, StatusPill, Thumb } from "./market-ui";

const chip = (on: boolean) => cn("inline-flex h-9 items-center rounded-full border px-3 text-xs font-medium", on ? "border-primary bg-primary/15 text-foreground" : "border-border bg-surface text-surface-foreground");

export function ProductPage({ id, initial }: { id: string; initial: MarketProductDetail | null }) {
  const { user } = useAuth();
  const load = useServerFn(getMarketProduct);
  const query = useQuery({ queryKey: ["market", "product", id, user?.id ?? null], queryFn: () => load({ data: { id } }), initialData: initial ?? undefined });
  if (query.isPending) return <div className="flex justify-center py-16"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  if (!query.data) return <EmptyState icon={Store} title="Produit introuvable" description="Ce produit n'existe plus ou n'est pas disponible." action={<Link to="/marketplace"><ActionButton variant="outline">Retour au Market</ActionButton></Link>} />;
  return <ProductView product={query.data} onChanged={() => void query.refetch()} />;
}

function ProductView({ product: p, onChanged }: { product: MarketProductDetail; onChanged: () => void }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [shot, setShot] = useState(0);
  const [variant, setVariant] = useState<string | null>(p.variants.length === 1 ? p.variants[0]!.id : null);
  const [color, setColor] = useState(p.colors.length === 1 ? p.colors[0]! : "");
  const [size, setSize] = useState(p.sizes.length === 1 ? p.sizes[0]! : "");
  const [qty, setQty] = useState(1);
  const [reporting, setReporting] = useState(false);
  const chosen = p.variants.find((v) => v.id === variant) ?? null;
  const stock = p.variants.length ? (chosen?.stock ?? p.stock) : p.stock;
  const visible = p.status === "active" && !p.hidden && p.store_status === "approved";
  const add = useMutation({
    mutationFn: () => marketRpc(supabase.rpc("market_cart_set", { _product: p.id, _variant: (variant ?? null) as unknown as string, _color: color, _size: size, _quantity: qty })),
    onSuccess: () => { void cache.invalidateQueries({ queryKey: ["market"] }); toast.success("Ajouté au panier", { action: { label: "Voir le panier", onClick: () => void navigate({ to: "/marketplace/panier" }) } }); },
    onError: (e: Error) => toast.error(e.message),
  });
  function addToCart() {
    if (!user) { toast.info("Connectez-vous pour commander."); void navigate({ to: "/connexion" }); return; }
    if (p.variants.length && !variant) { toast.error("Choisissez une variante"); return; }
    if (p.colors.length && !color) { toast.error("Choisissez une couleur"); return; }
    if (p.sizes.length && !size) { toast.error("Choisissez une taille"); return; }
    add.mutate();
  }
  const main = p.images[shot] ?? p.images[0];
  return (
    <div className="space-y-5 pb-28">
      <div className="relative">
        <div className="aspect-square bg-muted sm:aspect-[4/3]"><Thumb url={main?.url ?? null} alt={p.name} className="object-contain" /></div>
        <Link to="/marketplace" aria-label="Retour au Market" className="absolute top-3 left-3 flex size-9 items-center justify-center rounded-full bg-media-scrim text-on-media backdrop-blur-sm"><ArrowLeft className="size-5" /></Link>
        <FavoriteButton productId={p.id} initial={p.favorite} className="absolute top-3 right-3" />
      </div>
      {p.images.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto px-4">
          {p.images.map((img, i) => <button key={img.path} type="button" onClick={() => setShot(i)} aria-label={`Photo ${i + 1}`} aria-pressed={i === shot} className={cn("size-16 shrink-0 overflow-hidden rounded-xl border-2", i === shot ? "border-primary" : "border-transparent")}><Thumb url={img.url} alt="" /></button>)}
        </div>
      ) : null}

      <div className="space-y-3 px-4">
        {!visible ? <p className="rounded-xl border border-gold/50 bg-surface p-3 text-xs text-foreground">{p.hidden ? `Produit masqué par la modération${p.hidden_reason ? ` : ${p.hidden_reason}` : ""}.` : p.status === "paused" ? "Produit en pause : il n'est pas visible des acheteurs." : "Boutique non validée : ce produit n'est pas encore visible des acheteurs."}</p> : null}
        <div className="space-y-1.5">
          <h1 className="font-display text-xl leading-tight font-bold text-foreground">{p.name}</h1>
          <Price price={chosen?.price ?? p.price} promo={chosen?.price ? null : p.promo} currency={p.currency} size="lg" />
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={stock > 0 ? "ok" : "bad"}>{availabilityLabel(stock)}</StatusPill>
            <StatusPill tone="info">{conditionLabel(p.condition)}</StatusPill>
            <Rating value={p.rating} count={p.reviews} />
          </div>
        </div>

        {p.variants.length ? <Choice label="Variante">{p.variants.map((v) => <button key={v.id} type="button" disabled={v.stock <= 0} onClick={() => { setVariant(v.id); setQty(1); }} aria-pressed={variant === v.id} className={cn(chip(variant === v.id), v.stock <= 0 && "opacity-40")}>{v.label}{v.price ? ` · ${formatMoney(v.price, p.currency)}` : ""}</button>)}</Choice> : null}
        {p.colors.length ? <Choice label="Couleur">{p.colors.map((c) => <button key={c} type="button" onClick={() => setColor(c)} aria-pressed={color === c} className={chip(color === c)}>{c}</button>)}</Choice> : null}
        {p.sizes.length ? <Choice label="Taille">{p.sizes.map((s) => <button key={s} type="button" onClick={() => setSize(s)} aria-pressed={size === s} className={chip(size === s)}>{s}</button>)}</Choice> : null}

        <Link to="/marketplace/boutique/$slug" params={{ slug: p.store.slug }} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-2xl border border-border bg-surface p-3">
          <span className="size-11 overflow-hidden rounded-full bg-muted">{p.store.logo_url ? <Thumb url={p.store.logo_url} alt="" /> : <span className="flex size-full items-center justify-center"><Store className="size-5 text-muted-foreground" /></span>}</span>
          <span className="min-w-0"><span className="block truncate text-sm font-semibold text-foreground">{p.store.name}</span><span className="flex items-center gap-1 truncate text-xs text-muted-foreground">{p.store.city ? <><MapPin className="size-3" />{p.store.city} · </> : null}Voir la boutique</span></span>
        </Link>

        <div className="space-y-1.5 rounded-2xl border border-border bg-surface p-3 text-xs leading-relaxed text-surface-foreground">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><Truck className="size-4" /> Livraison</p>
          {p.store.delivers ? <p>Livraison à domicile : {p.store.delivery_fee > 0 ? formatMoney(p.store.delivery_fee, p.currency) : "sans frais annoncés"}.</p> : <p>Cette boutique ne livre pas à domicile.</p>}
          {p.store.pickup ? <p>Retrait auprès du vendeur possible.</p> : null}
          {p.store.delivery_info ? <p>{p.store.delivery_info}</p> : null}
          {p.delivery_note ? <p>{p.delivery_note}</p> : null}
        </div>

        {p.description ? <section className="space-y-1.5"><h2 className="text-sm font-semibold text-foreground">Description</h2><p className="text-sm leading-relaxed whitespace-pre-line text-surface-foreground">{p.description}</p></section> : null}
        {p.video_url ? <video src={p.video_url} controls playsInline preload="metadata" className="w-full rounded-2xl bg-media-backdrop" aria-label={`Vidéo de ${p.name}`} /> : null}
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {p.category ? <><dt>Catégorie</dt><dd className="text-right text-foreground">{p.category}</dd></> : null}
          {p.sku ? <><dt>Référence</dt><dd className="text-right text-foreground">{p.sku}</dd></> : null}
        </dl>

        <Reviews product={p} onChanged={onChanged} />

        {p.mine ? null : reporting ? <ReportForm productId={p.id} onDone={() => setReporting(false)} /> : (
          <button type="button" onClick={() => (user ? setReporting(true) : toast.info("Connectez-vous pour signaler un produit."))} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground underline-offset-2 hover:underline"><Flag className="size-3.5" /> Signaler ce produit</button>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-30 border-t border-border bg-background/95 px-4 py-2.5 backdrop-blur-md">
        <div className="mx-auto grid w-full max-w-2xl grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
          {p.mine ? (
            <Link to="/marketplace/vendre/produit" search={{ id: p.id }} className="col-span-2"><ActionButton className="w-full gap-2"><Pencil className="size-4" /> Modifier ce produit</ActionButton></Link>
          ) : (
            <>
              <div className="flex items-center rounded-full border border-border">
                <button type="button" aria-label="Diminuer la quantité" disabled={qty <= 1} onClick={() => setQty((q) => Math.max(1, q - 1))} className="flex size-10 items-center justify-center text-lg text-foreground disabled:opacity-40">−</button>
                <span aria-live="polite" className="w-7 text-center text-sm font-semibold text-foreground">{qty}</span>
                <button type="button" aria-label="Augmenter la quantité" disabled={qty >= Math.min(stock, 99)} onClick={() => setQty((q) => q + 1)} className="flex size-10 items-center justify-center text-lg text-foreground disabled:opacity-40">+</button>
              </div>
              <ActionButton onClick={addToCart} disabled={!visible || stock <= 0 || add.isPending} className="h-11 w-full gap-2"><ShoppingCart className="size-4" /> {stock <= 0 ? "Rupture de stock" : add.isPending ? "Ajout…" : "Ajouter au panier"}</ActionButton>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Choice({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><p className="text-xs font-semibold text-foreground">{label}</p><div className="flex flex-wrap gap-2">{children}</div></div>;
}

function Reviews({ product: p, onChanged }: { product: MarketProductDetail; onChanged: () => void }) {
  const [rating, setRating] = useState(p.my_review?.rating ?? 5);
  const [comment, setComment] = useState(p.my_review?.comment ?? "");
  const save = useMutation({
    mutationFn: () => marketRpc(supabase.rpc("market_review_save", { _product: p.id, _rating: rating, _comment: comment })),
    onSuccess: () => { toast.success("Merci pour votre avis"); onChanged(); }, onError: (e: Error) => toast.error(e.message),
  });
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold text-foreground">Avis clients {p.reviews ? `(${p.reviews})` : ""}</h2>
      {p.can_review ? (
        <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-2 rounded-2xl border border-border bg-surface p-3">
          <div className="flex items-center gap-1" role="radiogroup" aria-label="Votre note">
            {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} étoile${n > 1 ? "s" : ""}`} onClick={() => setRating(n)}><Star className={cn("size-6", n <= rating ? "fill-gold text-gold" : "text-muted-foreground")} /></button>)}
          </div>
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} placeholder="Votre avis sur ce produit (facultatif)" aria-label="Votre avis" className={areaClass} />
          <ActionButton type="submit" disabled={save.isPending}>{p.my_review ? "Mettre à jour mon avis" : "Publier mon avis"}</ActionButton>
        </form>
      ) : null}
      {p.review_list.length === 0 ? <p className="text-xs text-muted-foreground">Aucun avis pour le moment. Seuls les acheteurs ayant reçu ce produit peuvent en donner un.</p> : (
        <ul className="space-y-2">{p.review_list.map((r, i) => (
          <li key={i} className="rounded-2xl border border-border bg-surface p-3">
            <p className="flex items-center justify-between gap-2 text-xs"><span className="truncate font-semibold text-foreground">{r.author}</span><span className="flex shrink-0 items-center gap-0.5 text-muted-foreground"><Star className="size-3 fill-gold text-gold" />{r.rating}/5 · {new Date(r.at).toLocaleDateString("fr-FR")}</span></p>
            {r.comment ? <p className="mt-1 text-sm leading-relaxed text-surface-foreground">{r.comment}</p> : null}
          </li>
        ))}</ul>
      )}
    </section>
  );
}

export function ReportForm({ productId, storeId, onDone }: { productId?: string; storeId?: string; onDone: () => void }) {
  const [reason, setReason] = useState<string>(MARKET_REPORT_REASONS[0]);
  const [details, setDetails] = useState("");
  const send = useMutation({
    mutationFn: () => marketRpc(supabase.rpc("market_report", { _product: (productId ?? null) as unknown as string, _store: (storeId ?? null) as unknown as string, _reason: reason, _details: details })),
    onSuccess: () => { toast.success("Signalement envoyé à l'équipe PANU"); onDone(); }, onError: (e: Error) => toast.error(e.message),
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); send.mutate(); }} className="space-y-2 rounded-2xl border border-border bg-surface p-3">
      <p className="text-sm font-semibold text-foreground">Signaler</p>
      <select value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Motif" className={fieldClass}>{MARKET_REPORT_REASONS.map((r) => <option key={r}>{r}</option>)}</select>
      <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={500} placeholder="Précisions (facultatif)" aria-label="Précisions" className={areaClass} />
      <div className="flex gap-2"><ActionButton type="submit" disabled={send.isPending}>Envoyer</ActionButton><ActionButton type="button" variant="ghost" onClick={onDone}>Annuler</ActionButton></div>
    </form>
  );
}
