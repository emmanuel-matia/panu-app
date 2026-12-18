import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { gatewayMode, liveSwitchBlocker, OPT_METHODS, optMethods } from "./optgateway-rules";

const adminSchema = z.object({
  live_enabled: z.boolean(), live_public: z.boolean(), updated_at: z.string(),
  testers: z.array(z.object({ username: z.string(), name: z.string().nullable(), at: z.string() })),
  counts: z.array(z.object({ kind: z.enum(["coins", "boost", "plans"]), provider: z.string(), status: z.string(), n: z.number().int() })),
  coins: z.boolean(), premium: z.boolean(), pro: z.boolean(), methods: z.array(z.string()),
  totals: z.array(z.object({ kind: z.enum(["coins", "boost", "plans"]), provider: z.string(), currency: z.string(), exponent: z.number().int(), refunded: z.boolean(), n: z.number().int(), amount_minor: z.string() })),
  stale: z.number().int(),
});
const transactionSchema = z.object({ kind: z.enum(["coins", "boost", "plans"]), id: z.string().uuid(), username: z.string().nullable(), label: z.string(), amount_minor: z.string(), exponent: z.number().int(), currency: z.string(), status: z.string(), reference: z.string().nullable(), created_at: z.string() });

/** Founder-only: the database refuses anyone else before any key state is read. Only "present / absent" is ever returned, never a key. */
export const getPaymentGateway = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.rpc("payment_gateway_admin");
  if (error) throw new Error(error.message);
  const state = adminSchema.parse(data);
  const { optKeyReady, optLiveWebhookReady, optWebhookSecrets } = await import("./optgateway.server");
  const liveKey = optKeyReady("live");
  return {
    mode: gatewayMode({ liveEnabled: state.live_enabled, liveKey }),
    liveEnabled: state.live_enabled, livePublic: state.live_public, updatedAt: state.updated_at,
    testKey: optKeyReady("test"), liveKey, webhook: optWebhookSecrets().length > 0,
    liveWebhook: optLiveWebhookReady(),
    products: { coins: state.coins, premium: state.premium, pro: state.pro }, methods: optMethods(state.methods),
    totals: state.totals, stale: state.stale,
    testers: state.testers, counts: state.counts,
  };
});
/** Founder-only read of OPTGateway with each key (list of payment means): creates nothing, debits nothing. */
export const checkPaymentGatewayKeys = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { error } = await context.supabase.rpc("payment_gateway_admin");
  if (error) throw new Error(error.message);
  const { checkOptKey } = await import("./optgateway.server");
  const [test, live] = await Promise.all([checkOptKey("test"), checkOptKey("live")]);
  return { test, live };
});
/** The founder's switch. The database re-checks founder and step-up and writes the audit line; the server refuses to turn real payments on without the live key and a webhook secret. */
export const setPaymentGateway = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ live: z.boolean(), open: z.boolean() }).refine((v) => v.live || !v.open, "Autorisez d’abord les paiements réels").parse(input))
  .handler(async ({ context, data }) => {
    const { optKeyReady, optWebhookSecrets } = await import("./optgateway.server");
    const blocker = liveSwitchBlocker({ live: data.live, liveKey: optKeyReady("live"), webhook: optWebhookSecrets().length > 0 });
    if (blocker) throw new Error(blocker);
    const { error } = await context.supabase.rpc("payment_gateway_set", { _live: data.live, _public: data.open });
    if (error) throw new Error(error.message);
    return { live: data.live, open: data.open };
  });
export const setPaymentTester = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ username: z.string().trim().min(1).max(64), on: z.boolean() }).parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("payment_tester_set", { _username: data.username, _on: data.on });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
/** Founder only (re-checked in the database with step-up and audit): which products are sold and which payment means are offered. */
export const setPaymentProducts = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ coins: z.boolean(), premium: z.boolean(), pro: z.boolean(), methods: z.array(z.enum(OPT_METHODS)).min(1) }).parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("payment_gateway_products", { _coins: data.coins, _premium: data.premium, _pro: data.pro, _methods: data.methods });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
/** Founder only: the latest payments of one mode. Read-only. */
export const listPaymentTransactions = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ mode: z.enum(["live", "test"]), status: z.enum(["paid", "pending", "failed", "refunded"]).nullable() }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: rows, error } = await context.supabase.rpc("payment_admin_transactions", { _mode: data.mode, ...(data.status ? { _status: data.status } : {}), _limit: 100 });
    if (error) throw new Error(error.message);
    return z.array(transactionSchema).parse(rows).map((t) => ({ kind: t.kind, id: t.id, username: t.username, label: t.label, amountMinor: t.amount_minor, exponent: t.exponent, currency: t.currency, status: t.status, reference: t.reference, createdAt: t.created_at }));
  });
