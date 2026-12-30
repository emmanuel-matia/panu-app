import { describe, expect, it } from "vitest";
import { captureLimitSeconds, chromaAlpha, effectsFor, EFFECT_CATEGORIES, cameraFrameSize, cameraFileExtension, recordingCanStop, facePose, toCanvas, cameraVideoConstraints, cameraFit, zoomCrop, quickFxIds, LAYOUT_FX, prompterSpeed } from "./camera-effects-rules";
import { FX_BY_ID } from "./fx-library";
describe("camera screen rules", () => {
  it("asks for the sensor's native landscape format so Android does not crop and enlarge", () => {
    expect(cameraVideoConstraints("user")).toEqual({ facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, resizeMode: "none" });
  });
  it("fills the screen only when image and screen share an orientation", () => {
    expect(cameraFit(720, 1280, 412, 800)).toBe("cover");
    expect(cameraFit(1280, 720, 412, 800)).toBe("contain");
    expect(cameraFit(1280, 720, 1280, 700)).toBe("cover");
    expect(cameraFit(0, 0, 412, 800)).toBe("cover");
  });
  it("crops the centre for the digital zoom and never beyond 3x", () => {
    expect(zoomCrop(1000, 2000, 1)).toEqual({ sx: 0, sy: 0, sw: 1000, sh: 2000 });
    expect(zoomCrop(1000, 2000, 2)).toEqual({ sx: 250, sy: 500, sw: 500, sh: 1000 });
    expect(zoomCrop(900, 900, 9).sw).toBe(300);
  });
  it("puts favourites first in the two quick bubbles, then real library effects", () => {
    const known = (id: string) => FX_BY_ID.has(id);
    expect(quickFxIds([], known)).toEqual(["coeurs-flottants", "ailes-papillon"]);
    expect(quickFxIds(["lib:grille4", "cam:x", "lib:inconnu"], known)).toEqual(["grille4", "coeurs-flottants"]);
    expect(quickFxIds(["lib:grille4", "lib:halo", "lib:grille6"], known).length).toBe(2);
  });
  it("only offers layouts that exist in the library", () => {
    expect(LAYOUT_FX.every((id) => FX_BY_ID.has(id))).toBe(true);
  });
  it("scrolls the teleprompter faster at higher levels, within bounds", () => {
    expect(prompterSpeed(1)).toBe(24); expect(prompterSpeed(5)).toBe(64); expect(prompterSpeed(99)).toBe(64);
  });
});
describe("camera rules", () => {
  it("preserves camera proportions and caps pixel work at 1280", () => {
    expect(cameraFrameSize(1080, 1920)).toEqual({ width: 720, height: 1280 });
    expect(cameraFrameSize(640, 480)).toEqual({ width: 640, height: 480 });
    expect(cameraFrameSize(0, 0)).toEqual({ width: 0, height: 0 });
  });
  it("allows finalization of paused recordings", () => {
    expect(recordingCanStop("paused")).toBe(true);
    expect(recordingCanStop("recording")).toBe(true);
    expect(recordingCanStop("inactive")).toBe(false);
  });
  it("names exported files after their real media format", () => {
    expect(cameraFileExtension("video/webm;codecs=vp9,opus")).toBe("webm");
    expect(cameraFileExtension("video/mp4")).toBe("mp4");
    expect(cameraFileExtension("image/png")).toBe("png");
  });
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
  it("places accessories from eye corners, level or tilted", () => {
    expect(facePose({ x: 100, y: 200 }, { x: 200, y: 200 })).toEqual({ cx: 150, cy: 200, span: 100, angle: 0 });
    expect(facePose({ x: 0, y: 0 }, { x: 0, y: 50 }).angle).toBeCloseTo(Math.PI / 2);
  });
  it("mirrors landmarks only for the front camera", () => {
    expect(toCanvas({ x: 0.25, y: 0.5 }, 400, 800, true)).toEqual({ x: 300, y: 400 });
    expect(toCanvas({ x: 0.25, y: 0.5 }, 400, 800, false)).toEqual({ x: 100, y: 400 });
  });
  it("offers real face accessories and beauty makeup", () => {
    expect(effectsFor("accessoires").every((e) => e.kind === "face")).toBe(true);
    expect(effectsFor("accessoires").length).toBeGreaterThan(0);
    expect(effectsFor("beaute").some((e) => e.face === "rouge-levres")).toBe(true);
  });
});
