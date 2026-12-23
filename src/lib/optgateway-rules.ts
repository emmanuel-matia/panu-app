import { z } from "zod";

export const OPT_BASE = "https://pay.optgateway.com";
/** Provider code of sandbox payments: distinct from any live code so test rows never mix with real money. */
export const OPT_TEST_PROVIDER = "optgateway_test";
/** Secret names that may hold the OPTGateway server key; the first one set is used. Never sent to the browser. */
export const OPT_KEY_ENV = ["OPTGATEWAY_KEY", "Site_panu_production"] as const;
/** Provider code of real payments. A row's provider code alone decides which key reads it: test and live never cross. */
export const OPT_LIVE_PROVIDER = "optgateway";
/** Secret names that may hold the live key. It is used only for rows carrying the live provider code. */
export const OPT_LIVE_KEY_ENV = ["OPTGATEWAY_LIVE_SECRET_KEY"] as const;
/** Webhook signing secrets: the merchant space may issue one per mode, so a message is accepted when any of them signs it. */
export const OPT_WEBHOOK_ENVS = ["OPTGATEWAY_WEBHOOK_SECRET", "OPTGATEWAY_LIVE_WEBHOOK_SECRET"] as const;
export type OptMode = "test" | "live";
export function optProvider(mode: OptMode): string { return mode === "live" ? OPT_LIVE_PROVIDER : OPT_TEST_PROVIDER; }
export function optProviderMode(provider: string): OptMode | null { return provider === OPT_LIVE_PROVIDER ? "live" : provider === OPT_TEST_PROVIDER ? "test" : null; }
/** What the founder's panel announces: Production only when he authorised real payments AND the live key is on the server. */
export function gatewayMode(input: { liveEnabled: boolean; liveKey: boolean }): "production" | "test" { return input.liveEnabled && input.liveKey ? "production" : "test"; }
/** Real payments can be authorised only with the live key and a webhook secret in place; turning them off is always possible. */
export function liveSwitchBlocker(input: { live: boolean; liveKey: boolean; webhook: boolean }): string | null {
  if (!input.live) return null;
  if (!input.liveKey) return "La clé de production OPTGateway (OPTGATEWAY_LIVE_SECRET_KEY) n’est pas enregistrée";
  if (!input.webhook) return "Le secret de confirmation OPTGateway (OPTGATEWAY_WEBHOOK_SECRET) n’est pas enregistré";
  return null;
}
export const OPT_METHODS = ["mobile_money", "illicocash", "card"] as const;
export type OptMethod = (typeof OPT_METHODS)[number];
const METHOD_NAMES: Record<OptMethod, string> = { mobile_money: "Mobile Money", illicocash: "illicocash", card: "carte" };
/** The payment means the founder left on, in OPTGateway's order; anything unknown is dropped and an empty choice falls back to all of them. */
export function optMethods(value: unknown): OptMethod[] {
  const chosen = Array.isArray(value) ? OPT_METHODS.filter((m) => value.includes(m)) : [];
  return chosen.length ? chosen : [...OPT_METHODS];
}
export function optMethodsLabel(methods: readonly OptMethod[]): string {
  const names = methods.map((m) => METHOD_NAMES[m]);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} ou ${names[names.length - 1] ?? ""}` : names[0] ?? "";
}
export type OptKeyMode = "missing" | "test" | "live";
/** A key counts only for the mode its prefix names; anything else is treated as absent. */
export function optKeyMode(key: string | undefined): OptKeyMode {
  const value = key?.trim();
  if (!value) return "missing";
  return value.startsWith("sk_test_") ? "test" : value.startsWith("sk_live_") ? "live" : "missing";
}

export type OptKind = "coin" | "boost" | "plan" | "market";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export function optReference(kind: OptKind, id: string): string { return `PANU-${kind.toUpperCase()}-${id}`; }
export function parseOptReference(reference: unknown): { kind: OptKind; id: string } | null {
  const match = typeof reference === "string" ? new RegExp(`^PANU-(COIN|BOOST|PLAN|MARKET)-(${UUID})$`).exec(reference) : null;
  return match?.[1] && match[2] ? { kind: match[1].toLowerCase() as OptKind, id: match[2] } : null;
}
export function sessionIdFromUrl(url: string | null | undefined, mode: OptMode = "test"): string | null {
  const match = new RegExp(`^https://pay\\.optgateway\\.com/pay/(cs_${mode}_[A-Za-z0-9_-]{8,120})$`).exec(url ?? "");
  return match?.[1] ?? null;
}
/** Where OPTGateway sends the payer back: PANU's own addresses only. */
export function safeReturnOrigin(origin: string | null | undefined): string {
  if (origin && /^https:\/\/((www\.)?panu\.site|[a-z0-9-]+\.lovable\.app)$/.test(origin)) return origin;
  if (origin && /^http:\/\/localhost:\d{2,5}$/.test(origin)) return origin;
  return "https://panu.site";
}

/** Exact conversion of a provider decimal string ("1.00") to minor units; null when it cannot be represented. */
export function decimalToMinor(amount: string, exponent: number): string | null {
  const match = /^(\d{1,13})(?:\.(\d{1,6}))?$/.exec(amount);
  if (!match?.[1]) return null;
  const fraction = match[2] ?? "";
  if (fraction.length > exponent && /[1-9]/.test(fraction.slice(exponent))) return null;
  return (BigInt(match[1]) * 10n ** BigInt(exponent) + BigInt(fraction.slice(0, exponent).padEnd(exponent, "0") || "0")).toString();
}

export const optSessionSchema = z.object({
  id: z.string().min(1).max(200), url: z.string().url(), status: z.string(), mode: z.string(),
  amount: z.string(), currency: z.string(), reference: z.string(), payment_id: z.string().nullable().optional(),
});
export const optPaymentSchema = z.object({
  id: z.string().min(1).max(160), status: z.string(), mode: z.string(), amount: z.string(), currency: z.string(), reference: z.string(),
  converted_from: z.object({ amount: z.string(), currency: z.string() }).partial().nullable().optional(),
  metadata: z.record(z.unknown()).nullable().optional(),
  fees: z.string().nullable().optional(), operator_fees: z.string().nullable().optional(), fees_paid_by: z.string().nullable().optional(),
});
export type OptSession = z.infer<typeof optSessionSchema>;
export type OptPayment = z.infer<typeof optPaymentSchema>;
export type OptExpected = { mode: OptMode; reference: string; amountMinor: string; exponent: number; currency: string };
export type OptOutcome = { state: "pending" | "processing" | "succeeded" | "failed" | "cancelled"; paymentId: string | null; lastAttemptFailed: boolean };

function sameMoney(amount: string | undefined, currency: string | undefined, expected: OptExpected): boolean {
  return amount !== undefined && currency === expected.currency && decimalToMinor(amount, expected.exponent) === BigInt(expected.amountMinor).toString();
}
/**
 * What PANU may conclude from what OPTGateway answers. `succeeded` needs a completed session AND its succeeded payment,
 * both in the expected mode and for the exact reference, amount and currency. A refused attempt on a session still open is not final: the payer may retry.
 */
export function optOutcome(expected: OptExpected, session: OptSession, payment: OptPayment | null): OptOutcome {
  if (session.mode !== expected.mode || session.reference !== expected.reference || !sameMoney(session.amount, session.currency, expected)) throw new Error("Le paiement ne correspond pas à cette demande");
  const linked = payment !== null && payment.id === session.payment_id && payment.mode === expected.mode && payment.reference === expected.reference;
  const paid = linked && payment.status === "succeeded" && (sameMoney(payment.amount, payment.currency, expected) || sameMoney(payment.converted_from?.amount, payment.converted_from?.currency, expected));
  const refused = linked && ["failed", "expired", "cancelled"].includes(payment.status);
  const paymentId = linked ? payment.id : null;
  if (session.status === "completed") return { state: paid ? "succeeded" : "processing", paymentId, lastAttemptFailed: false };
  if (session.status === "cancelled") return { state: refused ? "failed" : "cancelled", paymentId, lastAttemptFailed: refused };
  if (session.status === "expired") return { state: "failed", paymentId, lastAttemptFailed: refused };
  if (linked && payment.status === "processing") return { state: "processing", paymentId, lastAttemptFailed: false };
  return { state: "pending", paymentId, lastAttemptFailed: refused };
}

/**
 * Net proof of a live payment, only in the one case the provider's fields leave no doubt: fees paid by the customer and no operator fee
 * withheld, so the merchant receives exactly the price. Any other case returns null and the earnings stay pending.
 */
export function optNetProof(payment: OptPayment, expected: OptExpected): { feeMinor: string; netMinor: string } | null {
  if (expected.mode !== "live" || payment.mode !== "live" || payment.status !== "succeeded" || payment.reference !== expected.reference) return null;
  if (!sameMoney(payment.amount, payment.currency, expected) || payment.fees_paid_by !== "customer") return null;
  if (typeof payment.operator_fees !== "string" || decimalToMinor(payment.operator_fees, expected.exponent) !== "0") return null;
  return { feeMinor: "0", netMinor: BigInt(expected.amountMinor).toString() };
}

/** OPTGateway-Signature: `t=TIMESTAMP,v1=HEX`, HMAC-SHA256 of `TIMESTAMP.RAW_BODY`, refused after five minutes. */
export async function verifyOptSignature(header: string | null, rawBody: string, secret: string, nowSeconds: number): Promise<boolean> {
  const parts = new Map((header ?? "").split(",").map((part) => { const i = part.indexOf("="); return [part.slice(0, i).trim(), part.slice(i + 1).trim()] as const; }));
  const t = parts.get("t") ?? "";
  const v1 = (parts.get("v1") ?? "").toLowerCase();
  if (!secret || !/^\d{1,12}$/.test(t) || !/^[0-9a-f]{64}$/.test(v1) || Math.abs(nowSeconds - Number(t)) > 300) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(`${t}.${rawBody}`)));
  const expected = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) diff |= expected.charCodeAt(i) ^ v1.charCodeAt(i);
  return diff === 0;
}

export const optEventSchema = z.object({ id: z.string().optional(), type: z.string(), data: z.object({ reference: z.string().optional() }).passthrough() });
/** True when one of the configured secrets signed the message. */
export async function verifyOptSignatureAny(header: string | null, rawBody: string, secrets: readonly string[], nowSeconds: number): Promise<boolean> {
  for (const secret of secrets) if (await verifyOptSignature(header, rawBody, secret, nowSeconds)) return true;
  return false;
}
/** What the payer is told after a status check. */
export function paymentCheckMessage(state: string, lastAttemptFailed: boolean): { tone: "success" | "error" | "info"; text: string } {
  if (state === "succeeded" || state === "active") return { tone: "success", text: "Paiement confirmé." };
  if (state === "failed") return { tone: "error", text: "Paiement échoué : rien n’a été crédité ni activé." };
  if (state === "cancelled") return { tone: "info", text: "Paiement annulé : rien n’a été crédité ni activé." };
  if (state === "refunded") return { tone: "info", text: "Paiement remboursé." };
  if (state === "processing") return { tone: "info", text: "Paiement en cours de vérification par le prestataire." };
  if (lastAttemptFailed) return { tone: "error", text: "La dernière tentative a échoué. Le paiement reste en attente : vous pouvez réessayer." };
  return { tone: "info", text: "Paiement en attente : aucune confirmation reçue pour l’instant." };
}
