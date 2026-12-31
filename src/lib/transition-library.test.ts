import { describe, expect, it } from "vitest";
import { TRANSITION_RENDER_IDS } from "./transition-render";
import { cubeFaces, dirVector, dissolveAlpha, flipFace, isTransition, TRANSITION_FAMILIES, TRANSITION_LABELS, TRANSITIONS, transitionAmount, transitionDir, transitionsOf } from "./transition-library";

describe("transitions", () => {
  it("couvre chaque famille demandée et garde les dix transitions d'origine", () => {
    for (const f of TRANSITION_FAMILIES) expect(transitionsOf(f.id).length, f.id).toBeGreaterThanOrEqual(3);
    for (const id of ["fondu", "glissement", "glissement-haut", "zoom", "rotation", "flash", "balayage", "masque", "flou", "glitch"]) expect(isTransition(id)).toBe(true);
    expect(new Set(TRANSITIONS.map((t) => t.id)).size).toBe(TRANSITIONS.length);
    expect(TRANSITION_LABELS.aucune).toBe("Aucune");
    expect(isTransition("inconnue")).toBe(false);
  });
  it("a un rendu pour chaque transition composée, et aucun rendu orphelin", () => {
    expect([...TRANSITION_RENDER_IDS].sort()).toEqual(TRANSITIONS.filter((t) => t.composite).map((t) => t.id).sort());
  });
  it("choisit le sens : celui demandé s'il existe, sinon le sens d'origine", () => {
    expect(transitionDir("glissement")).toBe("gauche");
    expect(transitionDir("glissement", "droite")).toBe("droite");
    expect(transitionDir("glissement", "haut")).toBe("gauche");
    expect(transitionDir("balayage")).toBe("droite");
    expect(transitionDir("fondu", "gauche")).toBeNull();
    expect(dirVector("haut")).toEqual({ x: 0, y: -1 });
  });
  it("borne l'intensité et garde le rendu d'origine quand elle est absente", () => {
    expect(transitionAmount()).toBe(1);
    expect(transitionAmount(0)).toBe(0.2);
    expect(transitionAmount(0.6)).toBe(0.6);
  });
  it("dissout case par case : rien au début, tout à la fin, les cases n'arrivent pas ensemble", () => {
    expect(dissolveAlpha(0.5, 0)).toBe(0);
    expect(dissolveAlpha(0.99, 1)).toBe(1);
    expect(dissolveAlpha(0.1, 0.4)).toBe(1);
    expect(dissolveAlpha(0.9, 0.4)).toBe(0);
  });
  it("fait tourner le cube avec une vraie perspective", () => {
    const start = cubeFaces(0, 1), mid = cubeFaces(0.5, 1), end = cubeFaces(1, 1);
    expect(start.joint).toBe(1);
    expect(end.joint).toBe(0);
    expect(mid.near).toBeGreaterThan(1);
    expect(mid.prevFar).toBeLessThan(1);
    expect(end.nextFar).toBe(1);
    expect(cubeFaces(0.5, 0.2).prevFar).toBeGreaterThan(mid.prevFar);
  });
  it("retourne la carte : l'ancienne face jusqu'à la moitié, la nouvelle ensuite", () => {
    expect(flipFace(0, 1)).toMatchObject({ half: 0.5, front: true });
    expect(flipFace(0.5, 1).half).toBeCloseTo(0);
    expect(flipFace(0.75, 1).front).toBe(false);
  });
});
