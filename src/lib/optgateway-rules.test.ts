import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { boostInputSchema, boostLabel } from "./boost-rules";
import { decimalToMinor, optKeyMode, optOutcome, optReference, parseOptReference, safeReturnOrigin, sessionIdFromUrl, verifyOptSignature, type OptPayment, type OptSession } from "./optgateway-rules";

const id = "6a6408e2-809c-4246-a2b8-a1cbf0dcac94";
const reference = optReference("coin", id);
const expected = { reference, amountMinor: "100", exponent: 2, currency: "USD" };
const session: OptSession = { id: "cs_test_abc", url: "https://pay.optgateway.com/pay/cs_test_abc", status: "open", mode: "test", amount: "1.00", currency: "USD", reference, payment_id: "pay_1" };
const payment: OptPayment = { id: "pay_1", status: "succeeded", mode: "test", amount: "1.00", currency: "USD", reference };

describe("OPTGateway — règles de paiement", () => {
  it("n’ouvre les paiements qu’avec une clé de test", () => {
    expect(optKeyMode("sk_test_x")).toBe("test");
    expect(optKeyMode("sk_live_x")).toBe("live");
    expect(optKeyMode(" ")).toBe("missing");
  });
  it("retrouve l’achat ou la campagne depuis la référence", () => {
    expect(parseOptReference(reference)).toEqual({ kind: "coin", id });
    expect(parseOptReference(optReference("boost", id))).toEqual({ kind: "boost", id });
    expect(parseOptReference("FACT-1")).toBeNull();
  });
  it("ne confirme qu’une demande payée, avec son paiement réussi", () => {
    expect(optOutcome(expected, { ...session, status: "completed" }, payment).state).toBe("succeeded");
    expect(optOutcome(expected, { ...session, status: "completed" }, null).state).toBe("processing");
    expect(optOutcome(expected, { ...session, status: "completed" }, { ...payment, status: "pending" }).state).toBe("processing");
    expect(optOutcome(expected, session, payment).state).toBe("pending");
  });
  it("refuse un montant, une devise, une référence ou un mode différents", () => {
    expect(() => optOutcome(expected, { ...session, amount: "0.50" }, payment)).toThrow();
    expect(() => optOutcome(expected, { ...session, currency: "CDF" }, payment)).toThrow();
    expect(() => optOutcome(expected, { ...session, reference: "AUTRE" }, payment)).toThrow();
    expect(() => optOutcome(expected, { ...session, mode: "live" }, payment)).toThrow();
    expect(optOutcome(expected, { ...session, status: "completed" }, { ...payment, amount: "0.50" }).state).toBe("processing");
    expect(optOutcome(expected, { ...session, status: "completed" }, { ...payment, id: "pay_2" }).state).toBe("processing");
  });
  it("ne clôt pas un achat après une tentative refusée tant que la demande reste ouverte", () => {
    expect(optOutcome(expected, session, { ...payment, status: "failed" })).toEqual({ state: "pending", paymentId: "pay_1", lastAttemptFailed: true });
    expect(optOutcome(expected, { ...session, status: "cancelled" }, { ...payment, status: "failed" }).state).toBe("failed");
    expect(optOutcome(expected, { ...session, status: "cancelled", payment_id: null }, null).state).toBe("cancelled");
    expect(optOutcome(expected, { ...session, status: "expired", payment_id: null }, null).state).toBe("failed");
  });
  it("convertit les montants sans arrondi", () => {
    expect(decimalToMinor("1.00", 2)).toBe("100");
    expect(decimalToMinor("12.5", 2)).toBe("1250");
    expect(decimalToMinor("1.005", 2)).toBeNull();
  });
  it("vérifie la signature du webhook et refuse un message ancien ou modifié", async () => {
    const body = JSON.stringify({ type: "checkout.session.completed", data: { reference } });
    const sign = (t: number, text = body) => `t=${t},v1=${createHmac("sha256", "whsec_x").update(`${t}.${text}`).digest("hex")}`;
    expect(await verifyOptSignature(sign(1000), body, "whsec_x", 1100)).toBe(true);
    expect(await verifyOptSignature(sign(1000), body, "whsec_x", 1400)).toBe(false);
    expect(await verifyOptSignature(sign(1000), `${body} `, "whsec_x", 1100)).toBe(false);
    expect(await verifyOptSignature(sign(1000), body, "whsec_y", 1100)).toBe(false);
    expect(await verifyOptSignature(null, body, "whsec_x", 1100)).toBe(false);
  });
  it("ne renvoie le payeur que vers PANU", () => {
    expect(safeReturnOrigin("https://www.panu.site")).toBe("https://www.panu.site");
    expect(safeReturnOrigin("https://evil.example")).toBe("https://panu.site");
    expect(sessionIdFromUrl("https://pay.optgateway.com/pay/cs_test_abc_def-h12")).toBe("cs_test_abc_def-h12");
    expect(sessionIdFromUrl("https://evil.example/pay/cs_test_abcdefgh12")).toBeNull();
  });
});
describe("Booster — règles", () => {
  const input = { postId: id, requestId: id, country: null, days: 3, budget: "5" };
  it("accepte un budget de 1 à 500 USD et une durée de 1 à 30 jours", () => {
    expect(boostInputSchema.safeParse(input).success).toBe(true);
    expect(boostInputSchema.safeParse({ ...input, budget: "0.99" }).success).toBe(false);
    expect(boostInputSchema.safeParse({ ...input, budget: "500.01" }).success).toBe(false);
    expect(boostInputSchema.safeParse({ ...input, days: 31 }).success).toBe(false);
  });
  it("n’annonce une campagne active qu’après un paiement réussi", () => {
    expect(boostLabel("pending", null, 0)).toBe("En attente de paiement");
    expect(boostLabel("active", "2026-12-20T00:00:00Z", Date.parse("2026-12-18T00:00:00Z"))).toBe("Paiement réussi · campagne active");
    expect(boostLabel("active", "2026-12-20T00:00:00Z", Date.parse("2026-12-21T00:00:00Z"))).toBe("Paiement réussi · campagne terminée");
  });
});
