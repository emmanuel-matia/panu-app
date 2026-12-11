import { describe, expect, it } from "vitest";

import { classifyModeration, excerptOf, providerOutcome } from "./moderation-rules";

describe("modération automatique", () => {
  it("ne signale rien sous le seuil de relecture", () => {
    expect(classifyModeration({ harassment: 0.49, violence: 0.1 })).toBeNull();
  });

  it("soumet à relecture à partir de 0,5 et classe grave à partir de 0,85", () => {
    expect(classifyModeration({ harassment: 0.5 })?.severity).toBe("review");
    expect(classifyModeration({ harassment: 0.84 })?.severity).toBe("review");
    expect(classifyModeration({ violence: 0.85 })?.severity).toBe("high");
  });

  it("traite comme grave tout contenu sexuel impliquant des mineurs dès 0,3", () => {
    expect(classifyModeration({ "sexual/minors": 0.3 })?.severity).toBe("high");
    expect(classifyModeration({ "sexual/minors": 0.29 })).toBeNull();
  });

  it("classe les catégories de la plus forte à la plus faible", () => {
    const verdict = classifyModeration({ hate: 0.6, violence: 0.9 });
    expect(verdict?.categories).toEqual(["violence", "hate"]);
    expect(verdict?.topScore).toBe(0.9);
  });

  it("un quota dépassé ou une clé refusée arrête le passage sans rien signaler", () => {
    expect(providerOutcome(429)).toBe("quota");
    expect(providerOutcome(401)).toBe("key");
    expect(providerOutcome(500)).toBe("retry");
    expect(providerOutcome(400)).toBe("unsupported");
    expect(providerOutcome(200)).toBe("ok");
  });

  it("l'extrait conservé ne dépasse pas 280 caractères", () => {
    expect(excerptOf("a".repeat(500)).length).toBe(280);
    expect(excerptOf("  bonjour \n monde ")).toBe("bonjour monde");
  });
});
