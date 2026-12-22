import { describe, expect, it, vi } from "vitest";
import { receivePawaPayWebhook, verifyPawaPayCallback } from "./pawapay-webhook.server";

// Public test vector from pawaPay's callback-signature documentation.
const callbackUrl = "https://example.com/callback";
const publicKey = `-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAECiqUepzmYGW8ES6M3I0vAeNOoUlz
wKHpI8e/zbmwVmEbAKtdEmkM79RHIQi6swBp7lXG3Est7n/G4KUIP1CS/w==
-----END PUBLIC KEY-----`;
const publicKeys = new Map([["HTTP_EC_P256_KEY:1", publicKey]]);
const body = `{
  "amount" : "15",
  "country" : "ZMB",
  "created" : "2024-05-02T16:45:21Z",
  "currency" : "ZMW",
  "customerMessage" : "Signed deposit",
  "depositId" : "4985d482-454d-4ebc-abc9-ad525eef21b6",
  "payer" : {
    "accountDetails" : {
      "phoneNumber" : "260763456789",
      "provider" : "MTN_MOMO_ZMB"
    },
    "type" : "MMO"
  },
  "providerTransactionId" : "ABC123",
  "status" : "COMPLETED"
}`;
const headers = {
  "Content-Type": "application/json",
  "Content-Digest": "sha-512=:vSt4QyL3cS3F2wVDJqE1UdxWqBD6qF3kL30ASnmkfLqaKtfO/cBx2IZ/4bzAFxlu95C6IbNtD6irWDEKQ0RNXw==:",
  "Signature-Date": "2024-05-02T16:45:51.131905012Z",
  Signature: "sig-pp=:MEQCIGHhbTIStsNIgEXDnHT6Y3eg8VJpTTeLBSTQeVObOp/UAiBvhKXP39q+gXaGB0bYGz7KacOtG8mWyaZXgYOk5gfq6w==:",
  "Signature-Input": 'sig-pp=("@method" "@authority" "@path" "signature-date" "content-digest" "content-type");alg="ecdsa-p256-sha256";keyid="HTTP_EC_P256_KEY:1";created=1714668351;expires=1714668411',
};
const signedAt = 1_714_668_351_000;

function verification(overrides: { body?: string; now?: number } = {}) {
  return verifyPawaPayCallback({
    method: "POST",
    callbackUrl,
    headers: new Headers(headers),
    rawBody: new TextEncoder().encode(overrides.body ?? body),
    publicKeys,
    now: overrides.now ?? signedAt,
  });
}

describe("pawaPay — réception sécurisée des callbacks", () => {
  it("accepte le vecteur signé officiel et refuse un corps modifié ou expiré", async () => {
    expect(await verification()).toBe(true);
    expect(await verification({ body: `${body} ` })).toBe(false);
    expect(await verification({ now: 1_714_668_412_000 })).toBe(false);
  });

  it("répond 200 et ne journalise ni le téléphone ni les métadonnées du paiement", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const response = await receivePawaPayWebhook(new Request(callbackUrl, { method: "POST", headers, body }), {
      callbackUrl,
      publicKeys,
      now: signedAt,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true });
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).toContain("4985d482-454d-4ebc-abc9-ad525eef21b6");
    expect(logged).toContain("COMPLETED");
    expect(logged).not.toContain("260763456789");
    expect(logged).not.toContain("Signed deposit");
    log.mockRestore();
  });

  it("refuse une notification non signée sans la journaliser", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const response = await receivePawaPayWebhook(new Request(callbackUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ depositId: "falsifié", status: "COMPLETED" }),
    }), { callbackUrl, publicKeys, now: signedAt });
    expect(response.status).toBe(401);
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });
});
