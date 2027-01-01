import { describe, expect, it } from "vitest";

import { accessMessage, galleryKind, galleryReadable, mediaProblem, nativeItemId, streamUrl } from "./native-gallery";

describe("galerie du téléphone", () => {
  it("n'affiche la galerie qu'avec un accès complet ou partiel", () => {
    expect(galleryReadable("granted")).toBe(true);
    expect(galleryReadable("limited")).toBe(true);
    expect(galleryReadable("prompt")).toBe(false);
    expect(galleryReadable("denied")).toBe(false);
    expect(galleryReadable(null)).toBe(false);
  });
  it("demande au téléphone le genre de l'onglet", () => {
    expect(galleryKind("tous", ["video", "photo"])).toBe("all");
    expect(galleryKind("videos", ["video", "photo"])).toBe("video");
    expect(galleryKind("photos", ["video", "photo"])).toBe("photo");
    expect(galleryKind("tous", ["photo"])).toBe("photo");
  });
  it("ne lit directement que des photos et vidéos de MediaStore", () => {
    expect(streamUrl("https://panu.site", "content://media/external/video/media/42")).toBe("https://panu.site/_capacitor_content_/media/external/video/media/42");
    expect(streamUrl("https://panu.site", "content://media/external/images/media/7")).toBe("https://panu.site/_capacitor_content_/media/external/images/media/7");
    expect(streamUrl("https://panu.site", "content://com.android.contacts/contacts/1")).toBeNull();
    expect(streamUrl("https://panu.site", "content://media/external/video/media/42/../../x")).toBeNull();
    expect(streamUrl("https://panu.site", "file:///data/data/x")).toBeNull();
  });
  it("refuse un média vide, trop lourd ou illisible", () => {
    const max = 200 * 1048576;
    expect(mediaProblem({ kind: "video", mime: "video/mp4", name: "a.mp4", size: 1000 }, max)).toBeNull();
    expect(mediaProblem({ kind: "photo", mime: "image/jpeg", name: "a.jpg", size: 1000 }, max)).toBeNull();
    expect(mediaProblem({ kind: "video", mime: "video/mp4", name: "a.mp4", size: 0 }, max)).toBe("Fichier vide");
    expect(mediaProblem({ kind: "video", mime: "video/mp4", name: "a.mp4", size: max + 1 }, max)).toContain("Trop lourd");
    expect(mediaProblem({ kind: "video", mime: "video/x-flv", name: "a.flv", size: 1000 }, max)).toBe("Format vidéo non pris en charge");
  });
  it("distingue photo et vidéo de même numéro", () => {
    expect(nativeItemId({ kind: "video", id: "5" })).not.toBe(nativeItemId({ kind: "photo", id: "5" }));
  });
  it("explique chaque état d'accès sauf l'accès complet", () => {
    expect(accessMessage("granted")).toBeNull();
    expect(accessMessage("prompt")?.action).toBe("Autoriser l'accès");
    expect(accessMessage("denied")?.action).toBe("Ouvrir les réglages");
    expect(accessMessage("limited")?.action).toBe("Modifier la sélection");
  });
});
