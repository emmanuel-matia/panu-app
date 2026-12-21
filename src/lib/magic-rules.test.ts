import { describe, expect, it } from "vitest";

import { MAGIC_TOOLS, magicBannerVisible, videoLaunchProblem } from "./magic-rules";

describe("PANU MAGIC", () => {
  it("la bannière fermée ne revient pas", () => {
    expect(magicBannerVisible(null)).toBe(true);
    expect(magicBannerVisible("1")).toBe(false);
  });

  it("refuse une vidéo sans crédits suffisants ou sans photo en mode image", () => {
    expect(videoLaunchProblem({ balance: 9, cost: 10, source: "text", hasPhoto: false })).toMatch(/10 crédits/);
    expect(videoLaunchProblem({ balance: 10, cost: 10, source: "text", hasPhoto: false })).toBeNull();
    expect(videoLaunchProblem({ balance: 60, cost: 10, source: "image", hasPhoto: false })).toMatch(/photo/);
    expect(videoLaunchProblem({ balance: 60, cost: 10, source: "image", hasPhoto: true })).toBeNull();
  });

  it("le sous-titrage n'est pas présenté comme disponible", () => {
    expect(MAGIC_TOOLS.find((t) => t.id === "sous-titres")?.target.kind).toBe("soon");
    expect(new Set(MAGIC_TOOLS.map((t) => t.id)).size).toBe(MAGIC_TOOLS.length);
  });
});
