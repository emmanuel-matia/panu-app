import { createFileRoute } from "@tanstack/react-router";

// OPTGateway webhook. The signed message only rings: PANU then reads the payment from OPTGateway itself before crediting or activating anything.
export const Route = createFileRoute("/api/public/payments/optgateway")({
  server: { handlers: { POST: async ({ request }) => {
    const { optWebhookSecrets } = await import("@/lib/optgateway.server");
    const { optEventSchema, parseOptReference, verifyOptSignatureAny } = await import("@/lib/optgateway-rules");
    const secrets = optWebhookSecrets();
    if (!secrets.length) return new Response("Webhook not configured", { status: 503 });
    const body = await request.text();
    if (!(await verifyOptSignatureAny(request.headers.get("optgateway-signature"), body, secrets, Date.now() / 1000))) return new Response("Invalid signature", { status: 400 });
    let event;
    try { event = optEventSchema.parse(JSON.parse(body)); } catch { return new Response("Invalid event", { status: 400 }); }
    const target = parseOptReference(event.data.reference);
    if (!target) return Response.json({ received: true, handled: false }); // dashboard test message or a payment that is not PANU's
    try {
      if (target.kind === "coin") {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { coinOrderSchema } = await import("@/lib/coins-data");
        const { data, error } = await supabaseAdmin.from("coin_orders").select("*").eq("id", target.id).maybeSingle();
        if (error) throw new Error(error.message);
        if (!data) return Response.json({ received: true, handled: false });
        const { syncCoinOrder, syncCoinRefund } = await import("@/lib/coin-settlement.server");
        // A repeated or replayed message is harmless: both paths re-read OPTGateway and the database credits or withdraws once per order.
        if (event.type === "payment.refunded") await syncCoinRefund(coinOrderSchema.parse(data));
        else await syncCoinOrder(coinOrderSchema.parse(data));
      } else if (target.kind === "plan") {
        const { loadPlan, syncPlan, syncPlanRefund } = await import("@/lib/plans.server");
        const subscription = await loadPlan(target.id);
        if (!subscription) return Response.json({ received: true, handled: false });
        if (event.type === "payment.refunded") await syncPlanRefund(subscription);
        else await syncPlan(subscription);
      } else if (target.kind === "market") {
        const { loadMarketPayment, syncMarketPayment, syncMarketRefund } = await import("@/lib/market-pay.server");
        const payment = await loadMarketPayment(target.id);
        if (!payment) return Response.json({ received: true, handled: false });
        // The message only rings: the order becomes paid or refunded after PANU re-reads the payment at OPTGateway.
        if (event.type === "payment.refunded") await syncMarketRefund(payment);
        else await syncMarketPayment(payment);
      } else {
        const { loadBoost, syncBoost } = await import("@/lib/boost.server");
        const campaign = await loadBoost(target.id);
        if (!campaign) return Response.json({ received: true, handled: false });
        await syncBoost(campaign);
      }
      return Response.json({ received: true, handled: true });
    } catch (error) {
      console.error("OPTGateway webhook failed", event.type, error instanceof Error ? error.message : "Error");
      return new Response("Processing failed", { status: 500 }); // OPTGateway retries later
    }
  } } },
});
