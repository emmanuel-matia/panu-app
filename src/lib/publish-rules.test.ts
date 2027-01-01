import { describe, expect, it } from "vitest";
import { MOODS, moodOf, PUBLISH_TOOLS, publishOptionsFor, withMood, captionProblem, clipSeconds, formatClock, hubMediaKind, modeAccepts, nextSelection, parsePublishMode, placeOf, publishPlan, validateHubFile, withMention, withPlace } from "./publish-rules";

const MB = 1024 * 1024;

describe("écran unifié de publication", () => {
  it("ouvre le mode Texte quand le mode demandé est inconnu", () => {
    expect(parsePublishMode("story")).toBe("story");
    expect(parsePublishMode("live")).toBe("texte");
    expect(parsePublishMode(undefined)).toBe("texte");
  });

  it("garde les limites existantes : 200 Mo vidéo, 15 Mo photo, 30 Mo story", () => {
    expect(validateHubFile("video", { type: "video/mp4", size: 200 * MB })).toBeNull();
    expect(validateHubFile("video", { type: "video/mp4", size: 200 * MB + 1 })).not.toBeNull();
    expect(validateHubFile("photo", { type: "image/jpeg", size: 15 * MB })).toBeNull();
    expect(validateHubFile("photo", { type: "image/jpeg", size: 15 * MB + 1 })).not.toBeNull();
    expect(validateHubFile("photo", { type: "video/mp4", size: MB })).not.toBeNull();
    expect(validateHubFile("story", { type: "video/mp4", size: 30 * MB })).toBeNull();
    expect(validateHubFile("story", { type: "video/mp4", size: 30 * MB + 1 })).not.toBeNull();
  });

  it("n'accepte dans chaque mode que les médias qu'il publie", () => {
    expect(hubMediaKind({ type: "", name: "clip.mov" })).toBe("video");
    expect(hubMediaKind({ type: "image/png" })).toBe("image");
    expect(hubMediaKind({ type: "audio/mpeg" })).toBeNull();
    expect(modeAccepts("video", "image")).toBe(false);
    expect(modeAccepts("photo", "image")).toBe(true);
    expect(modeAccepts("story", "video")).toBe(true);
    expect(modeAccepts("texte", "image")).toBe(false);
  });

  it("sélection simple : un seul média ; sélection multiple : dix au plus, dans l'ordre", () => {
    expect(nextSelection(["a"], "b", false)).toEqual(["b"]);
    expect(nextSelection(["a"], "a", false)).toEqual([]);
    expect(nextSelection(["a"], "b", true)).toEqual(["a", "b"]);
    expect(nextSelection(["a", "b"], "a", true)).toEqual(["b"]);
    const ten = Array.from({ length: 10 }, (_, i) => `m${i}`);
    expect(nextSelection(ten, "extra", true)).toEqual(ten);
  });

  it("choisit ce que Publier produit", () => {
    expect(publishPlan("texte", [], false)).toEqual({ type: "text" });
    expect(publishPlan("photo", ["image"], false)).toEqual({ type: "image" });
    expect(publishPlan("photo", ["image"], true)).toEqual({ type: "clip" });
    expect(publishPlan("photo", ["image", "image"], false)).toEqual({ type: "clip" });
    expect(publishPlan("video", ["video"], false)).toEqual({ type: "video" });
    expect(publishPlan("video", ["video"], true)).toEqual({ type: "clip" });
    expect(publishPlan("story", ["video"], false)).toEqual({ type: "story" });
  });

  it("refuse une publication sans média, deux vidéos, deux médias en story ou un média du mauvais type", () => {
    expect(publishPlan("photo", [], false)).toHaveProperty("error");
    expect(publishPlan("video", [], false)).toHaveProperty("error");
    expect(publishPlan("video", ["video", "video"], false)).toHaveProperty("error");
    expect(publishPlan("story", ["image", "image"], false)).toHaveProperty("error");
    expect(publishPlan("video", ["image"], false)).toHaveProperty("error");
    expect(publishPlan("musique", [], false)).toHaveProperty("error");
  });

  it("borne la durée du montage entre 3 et 60 secondes", () => {
    expect(clipSeconds(1, null)).toBe(3);
    expect(clipSeconds(4, null)).toBe(12);
    expect(clipSeconds(10, null)).toBe(30);
    expect(clipSeconds(2, 200)).toBe(60);
    expect(clipSeconds(2, 1)).toBe(3);
    expect(clipSeconds(2, 22.4)).toBe(22);
  });

  it("affiche les durées comme 0:15", () => {
    expect(formatClock(15)).toBe("0:15");
    expect(formatClock(8.2)).toBe("0:08");
    expect(formatClock(125)).toBe("2:05");
  });

  it("garde un seul lieu dans la légende et sait le retirer", () => {
    expect(withPlace("Bonjour", "Kinshasa")).toBe("Bonjour\n📍 Kinshasa");
    expect(withPlace("Bonjour\n📍 Kinshasa", "Goma")).toBe("Bonjour\n📍 Goma");
    expect(withPlace("Bonjour\n📍 Kinshasa", "")).toBe("Bonjour");
    expect(withPlace("", "Lubumbashi")).toBe("📍 Lubumbashi");
    expect(placeOf("Bonjour\n📍 Goma")).toBe("Goma");
    expect(placeOf("Bonjour")).toBe("");
  });

  it("identifie une personne une seule fois, avant le lieu", () => {
    expect(withMention("", "amina_k")).toBe("@amina_k");
    expect(withMention("Avec", "@amina_k")).toBe("Avec @amina_k");
    expect(withMention("Avec @amina_k", "amina_k")).toBe("Avec @amina_k");
    expect(withMention("Avec @amina_kay", "amina_k")).toBe("Avec @amina_kay @amina_k");
    expect(withMention("Fête\n📍 Goma", "joel")).toBe("Fête @joel\n📍 Goma");
    expect(withMention("Fête", "pas valide")).toBe("Fête");
  });

  it("exige un texte en mode Texte et limite la légende à 500 caractères", () => {
    expect(captionProblem("texte", "  ")).not.toBeNull();
    expect(captionProblem("texte", "Bonjour")).toBeNull();
    expect(captionProblem("photo", "")).toBeNull();
    expect(captionProblem("photo", "a".repeat(500))).toBeNull();
    expect(captionProblem("photo", "a".repeat(501))).not.toBeNull();
  });

  it("publie un vocal seulement une fois enregistré", () => {
    expect(publishPlan("vocal", [], false)).toHaveProperty("error");
    expect(publishPlan("vocal", [], true)).toEqual({ type: "voice" });
  });

  it("garde une seule humeur, placée avant le lieu", () => {
    const happy = MOODS[0];
    const sad = MOODS[7];
    const first = withMood(withPlace("Bonjour", "Kinshasa"), happy);
    expect(first).toBe("Bonjour\n😊 Se sent heureux\n📍 Kinshasa");
    expect(withMood(first, sad)).toBe("Bonjour\n😢 Se sent triste\n📍 Kinshasa");
    expect(moodOf(first)).toBe("😊 Se sent heureux");
    expect(withMood(first, null)).toBe("Bonjour\n📍 Kinshasa");
  });

  it("ne propose que les réglages appliqués au type choisi", () => {
    expect(publishOptionsFor("story")).toEqual([]);
    expect(publishOptionsFor("texte")).toEqual(["label", "comments", "quiet", "expire", "schedule", "notify", "question"]);
    expect(publishOptionsFor("texte", "poll")).not.toContain("question");
    expect(publishOptionsFor("texte", "contest")).not.toContain("expire");
    expect(publishOptionsFor("photo", "standard", "private")).toEqual(["label", "comments", "quiet", "expire"]);
    expect(publishOptionsFor("video")).toContain("rights");
    expect(publishOptionsFor("vocal")).toContain("rights");
  });

  it("signale Sondage, Article et Concours comme non ouverts", () => {
    expect(PUBLISH_TOOLS).toHaveLength(12);
    expect(PUBLISH_TOOLS.filter((tool) => "soon" in tool).map((tool) => tool.id)).toEqual([]);
  });
});
