import { describe, expect, it } from "vitest";
import { packConfigSchema, packShopState } from "./coins-rules";
import { checkTreasuryAmount, giftHoldSchema, splitNet } from "./treasury-rules";

describe("trésorerie PANU", () => {
  it("répartit un cadeau de 10 USD en 7 USD pour le créateur et 3 USD pour PANU", () => {
    expect(splitNet(1000n, 70)).toEqual({ creator: 700n, panu: 300n });
  });
  it("ne perd ni ne crée aucun centime à l'arrondi", () => {
    const s = splitNet(3252n, 70);
    expect(s).toEqual({ creator: 2276n, panu: 976n });
    expect(s.creator + s.panu).toBe(3252n);
  });
  it("refuse un retrait de PANU supérieur à son solde disponible", () => {
    expect(checkTreasuryAmount("10,04", { exponent: 2, available_minor: "1003" })).toEqual({ ok: false, reason: "Montant supérieur au solde disponible de PANU." });
    expect(checkTreasuryAmount("10,03", { exponent: 2, available_minor: "1003" })).toEqual({ ok: true, amountMinor: "1003" });
    expect(checkTreasuryAmount("0", { exponent: 2, available_minor: "1003" }).ok).toBe(false);
  });
  it("exige un motif pour suspendre une transaction, pas pour la rétablir", () => {
    const sendId = "11111111-1111-4111-8111-111111111111";
    expect(giftHoldSchema.safeParse({ sendId, hold: true }).success).toBe(false);
    expect(giftHoldSchema.safeParse({ sendId, hold: true, reason: "Paiement contesté" }).success).toBe(true);
    expect(giftHoldSchema.safeParse({ sendId, hold: false }).success).toBe(true);
  });
});

describe("packs PANU Coins et boutique", () => {
  const pack = { id: "p1", active: true };
  it("un pack actif avec un prix actif est en boutique", () => {
    expect(packShopState(pack, [{ pack_id: "p1", active: true }])).toBe("shop");
  });
  it("un pack actif sans prix n'est pas proposé", () => {
    expect(packShopState(pack, [])).toBe("no_price");
    expect(packShopState(pack, [{ pack_id: "p1", active: false }, { pack_id: "p2", active: true }])).toBe("no_price");
  });
  it("un pack désactivé n'est plus proposé, même avec un prix", () => {
    expect(packShopState({ id: "p1", active: false }, [{ pack_id: "p1", active: true }])).toBe("off");
  });
  it("le prix saisi avec le pack doit être complet et supérieur à zéro", () => {
    const base = { name: "Pack", coins: 100, bonus: 10, popular: false, active: true };
    expect(packConfigSchema.safeParse({ ...base, amount: "1.00", country: "CD", currency: "USD", exponent: 2 }).success).toBe(true);
    expect(packConfigSchema.safeParse({ ...base, amount: "0", country: "CD", currency: "USD", exponent: 2 }).success).toBe(false);
    expect(packConfigSchema.safeParse({ ...base, amount: "1.00" }).success).toBe(false);
  });
});
