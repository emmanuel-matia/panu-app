import { decimalAmount } from "./coins-rules";
import { OPT_BASE, OPT_KEY_ENV, OPT_LIVE_KEY_ENV, OPT_WEBHOOK_ENVS, optKeyMode, optMethods, optOutcome, optPaymentSchema, optReference, optSessionSchema, type OptExpected, type OptKind, type OptMethod, type OptMode, type OptOutcome, type OptPayment } from "./optgateway-rules";

/** The key of one mode: the first configured secret whose prefix names that mode. A test key can never be used for live rows, nor the reverse. */
function key(mode: OptMode): string | undefined {
  for (const name of mode === "live" ? OPT_LIVE_KEY_ENV : OPT_KEY_ENV) { const value = process.env[name]?.trim(); if (value && optKeyMode(value) === mode) return value; }
  return undefined;
}
export function optKeyReady(mode: OptMode): boolean { return key(mode) !== undefined; }
/** True when the secret that signs live confirmations is on the server. */
export function optLiveWebhookReady(): boolean { return Boolean(process.env["OPTGATEWAY_LIVE_WEBHOOK_SECRET"]?.trim()); }
export function optWebhookSecrets(): string[] { return OPT_WEBHOOK_ENVS.map((name) => process.env[name]?.trim() ?? "").filter(Boolean); }
/** What the founder decided in the database; the live key alone opens nothing. */
export async function gatewayState(): Promise<{ liveEnabled: boolean; livePublic: boolean; methods: OptMethod[] }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("payment_gateway_state");
  if (error) throw new Error(error.message);
  const value = (data ?? {}) as { live_enabled?: unknown; live_public?: unknown; methods?: unknown };
  return { liveEnabled: value.live_enabled === true, livePublic: value.live_public === true, methods: optMethods(value.methods) };
}

/** Message safe to show a payer; provider details stay in the server log. */
export class OptError extends Error {}
async function call(mode: OptMode, path: string, body?: unknown): Promise<unknown> {
  const secret = key(mode);
  if (!secret) throw new OptError("Les paiements OPTGateway ne sont pas ouverts");
  let response: Response;
  try {
    response = await fetch(`${OPT_BASE}${path}`, { method: body === undefined ? "GET" : "POST", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(15_000) });
  } catch { throw new OptError("Le prestataire de paiement ne répond pas. Réessayez dans un instant."); }
  const json: unknown = await response.json().catch(() => null);
  if (response.ok) return json;
  const code = (json as { error?: { code?: unknown } } | null)?.error?.code;
  console.error("OPTGateway refused", mode, path.split("/").slice(0, 4).join("/"), response.status, typeof code === "string" ? code : "unknown");
  if (code === "amount_below_minimum") throw new OptError("Montant inférieur au minimum accepté par OPTGateway (1 USD)");
  if (code === "amount_above_maximum" || code === "payment_max_exceeded" || code === "monthly_volume_exceeded") throw new OptError("Montant supérieur au plafond accepté par OPTGateway");
  if (code === "unauthorized" || code === "forbidden") throw new OptError("La clé OPTGateway est refusée par le prestataire");
  throw new OptError("Le prestataire de paiement a refusé la demande. Réessayez dans un instant.");
}

/** One hosted payment page per PANU record: the reference makes a repeated call return the same session. */
export async function createOptSession(input: { mode: OptMode; kind: OptKind; id: string; amountMinor: string; exponent: number; currency: string; description: string; returnUrl: string }): Promise<{ id: string; url: string }> {
  // A real payment page is never created unless the founder's switch is on at this very moment, whatever the caller checked before.
  const state = await gatewayState();
  if (input.mode === "live" && !state.liveEnabled) throw new OptError("Les paiements réels ne sont pas autorisés");
  const reference = optReference(input.kind, input.id);
  const session = optSessionSchema.parse(await call(input.mode, "/v1/checkout/sessions", {
    amount: decimalAmount(input.amountMinor, input.exponent), currency: input.currency, reference, description: input.description.slice(0, 120),
    methods: state.methods, return_url: input.returnUrl, cancel_url: input.returnUrl, expires_in_minutes: 30, metadata: { kind: input.kind, id: input.id },
  }));
  if (session.mode !== input.mode || session.reference !== reference || !session.url.startsWith(`${OPT_BASE}/pay/`)) throw new OptError("Réponse inattendue du prestataire de paiement");
  return { id: session.id, url: session.url };
}
/** The state of a payment as OPTGateway itself reports it, read with the server key of the record's own mode. */
export async function readOptOutcome(sessionId: string, expected: OptExpected): Promise<OptOutcome & { payment: OptPayment | null }> {
  const session = optSessionSchema.parse(await call(expected.mode, `/v1/checkout/sessions/${encodeURIComponent(sessionId)}`));
  const payment = session.payment_id ? await readOptPayment(expected.mode, session.payment_id) : null;
  return { ...optOutcome(expected, session, payment), payment };
}
export async function readOptPayment(mode: OptMode, paymentId: string): Promise<OptPayment> {
  return optPaymentSchema.parse(await call(mode, `/v1/payments/${encodeURIComponent(paymentId)}`));
}
/** Read-only check of a key: asks OPTGateway for the payment means active in that mode. Creates nothing and debits nothing. */
export async function checkOptKey(mode: OptMode): Promise<{ ok: boolean; methods: number | null }> {
  if (!optKeyReady(mode)) return { ok: false, methods: null };
  try {
    const json = await call(mode, "/v1/payment-methods");
    const list = Array.isArray(json) ? json : Array.isArray((json as { data?: unknown } | null)?.data) ? (json as { data: unknown[] }).data : null;
    return { ok: true, methods: list ? list.length : null };
  } catch (error) { if (error instanceof OptError) return { ok: false, methods: null }; throw error; }
}
