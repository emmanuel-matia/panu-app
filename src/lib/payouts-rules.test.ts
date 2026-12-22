import { describe, expect, it } from "vitest";
import { checkPayoutAmount, holdReleaseState, holdStatusSchema, nextPayoutDay, payoutActionsFor, payoutDecisionSchema, payoutEligible, payoutIsOpen, payoutMonthlyLeft, PAYOUT_METHODS, PAYOUT_METHODS_CLOSED, payoutCriterionText, payoutPhone, payoutRequestSchema } from "./payouts-rules";

const usd = (available: string) => ({ exponent: 2, available_minor: available, minimum_minor: "2000" });

describe("retraits des créateurs", () => {
  it("refuse un montant sous le minimum de 20 USD", () => {
    expect(checkPayoutAmount("19.99", usd("5000"), false)).toEqual({ ok: false, reason: "Montant inférieur au minimum de retrait." });
  });
  it("accepte exactement 20 USD quand les revenus le couvrent", () => {
    expect(checkPayoutAmount("20", usd("2000"), false)).toEqual({ ok: true, amountMinor: "2000" });
    expect(checkPayoutAmount("20,50", usd("5000"), false)).toEqual({ ok: true, amountMinor: "2050" });
  });
  it("refuse un montant supérieur aux revenus disponibles", () => {
    expect(checkPayoutAmount("25", usd("2400"), false)).toEqual({ ok: false, reason: "Montant supérieur à vos revenus disponibles." });
  });
  it("refuse une seconde demande tant qu'une première est en cours", () => {
    expect(checkPayoutAmount("20", usd("9000"), true).ok).toBe(false);
  });
  it("refuse une devise sans minimum défini (aucune conversion inventée)", () => {
    expect(checkPayoutAmount("20", { exponent: 0, available_minor: "900000", minimum_minor: null }, false).ok).toBe(false);
  });
  it("exige une référence pour marquer payé et un motif pour refuser", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(payoutDecisionSchema.safeParse({ id, action: "pay" }).success).toBe(false);
    expect(payoutDecisionSchema.safeParse({ id, action: "pay", reference: "MP-2026-0001" }).success).toBe(true);
    expect(payoutDecisionSchema.safeParse({ id, action: "reject" }).success).toBe(false);
    expect(payoutDecisionSchema.safeParse({ id, action: "approve" }).success).toBe(true);
  });
  it("propose les services demandés par le fondateur", () => {
    const all = PAYOUT_METHODS.flatMap((m) => [...m.services]);
    for (const s of ["Airtel Money", "M-Pesa", "Orange Money", "Afrimoney", "Moko Afrika", "Illicocash (Rawbank)", "Virement bancaire local"]) expect(all).toContain(s);
  });
  it("ne propose ni carte ni retrait cash tant qu'aucun prestataire ne les verse", () => {
    const all: string[] = PAYOUT_METHODS.flatMap((m) => [...m.services]);
    for (const s of PAYOUT_METHODS_CLOSED) expect(all).not.toContain(s);
  });
  it("demande le numéro du bénéficiaire dans la demande Mobile Money, pas ailleurs", () => {
    const base = { requestId: "11111111-1111-4111-8111-111111111111", currency: "USD", amountMinor: "2000", provider: "M-Pesa", country: "CD", holder: "Jean K." };
    expect(payoutRequestSchema.safeParse({ ...base, method: "mobile_money", account: "mon compte" }).success).toBe(false);
    const ok = payoutRequestSchema.safeParse({ ...base, method: "mobile_money", account: "+243 81 234-56 78" });
    expect(ok.success && ok.data.account).toBe("+243812345678");
    expect(payoutRequestSchema.safeParse({ ...base, method: "bank_transfer", provider: "Virement bancaire local", account: "CD08 0000 1234 Rawbank" }).success).toBe(true);
    expect(payoutPhone("12345")).toBeNull();
  });
  it("ne demande plus de téléphone vérifié", () => {
    expect(payoutCriterionText({ key: "contact", state: "met", email: true }).label).toBe("E-mail vérifié");
  });
  it("limite à 2 retraits par mois", () => {
    expect(payoutMonthlyLeft(0, 2)).toBe(2);
    expect(payoutMonthlyLeft(1, 2)).toBe(1);
    expect(payoutMonthlyLeft(2, 2)).toBe(0);
    expect(payoutMonthlyLeft(3, 2)).toBe(0);
  });
  it("bloque le retrait tant qu'une condition manque ou n'est pas encore disponible", () => {
    const met = (key: string) => ({ key, state: "met" as const });
    expect(payoutEligible([met("age"), met("followers"), met("kyc")])).toBe(true);
    expect(payoutEligible([met("age"), { key: "followers", state: "unmet" }])).toBe(false);
    expect(payoutEligible([met("age"), { key: "kyc", state: "unavailable" }])).toBe(false);
    expect(payoutEligible([])).toBe(false);
  });
  it("le fondateur peut approuver, bloquer, lancer, confirmer ou refuser selon l'état", () => {
    expect(payoutActionsFor("requested")).toEqual(["approve", "block", "reject"]);
    expect(payoutActionsFor("approved")).toEqual(["launch", "pay", "block", "reject"]);
    expect(payoutActionsFor("blocked")).toEqual(["unblock", "reject"]);
    expect(payoutActionsFor("processing")).toEqual(["pay", "reject"]);
    expect(payoutActionsFor("paid")).toEqual([]);
    const id = "11111111-1111-4111-8111-111111111111";
    expect(payoutDecisionSchema.safeParse({ id, action: "block" }).success).toBe(false);
    expect(payoutDecisionSchema.safeParse({ id, action: "block", note: "Vérification du compte" }).success).toBe(true);
  });
  it("une demande bloquée ou en cours de paiement reste une demande en cours", () => {
    expect(["requested", "approved", "blocked", "processing"].every(payoutIsOpen)).toBe(true);
    expect(["paid", "rejected", "cancelled"].some(payoutIsOpen)).toBe(false);
  });
  it("regroupe les versements le 15 et le dernier jour du mois", () => {
    const day = (iso: string) => nextPayoutDay(new Date(iso)).toISOString().slice(0, 10);
    expect(day("2026-12-03T10:00:00Z")).toBe("2026-12-15");
    expect(day("2026-12-15T10:00:00Z")).toBe("2026-12-15");
    expect(day("2026-12-22T10:00:00Z")).toBe("2026-12-31");
    expect(day("2027-02-20T10:00:00Z")).toBe("2027-02-28");
  });
  it("libération des anciens gains : en attente tant que le fondateur n'a pas libéré, puis définitivement libérés", () => {
    const row = { currency: "USD", exponent: 2, earnings: 63, creators: 12, creator_minor: "108933", panu_minor: 46718 };
    const parsed = holdStatusSchema.parse({ hold_days: 7, released_at: null, suspended_count: 0, waiting: [row] });
    expect(parsed.waiting[0]?.panu_minor).toBe("46718");
    expect(holdReleaseState(parsed)).toBe("waiting");
    expect(holdReleaseState({ released_at: null, waiting: [] })).toBe("nothing_waiting");
    expect(holdReleaseState({ released_at: "2026-12-22T08:00:00Z", waiting: [] })).toBe("released");
  });
});
