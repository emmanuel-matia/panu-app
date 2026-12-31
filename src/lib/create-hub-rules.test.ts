import { describe, expect, it } from "vitest";

import { collageLayout, CREATE_SHORTCUTS, ENTRY_INFO, parseStudioEntry, templatesForTab } from "./create-hub-rules";
import type { TemplateCard } from "./templates-rules";

const card = (id: string, patch: Partial<TemplateCard> = {}): TemplateCard => ({
  id, slug: id, title: id, description: "", category: "video", subcategory: "", kind: "video", inputKind: "none",
  fields: [], settings: {} as TemplateCard["settings"], creditCost: 0, coverUrl: null, createdAt: "2026-12-01T00:00:00Z", usesTotal: 0, uses7d: 0, usedByMe: false, ...patch,
});

describe("écran Créer", () => {
  it("garde les cinq raccourcis de la maquette, dans l'ordre", () => {
    expect(CREATE_SHORTCUTS.map((s) => s.label)).toEqual(["Éditeur de photos", "AutoCut", "Légendes", "Détourage", "Collage de photos"]);
    for (const s of CREATE_SHORTCUTS) expect(ENTRY_INFO[s.entry].title).toBe(s.label);
  });

  it("n'ouvre le Studio que sur un outil connu", () => {
    expect(parseStudioEntry("collage")).toBe("collage");
    expect(parseStudioEntry("inconnu")).toBeUndefined();
    expect(parseStudioEntry(undefined)).toBeUndefined();
  });

  it("un collage demande deux photos au moins", () => {
    expect(collageLayout(1)).toBeNull();
    expect(collageLayout(2)).toBe("haut-bas");
    expect(collageLayout(3)).toBe("trois");
    expect(collageLayout(4)).toBe("quatre");
  });

  it("ne classe les modèles que sur des utilisations réelles", () => {
    const list = [card("a"), card("b", { usesTotal: 5, uses7d: 2 }), card("noel", { title: "Joyeux Noël" }), card("coeur", { description: "Pour votre amour" })];
    expect(templatesForTab(list, "mieux").items.map((t) => t.id)).toEqual(["b"]);
    expect(templatesForTab(list, "tendance").items.map((t) => t.id)).toEqual(["b"]);
    expect(templatesForTab(list, "christmas").items.map((t) => t.id)).toEqual(["noel"]);
    expect(templatesForTab(list, "amour").items.map((t) => t.id)).toEqual(["coeur"]);
    expect(templatesForTab([card("a")], "tendance").items).toEqual([]);
  });

  it("« Pour toi » sans historique montre les nouveautés, annoncées comme telles", () => {
    const out = templatesForTab([card("a"), card("b")], "pour-toi");
    expect(out.caption).toBe("Nouveaux modèles");
    expect(out.items).toHaveLength(2);
  });
});
