import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { OPT_TEST_PROVIDER, safeReturnOrigin } from "./optgateway-rules";
import { PLAN_OFFERS, PLAN_TERMS, planInputSchema, planSubscriptionSchema } from "./plan-rules";

export const getPlans = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { paymentTestAccess } = await import("./boost.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const open = await paymentTestAccess(context.userId);
  const [{ data: rows, error }, { data: plan, error: planError }] = await Promise.all([
    supabaseAdmin.from("plan_subscriptions").select("*").eq("user_id", context.userId).order("created_at", { ascending: false }).limit(50),
    supabaseAdmin.rpc("plan_current", { _uid: context.userId }),
  ]);
  if (error ?? planError) throw new Error((error ?? planError)?.message);
  return {
    open, plan: plan === "pro" || plan === "premium" ? plan : "free" as const,
    payments: z.array(planSubscriptionSchema).parse(rows).map((s) => ({ id: s.id, plan: s.plan, days: s.days, amountMinor: s.amount_minor, exponent: s.exponent, currency: s.currency, test: s.test, status: s.status, startsAt: s.starts_at, endsAt: s.ends_at, createdAt: s.created_at, resumeUrl: s.status === "pending" ? s.checkout_url : null })),
  };
});
/** Creates the period as unpaid and returns OPTGateway's payment page; nothing is active before the provider confirms. */
export const startPlan = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => planInputSchema.parse(input)).handler(async ({ context, data }) => {
    const { paymentTestAccess } = await import("./boost.server");
    if (!(await paymentTestAccess(context.userId))) throw new Error("Les abonnements ne sont pas encore ouverts");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const offer = PLAN_OFFERS[data.plan];
    const { data: raw, error } = await supabaseAdmin.rpc("plan_create", { _user: context.userId, _plan: data.plan, _days: PLAN_TERMS.days, _amount_minor: Number(offer.amountMinor), _currency: PLAN_TERMS.currency, _provider: OPT_TEST_PROVIDER, _test: true, _request: data.requestId });
    if (error) throw new Error(error.message);
    const subscription = planSubscriptionSchema.parse(raw);
    if (subscription.status !== "pending") return { id: subscription.id, url: null };
    const { createOptSession } = await import("./optgateway.server");
    const { getRequestHeader } = await import("@tanstack/react-start/server");
    const session = await createOptSession({ mode: "test", kind: "plan", id: subscription.id, amountMinor: subscription.amount_minor, exponent: subscription.exponent, currency: subscription.currency, description: `PANU ${offer.label} · ${subscription.days} jours`, returnUrl: `${safeReturnOrigin(getRequestHeader("origin"))}/abonnement?paiement=${subscription.id}` });
    const { error: stateError } = await supabaseAdmin.rpc("plan_state", { _id: subscription.id, _provider: subscription.provider, _state: "pending", _session: session.id, _url: session.url });
    if (stateError) throw new Error(stateError.message);
    return { id: subscription.id, url: session.url };
  });
export const verifyPlan = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input)).handler(async ({ context, data }) => {
    const { loadPlan, syncPlan } = await import("./plans.server");
    const subscription = await loadPlan(data.id, context.userId);
    if (!subscription) throw new Error("Abonnement introuvable");
    return syncPlan(subscription);
  });
