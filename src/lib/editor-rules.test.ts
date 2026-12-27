import { describe, expect, it } from "vitest";
import {
  captionWithHashtags, clampClipTrim, clipLength, locate, moveClip, newClip, normalizeHashtags,
  pickRecorderMime, splitAt, totalLength, aspectSize, overlayAlpha, commit, undo, redo, duplicateClip, removeClip,
  emptyProject, exportBlocker, fitRect, packMontage, unpackMontage, MAX_MONTAGE_SECONDS, type History,
  clipToLayer, dropIndex, elementPose, exportBitrate, frameSize, hitTest, layerToClip, reorderClip, splitLayer, splitTrack, trackGain,
  type AudioTrack, type MediaLayer,
} from "./editor-rules";

const a = newClip("a", "blob:a", "a.mp4", 10);
const b = { ...newClip("b", "blob:b", "b.mp4", 4), speed: 2 };

describe("montage vidéo", () => {
  it("le ralenti et l'accélération changent la durée sur la timeline", () => {
    expect(clipLength({ start: 0, end: 4, speed: 2 })).toBe(2);
    expect(clipLength({ start: 0, end: 4, speed: 0.5 })).toBe(8);
    expect(totalLength([a, b])).toBe(12);
  });
  it("trouve le clip actif à un instant", () => {
    expect(locate([a, b], 11)).toEqual({ index: 1, offset: 10, local: 1 });
  });
  it("divise un clip en deux au curseur", () => {
    const r = splitAt([a, b], 4, "c");
    expect(r.map((c) => [c.id, c.start, c.end])).toEqual([["a", 0, 4], ["c", 4, 10], ["b", 0, 4]]);
    expect(totalLength(r)).toBe(12);
  });
  it("refuse une coupe collée au bord", () => {
    expect(splitAt([a], 0.1, "c")).toHaveLength(1);
  });
  it("réorganise les clips", () => {
    expect(moveClip(["a", "b", "c"], 2, -1)).toEqual(["a", "c", "b"]);
    expect(moveClip(["a", "b"], 0, -1)).toEqual(["a", "b"]);
  });
  it("garde au moins 0,3 s par clip", () => {
    expect(clampClipTrim(9.9, 9.95, 10)).toEqual({ start: 9.7, end: 10 });
  });
  it("le texte animé apparaît progressivement", () => {
    expect(overlayAlpha(1.2, 1, 5, true)).toBeCloseTo(0.5);
    expect(overlayAlpha(6, 1, 5, false)).toBe(0);
  });
  it("préfère un export MP4 quand le téléphone le permet", () => {
    expect(pickRecorderMime((m) => m.startsWith("video/webm"))).toBe("video/webm;codecs=vp9,opus");
    expect(pickRecorderMime((m) => m === "video/mp4")).toBe("video/mp4");
  });
});

describe("publication", () => {
  it("normalise les hashtags sans doublon", () => {
    expect(normalizeHashtags("afrique, #RDC  musique #RDC")).toBe("#afrique #RDC #musique");
    expect(captionWithHashtags("Ma vidéo", "kin")).toBe("Ma vidéo\n\n#kin");
  });
});

describe("photo", () => {
  it("recadre au format choisi", () => {
    expect(aspectSize("9:16", 4000, 3000, 1920)).toEqual({ w: 1080, h: 1920 });
    expect(aspectSize("original", 4000, 3000, 2000)).toEqual({ w: 2000, h: 1500 });
  });
});

describe("studio de montage", () => {
  it("une photo dure 4 secondes par défaut et se règle jusqu'à 15", () => {
    const photo = newClip("p", "blob:p", "p.jpg", 0, "photo");
    expect(clipLength(photo)).toBe(4);
    expect(photo.duration).toBe(15);
  });
  it("ajuster et arrière-plan montrent le média entier sans le déformer", () => {
    const r = fitRect("ajuster", 1920, 1080, 720, 1280, 1, 0);
    expect(r.w).toBe(720);
    expect(r.w / r.h).toBeCloseTo(1920 / 1080);
    const cover = fitRect("remplir", 1920, 1080, 720, 1280, 1, 0);
    expect(cover.h).toBe(1280);
    expect(cover.w / cover.h).toBeCloseTo(1920 / 1080);
  });
  it("dupliquer et supprimer ; la première séquence perd sa transition", () => {
    const withTransition = { ...b, transition: "fondu" as const };
    expect(duplicateClip([a, b], 0, "a2").map((c) => c.id)).toEqual(["a", "a2", "b"]);
    const left = removeClip([a, withTransition], 0);
    expect(left).toHaveLength(1);
    expect(left[0]?.transition).toBe("aucune");
  });
  it("annuler et rétablir ; un curseur glissé ne compte qu'une étape", () => {
    let h: History<number> = { past: [], present: 0, future: [] };
    h = commit(h, 1);
    h = commit(h, 2, "vol", 1000);
    h = commit(h, 3, "vol", 1500);
    expect(h.past).toEqual([0, 1]);
    h = undo(h);
    expect(h.present).toBe(1);
    h = redo(h);
    expect(h.present).toBe(3);
    expect(undo({ past: [], present: 5, future: [] }).present).toBe(5);
  });
  it("refuse l'export d'un montage vide ou de plus de 2 min 30", () => {
    expect(exportBlocker(emptyProject())).toMatch(/Ajoutez/);
    const long = { ...emptyProject(), clips: [newClip("l", "blob:l", "l.mp4", MAX_MONTAGE_SECONDS + 1)] };
    expect(exportBlocker(long)).toMatch(/trop long/);
    expect(exportBlocker({ ...emptyProject(), clips: [a] })).toBeNull();
  });
  it("un projet enregistré se relit à l'identique, sans les médias disparus", () => {
    const p = { ...emptyProject("16:9", "arriere-plan"), clips: [a, { ...b, src: "blob:a" }, { ...b, id: "c", src: "blob:c" }] };
    const { stored, sources } = packMontage(p);
    expect(sources).toEqual(["blob:a", "blob:c"]);
    const back = unpackMontage(JSON.stringify(stored), (i) => sources[i] ?? null);
    expect(back).toEqual(p);
    const partial = unpackMontage(JSON.stringify(stored), (i) => (i === 0 ? "blob:x" : null));
    expect(partial?.clips.map((c) => c.id)).toEqual(["a", "b"]);
    expect(unpackMontage("pas du json", () => null)).toBeNull();
  });
  it("une séquence glissée prend le rang où elle est déposée", () => {
    const c = { ...b, id: "c" };
    expect(dropIndex([a, b, c], 0, 0)).toBe(0);
    expect(dropIndex([a, b, c], 0, clipLength(a) / 2 + clipLength(b) / 2 + 0.1)).toBe(1);
    expect(dropIndex([a, b, c], 2, -1000)).toBe(0);
    expect(reorderClip([a, b, c], "a", 2).map((x) => x.id)).toEqual(["b", "c", "a"]);
    expect(reorderClip([a, { ...b, transition: "fondu" }, c], "b", 0)[0]?.transition).toBe("aucune");
  });
  it("une superposition se touche, se scinde et change de piste sans perdre son extrait", () => {
    const layer: MediaLayer = { id: "l", kind: "video", src: "blob:l", name: "l.mp4", start: 1, end: 5, x: 0.5, y: 0.5, width: 0.4, aspect: 1, rotation: 0, opacity: 1, inPoint: 2, duration: 20, volume: 1 };
    const p = { ...emptyProject(), clips: [a, b], layers: [layer] };
    expect(hitTest(p, 0.5, 0.5, 2)).toEqual({ type: "layer", id: "l" });
    expect(hitTest(p, 0.5, 0.5, 6)).toBeNull();
    expect(hitTest(p, 0.95, 0.05, 2)).toBeNull();
    const parts = splitLayer(layer, 3, "l2");
    expect(parts?.[0].end).toBe(3);
    expect(parts?.[1].inPoint).toBe(4);
    expect(splitLayer(layer, 1.1, "x")).toBeNull();
    const clip = layerToClip(layer);
    expect([clip.start, clip.end]).toEqual([2, 6]);
    const moved = clipToLayer([a, b], 1, 16 / 9);
    expect(moved?.clips.map((x) => x.id)).toEqual(["a"]);
    expect(moved?.layer.id).toBe("b");
    expect(moved!.layer.end).toBeLessThanOrEqual(clipLength(a));
    expect(clipToLayer([a], 0, 1)).toBeNull();
  });
  it("l'image clé de fin déplace l'élément progressivement", () => {
    const e = { start: 0, end: 4, motion: { dx: 0.4, dy: 0, scale: 2, rot: 90 } };
    expect(elementPose(e, 0).dx).toBe(0);
    expect(elementPose(e, 2).dx).toBeCloseTo(0.2);
    expect(elementPose(e, 4).scale).toBeCloseTo(2);
    expect(elementPose(e, 5).alpha).toBe(0);
  });
  it("un son se scinde en deux morceaux synchronisés et respecte ses fondus", () => {
    const tr: AudioTrack = { id: "t", kind: "musique", src: "blob:t", name: "t.mp3", at: 1, volume: 0.8, effect: "aucun", duration: 10, fadeIn: 2 };
    expect(trackGain(tr, 0.5, 20)).toBe(0);
    expect(trackGain(tr, 2, 20)).toBeCloseTo(0.4);
    expect(trackGain(tr, 5, 20)).toBeCloseTo(0.8);
    const parts = splitTrack(tr, 4, "t2", 20);
    expect(parts?.[0].length).toBe(3);
    expect(parts?.[1]).toMatchObject({ at: 4, start: 3, length: 7 });
  });
  it("superpositions, qualité et couverture sont conservées à l'enregistrement", () => {
    const layer: MediaLayer = { id: "l", kind: "photo", src: "blob:l", name: "l.jpg", start: 0, end: 2, x: 0.3, y: 0.7, width: 0.4, aspect: 1.5, rotation: 12, opacity: 0.8, inPoint: 0, duration: 0, volume: 1 };
    const p = { ...emptyProject(), clips: [a], layers: [layer], quality: 1080 as const, cover: { time: 1.5, title: "Titre", src: "blob:cover" } };
    const { stored, sources } = packMontage(p);
    expect(unpackMontage(JSON.stringify(stored), (i) => sources[i] ?? null)).toEqual(p);
    expect(frameSize("9:16", 1080)).toEqual({ w: 1080, h: 1920 });
    expect(exportBitrate(1080, 150, 50 * 1024 * 1024)).toBeLessThan(5_000_000);
  });
});
