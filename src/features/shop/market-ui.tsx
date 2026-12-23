import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Heart, ImageOff, Star } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { compressImage } from "@/lib/image-compress";
import { availabilityLabel, discountPercent, effectivePrice, formatMoney, marketMediaPath, orderStatusLabel, STORE_STATUS_LABELS } from "@/lib/market-rules";
import type { MarketCard } from "@/lib/market.functions";
import { cn } from "@/lib/utils";

/** Appel d'une fonction de la base : le message d'erreur est celui que la base a rédigé pour le membre. */
export async function marketRpc<T>(call: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await call;
  if (error) throw new Error(/[àéèêùç ]/i.test(error.message) && !/function|column|relation|schema|syntax/i.test(error.message) ? error.message : "Action impossible pour le moment. Réessayez.");
  return data;
}

export const fieldClass = "h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden";
export const areaClass = "min-h-24 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden";

export function Field({ label, hint, children }: { label: string; hint?: string | undefined; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-semibold text-foreground">{label}</span>
      {children}
      {hint ? <span className="block text-[0.6875rem] leading-snug text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

export function Thumb({ url, alt, className }: { url: string | null; alt: string; className?: string }) {
  return url ? (
    <img src={url} alt={alt} loading="lazy" decoding="async" className={cn("size-full object-cover", className)} />
  ) : (
    <div className={cn("flex size-full items-center justify-center bg-muted text-muted-foreground", className)}><ImageOff className="size-6" aria-hidden="true" /><span className="sr-only">Pas de photo</span></div>
  );
}

export function Price({ price, promo, currency, size = "sm" }: { price: number; promo: number | null; currency: string; size?: "sm" | "lg" }) {
  const off = discountPercent(price, promo);
  return (
    <span className="flex flex-wrap items-baseline gap-x-1.5">
      <span className={cn("font-bold text-foreground", size === "lg" ? "text-2xl" : "text-sm")}>{formatMoney(effectivePrice(price, promo), currency)}</span>
      {off ? <span className={cn("text-muted-foreground line-through", size === "lg" ? "text-sm" : "text-[0.6875rem]")}>{formatMoney(price, currency)}</span> : null}
      {off ? <span className="rounded-full bg-destructive px-1.5 py-0.5 text-[0.625rem] font-bold text-destructive-foreground">-{off} %</span> : null}
    </span>
  );
}

export function Rating({ value, count }: { value: number | null; count: number }) {
  if (!count || value === null) return null;
  return <span className="inline-flex items-center gap-0.5 text-[0.6875rem] text-muted-foreground"><Star className="size-3 fill-gold text-gold" aria-hidden="true" />{String(value).replace(".", ",")} ({count})</span>;
}

export function StatusPill({ tone, children }: { tone: "ok" | "wait" | "bad" | "info"; children: ReactNode }) {
  const tones = { ok: "border-success/50 text-success", wait: "border-gold/50 text-gold", bad: "border-destructive/50 text-destructive", info: "border-border text-muted-foreground" };
  return <span className={cn("inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[0.6875rem] font-semibold", tones[tone])}>{children}</span>;
}

export function OrderStatusPill({ status, pickup }: { status: string; pickup: boolean }) {
  const tone = status === "delivered" || status === "paid" ? "ok" : status === "cancelled" || status === "refunded" ? "bad" : status === "pending" || status === "payment_pending" ? "wait" : "info";
  return <StatusPill tone={tone}>{orderStatusLabel(status, pickup)}</StatusPill>;
}

export function StoreStatusPill({ status }: { status: string }) {
  return <StatusPill tone={status === "approved" ? "ok" : status === "pending" ? "wait" : "bad"}>{STORE_STATUS_LABELS[status] ?? status}</StatusPill>;
}

export function FavoriteButton({ productId, initial, className }: { productId: string; initial: boolean; className?: string }) {
  const { user } = useAuth();
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  async function toggle() {
    if (!user) { toast.info("Connectez-vous pour enregistrer vos favoris."); return; }
    const next = !on;
    setOn(next); setBusy(true);
    try { await marketRpc(supabase.rpc("market_favorite_set", { _product: productId, _on: next })); }
    catch (e) { setOn(!next); toast.error(e instanceof Error ? e.message : "Favori non enregistré."); }
    finally { setBusy(false); }
  }
  return (
    <button type="button" onClick={toggle} disabled={busy} aria-pressed={on} aria-label={on ? "Retirer des favoris" : "Ajouter aux favoris"}
      className={cn("flex size-9 items-center justify-center rounded-full bg-media-scrim text-on-media backdrop-blur-sm", className)}>
      <Heart className={cn("size-[1.125rem]", on && "fill-destructive text-destructive")} />
    </button>
  );
}

export function ProductCard({ product, className }: { product: MarketCard; className?: string }) {
  return (
    <article className={cn("relative min-w-0 overflow-hidden rounded-2xl border border-border bg-surface", className)}>
      <Link to="/marketplace/produit/$id" params={{ id: product.id }} className="block focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden">
        <div className="aspect-square bg-muted"><Thumb url={product.image_url} alt={product.name} /></div>
        <div className="space-y-1 p-2.5">
          <h3 className="line-clamp-2 min-h-[2.5em] text-[0.8125rem] leading-tight font-medium text-foreground">{product.name}</h3>
          <Price price={product.price} promo={product.promo} currency={product.currency} />
          <p className="truncate text-[0.6875rem] text-muted-foreground">{product.store_name}</p>
          <p className="flex items-center justify-between gap-1">
            <span className={cn("truncate text-[0.6875rem] font-medium", product.stock > 0 ? "text-success" : "text-destructive")}>{availabilityLabel(product.stock)}</span>
            <Rating value={product.rating} count={product.reviews} />
          </p>
        </div>
      </Link>
      <FavoriteButton productId={product.id} initial={product.favorite} className="absolute top-2 right-2" />
    </article>
  );
}

export function ProductGrid({ products }: { products: MarketCard[] }) {
  return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{products.map((p) => <ProductCard key={p.id} product={p} />)}</div>;
}

export function GridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-busy="true" aria-label="Chargement des produits">
      {Array.from({ length: count }, (_, i) => <div key={i} className="overflow-hidden rounded-2xl border border-border bg-surface"><div className="aspect-square animate-pulse bg-muted" /><div className="space-y-2 p-2.5"><div className="h-3 animate-pulse rounded bg-muted" /><div className="h-3 w-1/2 animate-pulse rounded bg-muted" /></div></div>)}
    </div>
  );
}

/** Envoie une photo (compressée sur l'appareil) ou une vidéo dans le dossier privé du vendeur. */
export async function uploadMarketMedia(file: File, userId: string, kind: "image" | "video"): Promise<{ path: string; url: string }> {
  const ready = kind === "image" ? await compressImage(file, { maxSide: 1400, quality: 0.82 }) : file;
  const path = marketMediaPath(userId, ready.type, crypto.randomUUID());
  const { error } = await supabase.storage.from("videos").upload(path, ready, { contentType: ready.type, upsert: false });
  if (error) throw new Error("L'envoi du fichier a échoué. Vérifiez votre connexion et réessayez.");
  return { path, url: URL.createObjectURL(ready) };
}
