import { decimalAmount } from "./coins-rules";
import { OPT_BASE, OPT_KEY_ENV, OPT_METHODS, OPT_WEBHOOK_ENV, optKeyMode, optOutcome, optPaymentSchema, optReference, optSessionSchema, type OptExpected, type OptKeyMode, type OptKind, type OptOutcome } from "./optgateway-rules";

function key(): string | undefined {
  for (const name of OPT_KEY_ENV) { const value = process.env[name]?.trim(); if (value) return value; }
  return undefined;
}
export function optMode(): OptKeyMode { return optKeyMode(key()); }
export function optWebhookSecret(): string | undefined { return process.env[OPT_WEBHOOK_ENV]?.trim() || undefined; }

/** Message safe to show a payer; provider details stay in the server log. */
export class OptError extends Error {}
async function call(path: string, body?: unknown): Promise<unknown> {
  const secret = key();
  if (optKeyMode(secret) !== "test") throw new OptError("Les paiements OPTGateway ne sont pas ouverts");
  let response: Response;
  try {
    response = await fetch(`${OPT_BASE}${path}`, { method: body === undefined ? "GET" : "POST", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(15_000) });
  } catch { throw new OptError("Le prestataire de paiement ne répond pas. Réessayez dans un instant."); }
  const json: unknown = await response.json().catch(() => null);
  if (response.ok) return json;
  const code = (json as { error?: { code?: unknown } } | null)?.error?.code;
  console.error("OPTGateway refused", path.split("/").slice(0, 4).join("/"), response.status, typeof code === "string" ? code : "unknown");
  if (code === "amount_below_minimum") throw new OptError("Montant inférieur au minimum accepté par OPTGateway (1 USD)");
  if (code === "amount_above_maximum" || code === "payment_max_exceeded" || code === "monthly_volume_exceeded") throw new OptError("Montant supérieur au plafond accepté par OPTGateway");
  if (code === "unauthorized" || code === "forbidden") throw new OptError("La clé OPTGateway est refusée par le prestataire");
  throw new OptError("Le prestataire de paiement a refusé la demande. Réessayez dans un instant.");
}

/** One hosted payment page per PANU record: the reference makes a repeated call return the same session. */
export async function createOptSession(input: { kind: OptKind; id: string; amountMinor: string; exponent: number; currency: string; description: string; returnUrl: string }): Promise<{ id: string; url: string }> {
  const reference = optReference(input.kind, input.id);
  const session = optSessionSchema.parse(await call("/v1/checkout/sessions", {
    amount: decimalAmount(input.amountMinor, input.exponent), currency: input.currency, reference, description: input.description.slice(0, 120),
    methods: OPT_METHODS, return_url: input.returnUrl, cancel_url: input.returnUrl, expires_in_minutes: 30, metadata: { kind: input.kind, id: input.id },
  }));
  if (session.mode !== "test" || session.reference !== reference || !session.url.startsWith(`${OPT_BASE}/pay/`)) throw new OptError("Réponse inattendue du prestataire de paiement");
  return { id: session.id, url: session.url };
}
/** The state of a payment as OPTGateway itself reports it, read with the server key. */
export async function readOptOutcome(sessionId: string, expected: OptExpected): Promise<OptOutcome> {
  const session = optSessionSchema.parse(await call(`/v1/checkout/sessions/${encodeURIComponent(sessionId)}`));
  const payment = session.payment_id ? optPaymentSchema.parse(await call(`/v1/payments/${encodeURIComponent(session.payment_id)}`)) : null;
  return optOutcome(expected, session, payment);
}
