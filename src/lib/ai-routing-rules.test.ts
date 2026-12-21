import { describe, expect, it } from "vitest";

import {
  DEFAULT_AI_ENABLED,
  DEFAULT_AI_ROUTING,
  fullOrder,
  failureNotice,
  isAccountFailure,
  moveProvider,
  planProviders,
} from "./ai-routing-rules";

describe("moteur IA multifournisseurs", () => {
  it("isole Fal.ai et PixVerse par défaut", () => {
    expect(DEFAULT_AI_ENABLED.fal).toBe(false);
    expect(DEFAULT_AI_ENABLED.pixverse).toBe(false);
    expect(
      planProviders({ order: DEFAULT_AI_ROUTING.image, enabled: DEFAULT_AI_ENABLED, available: ["fal", "gemini", "cloudflare"] }),
    ).toEqual(["gemini", "cloudflare"]);
    expect(planProviders({ order: DEFAULT_AI_ROUTING.video, enabled: DEFAULT_AI_ENABLED, available: ["fal", "pixverse"] })).toEqual([]);
  });

  it("crée une vidéo sans Fal.ai ni PixVerse quand un autre fournisseur vidéo a une clé", () => {
    expect(DEFAULT_AI_ROUTING.video.slice(0, 3)).toEqual(["magichour", "gemini", "openrouter"]);
    // Magic Hour est essayé en premier dès que sa clé est enregistrée.
    expect(
      planProviders({ order: DEFAULT_AI_ROUTING.video, enabled: DEFAULT_AI_ENABLED, available: ["magichour", "gemini", "fal"] }),
    ).toEqual(["magichour", "gemini"]);
    expect(
      planProviders({ order: DEFAULT_AI_ROUTING.video, enabled: DEFAULT_AI_ENABLED, available: ["gemini", "openrouter", "fal", "pixverse"] }),
    ).toEqual(["gemini", "openrouter"]);
    // Gemini sans quota : il passe derrière, l'autre fournisseur est essayé d'abord.
    expect(
      planProviders({
        order: DEFAULT_AI_ROUTING.video,
        enabled: DEFAULT_AI_ENABLED,
        available: ["gemini", "openrouter"],
        cooling: ["gemini"],
      }),
    ).toEqual(["openrouter", "gemini"]);
  });

  it("donne la priorité à Gemini puis OpenAI pour le texte et l'analyse", () => {
    expect(DEFAULT_AI_ROUTING.text.slice(0, 2)).toEqual(["gemini", "openai"]);
    expect(DEFAULT_AI_ROUTING.vision).toEqual(["gemini", "openai"]);
    expect(DEFAULT_AI_ROUTING.voice[0]).toBe("gemini");
  });

  it("essaie Magic Hour en premier pour les images, la retouche, la musique et la vidéo des modèles, les autres en secours", () => {
    for (const capability of ["image", "photo_edit", "music", "video"] as const) {
      expect(DEFAULT_AI_ROUTING[capability][0]).toBe("magichour");
      expect(DEFAULT_AI_ROUTING[capability].length).toBeGreaterThan(1);
    }
    expect(DEFAULT_AI_ROUTING.image.slice(1, 3)).toEqual(["gemini", "openai"]);
    // Sans clé Magic Hour, les fournisseurs de secours prennent le relais.
    expect(planProviders({ order: DEFAULT_AI_ROUTING.music, enabled: DEFAULT_AI_ENABLED, available: ["elevenlabs", "gemini"] })).toEqual([
      "elevenlabs",
      "gemini",
    ]);
    // Magic Hour ne traite ni le texte ni la voix off.
    expect(fullOrder("text", ["magichour", "gemini"])).not.toContain("magichour");
  });

  it("ignore un fournisseur sans clé et continue avec les autres", () => {
    expect(planProviders({ order: DEFAULT_AI_ROUTING.text, enabled: DEFAULT_AI_ENABLED, available: ["openrouter", "cloudflare"] })).toEqual([
      "openrouter",
      "cloudflare",
    ]);
  });

  it("fait passer en dernier un fournisseur dont le compte vient d'échouer", () => {
    expect(
      planProviders({ order: ["gemini", "openai", "cloudflare"], enabled: {}, available: ["gemini", "openai", "cloudflare"], cooling: ["gemini"] }),
    ).toEqual(["openai", "cloudflare", "gemini"]);
    expect(isAccountFailure("OpenAI : quota atteint ou trop de demandes.")).toBe(true);
    expect(isAccountFailure("Fal.ai : solde épuisé sur votre compte Fal.ai, il faut le recharger.")).toBe(true);
    expect(isAccountFailure("Gemini n'a pas répondu à temps.")).toBe(false);
  });

  it("respecte l'ordre choisi par le fondateur et réactive Fal.ai sur demande", () => {
    expect(fullOrder("video", ["pixverse"])).toEqual(["pixverse", "gemini", "openrouter", "fal", "magichour"]);
    expect(fullOrder("text", ["openai", "pixverse", "openai"])).toEqual(["openai", "gemini", "openrouter", "cloudflare"]);
    expect(moveProvider(["gemini", "openai", "cloudflare"], "cloudflare", -1)).toEqual(["gemini", "cloudflare", "openai"]);
    expect(moveProvider(["gemini", "openai"], "gemini", -1)).toEqual(["gemini", "openai"]);
    expect(planProviders({ order: ["fal", "pixverse"], enabled: { fal: true, pixverse: false }, available: ["fal", "pixverse"] })).toEqual(["fal"]);
  });

  it("annonce clairement un quota atteint, sans détail du fournisseur", () => {
    expect(failureNotice("L'Assistant IA", ["Gemini : quota atteint ou trop de demandes. limit: 0", "OpenAI : solde épuisé sur votre compte OpenAI, il faut le recharger."])).toBe(
      "L'Assistant IA est indisponible : le quota de l'intelligence artificielle est atteint pour le moment. Réessayez plus tard.",
    );
    expect(failureNotice("L'Assistant IA", ["Gemini : quota atteint", "Cloudflare n'a pas répondu à temps."])).toBe("L'Assistant IA est indisponible pour le moment. Réessayez plus tard.");
    expect(failureNotice("L'image", ["Gemini a bloqué cette demande."], true)).toContain("filtre de contenu");
  });
});
