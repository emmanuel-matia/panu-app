import { describe, expect, it } from "vitest";
import { contentState, maskAccount, creatorConditionsMet, creatorConditionText, creatorStage, progressToward } from "./creator-rules";

const met = (key: string) => ({ key, state: "met" as const });
const all = ["age", "territory", "active_days", "verified"].map(met);
const tiers = (followers: number) => [{ level: 1, required: 100, reached: followers >= 100 }, { level: 2, required: 500, reached: followers >= 500 }];

describe("Espace Créateur : paliers et conditions", () => {
  it("affiche la progression réelle sans jamais arrondir à 100 % avant le seuil", () => {
    expect(progressToward(340, 500)).toEqual({ percent: 68, remaining: 160 });
    expect(progressToward(499, 500)).toEqual({ percent: 99, remaining: 1 });
    expect(progressToward(100, 100)).toEqual({ percent: 100, remaining: 0 });
    expect(progressToward(0, 100)).toEqual({ percent: 0, remaining: 100 });
  });
  it("exige les quatre conditions : une seule manquante bloque", () => {
    expect(creatorConditionsMet(all)).toBe(true);
    expect(creatorConditionsMet([...all.slice(0, 3), { key: "verified", state: "unmet" }])).toBe(false);
    expect(creatorConditionsMet([])).toBe(false);
  });
  it("ouvre le premier palier à 100 abonnés et le deuxième à 500", () => {
    expect(creatorStage({ conditions: all, tiers: tiers(99) })).toBe("followers");
    expect(creatorStage({ conditions: all, tiers: tiers(100) })).toBe("tier1");
    expect(creatorStage({ conditions: all, tiers: tiers(500) })).toBe("tier2");
  });
  it("ne donne aucun palier tant que les conditions du compte ne sont pas remplies", () => {
    expect(creatorStage({ conditions: [{ key: "age", state: "unmet" }], tiers: tiers(5000) })).toBe("conditions");
  });
  it("montre les jours d’activité réels sur les 30 demandés", () => {
    expect(creatorConditionText({ key: "active_days", state: "unmet", current: 12, required: 30 }).detail).toBe("12 / 30 jours");
  });
  it("explique qu’une formule Protection ne suffit pas", () => {
    expect(creatorConditionText({ key: "verified", state: "unmet", tier: "protection" }).detail).toContain("Standard ou Pro");
  });
});

describe("Mes contenus : états", () => {
  it("garde une publication sous 1 000 vues en simples vues réelles", () => {
    expect(contentState({ views: 999, boosted: false }, 1000, true)).toBe("progress");
  });
  it("rend validable une publication à 1 000 vues et une vidéo à 3 000 vues quand le compte est éligible", () => {
    expect(contentState({ views: 1000, boosted: false }, 1000, true)).toBe("validable");
    expect(contentState({ views: 2999, boosted: false }, 3000, true)).toBe("progress");
    expect(contentState({ views: 3000, boosted: false }, 3000, true)).toBe("validable");
  });
  it("affiche seulement « seuil atteint » tant que les conditions du compte manquent", () => {
    expect(contentState({ views: 4000, boosted: false }, 3000, false)).toBe("reached");
  });
  it("exclut un contenu boosté même au-delà de 5 000 vues", () => {
    expect(contentState({ views: 5001, boosted: true }, 3000, true)).toBe("boosted");
    expect(contentState({ views: 10, boosted: true }, 1000, true)).toBe("boosted");
  });
});

describe("Paramètres créateur", () => {
  it("ne montre que les 4 derniers caractères d’un compte de réception", () => {
    expect(maskAccount("+243812345678")).toBe("•••• 5678");
    expect(maskAccount("FR7630006000011234567890189")).toBe("•••• 0189");
    expect(maskAccount("1234")).toBe("••••");
  });
});
