import { describe, expect, it } from "vitest";

import {
  checkPublishVideo,
  clampTrim,
  resolveVideoMime,
  validateAiPrompt,
  validateVideoFile,
  validateVideoPostFields,
  videoJobProvider,
  videoStoragePath,
} from "./video-rules";

const MB = 1024 * 1024;

describe("validateVideoFile", () => {
  it("accepte une vidéo MP4 de 200 Mo", () => {
    expect(validateVideoFile({ type: "video/mp4", size: 200 * MB })).toBeNull();
  });
  it("refuse une vidéo de plus de 200 Mo", () => {
    expect(validateVideoFile({ type: "video/mp4", size: 200 * MB + 1 })).toMatch(/200 Mo/);
  });
  it("accepte une vidéo enregistrée par la caméra PANU, dont le type porte ses codecs", () => {
    expect(validateVideoFile({ type: "video/webm;codecs=vp9,opus", size: MB, name: "panu-1.webm" })).toBeNull();
    expect(validateVideoFile({ type: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", size: MB })).toBeNull();
    expect(resolveVideoMime({ type: "video/webm;codecs=vp9,opus" })).toBe("video/webm");
    expect(resolveVideoMime({ type: "video/mp4; codecs=avc1" })).toBe("video/mp4");
  });
  it("refuse une image", () => {
    expect(validateVideoFile({ type: "image/png", size: MB })).toMatch(/Format/);
  });
  it("accepte un .mov sans type MIME (certains téléphones)", () => {
    expect(validateVideoFile({ type: "", size: MB, name: "clip.MOV" })).toBeNull();
  });
});

describe("checkPublishVideo", () => {
  it("publie telle quelle une vidéo MP4, WebM ou MOV", () => {
    expect(checkPublishVideo({ type: "video/webm;codecs=vp8,opus", size: MB })).toEqual({ ok: true, mime: "video/webm" });
    expect(checkPublishVideo({ type: "", size: MB, name: "clip.mov" })).toEqual({ ok: true, mime: "video/quicktime" });
  });
  it("accepte une vidéo d'un autre conteneur, à convertir avant l'envoi", () => {
    expect(checkPublishVideo({ type: "video/x-matroska;codecs=avc1", size: MB })).toEqual({ ok: true, mime: null });
    expect(checkPublishVideo({ type: "video/3gpp", size: MB })).toEqual({ ok: true, mime: null });
    expect(checkPublishVideo({ type: "", size: MB, name: "film.MKV" })).toEqual({ ok: true, mime: null });
  });
  it("refuse un fichier qui n'est pas une vidéo, un fichier vide ou trop lourd", () => {
    expect(checkPublishVideo({ type: "image/png", size: MB }).ok).toBe(false);
    expect(checkPublishVideo({ type: "video/mp4", size: 0 }).ok).toBe(false);
    expect(checkPublishVideo({ type: "video/mp4", size: 200 * MB + 1 }).ok).toBe(false);
  });
});

describe("validateVideoPostFields", () => {
  it("accepte une publication sans titre", () => {
    expect(validateVideoPostFields({ title: "  ", caption: "", overlayText: "" })).toBeNull();
  });
  it("refuse un titre de 101 caractères", () => {
    expect(
      validateVideoPostFields({ title: "a".repeat(101), caption: "", overlayText: "" }),
    ).toMatch(/100/);
  });
  it("refuse une légende de 501 caractères", () => {
    expect(
      validateVideoPostFields({ title: "Ok", caption: "a".repeat(501), overlayText: "" }),
    ).toMatch(/500/);
  });
});

describe("clampTrim", () => {
  it("garde au moins 1 seconde de vidéo", () => {
    expect(clampTrim(9.5, 9.6, 10)).toEqual({ start: 8.6, end: 9.6 });
  });
  it("ne dépasse jamais la durée", () => {
    expect(clampTrim(-2, 15, 10)).toEqual({ start: 0, end: 10 });
  });
});

describe("videoStoragePath", () => {
  it("range la vidéo dans le dossier de l'utilisateur", () => {
    expect(videoStoragePath("u1", "video/quicktime", 42)).toBe("u1/video-42.mov");
  });
});

describe("validateAiPrompt", () => {
  it("refuse une description trop courte", () => {
    expect(validateAiPrompt("court")).toMatch(/10/);
  });
  it("accepte une description de 10 caractères", () => {
    expect(validateAiPrompt("a".repeat(10))).toBeNull();
  });
});

describe("videoJobProvider", () => {
  it("retrouve le fournisseur qui a lancé une vidéo d'après son identifiant", () => {
    expect(videoJobProvider("gm_v1_abc")).toBe("gemini");
    expect(videoJobProvider("or_gen-vid-1789480874-Ab3dEf9hIjKlMnOpQrSt")).toBe("openrouter");
    expect(videoJobProvider("px_123456")).toBe("pixverse");
    expect(videoJobProvider("mh_cmb1x2y3z0000abcd1234efgh")).toBe("magichour");
    // Les anciennes vidéos Fal.ai n'ont pas de préfixe : leur suivi doit rester possible.
    expect(videoJobProvider("0b6e2c1a-1111-2222-3333-444455556666")).toBe("fal");
  });
});
