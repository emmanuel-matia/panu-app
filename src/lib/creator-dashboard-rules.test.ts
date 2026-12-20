import { describe, expect, it } from "vitest";
import { categoryMoney, dashRange, engagementRate, formatDuration, liveGiftMoney, moneySeries, parsePeriodSearch, periodTotals, REVENUE_CATEGORIES } from "./creator-dashboard-rules";

const money = [
  { kind: "post" as const, currency: "USD", exponent: 2, minor: "300", held_minor: "100", entries: 2 },
  { kind: "live" as const, currency: "USD", exponent: 2, minor: "500", held_minor: "500", entries: 1 },
];

describe("Espace Créateur : revenus par catégorie", () => {
  it("ne compte jamais deux fois un cadeau reçu en direct", () => {
    expect(periodTotals({ money })).toEqual([{ currency: "USD", exponent: 2, minor: 800n, held: 600n, validated: 200n, entries: 3 }]);
    expect(liveGiftMoney({ money })[0]?.minor).toBe(500n);
    expect(categoryMoney({ money }, "lives")).toEqual([]);
  });
  it("n’affiche aucun montant pour une catégorie non ouverte", () => {
    for (const c of REVENUE_CATEGORIES) if (!c.open) expect(categoryMoney({ money }, c.id)).toEqual([]);
    expect(REVENUE_CATEGORIES.filter((c) => c.open).map((c) => c.id)).toEqual(["cadeaux"]);
  });
  it("sépare les gains en attente des gains validés", () => {
    const [line] = categoryMoney({ money }, "cadeaux");
    expect(line?.held).toBe(600n);
    expect(line?.validated).toBe(200n);
  });
});

describe("Espace Créateur : périodes et performances", () => {
  const now = new Date(2026, 11, 20, 15, 0, 0);
  it("couvre 7, 28 et 90 jours, aujourd’hui compris", () => {
    expect(dashRange("7j", now)?.from).toEqual(new Date(2026, 11, 14));
    expect(dashRange("28j", now)?.from).toEqual(new Date(2026, 10, 23));
    expect(dashRange("90j", now)?.to).toEqual(now);
  });
  it("refuse une période personnalisée incomplète, inversée ou de plus d’un an", () => {
    expect(dashRange("perso", now, { du: "2026-12-01" })).toBeNull();
    expect(dashRange("perso", now, { du: "2026-12-10", au: "2026-12-01" })).toBeNull();
    expect(dashRange("perso", now, { du: "2025-01-01", au: "2026-12-01" })).toBeNull();
    expect(dashRange("perso", now, { du: "2026-12-01", au: "2026-12-01" })).toEqual({ from: new Date(2026, 11, 1), to: new Date(2026, 11, 2) });
  });
  it("ignore une période inconnue dans l’adresse", () => {
    expect(parsePeriodSearch({ periode: "365", du: "hier", au: "2026-12-01" })).toEqual({ au: "2026-12-01" });
  });
  it("calcule le taux d’engagement sur les vues réelles, inconnu sans vue", () => {
    expect(engagementRate({ views: 200, likes: 20, comments: 5, shares: 1 })).toBe(13);
    expect(engagementRate({ views: 0, likes: 3, comments: 0, shares: 0 })).toBeNull();
  });
  it("donne un point par jour, à zéro sans gain", () => {
    const s = moneySeries([{ day: "2026-12-02", currency: "USD", exponent: 2, minor: "40" }], "USD", "2026-12-01", "2026-12-03");
    expect(s.map((p) => p.minor)).toEqual([0n, 40n, 0n]);
  });
  it("écrit les durées lisiblement", () => {
    expect(formatDuration(7500)).toBe("2 h 05 min");
    expect(formatDuration(45)).toBe("45 s");
  });
});
