import { describe, expect, it } from "vitest";
import { BOOST_DEFAULT_LIMITS as L, boostActions, boostBucket, boostInputSchema, boostPlan, boostTarget, cleanAudience, EMPTY_AUDIENCE, findObjective, objectiveBlocker, placementsFor, plannedImpressions, resolveObjective } from "./boost-rules";

const NOW = Date.parse("2026-12-18T10:00:00Z");
const base = { postId: crypto.randomUUID(), requestId: crypto.randomUUID(), objective: "followers", cta: "Suivre", destination: "", audience: { ...EMPTY_AUDIENCE, type: "manual" as const, countries: ["CD", "CG", "AO"] }, placements: ["feed" as const], externals: [], budgetMode: "daily" as const, budget: "5", continuous: true, days: 7, startDate: null, endDate: null };

describe("Booster : audience", () => {
  it("accepte plusieurs pays dans une même campagne", () => {
    expect(boostInputSchema.parse(base).audience.countries).toEqual(["CD", "CG", "AO"]);
  });
  it("ne garde des critères que pour un ciblage manuel", () => {
    expect(cleanAudience({ ...base.audience, type: "followers" }).countries).toEqual([]);
    expect(cleanAudience({ ...base.audience, countries: ["CG", "CD", "CG"] }).countries).toEqual(["CD", "CG"]);
  });
  it("refuse un âge minimum supérieur au maximum", () => {
    expect(boostInputSchema.safeParse({ ...base, audience: { ...base.audience, ageMin: 40, ageMax: 20 } }).success).toBe(false);
  });
});
describe("Booster : plateformes", () => {
  it("refuse toute plateforme externe tant qu’aucune n’est connectée", () => {
    expect(boostInputSchema.safeParse({ ...base, externals: ["Facebook"] }).success).toBe(false);
  });
  it("réserve PANU Vidéos aux vidéos", () => {
    expect(placementsFor("image")).toEqual(["feed", "discover"]);
    expect(placementsFor("video")).toContain("videos");
  });
});
describe("Booster : objectif et bouton d’action", () => {
  it("associe à chaque objectif son bouton", () => {
    expect(findObjective("followers")?.ctas).toEqual(["Suivre"]);
    expect(findObjective("website")?.ctas).toEqual(["Visiter le site"]);
    expect(findObjective("calls")?.ctas).toEqual(["Appeler"]);
  });
  it("résout l’objectif automatique selon la publication", () => {
    expect(resolveObjective("auto", "video")?.id).toBe("views");
    expect(resolveObjective("auto", "text")?.id).toBe("engagement");
  });
  it("réserve les vues aux vidéos et bloque les installations sans lien officiel", () => {
    expect(resolveObjective("views", "image")).toBeNull();
    expect(objectiveBlocker(findObjective("installs")!, "video")).toBeTruthy();
  });
  it("exige une destination qui fonctionne", () => {
    expect(boostTarget(findObjective("website")!, "panu.site")).toHaveProperty("error");
    expect(boostTarget(findObjective("website")!, "https://panu.site")).toEqual({ type: "link", value: "https://panu.site" });
    expect(boostTarget(findObjective("calls")!, "abc")).toHaveProperty("error");
    expect(boostTarget(findObjective("calls")!, "+243 810 000 000")).toEqual({ type: "call", value: "+243810000000" });
    expect(boostTarget(findObjective("service")!, "")).toEqual({ type: "profile", value: "" });
  });
});
describe("Booster : budget et durée", () => {
  it("diffusion continue : budget quotidien payé d’avance", () => {
    expect(boostPlan(base, L, NOW)).toEqual({ days: 7, amountMinor: 3500, dailyMinor: 500, start: null });
  });
  it("diffusion programmée : durée calculée entre les deux dates", () => {
    expect(boostPlan({ ...base, continuous: false, budgetMode: "total", budget: "35", startDate: "2026-12-18", endDate: "2026-12-25" }, L, NOW)).toEqual({ days: 7, amountMinor: 3500, dailyMinor: 500, start: null });
    expect(boostPlan({ ...base, continuous: false, startDate: "2026-12-20", endDate: "2026-12-22" }, L, NOW)).toEqual({ days: 2, amountMinor: 1000, dailyMinor: 500, start: "2026-12-20T00:00:00.000Z" });
  });
  it("refuse les dates incohérentes et les montants hors limites", () => {
    expect(boostPlan({ ...base, continuous: false, startDate: "2026-12-17", endDate: "2026-12-20" }, L, NOW)).toHaveProperty("error");
    expect(boostPlan({ ...base, continuous: false, startDate: "2026-12-20", endDate: "2026-12-20" }, L, NOW)).toHaveProperty("error");
    expect(boostPlan({ ...base, budget: "0.10", days: 1 }, L, NOW)).toHaveProperty("error");
    expect(boostPlan({ ...base, budget: "100", days: 7 }, L, NOW)).toHaveProperty("error");
    expect(boostPlan({ ...base, days: 20 }, { ...L, maxDays: 14 }, NOW)).toHaveProperty("error");
  });
});
describe("Booster : tarif de diffusion", () => {
  it("1 USD achète 1 000 affichages", () => {
    expect(plannedImpressions(100, 100)).toBe(1000);
    expect(plannedImpressions(3500, 100)).toBe(35000);
    expect(plannedImpressions(150, 100)).toBe(1500);
  });
});
describe("Booster : suivi", () => {
  const past = "2026-12-10T00:00:00Z"; const future = "2026-12-30T00:00:00Z";
  it("classe les campagnes", () => {
    expect(boostBucket("pending", null, null, NOW)).toBe("pending");
    expect(boostBucket("active", past, future, NOW)).toBe("active");
    expect(boostBucket("active", future, future, NOW)).toBe("pending");
    expect(boostBucket("active", past, past, NOW)).toBe("ended");
    expect(boostBucket("paused", past, future, NOW)).toBe("paused");
    expect(boostBucket("stopped", past, future, NOW)).toBe("ended");
    expect(boostBucket("failed", null, null, NOW)).toBe("refused");
  });
  it("n’autorise la pause, la reprise et l’arrêt qu’aux campagnes payées en cours", () => {
    expect(boostActions("active", future, NOW)).toEqual(["pause", "stop"]);
    expect(boostActions("paused", future, NOW)).toEqual(["resume", "stop"]);
    expect(boostActions("active", past, NOW)).toEqual([]);
    expect(boostActions("pending", null, NOW)).toEqual([]);
  });
});
