/** Règles de PANU Market (sans dépendance navigateur/serveur). La base revérifie chaque règle. */

export const MARKET_CURRENCIES = ["USD", "CDF"] as const;
export type MarketCurrency = (typeof MARKET_CURRENCIES)[number];

/** Montants stockés en centièmes. */
export function formatMoney(minor: number, currency: string): string {
  const value = minor / 100;
  const digits = Number.isInteger(value) ? 0 : 2;
  const text = value.toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: 2 });
  return currency === "CDF" ? `${text} FC` : `${text} $`;
}

/** « 12,50 » ou « 12.5 » → 1250 ; null si la saisie n'est pas un montant positif. */
export function parseMoney(text: string): number | null {
  const clean = text.replace(/\s/g, "").replace(",", ".");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(clean)) return null;
  const minor = Math.round(Number(clean) * 100);
  return minor > 0 ? minor : null;
}

export function moneyInput(minor: number | null | undefined): string {
  return minor ? String(minor / 100).replace(".", ",") : "";
}

/** Un prix promotionnel n'existe que s'il est strictement inférieur au prix. */
export function effectivePrice(price: number, promo: number | null | undefined): number {
  return promo && promo > 0 && promo < price ? promo : price;
}

export function discountPercent(price: number, promo: number | null | undefined): number | null {
  return promo && promo > 0 && promo < price ? Math.round((1 - promo / price) * 100) : null;
}

export function commissionOf(subtotal: number, bps: number): number {
  return Math.round((subtotal * bps) / 10000);
}

export const ORDER_STATUSES = [
  { value: "pending", label: "En attente" },
  { value: "payment_pending", label: "Paiement en attente" },
  { value: "paid", label: "Payée" },
  { value: "confirmed", label: "Confirmée" },
  { value: "preparing", label: "En préparation" },
  { value: "shipped", label: "Expédiée" },
  { value: "delivered", label: "Livrée" },
  { value: "cancelled", label: "Annulée" },
  { value: "refunded", label: "Remboursée" },
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number]["value"];

export function orderStatusLabel(status: string, pickup = false): string {
  if (status === "shipped" && pickup) return "Prête à être retirée";
  if (status === "delivered" && pickup) return "Retirée";
  return ORDER_STATUSES.find((s) => s.value === status)?.label ?? status;
}

export type OrderAction = "confirm" | "prepare" | "ship" | "cancel" | "receive";

/** Actions du vendeur. « Payée », « Remboursée » et « Livrée » ne sont jamais posées par lui. */
export function sellerActions(status: string, paid: boolean): OrderAction[] {
  const cancel: OrderAction[] = paid ? [] : ["cancel"];
  if (status === "pending") return ["confirm", ...cancel];
  if (status === "paid") return ["confirm"];
  if (status === "confirmed") return ["prepare", "ship", ...cancel];
  if (status === "preparing") return ["ship", ...cancel];
  return [];
}

/** Actions de l'acheteur : annuler tant que rien n'est engagé, confirmer la réception une fois expédiée. */
export function buyerActions(status: string, paid: boolean): OrderAction[] {
  if (status === "pending" && !paid) return ["cancel"];
  if (status === "shipped") return ["receive"];
  return [];
}

export const ORDER_ACTION_LABELS: Record<OrderAction, string> = {
  confirm: "Confirmer la commande",
  prepare: "Passer en préparation",
  ship: "Marquer expédiée",
  cancel: "Annuler la commande",
  receive: "J'ai bien reçu ma commande",
};

export const STORE_STATUS_LABELS: Record<string, string> = {
  pending: "En attente de validation",
  approved: "Validée",
  rejected: "Refusée",
  suspended: "Suspendue",
};

export const CONDITIONS = [
  { value: "new", label: "Neuf" },
  { value: "used", label: "Occasion" },
  { value: "refurbished", label: "Reconditionné" },
] as const;
export function conditionLabel(value: string): string {
  return CONDITIONS.find((c) => c.value === value)?.label ?? value;
}

export const MARKET_REPORT_REASONS = ["Arnaque ou fraude", "Produit interdit", "Contrefaçon", "Contenu trompeur", "Autre"] as const;

export const PRODUCT_PHOTOS_MAX = 8;
export const PRODUCT_VIDEO_MAX_BYTES = 50 * 1024 * 1024;

export function availabilityLabel(stock: number): string {
  if (stock <= 0) return "Rupture de stock";
  if (stock <= 5) return `Plus que ${stock} en stock`;
  return "En stock";
}

/** « rouge, bleu ; vert » → ["rouge", "bleu", "vert"] (12 au plus, sans doublon). */
export function parseChoices(text: string): string[] {
  return [...new Set(text.split(/[,;\n]/).map((s) => s.trim().slice(0, 30)).filter(Boolean))].slice(0, 12);
}

export type CartLine = { store_id: string; store_name: string; unit: number; quantity: number; available: number; currency: string };

/** Le panier est réparti par boutique : chaque vendeur reçoit sa propre commande. */
export function splitByStore<T extends CartLine>(lines: T[]): { storeId: string; storeName: string; currency: string; lines: T[]; subtotal: number; blocked: boolean }[] {
  const groups = new Map<string, T[]>();
  for (const line of lines) groups.set(line.store_id, [...(groups.get(line.store_id) ?? []), line]);
  return [...groups.entries()].map(([storeId, items]) => ({
    storeId,
    storeName: items[0]!.store_name,
    currency: items[0]!.currency,
    lines: items,
    subtotal: items.reduce((sum, l) => sum + l.unit * l.quantity, 0),
    blocked: items.some((l) => l.available < l.quantity),
  }));
}

/** Dossier des médias de la boutique dans l'espace privé du vendeur. */
export function marketMediaPath(userId: string, mime: string, id: string): string {
  const ext = mime === "image/webp" ? "webp" : mime === "image/png" ? "png" : mime === "video/mp4" ? "mp4" : mime === "video/webm" ? "webm" : mime === "video/quicktime" ? "mov" : "jpg";
  return `${userId}/market/${id}.${ext}`;
}
