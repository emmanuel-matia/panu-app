import { describe, expect, it } from "vitest";

import {
  cleanReferralCode,
  DEFAULT_PREFS,
  normalizeContactNumbers,
  normalizeWebsite,
  parsePrefs,
  periodRange,
  postMatchesFeedPrefs,
  referralLink,
  resolveTheme,
  sanitizeTabExtras,
  shouldAutoplay,
} from "./prefs";

describe("préférences", () => {
  it("garde les valeurs par défaut quand rien n'est enregistré", () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs({ theme: 42 }).theme).toBe("dark");
    expect(parsePrefs({ theme: "light" }).theme).toBe("light");
  });

  it("limite la barre d'onglets à 2 raccourcis connus", () => {
    expect(sanitizeTabExtras(["messages", "messages", "inconnu", "marketplace", "formations"])).toEqual([
      "messages",
      "marketplace",
    ]);
  });

  it("applique le mode automatique selon l'appareil", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
  });

  it("ne lance pas la vidéo en Wi-Fi uniquement sans Wi-Fi confirmé", () => {
    expect(shouldAutoplay("wifi", { type: "cellular" }, false)).toBe(false);
    expect(shouldAutoplay("wifi", undefined, false)).toBe(false);
    expect(shouldAutoplay("wifi", { type: "wifi" }, false)).toBe(true);
    expect(shouldAutoplay("always", undefined, true)).toBe(false);
    expect(shouldAutoplay("never", { type: "wifi" }, false)).toBe(false);
  });
});

describe("tableau de bord", () => {
  const now = new Date(2026, 10, 2, 15, 0, 0);
  it("calcule 7 jours en incluant aujourd'hui", () => {
    const r = periodRange("7d", now)!;
    expect(r.from.getDate()).toBe(27);
    expect(r.to).toBe(now);
  });
  it("refuse une période personnalisée inversée ou de plus d'un an", () => {
    expect(periodRange("custom", now, { from: "2026-11-02", to: "2026-11-01" })).toBeNull();
    expect(periodRange("custom", now, { from: "2024-01-01", to: "2026-01-01" })).toBeNull();
    expect(periodRange("custom", now, { from: "2026-10-01", to: "2026-10-31" })).not.toBeNull();
  });
});

describe("amis et parrainage", () => {
  it("nettoie les numéros du répertoire", () => {
    expect(normalizeContactNumbers(["+243 81 234 5678", "0812345678", "0812345678", "123"])).toEqual([
      "243812345678",
      "0812345678",
    ]);
  });
  it("valide les codes de parrainage", () => {
    expect(cleanReferralCode(" ab12cd34 ")).toBe("AB12CD34");
    expect(cleanReferralCode("abc")).toBeNull();
    expect(cleanReferralCode("AB-12CD34")).toBeNull();
  });
  it("construit le lien d'invitation", () => {
    expect(referralLink("https://panu-app.lovable.app/", "AB12CD34")).toBe(
      "https://panu-app.lovable.app/inscription?ref=AB12CD34",
    );
  });
  it("normalise le site web", () => {
    expect(normalizeWebsite("panu.africa")).toBe("https://panu.africa/");
    expect(normalizeWebsite("pas un site")).toBeNull();
    expect(normalizeWebsite("")).toBeNull();
  });
});

import { cleanSocialLinks } from "./social";

describe("réseaux sociaux", () => {
  it("ignore les réseaux inconnus et les adresses invalides", () => {
    expect(
      cleanSocialLinks({ instagram: "instagram.com/panu", pirate: "https://x.io", tiktok: "pas valide" }),
    ).toEqual({ instagram: "https://instagram.com/panu" });
  });
});

import { isQuiet, parseCreatorStats } from "./creator-stats";

describe("statistiques créateur", () => {
  it("lit la réponse de la base et met 0 pour ce qui manque", () => {
    const s = parseCreatorStats({ views: 12, likes: 3, top_posts: [{ id: "a", title: "T", kind: "video", views: 12 }] });
    expect(s.views).toBe(12);
    expect(s.shares).toBe(0);
    expect(s.topPosts[0]?.likes).toBe(0);
    expect(isQuiet(parseCreatorStats(null))).toBe(true);
    expect(isQuiet(s)).toBe(false);
  });
});

describe("fil d'actualité", () => {
  const base = { show_videos: true, show_images: true, show_audio: true, hidden_categories: ["Sport"] };
  it("masque les catégories et types choisis, sauf ses propres publications", () => {
    expect(postMatchesFeedPrefs(base, { kind: "video", category: "Sport", authorId: "a" }, "me")).toBe(false);
    expect(postMatchesFeedPrefs(base, { kind: "video", category: "Sport", authorId: "me" }, "me")).toBe(true);
    expect(postMatchesFeedPrefs({ ...base, show_images: false }, { kind: "image", category: null, authorId: "a" }, "me")).toBe(false);
    expect(postMatchesFeedPrefs(base, { kind: "audio", category: "Musique", authorId: "a" }, undefined)).toBe(true);
  });
});

describe("qualité vidéo préférée", () => {
  it("propose Automatique, 360p, 480p, 720p et 1080p", async () => {
    const { VIDEO_QUALITIES } = await import("./prefs");
    expect([...VIDEO_QUALITIES]).toEqual(["auto", "360", "480", "720", "1080"]);
  });
  it("garde le choix du compte et ramène les anciennes valeurs sur la nouvelle échelle", () => {
    expect(parsePrefs({ video_quality: "480" }).video_quality).toBe("480");
    expect(parsePrefs({ video_quality: "high" }).video_quality).toBe("1080");
    expect(parsePrefs({ video_quality: "data_saver" }).video_quality).toBe("360");
    expect(parsePrefs({ video_quality: "4k" }).video_quality).toBe("auto");
  });
  it("ne touche jamais au mode économie de données", () => {
    const prefs = parsePrefs({ video_quality: "360" });
    expect(prefs.data_mode).toBe("balanced");
    expect(prefs.data_saver).toBe(false);
  });
  it("sonnerie des appels et son des messages activés par défaut, désactivables", () => {
    expect(parsePrefs({}).call_sound).toBe(true);
    expect(parsePrefs({ call_sound: false, message_sound: false })).toMatchObject({ call_sound: false, message_sound: false });
  });
});
