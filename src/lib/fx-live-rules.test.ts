import { describe, expect, it } from "vitest";

import { liveInterval, liveProbeSize } from "./fx-track-rules";

describe("suivi en direct de la caméra", () => {
  it("refait l'analyse à chaque image sur un appareil rapide", () => {
    expect(liveInterval(4)).toBeLessThanOrEqual(16);
  });
  it("laisse deux tiers du temps à l'aperçu sur un appareil lent", () => {
    expect(liveInterval(40)).toBe(120);
  });
  it("ne garde jamais des repères de plus d'un quart de seconde", () => {
    expect(liveInterval(900)).toBe(250);
    expect(liveInterval(Number.NaN)).toBe(0);
  });
  it("analyse une image réduite qui garde les proportions", () => {
    expect(liveProbeSize(720, 1280)).toEqual({ w: 180, h: 320 });
    expect(liveProbeSize(200, 100)).toEqual({ w: 200, h: 100 });
  });
});
