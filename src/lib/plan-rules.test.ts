import { describe, expect, it } from "vitest";
import { parseOptReference, optReference } from "./optgateway-rules";
import { PLAN_OFFERS, PLAN_TERMS, planLabel, planPayLabel, planPayMode, planPeriodActive, premiumState } from "./plan-rules";

const id = "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
describe("Abonnements Premium et Pro", () => {
  it("applique les tarifs fixés par le fondateur : Premium 2 USD, Pro 5 USD pour 30 jours", () => {
    expect(PLAN_OFFERS.premium.amountMinor).toBe("200");
    expect(PLAN_OFFERS.pro.amountMinor).toBe("500");
    expect(PLAN_TERMS).toEqual({ days: 30, currency: "USD", exponent: 2 });
  });
  it("n'ouvre l'abonnement qu'après un paiement confirmé et pendant la période payée", () => {
    const now = Date.parse("2026-12-17T12:00:00Z");
    expect(planPeriodActive("pending", "2026-12-17T00:00:00Z", "2027-01-16T00:00:00Z", now)).toBe(false);
    expect(planPeriodActive("active", "2026-12-17T00:00:00Z", "2027-01-16T00:00:00Z", now)).toBe(true);
    expect(planPeriodActive("active", "2026-11-01T00:00:00Z", "2026-12-01T00:00:00Z", now)).toBe(false);
    expect(planLabel("failed", null, null, now)).toBe("Paiement échoué");
    expect(planLabel("active", "2026-11-01T00:00:00Z", "2026-12-01T00:00:00Z", now)).toBe("Paiement confirmé · période terminée");
  });
  it("n'affiche aucune mention de test sur un paiement réel, et la garde sur un paiement de test", () => {
    expect(planPayLabel("premium", "live")).toBe("Payer Premium");
    expect(planPayLabel("pro", "live")).toBe("Payer Pro");
    expect(planPayLabel("premium", "test")).toBe("Payer Premium (test)");
    expect(planPayMode("live")).toBe("live");
    expect(planPayMode(true)).toBeNull();
    expect(planPayMode(undefined)).toBeNull();
  });
  it("reconnaît la référence d'un abonnement dans une confirmation OPTGateway", () => {
    expect(parseOptReference(optReference("plan", id))).toEqual({ kind: "plan", id });
    expect(parseOptReference(`PANU-AUTRE-${id}`)).toBeNull();
  });
  it("verrouille une publication réservée seulement quand le serveur le dit", () => {
    expect(premiumState(id, [])).toEqual({ premiumOnly: false, locked: false });
    expect(premiumState(id, [{ post_id: id, locked: true }])).toEqual({ premiumOnly: true, locked: true });
    expect(premiumState(id, [{ post_id: id, locked: false }])).toEqual({ premiumOnly: true, locked: false });
  });
});
