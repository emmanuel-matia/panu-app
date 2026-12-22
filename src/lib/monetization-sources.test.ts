import { describe, expect, it } from "vitest";
import { periodTotals } from "./creator-dashboard-rules";
import { COUNTER_LINES, FOUNDER_SOURCE_IDS, SWITCH_SOURCE_IDS, counterEmpty, counterMoney, MONETIZATION_SOURCES, sourceStatus } from "./monetization-sources";

const money = [
  { kind: "post" as const, currency: "USD", exponent: 2, minor: "300", held_minor: "100", entries: 2 },
  { kind: "profile" as const, currency: "USD", exponent: 2, minor: "50", held_minor: "0", entries: 1 },
  { kind: "live" as const, currency: "USD", exponent: 2, minor: "500", held_minor: "500", entries: 1 },
];
const ids = (group: string) => MONETIZATION_SOURCES.filter((s) => s.group === group).map((s) => s.id);

describe("Sources de monétisation : classification du fondateur", () => {
  it("range les sources dans les trois groupes demandés", () => {
    expect(ids("auto")).toEqual(["live_acces", "pub_lives", "partenariats", "ventes"]);
    expect(ids("fondateur")).toEqual(["cadeaux_publications", "abonnements", "pub_videos", "reels", "reutilisation", "modeles"]);
    expect(ids("dev")).toEqual(["photos", "publications_simples", "recompenses", "effets"]);
  });
  it("n’affiche jamais une fonctionnalité en développement comme rémunératrice", () => {
    for (const s of MONETIZATION_SOURCES.filter((x) => x.group === "dev")) {
      expect(s.earning).toBe(false);
      expect(sourceStatus(s)).toBe("developpement");
    }
  });
  it("suit la décision du fondateur pour chaque compte", () => {
    const paying = { group: "fondateur", earning: true, open: false } as const;
    const closed = { group: "fondateur", earning: false, open: false } as const;
    expect(sourceStatus(closed)).toBe("desactivee");
    expect(sourceStatus(closed, { status: "inactive", decided: false })).toBe("desactivee");
    expect(sourceStatus(closed, { status: "inactive", decided: true })).toBe("desactivee");
    expect(sourceStatus(paying, { status: "active", decided: false })).toBe("active");
    expect(sourceStatus(paying, { status: "suspended", decided: true })).toBe("suspendue");
    expect(sourceStatus(paying, { status: "active", decided: true })).toBe("active");
  });
  it("ne montre pas comme rémunératrice une source autorisée dont le système n’est pas ouvert", () => {
    expect(sourceStatus({ group: "fondateur", earning: false, open: false }, { status: "active", decided: true })).toBe("autorisee");
  });
  it("fait passer l’interrupteur général du fondateur avant tout le reste", () => {
    const paying = { group: "fondateur", earning: true, open: false } as const;
    expect(sourceStatus(paying, { status: "active" }, false)).toBe("desactivee");
    expect(sourceStatus(paying, { status: "active" }, true)).toBe("active");
    expect(sourceStatus(paying, { status: "suspended" }, true)).toBe("suspendue");
    expect(sourceStatus({ group: "auto", earning: false, open: false }, undefined, false)).toBe("desactivee");
    expect(sourceStatus({ group: "auto", earning: false, open: false }, undefined, true)).toBe("automatique");
    expect(sourceStatus({ group: "dev", earning: false, open: false }, undefined, true)).toBe("developpement");
    expect(SWITCH_SOURCE_IDS).not.toContain("live_acces");
    for (const id of FOUNDER_SOURCE_IDS) expect(SWITCH_SOURCE_IDS).toContain(id);
  });
  it("garde les sources automatiques hors du contrôle par compte", () => {
    expect(sourceStatus({ group: "auto", earning: false, open: true })).toBe("accessible");
    expect(sourceStatus({ group: "auto", earning: false, open: false })).toBe("automatique");
    expect([...FOUNDER_SOURCE_IDS]).toEqual(ids("fondateur"));
  });
});

describe("Compteur global des revenus", () => {
  it("sépare les cadeaux Live des cadeaux hors Live", () => {
    const line = (id: string) => COUNTER_LINES.find((l) => l.id === id)!;
    expect(counterMoney({ money }, line("cadeaux_live"))[0]?.minor).toBe(500n);
    expect(counterMoney({ money }, line("cadeaux_hors_live"))[0]?.minor).toBe(350n);
  });
  it("ne compte jamais deux fois une même transaction", () => {
    const sum = COUNTER_LINES.reduce((s, l) => s + (counterMoney({ money }, l)[0]?.minor ?? 0n), 0n);
    expect(sum).toBe(periodTotals({ money })[0]?.minor);
    const kinds = COUNTER_LINES.flatMap((l) => l.kinds);
    expect([...kinds].sort()).toEqual(["live", "post", "profile"]);
  });
  it("n’affiche aucun montant pour une source sans système de paiement réel", () => {
    for (const l of COUNTER_LINES.filter((x) => !x.kinds.length)) expect(counterMoney({ money }, l)).toEqual([]);
    expect(counterEmpty(COUNTER_LINES.find((l) => l.id === "abonnements")!)).toBe("Désactivée");
    expect(counterEmpty(COUNTER_LINES.find((l) => l.id === "abonnements")!, [{ source: "abonnements", status: "active", decided: false }], [{ source: "abonnements", enabled: true }])).toBe("Pas encore ouvert");
    expect(counterEmpty(COUNTER_LINES.find((l) => l.id === "pub_lives")!, [], [{ source: "pub_lives", enabled: false }])).toBe("Désactivée");
    expect(counterEmpty(COUNTER_LINES.find((l) => l.id === "ventes")!)).toBe("Aucun gain");
    expect(counterEmpty(COUNTER_LINES.find((l) => l.id === "cadeaux_hors_live")!, [{ source: "cadeaux_publications", status: "suspended", decided: true }])).toBe("Suspendue");
  });
});
