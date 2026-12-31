import { describe, expect, it } from "vitest";

import {
  acceptedKinds, estimateMegabytes, exportRate, filterMedia, groupOfTool, moveSelected, parseExportFps, parseExportLevel, searchTools, selectionLabel, toggleSelected, TOOL_GROUPS,
} from "./studio-flow-rules";

describe("sélection des médias", () => {
  it("garde l'ordre de sélection comme ordre du montage", () => {
    let s = toggleSelected([], "a");
    s = toggleSelected(s, "b");
    s = toggleSelected(s, "c");
    expect(s).toEqual(["a", "b", "c"]);
    expect(toggleSelected(s, "b")).toEqual(["a", "c"]);
  });
  it("refuse un média au-delà du maximum", () => {
    expect(toggleSelected(["a", "b"], "c", 2)).toEqual(["a", "b"]);
    expect(toggleSelected(["a", "b"], "a", 2)).toEqual(["b"]);
  });
  it("déplace un média d'un rang sans sortir de la liste", () => {
    expect(moveSelected(["a", "b", "c"], "c", -1)).toEqual(["a", "c", "b"]);
    expect(moveSelected(["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
    expect(moveSelected(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
  });
  it("filtre par onglet", () => {
    const list = [{ kind: "video" as const, n: 1 }, { kind: "photo" as const, n: 2 }];
    expect(filterMedia(list, "tous")).toHaveLength(2);
    expect(filterMedia(list, "videos").map((m) => m.n)).toEqual([1]);
    expect(filterMedia(list, "photos").map((m) => m.n)).toEqual([2]);
  });
  it("lit les genres acceptés", () => {
    expect(acceptedKinds("image/*")).toEqual(["photo"]);
    expect(acceptedKinds("video/*,image/*")).toEqual(["video", "photo"]);
  });
  it("compte les médias sélectionnés", () => {
    expect(selectionLabel(0, 0)).toBe("Aucun média sélectionné");
    expect(selectionLabel(1, 0)).toBe("1 vidéo sélectionnée");
    expect(selectionLabel(2, 1)).toBe("2 vidéos et 1 photo sélectionnées");
  });
});

describe("rubriques du Studio", () => {
  it("propose les six rubriques demandées, dans l'ordre", () => {
    expect(TOOL_GROUPS.map((g) => g.label)).toEqual(["Éditer", "Contenu audio", "Texte", "Effets", "Superposition", "Autres outils"]);
  });
  it("garde la rubrique ouverte quand elle contient l'outil", () => {
    expect(groupOfTool("vitesse", "autres")).toBe("autres");
    expect(groupOfTool("vitesse", "texte")).toBe("editer");
    expect(groupOfTool("format", null)).toBe("editer");
    expect(groupOfTool(null, "effets")).toBe("effets");
  });
  it("retrouve un outil par un mot courant, sans accent", () => {
    const tools = [{ id: "format", label: "Format" }, { id: "audio", label: "Audio" }];
    expect(searchTools(tools, "rogner", { format: "rogner recadrer" }).map((t) => t.id)).toEqual(["format"]);
    expect(searchTools(tools, "AUDIO", {}).map((t) => t.id)).toEqual(["audio"]);
    expect(searchTools(tools, "", {})).toHaveLength(2);
  });
});

describe("réglages d'export", () => {
  const MAX = 100 * 1024 * 1024;
  it("ajuste le débit selon la qualité choisie", () => {
    expect(exportRate(720, 10, MAX, "standard")).toBe(2_500_000);
    expect(exportRate(720, 10, MAX, "legere")).toBe(1_500_000);
    expect(exportRate(720, 10, MAX, "elevee")).toBe(4_000_000);
  });
  it("ne dépasse jamais la limite de publication", () => {
    const rate = exportRate(1080, 170, MAX, "elevee");
    expect(((rate + 128_000) * 170) / 8).toBeLessThanOrEqual(MAX);
  });
  it("estime le poids du fichier", () => {
    expect(estimateMegabytes(720, 10, MAX, "standard")).toBeCloseTo(3.1, 1);
  });
  it("retombe sur 30 images par seconde et la qualité standard", () => {
    expect(parseExportFps("24")).toBe(24);
    expect(parseExportFps(60)).toBe(30);
    expect(parseExportLevel("elevee")).toBe("elevee");
    expect(parseExportLevel("x")).toBe("standard");
  });
});
