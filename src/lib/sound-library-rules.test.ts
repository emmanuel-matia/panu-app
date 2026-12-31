import { describe, expect, it } from "vitest";
import { canDeleteSound, encodePcmWav, extractSeconds, parsePersonalMeta, searchSounds, sliceChannels, soundArtist, soundFromPost, soundsFromPosts, soundTitleFromFile, trimRange, validateSoundVideo, wavePeaks } from "./sound-library-rules";

const post = { id: "p1", kind: "audio", allowRemix: true, authorId: "a", title: "Kumama", caption: "Artiste : Jonathan Yafu · #Gospel", authorUsername: "jo", authorDisplayName: "Jo", mediaUrl: "https://x/a.mp3", coverUrl: null, mediaDuration: 52, savedByMe: false };

describe("bibliothèque de sons", () => {
  it("lit l'artiste saisi à la publication, sinon le nom du membre", () => {
    expect(soundArtist("Artiste : Jonathan Yafu · #Gospel", "Jo", "jo")).toBe("Jonathan Yafu");
    expect(soundArtist(null, "Jo", "jo")).toBe("Jo");
    expect(soundArtist("#Rumba", "", "jo")).toBe("@jo");
  });
  it("ne propose qu'un son dont l'auteur autorise la réutilisation", () => {
    expect(soundFromPost(post, "v")?.artist).toBe("Jonathan Yafu");
    expect(soundFromPost({ ...post, allowRemix: false }, "v")).toBeNull();
    expect(soundFromPost({ ...post, allowRemix: false }, "a")?.id).toBe("p1");
    expect(soundFromPost({ ...post, kind: "video" }, "v")).toBeNull();
    expect(soundFromPost({ ...post, mediaUrl: null }, "v")).toBeNull();
    expect(soundFromPost({ ...post, locked: true }, "v")).toBeNull();
    expect(soundsFromPosts([post, post], "v")).toHaveLength(1);
  });
  it("cherche sur le titre et l'artiste sans accents ni casse", () => {
    const list = [{ title: "Je Termine l'Année", artist: "Sel de la Terre" }, { title: "Sepela", artist: "Dikou" }];
    expect(searchSounds(list, "annee")).toHaveLength(1);
    expect(searchSounds(list, "DIKOU sep")).toHaveLength(1);
    expect(searchSounds(list, "  ")).toHaveLength(2);
    expect(searchSounds(list, "absent")).toHaveLength(0);
  });
  it("garde un extrait d'au moins une seconde dans le fichier", () => {
    expect(trimRange(60, 10, 20)).toEqual({ start: 10, end: 20 });
    expect(trimRange(60, 59.8, 70)).toEqual({ start: 59, end: 60 });
    expect(trimRange(60, 30, 30.2)).toEqual({ start: 30, end: 31 });
    expect(trimRange(0.5, 0, 9)).toEqual({ start: 0, end: 0.5 });
  });
  it("calcule la forme d'onde et découpe les canaux", () => {
    const data = new Float32Array(1000); data[900] = 0.5;
    const peaks = wavePeaks(data, 10);
    expect(peaks).toHaveLength(10);
    expect(peaks[9]).toBe(1);
    expect(peaks[0]).toBe(0);
    const cut = sliceChannels([new Float32Array(100), new Float32Array(100)], 10, 2, 5);
    expect(cut.map((c) => c.length)).toEqual([30, 30]);
  });
  it("écrit un WAV stéréo lisible", () => {
    const wav = encodePcmWav([new Float32Array([0, 1]), new Float32Array([0, -1])], 44100);
    const v = new DataView(wav.buffer);
    expect(wav.length).toBe(44 + 8);
    expect(v.getUint16(22, true)).toBe(2);
    expect(v.getUint32(24, true)).toBe(44100);
    expect(v.getInt16(48, true)).toBe(32767);
    expect(v.getInt16(50, true)).toBe(-32767);
  });
  it("vérifie la vidéo source et borne la durée extraite", () => {
    expect(validateSoundVideo({ name: "a.mp4", type: "video/mp4", size: 10 })).toBeNull();
    expect(validateSoundVideo({ name: "a.mp3", type: "audio/mpeg", size: 10 })).toMatch(/vidéo/);
    expect(validateSoundVideo({ name: "a.mp4", type: "video/mp4", size: 101 * 1024 * 1024 })).toMatch(/100 Mo/);
    expect(extractSeconds(1000)).toBe(300);
  });
  it("lit les notes d'un son personnel et réserve la suppression aux sons personnels", () => {
    expect(parsePersonalMeta("{\"favorite\":true,\"origin\":\"video\",\"duration\":12}")).toEqual({ artist: "", duration: 12, favorite: true, origin: "video" });
    expect(parsePersonalMeta("pas du json").origin).toBe("local");
    expect(soundTitleFromFile("ma_chanson.mp3")).toBe("ma chanson");
    expect(canDeleteSound({ source: "perso" })).toBe(true);
    expect(canDeleteSound({ source: "panu" })).toBe(false);
  });
});
