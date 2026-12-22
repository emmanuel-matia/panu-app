import { describe, expect, it } from "vitest";
import { COUNTRIES, countryFlag, findCountry, isAfricanCountry } from "./countries";
import { payoutCriterionText, payoutMethodsFor, PAYOUT_TERRITORY_SOON } from "./payouts-rules";
import { canStartVerification, checkVerificationFile, VERIFICATION_STEPS, VERIFICATION_TIERS, verificationDecisionSchema, verificationSubmitSchema } from "./verification-rules";

const uid = "9c4f83f5-a3be-43a3-8edf-1eeba6aed877";
describe("Panu Verified", () => {
  it("proposes the four plans in the founder's order, Pro marked popular, in four steps", () => {
    expect(VERIFICATION_TIERS.map((t) => t.tier)).toEqual(["protection", "standard", "pro", "business"]);
    expect(VERIFICATION_TIERS.filter((t) => t.popular).map((t) => t.tier)).toEqual(["pro"]);
    expect(VERIFICATION_STEPS).toEqual(["Formule", "Identité", "Pièce", "Envoi"]);
  });
  it("requires consent, a legal name and two distinct files in the member's folder", () => {
    const ok = { tier: "pro", category: "creator", fullName: "Jean Mbuyi", document: `${uid}/piece-a.jpg`, selfie: `${uid}/selfie-a.jpg`, consent: true };
    expect(verificationSubmitSchema.safeParse(ok).success).toBe(true);
    expect(verificationSubmitSchema.safeParse({ ...ok, consent: false }).success).toBe(false);
    expect(verificationSubmitSchema.safeParse({ ...ok, fullName: "J" }).success).toBe(false);
    expect(verificationSubmitSchema.safeParse({ ...ok, selfie: ok.document }).success).toBe(false);
    expect(verificationSubmitSchema.safeParse({ ...ok, document: `${uid}/../x.jpg` }).success).toBe(false);
    expect(verificationSubmitSchema.safeParse({ ...ok, tier: "gold" }).success).toBe(false);
  });
  it("blocks a new request while one is pending or the account is certified", () => {
    const req = (status: "pending" | "approved" | "rejected") => ({ status }) as never;
    expect(canStartVerification({ verified: false, request: null })).toBe(true);
    expect(canStartVerification({ verified: false, request: req("rejected") })).toBe(true);
    expect(canStartVerification({ verified: false, request: req("pending") })).toBe(false);
    expect(canStartVerification({ verified: true, request: req("approved") })).toBe(false);
  });
  it("needs a reason to reject or revoke, not to approve", () => {
    expect(verificationDecisionSchema.safeParse({ id: uid, action: "approve" }).success).toBe(true);
    expect(verificationDecisionSchema.safeParse({ id: uid, action: "reject" }).success).toBe(false);
    expect(verificationDecisionSchema.safeParse({ id: uid, action: "revoke", note: "Faux document" }).success).toBe(true);
  });
  it("accepts only images or PDF up to 10 MB", () => {
    expect(checkVerificationFile({ type: "image/jpeg", size: 1000 })).toBeNull();
    expect(checkVerificationFile({ type: "video/mp4", size: 1000 })).not.toBeNull();
    expect(checkVerificationFile({ type: "application/pdf", size: 11 * 1024 * 1024 })).not.toBeNull();
  });
});
describe("countries and withdrawal methods", () => {
  it("lists the world's countries with dialling codes and flags", () => {
    expect(COUNTRIES.length).toBeGreaterThan(230);
    expect(findCountry("cd")).toMatchObject({ code: "CD", dial: "+243" });
    expect(findCountry("ZZ")).toBeNull();
    expect(countryFlag("FR")).toBe("🇫🇷");
  });
  it("offers Mobile Money in Africa and only card, bank or transfer elsewhere", () => {
    expect(isAfricanCountry("CD")).toBe(true);
    expect(payoutMethodsFor("CD").map((m) => m.value)).toContain("mobile_money");
    expect(payoutMethodsFor("FR").map((m) => m.value)).toEqual(["bank_transfer"]);
    expect(payoutMethodsFor("FR")[0]?.services).toContain("Virement bancaire international");
  });
  it("tells a member outside the active countries that monetization is coming", () => {
    expect(payoutCriterionText({ key: "territory", state: "unmet", missing: false, country: "Gabon" }).detail).toBe(PAYOUT_TERRITORY_SOON);
    expect(PAYOUT_TERRITORY_SOON).toBe("La monétisation arrive bientôt dans votre pays");
  });
});
