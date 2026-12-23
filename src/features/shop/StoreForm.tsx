import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Camera, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { ActionButton } from "@/components/common/ActionButton";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { moneyInput, parseMoney } from "@/lib/market-rules";
import type { MarketCategory, SellerStore } from "@/lib/market.functions";

import { areaClass, Field, fieldClass, marketRpc, Thumb, uploadMarketMedia } from "./market-ui";

type Media = { path: string | null; url: string | null };

/** Création ou modification de la boutique. `part` limite l'affichage : identité (Ma boutique) ou coordonnées et livraison (Paramètres). */
export function StoreForm({ store, categories, part = "all", hasProducts = false }: { store: SellerStore | null; categories: MarketCategory[]; part?: "all" | "identity" | "settings"; hasProducts?: boolean }) {
  const { user } = useAuth();
  const cache = useQueryClient();
  const [f, setF] = useState({
    name: store?.name ?? "", description: store?.description ?? "", category_id: store?.category_id ?? "", phone: store?.phone ?? "", email: store?.email ?? "", whatsapp: store?.whatsapp ?? "",
    address: store?.address ?? "", city: store?.city ?? "", country: store?.country ?? "", delivery_info: store?.delivery_info ?? "", delivers: store?.delivers ?? true, pickup: store?.pickup ?? true,
    fee: moneyInput(store?.delivery_fee_minor), currency: store?.currency ?? "USD",
  });
  const [logo, setLogo] = useState<Media>({ path: store?.logo_path ?? null, url: store?.logo_url ?? null });
  const [cover, setCover] = useState<Media>({ path: store?.cover_path ?? null, url: store?.cover_url ?? null });
  const [uploading, setUploading] = useState<"logo" | "cover" | null>(null);
  const logoInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const set = (key: keyof typeof f) => (e: { target: { value: string } }) => setF((cur) => ({ ...cur, [key]: e.target.value }));
  async function pick(kind: "logo" | "cover", file: File | undefined) {
    if (!file || !user) return;
    if (!file.type.startsWith("image/")) { toast.error("Choisissez une image."); return; }
    setUploading(kind);
    try { const sent = await uploadMarketMedia(file, user.id, "image"); (kind === "logo" ? setLogo : setCover)(sent); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Envoi impossible."); }
    finally { setUploading(null); }
  }
  const save = useMutation({
    mutationFn: () => {
      const fee = f.fee.trim() ? parseMoney(f.fee) : 0;
      if (fee === null) throw new Error("Frais de livraison invalides");
      return marketRpc(supabase.rpc("market_store_save", { _p: { ...f, delivery_fee: fee, logo_path: logo.path, cover_path: cover.path } }));
    },
    onSuccess: () => { void cache.invalidateQueries({ queryKey: ["market"] }); toast.success(store ? "Boutique enregistrée" : "Boutique créée : elle sera visible après validation par l'équipe PANU"); },
    onError: (e: Error) => toast.error(e.message),
  });
  const identity = part !== "settings"; const settings = part !== "identity";
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }} className="space-y-4">
      {identity ? <>
        <div className="relative">
          <button type="button" onClick={() => coverInput.current?.click()} aria-label="Changer l'image de couverture" className="block h-32 w-full overflow-hidden rounded-2xl border border-dashed border-border bg-surface-gradient">
            {cover.url ? <Thumb url={cover.url} alt="Couverture de la boutique" /> : <span className="flex size-full flex-col items-center justify-center gap-1 text-xs text-muted-foreground">{uploading === "cover" ? <Loader2 className="size-5 animate-spin" /> : <Camera className="size-5" />}Image de couverture</span>}
          </button>
          <button type="button" onClick={() => logoInput.current?.click()} aria-label="Changer le logo" className="absolute -bottom-6 left-4 size-20 overflow-hidden rounded-full border-4 border-background bg-muted">
            {logo.url ? <Thumb url={logo.url} alt="Logo de la boutique" /> : <span className="flex size-full flex-col items-center justify-center text-[0.625rem] text-muted-foreground">{uploading === "logo" ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}Logo</span>}
          </button>
          <input ref={coverInput} type="file" accept="image/*" hidden aria-label="Fichier de couverture" onChange={(e) => { void pick("cover", e.target.files?.[0]); e.target.value = ""; }} />
          <input ref={logoInput} type="file" accept="image/*" hidden aria-label="Fichier du logo" onChange={(e) => { void pick("logo", e.target.files?.[0]); e.target.value = ""; }} />
        </div>
        <div className="space-y-3 pt-6">
          <Field label="Nom commercial"><input value={f.name} onChange={set("name")} required minLength={2} maxLength={60} className={fieldClass} /></Field>
          <Field label="Catégorie"><select value={f.category_id} onChange={set("category_id")} required className={fieldClass}><option value="">Choisir…</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label="Description"><textarea value={f.description} onChange={set("description")} maxLength={1000} placeholder="Ce que vous vendez, votre savoir-faire…" className={areaClass} /></Field>
        </div>
      </> : null}
      {settings ? <div className="space-y-3">
        <Field label="Téléphone de la boutique"><input value={f.phone} onChange={set("phone")} required type="tel" inputMode="tel" placeholder="+243…" className={fieldClass} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="WhatsApp (facultatif)"><input value={f.whatsapp} onChange={set("whatsapp")} type="tel" inputMode="tel" className={fieldClass} /></Field>
          <Field label="E-mail (facultatif)"><input value={f.email} onChange={set("email")} type="email" maxLength={120} className={fieldClass} /></Field>
        </div>
        <Field label="Adresse commerciale"><input value={f.address} onChange={set("address")} maxLength={300} className={fieldClass} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ville"><input value={f.city} onChange={set("city")} maxLength={80} className={fieldClass} /></Field>
          <Field label="Pays"><input value={f.country} onChange={set("country")} maxLength={60} className={fieldClass} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Devise des prix" hint={hasProducts ? "Fixée dès le premier produit." : undefined}><select value={f.currency} onChange={set("currency")} disabled={hasProducts} className={fieldClass}><option value="USD">Dollars ($)</option><option value="CDF">Francs congolais (FC)</option></select></Field>
          <Field label="Frais de livraison"><input value={f.fee} onChange={set("fee")} inputMode="decimal" placeholder="0" className={fieldClass} /></Field>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <label className="flex items-center gap-2 text-xs text-foreground"><input type="checkbox" checked={f.delivers} onChange={(e) => setF((c) => ({ ...c, delivers: e.target.checked }))} className="size-4 accent-primary" /> Livraison à domicile</label>
          <label className="flex items-center gap-2 text-xs text-foreground"><input type="checkbox" checked={f.pickup} onChange={(e) => setF((c) => ({ ...c, pickup: e.target.checked }))} className="size-4 accent-primary" /> Retrait auprès du vendeur</label>
        </div>
        <Field label="Informations de livraison"><textarea value={f.delivery_info} onChange={set("delivery_info")} maxLength={500} placeholder="Zones desservies, délais, horaires de retrait…" className={areaClass} /></Field>
      </div> : null}
      <ActionButton type="submit" disabled={save.isPending || uploading !== null} className="h-11 w-full">{save.isPending ? "Enregistrement…" : store ? "Enregistrer" : "Ouvrir ma boutique"}</ActionButton>
    </form>
  );
}
