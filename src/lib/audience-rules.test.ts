import { describe, expect, it } from "vitest";

import { deviceLabel, isBot, pageCount, parseAudienceList, parsePeriod, periodRange, visitorPseudonym } from "./audience-rules";

describe("audience", () => {
  it("ne reconnaît que les quatre listes", () => {
    expect(parseAudienceList("visiteurs")).toBe("visiteurs");
    expect(parseAudienceList("uniques")).toBe("uniques");
    expect(parseAudienceList("autre")).toBeNull();
  });

  it("donne à un visiteur anonyme un pseudonyme, jamais un nom", () => {
    expect(visitorPseudonym(1042)).toBe("V-1042");
  });

  it("écarte les robots et les aperçus de liens", () => {
    expect(isBot("facebookexternalhit/1.1")).toBe(true);
    expect(isBot("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(isBot("")).toBe(true);
    expect(isBot("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36")).toBe(false);
  });

  it("résume l'appareil sans garder le détail", () => {
    expect(deviceLabel("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36")).toBe("Android · Chrome");
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1")).toBe("iPhone · Safari");
    expect(deviceLabel("Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36")).toBe("Android · Application PANU");
    expect(deviceLabel("   ")).toBeNull();
  });

  it("prend la période par défaut de chaque liste", () => {
    expect(parsePeriod("visiteurs", undefined)).toBe("tout");
    expect(parsePeriod("uniques", "inconnue")).toBe("7j");
    expect(parsePeriod("actifs", undefined)).toBe("3min");
    expect(parsePeriod("membres", "28j")).toBe("28j");
  });

  it("compte les jours entiers, aujourd'hui compris", () => {
    const now = new Date("2026-12-21T10:15:00Z");
    expect(periodRange("7j", now)).toEqual({ from: "2026-12-15T00:00:00.000Z", to: now.toISOString() });
    expect(periodRange("jour", now).from).toBe("2026-12-21T00:00:00.000Z");
    expect(periodRange("15min", now).from).toBe("2026-12-21T10:00:00.000Z");
    expect(periodRange("tout", now)).toEqual({ from: null, to: null });
    expect(periodRange("3min", now)).toEqual({ from: null, to: null });
  });

  it("pagine par trente", () => {
    expect(pageCount(0)).toBe(1);
    expect(pageCount(30)).toBe(1);
    expect(pageCount(31)).toBe(2);
  });
});

describe("actualisation automatique", () => {
  it("se fait toutes les 30 secondes, sans toucher aux 30 minutes d'une visite ni aux 3 minutes d'activité", async () => {
    const r = await import("./audience-rules");
    expect(r.AUDIENCE_REFRESH_SECONDS).toBe(30);
    expect(r.AUDIENCE_REFRESH_LABEL).toBe("Actualisation automatique — toutes les 30 secondes");
    expect(r.VISIT_GAP_MINUTES).toBe(30);
    expect(r.ACTIVE_WINDOW_MINUTES).toBe(3);
  });

  it("ne redemande pas une photo déjà reçue, sauf si elle a changé ou si son lien est trop ancien", async () => {
    const r = await import("./audience-rules");
    const cache: import("./audience-rules").AvatarCache = new Map();
    expect(r.knownAvatars(cache, 0)).toEqual([]);
    expect(r.resolveAvatar(cache, "u1/a.jpg", "https://x/a", 0)).toBe("https://x/a");
    expect(r.knownAvatars(cache, 3000)).toEqual(["u1/a.jpg"]);
    expect(r.resolveAvatar(cache, "u1/a.jpg", null, 3000)).toBe("https://x/a");
    expect(r.resolveAvatar(cache, "u1/b.jpg", null, 3000)).toBeNull();
    expect(r.resolveAvatar(cache, null, null, 3000)).toBeNull();
    expect(r.knownAvatars(cache, r.AVATAR_KEEP_MS)).toEqual([]);
  });
});
