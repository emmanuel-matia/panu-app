import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ImagePlus, Loader2, Plus, Trash2, Video, X } from "lucide-react";
import { toast } from "sonner";

import { ActionButton } from "@/components/common/ActionButton";
import { EmptyState } from "@/components/common/EmptyState";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { CONDITIONS, moneyInput, parseChoices, parseMoney, PRODUCT_PHOTOS_MAX, PRODUCT_VIDEO_MAX_BYTES } from "@/lib/market-rules";
import { getMarketHome, getMarketProduct, getMarketSeller, type MarketProductDetail } from "@/lib/market.functions";

import { areaClass, Field, fieldClass, marketRpc, Thumb, uploadMarketMedia } from "./market-ui";

type VariantRow = { id?: string; label: string; price: string; stock: string };

export function ProductFormPage({ id }: { id?: string | undefined }) {
  const loadSeller = useServerFn(getMarketSeller);
  const loadProduct = useServerFn(getMarketProduct);
  const loadHome = useServerFn(getMarketHome);
  const seller = useQuery({ queryKey: ["market", "seller"], queryFn: () => loadSeller() });
  const home = useQuery({ queryKey: ["market", "home", "form"], queryFn: () => loadHome() });
  const product = useQuery({ queryKey: ["market", "product-edit", id], enabled: Boolean(id), queryFn: () => loadProduct({ data: { id: id! } }) });
  if (seller.isPending || home.isPending || (id && product.isPending)) return <div className="flex justify-center py-16"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  if (!seller.data) return <EmptyState icon={ImagePlus} title="Ouvrez d'abord votre boutique" description="Un produit appartient toujours à une boutique." action={<Link to="/marketplace/vendre"><ActionButton>Ouvrir ma boutique</ActionButton></Link>} />;
  if (id && (!product.data || !product.data.mine)) return <EmptyState icon={ImagePlus} title="Produit introuvable" description="Ce produit n'existe plus ou n'appartient pas à votre boutique." action={<Link to="/marketplace/vendre" search={{ onglet: "produits" }}><ActionButton variant="outline">Mes produits</ActionButton></Link>} />;
  return <ProductForm key={id ?? "new"} product={id ? (product.data as MarketProductDetail) : null} currency={seller.data.store.currency} categories={home.data?.overview.categories ?? []} />;
}

function ProductForm({ product, currency, categories }: { product: MarketProductDetail | null; currency: string; categories: { id: string; name: string }[] }) {
  const { user } = useAuth();
  const cache = useQueryClient();
  const navigate = useNavigate();
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const blank = { name: "", description: "", category_id: "", price: "", promo: "", stock: "1", sku: "", condition: "new", colors: "", sizes: "", delivery_note: "" };
  const [f, setF] = useState(product ? {
    name: product.name, description: product.description, category_id: product.category_id ?? "", price: moneyInput(product.price), promo: moneyInput(product.promo), stock: String(product.stock), sku: product.sku,
    condition: product.condition, colors: product.colors.join(", "), sizes: product.sizes.join(", "), delivery_note: product.delivery_note,
  } : blank);
  const [photos, setPhotos] = useState<{ path: string; url: string | null }[]>(product?.images ?? []);
  const [video, setVideo] = useState<{ path: string; url: string | null } | null>(product?.video ? { path: product.video, url: product.video_url } : null);
  const [variants, setVariants] = useState<VariantRow[]>(product?.variants.map((v) => ({ id: v.id, label: v.label, price: moneyInput(v.price), stock: String(v.stock) })) ?? []);
  const [busy, setBusy] = useState<"photo" | "video" | null>(null);
  const [again, setAgain] = useState(false);
  const set = (key: keyof typeof f) => (e: { target: { value: string } }) => setF((cur) => ({ ...cur, [key]: e.target.value }));

  async function addPhotos(files: FileList | null) {
    if (!files || !user) return;
    const room = PRODUCT_PHOTOS_MAX - photos.length;
    const list = [...files].filter((x) => x.type.startsWith("image/")).slice(0, room);
    if (list.length < files.length) toast.info(`${PRODUCT_PHOTOS_MAX} photos au maximum par produit.`);
    setBusy("photo");
    try { for (const file of list) { const sent = await uploadMarketMedia(file, user.id, "image"); setPhotos((cur) => [...cur, sent]); } }
    catch (e) { toast.error(e instanceof Error ? e.message : "Envoi impossible."); }
    finally { setBusy(null); }
  }
  async function addVideo(file: File | undefined) {
    if (!file || !user) return;
    if (!["video/mp4", "video/webm", "video/quicktime"].includes(file.type)) { toast.error("Vidéo MP4, WebM ou MOV uniquement."); return; }
    if (file.size > PRODUCT_VIDEO_MAX_BYTES) { toast.error("La vidéo dépasse 50 Mo."); return; }
    setBusy("video");
    try { setVideo(await uploadMarketMedia(file, user.id, "video")); } catch (e) { toast.error(e instanceof Error ? e.message : "Envoi impossible."); } finally { setBusy(null); }
  }
  const save = useMutation({
    mutationFn: () => {
      const price = parseMoney(f.price);
      if (!price) throw new Error("Indiquez un prix valide");
      const promo = f.promo.trim() ? parseMoney(f.promo) : null;
      if (f.promo.trim() && (!promo || promo >= price)) throw new Error("Le prix promotionnel doit être inférieur au prix");
      if (photos.length === 0) throw new Error("Ajoutez au moins une photo");
      const rows = variants.filter((v) => v.label.trim()).map((v) => {
        const vp = v.price.trim() ? parseMoney(v.price) : null;
        if (v.price.trim() && !vp) throw new Error(`Prix invalide pour la variante « ${v.label} »`);
        return { ...(v.id ? { id: v.id } : {}), label: v.label.trim(), price: vp, stock: Math.max(0, Math.floor(Number(v.stock) || 0)) };
      });
      return marketRpc(supabase.rpc("market_product_save", { _p: {
        ...(product ? { id: product.id } : {}), name: f.name, description: f.description, category_id: f.category_id, price, promo, stock: Math.max(0, Math.floor(Number(f.stock) || 0)), sku: f.sku, condition: f.condition,
        colors: parseChoices(f.colors), sizes: parseChoices(f.sizes), delivery_note: f.delivery_note, images: photos.map((p) => p.path), video_path: video?.path ?? null, variants: rows,
      } }));
    },
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ["market"] });
      toast.success(product ? "Produit enregistré" : "Produit ajouté");
      if (again && !product) { setF(blank); setPhotos([]); setVideo(null); setVariants([]); window.scrollTo({ top: 0 }); }
      else void navigate({ to: "/marketplace/vendre", search: { onglet: "produits" } });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const symbol = currency === "CDF" ? "FC" : "$";
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }} className="space-y-4 px-4 py-4">
      <section className="space-y-2">
        <p className="text-xs font-semibold text-foreground">Photos ({photos.length}/{PRODUCT_PHOTOS_MAX}) — la première est la photo principale</p>
        <div className="grid grid-cols-4 gap-2">
          {photos.map((p, i) => (
            <div key={p.path} className="relative aspect-square overflow-hidden rounded-xl border border-border bg-muted">
              <Thumb url={p.url} alt={`Photo ${i + 1}`} />
              <button type="button" aria-label={`Retirer la photo ${i + 1}`} onClick={() => setPhotos((cur) => cur.filter((x) => x.path !== p.path))} className="absolute top-1 right-1 flex size-6 items-center justify-center rounded-full bg-media-scrim text-on-media"><X className="size-3.5" /></button>
            </div>
          ))}
          {photos.length < PRODUCT_PHOTOS_MAX ? <button type="button" onClick={() => photoInput.current?.click()} disabled={busy !== null} className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border text-[0.6875rem] text-muted-foreground">{busy === "photo" ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}Ajouter</button> : null}
        </div>
        <input ref={photoInput} type="file" accept="image/*" multiple hidden aria-label="Photos du produit" onChange={(e) => { void addPhotos(e.target.files); e.target.value = ""; }} />
        <div className="flex items-center gap-2">
          <ActionButton type="button" variant="outline" disabled={busy !== null} onClick={() => videoInput.current?.click()} className="gap-2">{busy === "video" ? <Loader2 className="size-4 animate-spin" /> : <Video className="size-4" />}{video ? "Remplacer la vidéo" : "Ajouter une vidéo (facultatif)"}</ActionButton>
          {video ? <button type="button" onClick={() => setVideo(null)} className="text-xs text-destructive">Retirer la vidéo</button> : null}
        </div>
        <input ref={videoInput} type="file" accept="video/mp4,video/webm,video/quicktime" hidden aria-label="Vidéo du produit" onChange={(e) => { void addVideo(e.target.files?.[0]); e.target.value = ""; }} />
      </section>

      <Field label="Nom du produit"><input value={f.name} onChange={set("name")} required minLength={2} maxLength={120} className={fieldClass} /></Field>
      <Field label="Catégorie"><select value={f.category_id} onChange={set("category_id")} required className={fieldClass}><option value="">Choisir…</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <Field label="Description"><textarea value={f.description} onChange={set("description")} maxLength={3000} className={areaClass} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={`Prix (${symbol})`}><input value={f.price} onChange={set("price")} required inputMode="decimal" placeholder="0" className={fieldClass} /></Field>
        <Field label={`Prix promotionnel (${symbol})`} hint="Facultatif, inférieur au prix."><input value={f.promo} onChange={set("promo")} inputMode="decimal" className={fieldClass} /></Field>
        <Field label="Quantité en stock" hint={variants.some((v) => v.label.trim()) ? "Calculée à partir des variantes." : undefined}><input value={f.stock} onChange={set("stock")} disabled={variants.some((v) => v.label.trim())} inputMode="numeric" className={fieldClass} /></Field>
        <Field label="Référence produit"><input value={f.sku} onChange={set("sku")} maxLength={60} className={fieldClass} /></Field>
      </div>
      <Field label="État du produit"><select value={f.condition} onChange={set("condition")} className={fieldClass}>{CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></Field>
      <Field label="Couleurs" hint="Séparées par des virgules. L'acheteur en choisit une."><input value={f.colors} onChange={set("colors")} placeholder="Noir, Blanc, Bleu" className={fieldClass} /></Field>
      <Field label="Tailles" hint="Séparées par des virgules."><input value={f.sizes} onChange={set("sizes")} placeholder="S, M, L, XL" className={fieldClass} /></Field>

      <section className="space-y-2">
        <p className="text-xs font-semibold text-foreground">Variantes (facultatif)</p>
        <p className="text-[0.6875rem] leading-snug text-muted-foreground">Chaque variante a son propre stock et, si besoin, son propre prix (ex. 64 Go, 128 Go).</p>
        {variants.map((v, i) => (
          <div key={v.id ?? i} className="grid grid-cols-[minmax(0,1fr)_5rem_4rem_auto] items-center gap-2">
            <input value={v.label} onChange={(e) => setVariants((cur) => cur.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} maxLength={60} placeholder="Nom" aria-label={`Nom de la variante ${i + 1}`} className={fieldClass} />
            <input value={v.price} onChange={(e) => setVariants((cur) => cur.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} inputMode="decimal" placeholder="Prix" aria-label={`Prix de la variante ${i + 1}`} className={fieldClass} />
            <input value={v.stock} onChange={(e) => setVariants((cur) => cur.map((x, j) => (j === i ? { ...x, stock: e.target.value } : x)))} inputMode="numeric" placeholder="Stock" aria-label={`Stock de la variante ${i + 1}`} className={fieldClass} />
            <button type="button" aria-label={`Supprimer la variante ${i + 1}`} onClick={() => setVariants((cur) => cur.filter((_, j) => j !== i))} className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><Trash2 className="size-4" /></button>
          </div>
        ))}
        {variants.length < 20 ? <ActionButton type="button" variant="outline" onClick={() => setVariants((cur) => [...cur, { label: "", price: "", stock: "1" }])} className="gap-1.5"><Plus className="size-4" /> Ajouter une variante</ActionButton> : null}
      </section>

      <Field label="Options de livraison de ce produit" hint="Complète les informations de livraison de la boutique."><textarea value={f.delivery_note} onChange={set("delivery_note")} maxLength={300} placeholder="Délai de préparation, colis fragile…" className={areaClass} /></Field>

      {!product ? <label className="flex items-center gap-2 text-xs text-foreground"><input type="checkbox" checked={again} onChange={(e) => setAgain(e.target.checked)} className="size-4 accent-primary" /> Ajouter un autre produit juste après</label> : null}
      <ActionButton type="submit" disabled={save.isPending || busy !== null} className="h-11 w-full">{save.isPending ? "Enregistrement…" : product ? "Enregistrer les modifications" : "Publier le produit"}</ActionButton>
    </form>
  );
}
