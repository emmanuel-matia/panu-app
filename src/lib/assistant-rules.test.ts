import { describe, expect, it } from "vitest";

import { assistantPlacement, assistantRefusal, attachmentProblem, conversationTitle, DICTATION_MAX_BASE64, looksLikeWav, recentTurns, speakableText } from "./assistant-rules";

describe("Assistant IA", () => {
  it("accepte images et PDF jusqu'à 4 Mo seulement", () => {
    expect(attachmentProblem("image/jpeg", 1000)).toBeNull();
    expect(attachmentProblem("application/pdf", 4 * 1024 * 1024)).toBeNull();
    expect(attachmentProblem("application/pdf", 4 * 1024 * 1024 + 1)).toMatch(/4 Mo/);
    expect(attachmentProblem("video/mp4", 10)).toMatch(/image/);
  });

  it("garde la continuité avec les 20 derniers messages", () => {
    const all = Array.from({ length: 25 }, (_, i) => i);
    expect(recentTurns(all)).toEqual(all.slice(5));
    expect(recentTurns([1, 2])).toEqual([1, 2]);
  });

  it("titre la conversation avec le début de la première question", () => {
    expect(conversationTitle("  Aide-moi\n pour mon TFC ")).toBe("Aide-moi pour mon TFC");
    expect(conversationTitle("a".repeat(80)).length).toBe(58);
    expect(conversationTitle("   ")).toBe("Nouvelle conversation");
  });

  it("prépare une réponse pour la lecture à voix haute", () => {
    expect(speakableText("## Titre\n**Bonjour** à `tous` !", 2000)).toBe("Titre Bonjour à tous !");
    expect(speakableText("Première phrase assez longue. Deuxième phrase qui dépasse.", 40)).toBe("Première phrase assez longue.");
    expect(speakableText("a".repeat(50), 20)).toHaveLength(20);
  });

  it("limite la dictée à une minute de son WAV", () => {
    expect(looksLikeWav("UklGRiQAAABXQVZF")).toBe(true);
    expect(looksLikeWav("GkXfo59ChoEB")).toBe(false);
    expect(DICTATION_MAX_BASE64).toBeLessThan(2_700_000);
  });

  it("cache le bouton flottant sur la connexion, l'assistant et les écrans plein écran", () => {
    for (const path of ["/assistant", "/connexion", "/inscription", "/bienvenue", "/live/abc", "/creer/camera", "/admin"]) {
      expect(assistantPlacement(path).visible).toBe(false);
    }
    for (const path of ["/", "/communication", "/profil", "/sport", "/parametres/appels", "/live", "/creer/publier"]) {
      expect(assistantPlacement(path).visible).toBe(true);
    }
  });

  it("reconnaît la rubrique où se trouve le membre", () => {
    expect(assistantPlacement("/").context).toBe("accueil");
    expect(assistantPlacement("/creer/publication").context).toBe("publications");
    expect(assistantPlacement("/p/123").context).toBe("publications");
    expect(assistantPlacement("/communication").context).toBe("messages");
    expect(assistantPlacement("/communication", "appels").context).toBe("appels");
    expect(assistantPlacement("/creer/video").context).toBe("videos");
    expect(assistantPlacement("/profil/modifier").context).toBe("profil");
    expect(assistantPlacement("/@emmanuel").context).toBe("profil");
    expect(assistantPlacement("/sport/42").context).toBe("sport");
    expect(assistantPlacement("/parametres/securite").context).toBe("parametres");
    expect(assistantPlacement("/coins").context).toBe("general");
  });

  it("explique un refus sans jamais parler de crédits", () => {
    for (const reason of ["disabled", "hour", "day", "autre"]) expect(assistantRefusal(reason)).not.toMatch(/crédit/i);
    expect(assistantRefusal("hour")).toMatch(/heure/);
    expect(assistantRefusal("day")).toMatch(/demain/);
  });
});
