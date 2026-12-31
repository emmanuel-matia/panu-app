import { describe, expect, it } from "vitest";
import { gradientLine, hueRotate, layoutLetters, letterPop, letterWave, neonFlicker, resolveText, shadeColor } from "./text-style";

describe("habillage des textes", () => {
  it("garde l'apparence d'origine quand rien n'est réglé", () => {
    const title = resolveText({ kind: "texte", color: "#ffffff" }, 64);
    expect(title).toMatchObject({ fill: "#ffffff", gradient: null, shadow: null, glow: null, depth: null, spacing: 0, background: null });
    expect(title.stroke).toEqual({ color: "rgba(0,0,0,0.8)", width: 8 });
    const sub = resolveText({ kind: "sous-titre", color: "#fff" }, 40);
    expect(sub.stroke).toBeNull();
    expect(sub.background).toBe("rgba(0,0,0,0.6)");
    expect(resolveText({ kind: "texte", color: "#fff", shadow: true }, 60).shadow).toEqual({ color: "rgba(0,0,0,0.75)", blur: 12, x: 0, y: 5 });
  });
  it("applique contour, ombre, relief et fond choisis", () => {
    const r = resolveText({ kind: "texte", color: "#ff0000", strokeColor: "#00ff00", strokeWidth: 0.5, shadowColor: "#0000ff", shadowBlur: 0, shadowX: 1, shadowY: -1, depth: 1, spacing: 0.2, background: true, bgColor: "#123456", gradient: { to: "#ffff00" } }, 100);
    expect(r.stroke?.color).toBe("#00ff00");
    expect(r.stroke?.width).toBeCloseTo(14);
    expect(r.shadow).toEqual({ color: "#0000ff", blur: 0, x: 30, y: -30 });
    expect(r.depth).toEqual({ steps: 22, color: "#730000" });
    expect(r.spacing).toBe(20);
    expect(r.background).toBe("#123456");
    expect(r.gradient).toEqual({ to: "#ffff00", angle: 90 });
    expect(resolveText({ kind: "texte", color: "#fff", strokeWidth: 0 }, 50).stroke).toBeNull();
  });
  it("oriente le dégradé", () => {
    const h = gradientLine(0, 200, 50), v = gradientLine(90, 200, 50);
    expect(h.x0).toBeCloseTo(-100); expect(h.x1).toBeCloseTo(100); expect(h.y0).toBeCloseTo(0);
    expect(v.y0).toBeCloseTo(-25); expect(v.y1).toBeCloseTo(25);
  });
  it("pose les lettres une à une, centrées", () => {
    expect(layoutLetters([10, 20, 10], 5)).toEqual({ xs: [-20, 0, 20], total: 50 });
  });
  it("fait apparaître les lettres dans l'ordre et les anime en vague", () => {
    expect(letterPop(0, 5, 0).alpha).toBe(0);
    expect(letterPop(0, 5, 0.5).alpha).toBe(1);
    expect(letterPop(4, 5, 0.5).alpha).toBe(0);
    expect(letterPop(4, 5, 1)).toEqual({ alpha: 1, scale: 1 });
    expect(letterWave(0, 1)).not.toBeCloseTo(letterWave(3, 1));
    expect(Math.abs(letterWave(2, 0.7))).toBeLessThanOrEqual(0.22);
  });
  it("change les couleurs", () => {
    expect(shadeColor("#804020", 0.5)).toBe("#402010");
    expect(hueRotate("#ff0000", 120)).toBe("#00ff00");
    expect(hueRotate("#ffffff", 0)).not.toBe("#ffffff");
    expect(shadeColor("rouge", 0.5)).toBe("rouge");
  });
  it("fait scintiller le néon sans jamais l'éteindre", () => {
    const values = Array.from({ length: 400 }, (_, i) => neonFlicker(i / 60));
    expect(Math.min(...values)).toBeGreaterThan(0.3);
    expect(Math.max(...values)).toBeLessThanOrEqual(1);
    expect(values.some((v) => v < 0.6)).toBe(true);
  });
});
