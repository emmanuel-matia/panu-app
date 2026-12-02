import { describe, expect, it } from "vitest";
import { captureLimitSeconds, chromaAlpha, effectsFor, EFFECT_CATEGORIES, cameraFrameSize, cameraFileExtension, recordingCanStop } from "./camera-effects-rules";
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
});
