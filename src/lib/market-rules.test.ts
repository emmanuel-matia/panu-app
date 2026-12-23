import { describe, expect, it } from "vitest";

import { buyerActions, commissionOf, discountPercent, effectivePrice, formatMoney, marketMediaPath, orderStatusLabel, parseChoices, parseMoney, sellerActions, splitByStore } from "./market-rules";

describe("PANU Market — montants", () => {
  it("lit et affiche les montants en centièmes", () => {
    expect(parseMoney("12,50")).toBe(1250);
    expect(parseMoney("7")).toBe(700);
    expect(parseMoney("0")).toBeNull();
    expect(parseMoney("abc")).toBeNull();
    expect(formatMoney(1250, "USD")).toMatch(/12,50\s?\$/);
    expect(formatMoney(2500000, "CDF")).toMatch(/25.000 FC/);
  });
  it("n'applique une promotion que si elle est inférieure au prix", () => {
    expect(effectivePrice(1000, 800)).toBe(800);
    expect(effectivePrice(1000, 1000)).toBe(1000);
    expect(effectivePrice(1000, null)).toBe(1000);
    expect(discountPercent(1000, 750)).toBe(25);
    expect(discountPercent(1000, 1200)).toBeNull();
  });
  it("calcule la commission PANU sur le sous-total", () => {
    expect(commissionOf(10000, 1000)).toBe(1000);
    expect(commissionOf(999, 1000)).toBe(100);
    expect(commissionOf(5000, 0)).toBe(0);
  });
});

describe("PANU Market — commandes", () => {
  it("le vendeur ne peut jamais poser Payée, Remboursée ni Livrée", () => {
    for (const status of ["pending", "paid", "confirmed", "preparing", "shipped", "delivered", "cancelled", "refunded"]) {
      const actions = sellerActions(status, false) as string[];
      expect(actions).not.toContain("receive");
      expect(actions).not.toContain("pay");
    }
    expect(sellerActions("shipped", false)).toEqual([]);
    expect(sellerActions("pending", false)).toEqual(["confirm", "cancel"]);
  });
  it("une commande payée n'est pas annulable par le vendeur ni l'acheteur", () => {
    expect(sellerActions("confirmed", true)).not.toContain("cancel");
    expect(buyerActions("pending", true)).toEqual([]);
  });
  it("seul l'acheteur confirme la réception, une fois la commande expédiée", () => {
    expect(buyerActions("shipped", false)).toEqual(["receive"]);
    expect(buyerActions("preparing", false)).toEqual([]);
    expect(buyerActions("pending", false)).toEqual(["cancel"]);
  });
  it("sépare le panier en une commande par vendeur", () => {
    const line = (store: string, unit: number, quantity: number, available = 10) => ({ store_id: store, store_name: store.toUpperCase(), unit, quantity, available, currency: "USD" });
    const groups = splitByStore([line("a", 500, 2), line("b", 1000, 1), line("a", 250, 4, 1)]);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ storeId: "a", subtotal: 2000, blocked: true });
    expect(groups[1]).toMatchObject({ storeId: "b", subtotal: 1000, blocked: false });
  });
  it("adapte le libellé au retrait en boutique", () => {
    expect(orderStatusLabel("shipped")).toBe("Expédiée");
    expect(orderStatusLabel("shipped", true)).toBe("Prête à être retirée");
  });
});

describe("PANU Market — saisie", () => {
  it("nettoie les couleurs et tailles", () => {
    expect(parseChoices("rouge, bleu ; rouge\nvert")).toEqual(["rouge", "bleu", "vert"]);
  });
  it("range les médias dans le dossier du vendeur", () => {
    expect(marketMediaPath("u1", "image/webp", "x")).toBe("u1/market/x.webp");
  });
});
