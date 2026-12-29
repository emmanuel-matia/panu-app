import { describe, expect, it } from "vitest";

import { emptyProject, newClip, packMontage, unpackMontage } from "./editor-rules";
import { activeFx, cleanFxSpans, FX_CATEGORIES, FX_LIBRARY, fxNeeds, newFxSpan, searchFx } from "./fx-library";
import { FX_RENDER_IDS } from "./fx-render";
import { bodyMarks, faceFromLandmarks } from "./fx-track-rules";

describe("bibliothèque d'effets", () => {
  it("n'expose aucun effet sans rendu, ni de rendu sans fiche", () => {
    const ids = FX_LIBRARY.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual([...FX_RENDER_IDS].sort());
    expect(ids.length).toBe(102);
  });
  it("remplit les onze rubriques dès l'ouverture, « Mes favoris » restant vide sans choix du membre", () => {
    expect(FX_CATEGORIES.map((c) => c.label)).toEqual([
      "Tendance", "Nouveautés", "Effets corporels", "Effets du visage", "Beauté", "Effets spéciaux", "Transformation", "Cinématographique", "Animation", "Arrière-plans", "Effets photo", "Mes favoris",
    ]);
    for (const c of FX_CATEGORIES) {
      const n = searchFx(c.id, "", new Set()).length;
      if (c.id === "favoris") expect(n).toBe(0);
      else expect(n).toBeGreaterThanOrEqual(5);
    }
    expect(searchFx("favoris", "", new Set(["lib:halo"])).map((f) => f.id)).toEqual(["halo"]);
  });
  it("recherche sans tenir compte des accents ni de la rubrique ouverte", () => {
    expect(searchFx("photo", "papillon", new Set()).map((f) => f.id)).toEqual(expect.arrayContaining(["ailes-papillon", "papillons"]));
    expect(searchFx(null, "eclairs", new Set()).map((f) => f.id)).toContain("eclairs");
    expect(searchFx(null, "zzzz", new Set())).toEqual([]);
  });
  it("pose un effet de 3 s au curseur, raccourci à la fin du montage", () => {
    expect(newFxSpan("a", "feu", 2, 10)).toEqual({ id: "a", fx: "feu", start: 2, end: 5, amount: 1 });
    expect(newFxSpan("a", "feu", 9, 10).end).toBe(10);
  });
  it("n'active que les effets de la plage en cours et ignore un effet retiré du catalogue", () => {
    const spans = [{ id: "1", fx: "feu", start: 0, end: 2, amount: 1 }, { id: "2", fx: "halo", start: 1, end: 3, amount: 1 }, { id: "3", fx: "disparu", start: 0, end: 9, amount: 1 }];
    expect(activeFx(spans, 1.5).map((s) => s.id)).toEqual(["1", "2"]);
    expect(activeFx(spans, 2).map((s) => s.id)).toEqual(["2"]);
    expect(activeFx(undefined, 1)).toEqual([]);
  });
  it("ne demande le suivi que pour les effets qui en ont besoin", () => {
    expect(fxNeeds(["feu", "neige"])).toEqual({ corps: false, visage: false });
    expect(fxNeeds(["feu", "halo", "chat"])).toEqual({ corps: true, visage: true });
  });
  it("enregistre et relit les effets d'un projet, et ouvre un ancien projet sans effets", () => {
    const p = { ...emptyProject(), clips: [newClip("c", "blob:1", "a.mp4", 8)], effects: [{ id: "1", fx: "aura-doree", start: 1, end: 4, amount: 0.6 }] };
    const { stored } = packMontage(p);
    expect(unpackMontage(JSON.stringify(stored), () => "blob:1")?.effects).toEqual(p.effects);
    const { effects: _gone, ...old } = stored;
    expect(unpackMontage(JSON.stringify(old), () => "blob:1")?.effects).toBeUndefined();
    expect(cleanFxSpans([{ id: "x", fx: "inconnu", start: 0, end: 1 }, { id: "y", fx: "feu", start: 2, end: 1 }, null])).toEqual([]);
  });
});

describe("suivi", () => {
  it("repère le cadre, la tête et les épaules dans un masque", () => {
    const w = 10, h = 10;
    const data = new Float32Array(w * h);
    for (let y = 2; y < 5; y++) for (let x = 4; x < 6; x++) data[y * w + x] = 1; // tête
    for (let y = 5; y < 10; y++) for (let x = 2; x < 8; x++) data[y * w + x] = 1; // buste
    const m = bodyMarks(data, w, h, 100, 200)!;
    expect(m.box).toEqual({ x: 20, y: 40, w: 60, h: 160 });
    expect(m.shoulder).toEqual({ x: 50, y: 100, w: 60 });
    expect(m.head).toEqual({ x: 50, y: 40, w: 20 });
    expect(bodyMarks(new Float32Array(w * h), w, h, 100, 200)).toBeNull();
  });
  it("mesure l'ouverture de la bouche et refuse un visage incomplet", () => {
    const lm = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
    lm[33] = { x: 0.4, y: 0.4 }; lm[263] = { x: 0.6, y: 0.4 };
    lm[13] = { x: 0.5, y: 0.6 }; lm[14] = { x: 0.5, y: 0.6 };
    expect(faceFromLandmarks(lm, 100, 100)?.mouthOpen).toBe(0);
    lm[14] = { x: 0.5, y: 0.7 };
    const f = faceFromLandmarks(lm, 100, 100)!;
    expect(f.mouthOpen).toBe(1);
    expect(f.span).toBeCloseTo(20);
    expect(faceFromLandmarks(lm.slice(0, 100), 100, 100)).toBeNull();
  });
});
