import { describe, expect, it } from "vitest";

import { facebookShareUrl, fileRoute, isoDuration, messengerShareUrl, playedSeconds, sharedFileName, whatsappShareUrl } from "./share-targets";

describe("destinations de partage", () => {
  it("construit les liens officiels Facebook, WhatsApp et Messenger", () => {
    expect(facebookShareUrl("https://panu.site/p/1")).toBe("https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fpanu.site%2Fp%2F1");
    expect(whatsappShareUrl("Titre", "https://panu.site/p/1")).toContain("wa.me/?text=Titre%0Ahttps");
    expect(messengerShareUrl("https://panu.site/p/1", true)).toBe("fb-messenger://share/?link=https%3A%2F%2Fpanu.site%2Fp%2F1");
    expect(messengerShareUrl("https://panu.site/p/1", false)).toBeNull();
  });

  it("choisit le mode d'envoi du fichier sans jamais en inventer un", () => {
    expect(fileRoute({ nativeApp: true, nativeShare: true, systemFiles: false })).toBe("app");
    expect(fileRoute({ nativeApp: true, nativeShare: false, systemFiles: false })).toBe("update");
    expect(fileRoute({ nativeApp: false, nativeShare: false, systemFiles: true })).toBe("system");
    expect(fileRoute({ nativeApp: false, nativeShare: false, systemFiles: false })).toBe("download");
  });

  it("nomme le fichier selon son vrai format", () => {
    expect(sharedFileName("a", "video/webm;codecs=vp9")).toBe("panu-a.webm");
    expect(sharedFileName("a", "video/mp4")).toBe("panu-a.mp4");
    expect(sharedFileName("a", "image/jpeg")).toBe("panu-a.jpg");
  });

  it("donne la durée lue et son écriture ISO", () => {
    expect(playedSeconds({ mediaDuration: 20, trimStart: 2, trimEnd: 12 })).toBe(10);
    expect(playedSeconds({ mediaDuration: 20, trimStart: 0, trimEnd: null })).toBe(20);
    expect(playedSeconds({ mediaDuration: null, trimStart: 0, trimEnd: null })).toBeNull();
    expect(isoDuration(65)).toBe("PT1M5S");
    expect(isoDuration(60)).toBe("PT1M");
    expect(isoDuration(9.6)).toBe("PT10S");
  });
});
