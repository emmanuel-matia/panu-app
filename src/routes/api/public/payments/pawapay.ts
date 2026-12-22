import { createFileRoute } from "@tanstack/react-router";

// Receipt only: a signed pawaPay notification is logged, never treated as payment proof.
export const Route = createFileRoute("/api/public/payments/pawapay")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { PAWAPAY_CALLBACK_URL, PAWAPAY_PUBLIC_KEYS_URLS, receivePawaPayWebhook } = await import("@/lib/pawapay-webhook.server");
        const environment = process.env["PAWAPAY_ENV"]?.trim() === "sandbox" ? "sandbox" : "production";
        return receivePawaPayWebhook(request, {
          callbackUrl: process.env["PAWAPAY_CALLBACK_URL"]?.trim() || PAWAPAY_CALLBACK_URL,
          publicKeysUrl: PAWAPAY_PUBLIC_KEYS_URLS[environment],
        });
      },
    },
  },
});
