import { z } from "zod";

export const OPT_BASE = "https://pay.optgateway.com";
/** Provider code of sandbox payments: distinct from any live code so test rows never mix with real money. */
export const OPT_TEST_PROVIDER = "optgateway_test";
/** Secret names that may hold the OPTGateway server key; the first one set is used. Never sent to the browser. */
export const OPT_KEY_ENV = ["OPTGATEWAY_KEY", "Site_panu_production"] as const;
export const OPT_WEBHOOK_ENV = "OPTGATEWAY_WEBHOOK_SECRET";
export const OPT_METHODS = ["mobile_money", "illicocash", "card"] as const;
export type OptKeyMode = "missing" | "test" | "live";
/** Only a `sk_test_` key opens payments: a live key stays locked until the founder asks for production. */
export function optKeyMode(key: string | undefined): OptKeyMode {
  const value = key?.trim();
  if (!value) return "missing";
  return value.startsWith("sk_test_") ? "test" : "live";
}

export type OptKind = "coin" | "boost" | "plan";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export function optReference(kind: OptKind, id: string): string { return `PANU-${kind.toUpperCase()}-${id}`; }
export function parseOptReference(reference: unknown): { kind: OptKind; id: string } | null {
  const match = typeof reference === "string" ? new RegExp(`^PANU-(COIN|BOOST|PLAN)-(${UUID})$`).exec(reference) : null;
  return match?.[1] && match[2] ? { kind: match[1].toLowerCase() as OptKind, id: match[2] } : null;
}
export function sessionIdFromUrl(url: string | null | undefined): string | null {
  const match = /^https:\/\/pay\.optgateway\.com\/pay\/(cs_test_[A-Za-z0-9_-]{8,120})$/.exec(url ?? "");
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
});
export type OptSession = z.infer<typeof optSessionSchema>;
export type OptPayment = z.infer<typeof optPaymentSchema>;
export type OptExpected = { reference: string; amountMinor: string; exponent: number; currency: string };
export type OptOutcome = { state: "pending" | "processing" | "succeeded" | "failed" | "cancelled"; paymentId: string | null; lastAttemptFailed: boolean };

function sameMoney(amount: string | undefined, currency: string | undefined, expected: OptExpected): boolean {
  return amount !== undefined && currency === expected.currency && decimalToMinor(amount, expected.exponent) === BigInt(expected.amountMinor).toString();
}
/**
 * What PANU may conclude from what OPTGateway answers. `succeeded` needs a completed test session AND its succeeded payment,
 * both for the exact reference, amount and currency. A refused attempt on a session still open is not final: the payer may retry.
 */
export function optOutcome(expected: OptExpected, session: OptSession, payment: OptPayment | null): OptOutcome {
  if (session.mode !== "test" || session.reference !== expected.reference || !sameMoney(session.amount, session.currency, expected)) throw new Error("Le paiement ne correspond pas à cette demande");
  const linked = payment !== null && payment.id === session.payment_id && payment.mode === "test" && payment.reference === expected.reference;
  const paid = linked && payment.status === "succeeded" && (sameMoney(payment.amount, payment.currency, expected) || sameMoney(payment.converted_from?.amount, payment.converted_from?.currency, expected));
  const refused = linked && ["failed", "expired", "cancelled"].includes(payment.status);
  const paymentId = linked ? payment.id : null;
  if (session.status === "completed") return { state: paid ? "succeeded" : "processing", paymentId, lastAttemptFailed: false };
  if (session.status === "cancelled") return { state: refused ? "failed" : "cancelled", paymentId, lastAttemptFailed: refused };
  if (session.status === "expired") return { state: "failed", paymentId, lastAttemptFailed: refused };
  if (linked && payment.status === "processing") return { state: "processing", paymentId, lastAttemptFailed: false };
  return { state: "pending", paymentId, lastAttemptFailed: refused };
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
/** What the payer is told after a status check. */
export function paymentCheckMessage(state: string, lastAttemptFailed: boolean): { tone: "success" | "error" | "info"; text: string } {
  if (state === "succeeded" || state === "active") return { tone: "success", text: "Paiement réussi et confirmé." };
  if (state === "failed") return { tone: "error", text: "Paiement échoué : rien n’a été crédité ni activé." };
  if (state === "cancelled") return { tone: "info", text: "Paiement annulé : rien n’a été crédité ni activé." };
  if (state === "refunded") return { tone: "info", text: "Paiement remboursé." };
  if (state === "processing") return { tone: "info", text: "Paiement en cours de vérification par le prestataire." };
  if (lastAttemptFailed) return { tone: "error", text: "La dernière tentative a échoué. Le paiement reste en attente : vous pouvez réessayer." };
  return { tone: "info", text: "Paiement en attente : aucune confirmation reçue pour l’instant." };
}
