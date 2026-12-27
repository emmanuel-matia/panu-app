import { describe, expect, it } from "vitest";

import { canExportClean, isMarkedPath, isPanuCreation, isStudioExportName, markedPath, needsBurn, watermarkBox } from "./watermark-rules";

describe("filigrane PANU", () => {
  it("distingue une création PANU d'un fichier importé", () => {
    expect(isPanuCreation("ai")).toBe(true);
    expect(isPanuCreation("studio")).toBe(true);
    expect(isPanuCreation("upload")).toBe(false);
  });

  it("réserve l'export sans filigrane aux abonnés Premium et Pro, pour leurs propres créations", () => {
    expect(canExportClean({ isAuthor: true, plan: "free" })).toBe(false);
    expect(canExportClean({ isAuthor: true, plan: "premium" })).toBe(true);
    expect(canExportClean({ isAuthor: true, plan: "pro" })).toBe(true);
    expect(canExportClean({ isAuthor: false, plan: "pro" })).toBe(false);
  });

  it("incruste le filigrane à la sortie d'une création IA encore originale, jamais sur un import", () => {
    expect(needsBurn({ source: "ai", kind: "video", mediaPath: "u/123.mp4" })).toBe(true);
    expect(needsBurn({ source: "ai", kind: "image", mediaPath: "u/images/1.png" })).toBe(true);
    expect(needsBurn({ source: "ai", kind: "image", mediaPath: markedPath("u/images/5.png") })).toBe(false);
    expect(needsBurn({ source: "ai", kind: "audio", mediaPath: "u/audio/1.mp3" })).toBe(false);
    expect(needsBurn({ source: "studio", kind: "video", mediaPath: "u/1.mp4" })).toBe(false);
    expect(needsBurn({ source: "upload", kind: "video", mediaPath: "u/1.mp4" })).toBe(false);
  });

  it("reconnaît les fichiers du Studio et les versions filigranées", () => {
    expect(isStudioExportName("panu-montage-1798379848988.mp4")).toBe(true);
    expect(isStudioExportName("panu-montage.mp4")).toBe(false);
    expect(isMarkedPath(markedPath("u/9.webm"))).toBe(true);
    expect(isMarkedPath("u/9.webm")).toBe(false);
  });

  it("place le filigrane en haut à gauche en vertical, en bas à droite en horizontal et en carré", () => {
    expect(watermarkBox(720, 1280).anchor).toBe("top-left");
    expect(watermarkBox(1280, 720).anchor).toBe("bottom-right");
    expect(watermarkBox(1080, 1080).anchor).toBe("bottom-right");
    const h = watermarkBox(1280, 720);
    expect(h.x).toBeLessThan(1280);
    expect(h.y + h.logo).toBeLessThan(720);
    expect(watermarkBox(1920, 1080).logo).toBeGreaterThan(watermarkBox(640, 360).logo);
  });
});
