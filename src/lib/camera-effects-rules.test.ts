import { describe, expect, it } from "vitest";
import { captureLimitSeconds, chromaAlpha, effectsFor, EFFECT_CATEGORIES } from "./camera-effects-rules";
describe("camera rules", () => {
  it("video modes stop at 15 s, 60 s and 10 min", () => {
    expect(captureLimitSeconds("15s")).toBe(15); expect(captureLimitSeconds("60s")).toBe(60); expect(captureLimitSeconds("10min")).toBe(600);
  });
  it("pure green is removed and skin is kept", () => {
    expect(chromaAlpha(0, 255, 0, 0.6, 0.1)).toBe(0);
    expect(chromaAlpha(200, 150, 120, 0.6, 0.1)).toBe(255);
  });
  it("every category except accessories and AI has real effects", () => {
    for (const c of EFFECT_CATEGORIES) if (c.id !== "accessoires" && c.id !== "ia") expect(effectsFor(c.id).length).toBeGreaterThan(0);
  });
});
