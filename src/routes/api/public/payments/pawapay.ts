import { createFileRoute } from "@tanstack/react-router";

// Signed pawaPay notifications only. A verified payout notification updates its transfer through the single database writer.
export const Route = createFileRoute("/api/public/payments/pawapay")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { PAWAPAY_CALLBACK_URL, receivePawaPayWebhook } = await import("@/lib/pawapay-webhook.server");
        return receivePawaPayWebhook(request, {
          callbackUrl: process.env["PAWAPAY_CALLBACK_URL"]?.trim() || PAWAPAY_CALLBACK_URL,
          onPayout: async (event, environment) => {
            const { applyPawaPayOutcome } = await import("@/lib/pawapay.server");
            const { payoutId, ...outcome } = event;
            await applyPawaPayOutcome(payoutId, environment, outcome);
          },
        });
      },
    },
  },
});
