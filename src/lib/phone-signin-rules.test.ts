import { describe, expect, it } from "vitest";

import { isSmsCode, isSmsCountryOpen, smsReasonText, smsText, toE164, guessPhoneCountry, linkedSignInMethods } from "./phone-signin-rules";

describe("connexion par numéro de téléphone", () => {
  it("transforme un numéro local en numéro international selon le pays choisi", () => {
    expect(toE164("CD", "0812345678")).toBe("+243812345678");
    expect(toE164("CD", "+243 812 345 678")).toBe("+243812345678");
    expect(toE164("FR", "06 12 34 56 78")).toBe("+33612345678");
  });

  it("refuse un numéro incomplet ou fantaisiste", () => {
    expect(toE164("CD", "0812")).toBeNull();
    expect(toE164("CD", "bonjour")).toBeNull();
    expect(toE164("CD", "")).toBeNull();
  });

  it("n'accepte qu'un code de six chiffres", () => {
    expect(isSmsCode("123456")).toBe(true);
    expect(isSmsCode("12345")).toBe(false);
    expect(isSmsCode("12345a")).toBe(false);
  });

  it("n'ouvre les SMS qu'à la RD Congo au lancement", () => {
    expect(isSmsCountryOpen("+243812345678")).toBe(true);
    expect(isSmsCountryOpen("+33612345678")).toBe(false);
    expect(isSmsCountryOpen("0812345678")).toBe(false);
  });

  it("explique chaque refus sans texte technique", () => {
    expect(smsReasonText("closed")).toContain("pas encore ouverte");
    expect(smsReasonText("wait", 42)).toContain("42 s");
    expect(smsReasonText("locked")).toContain("Trop d'essais");
    expect(smsReasonText("taken")).toContain("déjà associé à un autre compte");
    expect(smsReasonText("country")).toContain("+243");
  });

  it("met le code et sa durée de dix minutes dans le SMS", () => {
    expect(smsText("482019")).toContain("482019");
    expect(smsText("482019")).toContain("10 minutes");
  });
});

describe("liaison des méthodes de connexion", () => {
  it("propose le pays de l'appareil seulement s'il est connu", () => {
    expect(guessPhoneCountry(["fr-CI", "fr"], ["CD", "CI"])).toBe("CI");
    expect(guessPhoneCountry(["fr"], ["CD", "CI"])).toBe("CD");
    expect(guessPhoneCountry(["en-ZZ"], ["CD", "CI"])).toBe("CD");
  });

  it("liste chaque méthode rattachée une seule fois", () => {
    expect(linkedSignInMethods({ identities: [{ provider: "google" }, { provider: "email" }, { provider: "google" }], phone: null })).toEqual(["google", "email"]);
    expect(linkedSignInMethods({ identities: [{ provider: "google" }], phone: "243810000000" })).toEqual(["google", "phone"]);
    expect(linkedSignInMethods({ identities: [{ provider: "facebook" }] })).toEqual([]);
  });
});
