import { describe, expect, it } from "vitest";
import { canReuseSound, soundAttribution, soundCaption, validateSoundDuration, validateSoundFile, validateSoundTitle, SOUND_MAX_BYTES } from "./sound-rules";

describe("import d'une musique", () => {
  it("accepte MP3, WAV, M4A et AAC et refuse les autres fichiers", () => {
    for (const name of ["a.mp3", "a.wav", "a.m4a", "a.aac"]) expect(validateSoundFile({ name, type: "", size: 1000 })).toBeNull();
    expect(validateSoundFile({ name: "a.ogg", type: "audio/ogg", size: 1000 })).toMatch(/Format/);
    expect(validateSoundFile({ name: "a.mp4", type: "video/mp4", size: 1000 })).toMatch(/Format/);
  });
  it("limite le fichier à 15 Mo", () => {
    expect(validateSoundFile({ name: "a.mp3", type: "audio/mpeg", size: SOUND_MAX_BYTES })).toBeNull();
    expect(validateSoundFile({ name: "a.mp3", type: "audio/mpeg", size: SOUND_MAX_BYTES + 1 })).toMatch(/15 Mo/);
    expect(validateSoundFile({ name: "a.mp3", type: "audio/mpeg", size: 0 })).toMatch(/vide/);
  });
  it("accepte un enregistrement du micro", () => {
    expect(validateSoundFile({ name: "micro.webm", type: "audio/webm;codecs=opus", size: 1000 }, true)).toBeNull();
  });
  it("limite la durée à 5 minutes", () => {
    expect(validateSoundDuration(300)).toBeNull();
    expect(validateSoundDuration(301)).toMatch(/5 minutes/);
    expect(validateSoundDuration(Number.NaN)).toMatch(/illisible/);
  });
  it("exige un titre", () => {
    expect(validateSoundTitle("  ")).toMatch(/titre/);
    expect(validateSoundTitle("Bolingo ya Solo (Remix)")).toBeNull();
  });
  it("compose la légende sans rien inventer", () => {
    expect(soundCaption(" Fally ", "Rumba")).toBe("Artiste : Fally · #Rumba");
    expect(soundCaption("", null)).toBeNull();
  });
  it("ne permet la réutilisation que si le créateur l'autorise", () => {
    const sound = { kind: "audio", allowRemix: false, authorId: "a" };
    expect(canReuseSound(sound, "b")).toBe(false);
    expect(canReuseSound(sound, "a")).toBe(true);
    expect(canReuseSound({ ...sound, allowRemix: true }, "b")).toBe(true);
    expect(canReuseSound({ ...sound, allowRemix: true, locked: true }, "b")).toBe(false);
    expect(canReuseSound({ ...sound, kind: "video", allowRemix: true }, "b")).toBe(false);
  });
  it("crédite le créateur du son", () => {
    expect(soundAttribution("Bolingo", "@matia")).toBe("Son original « Bolingo » de @matia");
  });
});
