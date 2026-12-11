import { describe, expect, it } from "vitest";
import { creatorConditionsMet, creatorConditionText, creatorStage, progressToward } from "./creator-rules";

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
