import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MARKET_THUMB_PX, signMarket, withImages } from "./market.server";
import { createViewerServerClient } from "./supabase-public.server";

export type MarketCard = {
  id: string; name: string; price: number; promo: number | null; currency: string; stock: number; status: string; hidden: boolean; hidden_reason: string | null;
  category_id: string | null; created_at: string; image: string | null; image_url: string | null;
  store_id: string; store_name: string; store_slug: string; store_status: string; owner_id: string; favorite: boolean; rating: number | null; reviews: number;
};
export type MarketCategory = { id: string; name: string; count: number };
export type MarketStoreChip = { id: string; name: string; slug: string; logo: string | null; logo_url: string | null; owner_id: string; city: string; products: number };
export type MarketOverview = { categories: MarketCategory[]; stores: MarketStoreChip[]; cart: number; my_store: { id: string; slug: string; status: string } | null };
export type MarketVariant = { id: string; label: string; price: number | null; stock: number };
export type MarketProductDetail = MarketCard & {
  description: string; sku: string; condition: string; colors: string[]; sizes: string[]; video: string | null; video_url: string | null; delivery_note: string; mine: boolean;
  category: string | null; images: { path: string; url: string | null }[]; variants: MarketVariant[];
  store: { name: string; slug: string; logo: string | null; logo_url: string | null; city: string; delivers: boolean; pickup: boolean; delivery_fee: number; delivery_info: string };
  review_list: { rating: number; comment: string; at: string; author: string }[]; my_review: { rating: number; comment: string } | null; can_review: boolean;
};
export type MarketStore = {
  id: string; name: string; slug: string; description: string; logo: string | null; cover: string | null; logo_url: string | null; cover_url: string | null; owner_id: string; owner_username: string;
  category: string | null; phone: string; email: string; whatsapp: string; address: string; city: string; country: string; delivery_info: string; delivers: boolean; pickup: boolean;
  delivery_fee: number; currency: string; status: string; mine: boolean; created_at: string; rating: number | null; reviews: number;
};
export type MarketCartLine = {
  line: string; product_id: string; variant_id: string | null; variant: string | null; color: string; size: string; quantity: number; name: string; unit: number; currency: string; available: number;
  image: string | null; image_url: string | null; store_id: string; store_name: string; store_slug: string; owner_id: string; delivers: boolean; pickup: boolean; delivery_fee: number; store_city: string; store_address: string;
};
export type MarketOrderItem = { id: string; product_id: string | null; name: string; variant: string; color: string; size: string; image: string | null; image_url: string | null; unit: number; quantity: number };
export type MarketOrder = {
  id: string; number: string; status: string; payment_method: string; paid_at: string | null; currency: string; subtotal: number; delivery_fee: number; total: number; commission_bps: number; commission: number;
  delivery_method: string; recipient_name: string; recipient_phone: string; recipient_address: string; recipient_city: string; buyer_note: string; tracking: string; created_at: string; updated_at: string;
  received_at: string | null; store_id: string | null; store_name: string; store_slug: string | null; store_phone: string | null; store_whatsapp: string | null; store_address: string | null; store_city: string | null;
  seller_id: string | null; buyer_id: string | null; buyer_username: string | null; buyer_name: string | null; items: MarketOrderItem[]; events: { status: string; note: string; at: string }[];
};
export type SellerStore = {
  id: string; slug: string; name: string; description: string; category_id: string | null; logo_path: string | null; cover_path: string | null; logo_url: string | null; cover_url: string | null;
  phone: string; email: string; whatsapp: string; address: string; city: string; country: string; delivery_info: string; delivers: boolean; pickup: boolean; delivery_fee_minor: number; currency: string;
  status: string; status_reason: string | null; owner_id: string; created_at: string;
};
export type SellerProduct = MarketCard & { views: number; sku: string; has_variants: boolean; favorites: number; sold: number; ordered: number };
export type SellerSpaceData = {
  store: SellerStore; commission_bps: number; products: SellerProduct[]; orders: Record<string, number>; delivered_total: number; paid_total: number;
  reviews: { product: string; rating: number; comment: string; at: string; author: string }[];
} | null;

export type AdminOverview = { stores: Record<string, number>; products: number; products_hidden: number; orders: Record<string, number>; delivered: Record<string, number>; paid_online: number; reports_open: number; commission_bps: number; founder: boolean; can_moderate: boolean };
export type AdminStore = SellerStore & { owner_username: string; category: string | null; products: number; orders: number };
export type AdminReport = { id: string; reason: string; details: string; status: string; created_at: string; note: string | null; reporter: string | null; product_id: string | null; product: string | null; store: string | null; store_slug: string | null };
export type AdminCategory = { id: string; name: string; position: number; active: boolean; products: number };
export type MarketAdminData = { overview: AdminOverview | null; stores: AdminStore[]; products: MarketCard[]; orders: MarketOrder[]; reports: AdminReport[]; categories: AdminCategory[] };

const fail = (error: unknown, message: string): never => { console.error(error); throw new Error(message); };
const cards = async (rows: unknown): Promise<MarketCard[]> => (await withImages((rows ?? []) as Record<string, unknown>[], (r) => r["owner_id"])) as unknown as MarketCard[];

const filterSchema = z.object({
  q: z.string().max(80).optional(), category: z.string().uuid().optional(), store: z.string().uuid().optional(),
  min: z.number().int().min(0).optional(), max: z.number().int().min(0).optional(), currency: z.enum(["USD", "CDF"]).optional(),
  in_stock: z.boolean().optional(), promo: z.boolean().optional(), favorites: z.boolean().optional(),
  sort: z.enum(["new", "popular", "price_asc", "price_desc", "recommended"]).optional(),
  limit: z.number().int().min(1).max(40).optional(), offset: z.number().int().min(0).max(100000).optional(),
});
export type MarketFilter = z.infer<typeof filterSchema>;

/** Accueil du Market : catégories, boutiques validées et rayons calculés à partir des données réelles. */
export const getMarketHome = createServerFn({ method: "GET" }).handler(async () => {
  const client = createViewerServerClient();
  const list = (f: MarketFilter) => client.rpc("market_catalogue", { _f: f });
  const [overview, newest, popular, promos, recommended] = await Promise.all([
    client.rpc("market_overview"), list({ sort: "new", limit: 12 }), list({ sort: "popular", limit: 12 }), list({ promo: true, limit: 12 }), list({ sort: "recommended", limit: 12 }),
  ]);
  if (overview.error || newest.error) fail(overview.error ?? newest.error, "PANU Market est indisponible pour le moment.");
  const o = overview.data as unknown as MarketOverview;
  const logo = await signMarket(o.stores.map((s) => ({ path: s.logo, ownerId: s.owner_id })), 160);
  return {
    overview: { ...o, stores: o.stores.map((s) => ({ ...s, logo_url: logo(s.logo) })) },
    newest: await cards(newest.data), popular: await cards(popular.data), promos: await cards(promos.data), recommended: await cards(recommended.data),
  };
});

export const searchMarket = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => filterSchema.parse(d ?? {}))
  .handler(async ({ data }) => {
    const { data: rows, error } = await createViewerServerClient().rpc("market_catalogue", { _f: data });
    if (error) fail(error, "Recherche indisponible pour le moment.");
    return cards(rows);
  });

export const getMarketProduct = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }): Promise<MarketProductDetail | null> => {
    const { data: row, error } = await createViewerServerClient().rpc("market_product", { _id: data.id });
    if (error) fail(error, "Produit indisponible pour le moment.");
    if (!row) return null;
    const p = row as unknown as MarketProductDetail & { images: string[] };
    const paths = [...(p.images as unknown as string[]), p.video, p.store.logo].map((path) => ({ path, ownerId: p.owner_id }));
    const url = await signMarket(paths);
    return { ...p, image_url: url(p.image), video_url: url(p.video), images: (p.images as unknown as string[]).map((path) => ({ path, url: url(path) })), store: { ...p.store, logo_url: url(p.store.logo) } };
  });

export const getMarketStore = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ slug: z.string().min(1).max(60) }).parse(d))
  .handler(async ({ data }): Promise<{ store: MarketStore; products: MarketCard[] } | null> => {
    const client = createViewerServerClient();
    const { data: row, error } = await client.rpc("market_store_public", { _slug: data.slug });
    if (error) fail(error, "Boutique indisponible pour le moment.");
    if (!row) return null;
    const s = row as unknown as MarketStore;
    const [url, products] = await Promise.all([
      signMarket([{ path: s.logo, ownerId: s.owner_id }, { path: s.cover, ownerId: s.owner_id }]),
      client.rpc("market_catalogue", { _f: { store: s.id, limit: 40 } }),
    ]);
    return { store: { ...s, logo_url: url(s.logo), cover_url: url(s.cover) }, products: await cards(products.data) };
  });

export const getMarketCart = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }): Promise<MarketCartLine[]> => {
  const { data, error } = await context.supabase.rpc("market_cart");
  if (error) fail(error, "Panier indisponible pour le moment.");
  return (await withImages((data ?? []) as Record<string, unknown>[], (r) => r["owner_id"])) as unknown as MarketCartLine[];
});

async function signOrders(rows: unknown): Promise<MarketOrder[]> {
  const orders = (rows ?? []) as unknown as MarketOrder[];
  const url = await signMarket(orders.flatMap((o) => o.items.map((i) => ({ path: i.image, ownerId: o.seller_id }))), MARKET_THUMB_PX);
  return orders.map((o) => ({ ...o, items: o.items.map((i) => ({ ...i, image_url: url(i.image) })) }));
}

export const getMarketOrders = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ role: z.enum(["buyer", "seller"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase.rpc("market_orders_list", { _role: data.role });
    if (error) fail(error, "Commandes indisponibles pour le moment.");
    return signOrders(rows);
  });

export const getMarketSeller = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }): Promise<SellerSpaceData> => {
  const { data, error } = await context.supabase.rpc("market_seller");
  if (error) fail(error, "Espace vendeur indisponible pour le moment.");
  if (!data) return null;
  const d = data as unknown as NonNullable<SellerSpaceData>;
  const owner = d.store.owner_id;
  const [url, products] = await Promise.all([
    signMarket([{ path: d.store.logo_path, ownerId: owner }, { path: d.store.cover_path, ownerId: owner }]),
    withImages(d.products as unknown as Record<string, unknown>[], () => owner),
  ]);
  return { ...d, store: { ...d.store, logo_url: url(d.store.logo_path), cover_url: url(d.store.cover_path) }, products: products as unknown as SellerProduct[] };
});

/** Administration : la base vérifie le droit de l'appelant avant de renvoyer quoi que ce soit. */
export const getMarketAdmin = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ kind: z.enum(["overview", "stores", "products", "orders", "reports", "categories"]), status: z.string().max(20).optional() }).parse(d))
  .handler(async ({ data, context }): Promise<MarketAdminData> => {
    const { data: rows, error } = await context.supabase.rpc("market_admin", { _kind: data.kind, ...(data.status ? { _status: data.status } : {}) });
    if (error) fail(error, error.message.includes("Accès refusé") ? "Accès refusé" : "Administration du Market indisponible.");
    const empty = { overview: null, stores: [], products: [], orders: [], reports: [], categories: [] } as MarketAdminData;
    if (data.kind === "products") return { ...empty, products: await cards(rows) };
    if (data.kind === "orders") return { ...empty, orders: await signOrders(rows) };
    return { ...empty, [data.kind]: rows } as MarketAdminData;
  });

/** Paiement en ligne ouvert pour ce compte ? (réel si le fondateur l'a ouvert, test pour le fondateur et ses testeurs) */
export const getMarketPayAccess = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }): Promise<{ mode: "live" | "test" | null }> => {
  const { marketPayMode } = await import("./market-pay.server");
  return { mode: await marketPayMode(context.userId) };
});

/** Ouvre la page de paiement OPTGateway d'une commande. Rien n'est marqué payé ici. */
export const startMarketPayment = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<{ url: string; paymentId: string }> => {
    const { marketPayMode } = await import("./market-pay.server");
    const mode = await marketPayMode(context.userId);
    if (!mode) throw new Error("Le paiement en ligne n’est pas ouvert pour le moment.");
    const { optProvider, safeReturnOrigin } = await import("./optgateway-rules");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin.rpc("market_pay_begin", { _order: data.orderId, _uid: context.userId, _provider: optProvider(mode) });
    if (error || !row) throw new Error(error?.message ?? "Paiement impossible pour cette commande.");
    if (row.session_url) return { url: row.session_url, paymentId: row.id };
    const { getRequestHeader } = await import("@tanstack/react-start/server");
    const { createOptSession, OptError } = await import("./optgateway.server");
    const { data: order } = await supabaseAdmin.from("market_orders").select("number").eq("id", data.orderId).maybeSingle();
    try {
      const session = await createOptSession({ mode, kind: "market", id: row.id, amountMinor: String(row.amount_minor), exponent: row.exponent, currency: row.currency,
        description: `PANU Market · commande ${order?.number ?? ""}`, returnUrl: `${safeReturnOrigin(getRequestHeader("origin"))}/marketplace/commandes?paiement=${row.id}` });
      const saved = await supabaseAdmin.rpc("market_pay_session", { _id: row.id, _session_id: session.id, _url: session.url });
      if (saved.error) throw new Error(saved.error.message);
      return { url: session.url, paymentId: row.id };
    } catch (e) {
      if (e instanceof OptError) throw new Error(e.message);
      console.error(e);
      throw new Error("Le paiement n’a pas pu être démarré. Réessayez dans un instant.");
    }
  });

/** Relit le paiement chez OPTGateway : la commande ne passe à « Payée » que si le prestataire le confirme. */
export const checkMarketPayment = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ paymentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<{ state: string; lastAttemptFailed: boolean }> => {
    const { loadMarketPayment, syncMarketPayment } = await import("./market-pay.server");
    const row = await loadMarketPayment(data.paymentId, context.userId);
    if (!row) throw new Error("Paiement introuvable.");
    try { return await syncMarketPayment(row); } catch (e) { console.error(e); throw new Error("Vérification impossible pour le moment. Réessayez dans un instant."); }
  });

export type MarketAdminPayments = {
  online_enabled: boolean; gateway: { live_enabled: boolean; live_public: boolean };
  live: { collected: number; commission: number; count: number };
  rows: { id: string; order: string; store: string; buyer: string | null; amount: number; currency: string; status: string; test: boolean; reference: string | null; commission: number; created_at: string; paid_at: string | null }[];
};
