import { describe, expect, it } from "vitest";
import { convolve, gradeKey, gradeMarkup, needsCurve, sharpenKernel, tonePixels, toneTable, toneValue, vignetteAlpha } from "./color-grade";

describe("correction des couleurs", () => {
  it("laisse l'image intacte sans réglage", () => {
    expect(toneTable({}, "r")).toEqual(Array.from({ length: 17 }, (_, i) => Number((i / 16).toFixed(4))));
    expect(needsCurve({})).toBe(false);
    expect(gradeKey({ vignette: 0.5 })).toBe("");
    expect(gradeMarkup({})).toBe("");
  });
  it("débouche les ombres sans toucher au noir, au blanc ni aux tons clairs", () => {
    const g = { shadows: 1 };
    expect(toneValue(0, g, "r")).toBe(0);
    expect(toneValue(1, g, "r")).toBe(1);
    expect(toneValue(0.25, g, "r")).toBeGreaterThan(0.36);
    expect(toneValue(0.9, g, "r") - 0.9).toBeLessThan(0.02);
    expect(toneValue(0.25, { shadows: -1 }, "r")).toBeLessThan(0.14);
  });
  it("agit sur les hautes lumières sans toucher aux tons sombres", () => {
    expect(toneValue(0.75, { highlights: 1 }, "g")).toBeGreaterThan(0.86);
    expect(toneValue(0.75, { highlights: -1 }, "g")).toBeLessThan(0.64);
    expect(Math.abs(toneValue(0.1, { highlights: 1 }, "g") - 0.1)).toBeLessThan(0.02);
  });
  it("garde des courbes croissantes aux réglages extrêmes", () => {
    for (const g of [{ shadows: -1, highlights: -1 }, { shadows: 1, highlights: 1 }, { shadows: -1, highlights: 1, tint: 1 }, { shadows: 1, highlights: -1, tint: -1 }]) {
      for (const ch of ["r", "g", "b"] as const) {
        const t = toneTable(g, ch);
        for (let i = 1; i < t.length; i++) expect(t[i]!).toBeGreaterThanOrEqual(t[i - 1]!);
      }
    }
  });
  it("teinte vers le magenta ou vers le vert", () => {
    expect(toneValue(0.5, { tint: 1 }, "r")).toBeGreaterThan(0.5);
    expect(toneValue(0.5, { tint: 1 }, "g")).toBeLessThan(0.5);
    expect(toneValue(0.5, { tint: -1 }, "g")).toBeGreaterThan(0.5);
    expect(toneValue(0.5, { tint: -1 }, "b")).toBeLessThan(0.5);
  });
  it("accentue les contours sans changer une surface unie", () => {
    const k = sharpenKernel(1);
    expect(k.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    const flat = new Uint8ClampedArray(3 * 3 * 4).fill(120);
    expect(convolve(flat, 3, 3, k)[16]).toBe(120);
    // Bord vertical 100 | 160 : le côté sombre s'assombrit, le côté clair s'éclaircit.
    const edge = new Uint8ClampedArray(4 * 3 * 4);
    for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) edge.set([x < 2 ? 100 : 160, 0, 0, 255], (y * 4 + x) * 4);
    const out = convolve(edge, 4, 3, k);
    expect(out[(4 + 1) * 4]!).toBeLessThan(100);
    expect(out[(4 + 2) * 4]!).toBeGreaterThan(160);
    expect(sharpenKernel(0)).toEqual([0, 0, 0, 0, 1, 0, 0, 0, 0].map((v) => v + 0));
  });
  it("assombrit les bords, jamais le centre", () => {
    expect(vignetteAlpha(0, 1)).toBe(0);
    expect(vignetteAlpha(0.3, 1)).toBe(0);
    expect(vignetteAlpha(1, 1)).toBeCloseTo(0.85);
    expect(vignetteAlpha(1, 0.5)).toBeCloseTo(0.425);
  });
  it("corrige les pixels sans filtre natif et respecte l'alpha", () => {
    const data = new Uint8ClampedArray([64, 64, 64, 80, 192, 192, 192, 255]);
    tonePixels(data, { shadows: 1, highlights: -0.5, tint: 0.2 });
    expect(data[0]!).toBeGreaterThan(64);
    expect(data[4]!).toBeLessThan(192);
    expect([data[3], data[7]]).toEqual([80, 255]);
  });
  it("écrit un filtre par réglage distinct", () => {
    expect(gradeKey({ shadows: 0.5 })).not.toBe(gradeKey({ shadows: 0.6 }));
    expect(gradeKey({ tint: -0.4 })).toMatch(/^[a-z0-9]+$/);
    expect(gradeMarkup({ shadows: 0.5, sharpness: 0.4 })).toContain("feConvolveMatrix");
    expect(gradeMarkup({ tint: 0.2 })).toContain('type="table"');
  });
});
