import { describe, expect, it } from "vitest";

import { isSmsCode, smsErrorText, toE164, awaitsSmsCode, guessPhoneCountry, linkedSignInMethods } from "./phone-signin-rules";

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

  it("dit clairement quand l'envoi de SMS n'est pas activé, sans afficher l'erreur technique", () => {
    expect(smsErrorText("Unsupported phone provider", "send")).toContain("pas encore activée");
    expect(smsErrorText("Phone logins are disabled", "send")).toContain("pas encore activée");
    expect(smsErrorText("Token has expired or is invalid", "verify")).toContain("Code incorrect ou expiré");
    expect(smsErrorText("For security purposes, you can only request this after 42 seconds.", "send")).toContain("Patientez");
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

  it("ne considère un numéro en attente de code que si le service l'a mis en attente", () => {
    expect(awaitsSmsCode("243810000000", "+243810000000")).toBe(true);
    expect(awaitsSmsCode(null, "+243810000000")).toBe(false);
    expect(awaitsSmsCode("243990000000", "+243810000000")).toBe(false);
  });

  it("refuse un numéro déjà rattaché à un autre compte sans fusionner", () => {
    expect(smsErrorText("A user with this phone number has already been registered", "send")).toMatch(/déjà associé/);
  });
});
