import { describe, expect, it } from "vitest";
import { cleanValueKeys, applyChroma, detectKeyColor, erodeAlpha, pickKeyColor, splitValueKeys, upsertValueKey, valueAt } from "./effect-engine";
import { clipEffectAmount, clipToLayer, clipVolumeAt, emptyProject, elementPose, layerVolumeAt, moveToLane, newClip, packMontage, splitAt, splitSpan, splitTrack, trackGain, unpackMontage, type MediaLayer, type Overlay, type AudioTrack } from "./editor-rules";
import { cleanFxSpans, fxAmountAt } from "./fx-library";
import { cleanStab, stabOffset } from "./motion-engine";
import { sfxTrack } from "./sfx-library";

const keys = [{ at: 0, v: 0.2, ease: "lineaire" as const }, { at: 4, v: 1, ease: "lineaire" as const }];
describe("phase 2 — images clés de valeurs", () => {
  it("interpole le volume ou l'intensité selon la courbe choisie", () => {
    expect(valueAt(undefined, 1, 0.8)).toBe(0.8);
    expect(valueAt(keys, -1, 1)).toBe(0.2);
    expect(valueAt(keys, 2, 1)).toBeCloseTo(0.6);
    expect(valueAt(keys, 9, 1)).toBe(1);
    expect(valueAt([{ ...keys[0]! }, { ...keys[1]!, ease: "entree" }], 2, 1)).toBeCloseTo(0.3);
    expect(upsertValueKey(keys, 4.01, 0.5)).toHaveLength(2);
    expect(upsertValueKey(keys, 2, 0.6).map((k) => k.at)).toEqual([0, 2, 4]);
    expect(cleanValueKeys([{ at: 0, v: NaN }, { at: 1, v: 8 }, { at: 2, v: -3 }], 0, 1).map((k) => k.v)).toEqual([1, 0]);
  });
  it("applique les images clés aux sons, séquences et calques, avec les fondus", () => {
    const tr: AudioTrack = { id: "a", kind: "musique", src: "a", name: "a", at: 1, effect: "aucun", volume: 0.9, volumeKeys: keys, length: 6, fadeIn: 2 };
    expect(trackGain(tr, 2, 10)).toBeCloseTo(0.2); // v=0.4, fondu=0.5
    expect(trackGain(tr, 3, 10)).toBeCloseTo(0.6);
    expect(clipVolumeAt({ volume: 1, volumeKeys: keys }, 2)).toBeCloseTo(0.6);
    expect(layerVolumeAt({ volume: 1, volumeKeys: keys, start: 1 }, 3)).toBeCloseTo(0.6);
    expect(clipEffectAmount({ effectAmount: 1, effectKeys: keys }, 2)).toBeCloseTo(0.6);
    expect(fxAmountAt({ start: 1, amount: 1, amountKeys: keys }, 3)).toBeCloseTo(0.6);
  });
  it("garde la même valeur à la coupe d'une séquence, d'un son ou d'une plage", () => {
    const [head, tail] = splitValueKeys(keys, 2, 1);
    expect(valueAt(head, 2, 1)).toBeCloseTo(0.6);
    expect(valueAt(tail, 0, 1)).toBeCloseTo(0.6);
    const c = { ...newClip("a", "a", "a", 6), volumeKeys: keys, effectKeys: keys };
    const cs = splitAt([c], 2, "b");
    expect(clipVolumeAt(cs[0]!, 2)).toBeCloseTo(clipVolumeAt(cs[1]!, 0));
    const tr: AudioTrack = { id: "a", kind: "musique", src: "a", name: "a", at: 1, effect: "aucun", volume: 1, volumeKeys: keys, length: 6 };
    const ts = splitTrack(tr, 3, "b", 10)!;
    expect(trackGain(ts[0], 2.999, 10)).toBeCloseTo(trackGain(ts[1], 3, 10), 3);
    const spans = splitSpan({ id: "a", fx: "pro-glow", start: 1, end: 6, amount: 1, amountKeys: keys }, 3, "b")!;
    expect(fxAmountAt(spans[0], 3)).toBeCloseTo(fxAmountAt(spans[1], 3));
  });
});

describe("phase 2 — fond vert", () => {
  it("retire le vert ou le bleu et respecte les sujets et l'alpha d'origine", () => {
    const data = new Uint8ClampedArray([0, 208, 0, 255, 0, 0, 255, 255, 240, 30, 40, 120]);
    applyChroma(data, { color: "#00d000", tolerance: 0.3, softness: 0.1 });
    expect(data[3]).toBe(0); expect(data[7]).toBe(255); expect(data[11]).toBe(120);
    const blue = new Uint8ClampedArray([0, 71, 255, 255, 240, 30, 40, 255]);
    applyChroma(blue, { color: "#0047ff", tolerance: 0.3, softness: 0.1 });
    expect(blue[3]).toBe(0); expect(blue[7]).toBe(255);
  });
  it("règle le reflet sans changer l'opacité du sujet", () => {
    const raw = [90, 145, 80, 255];
    const a = new Uint8ClampedArray(raw), b = new Uint8ClampedArray(raw);
    applyChroma(a, { color: "#00d000", tolerance: 0.02, softness: 0, spill: 0 });
    applyChroma(b, { color: "#00d000", tolerance: 0.02, softness: 0, spill: 1 });
    expect(a[1]).toBe(145); expect(b[1]).toBe(90); expect(b[3]).toBe(255);
  });
  it("rogne d'un pixel le contour", () => {
    const d = new Uint8ClampedArray(5 * 5 * 4);
    for (let y = 1; y < 4; y++) for (let x = 1; x < 4; x++) d[(y * 5 + x) * 4 + 3] = 255;
    erodeAlpha(d, 5);
    expect(d[(2 * 5 + 2) * 4 + 3]).toBe(255);
    expect(d.filter((_, i) => i % 4 === 3 && d[i] === 255)).toHaveLength(1);
  });
  it("prélève et détecte la vraie couleur d'un fond uni", () => {
    const d = new Uint8ClampedArray(10 * 10 * 4);
    for (let i = 0; i < 100; i++) d.set([12, 180, 24, 255], i * 4);
    d.set([240, 20, 20, 255], (5 * 10 + 5) * 4);
    expect(detectKeyColor(d, 10, 10)).toBe("#0cb418");
    expect(pickKeyColor(d, 10, 10, 0.5, 0.5, 0)).toBe("#f01414");
    d.fill(100); expect(detectKeyColor(d, 10, 10)).toBeNull();
  });
});

describe("phase 2 — compatibilité et corrections", () => {
  it("garde la séquence déplacée vers une nouvelle piste visible en entier", () => {
    const p = { ...emptyProject(), clips: [newClip("a", "a", "a", 6), newClip("b", "b", "b", 4)] };
    const next = moveToLane(p, 0, 1, 1, "v2")!;
    expect(next.videoTracks?.[0]?.at).toBe(2);
    expect(next.videoTracks?.[0]?.at! + 4).toBeLessThanOrEqual(6);
    expect(next.clips).toHaveLength(1);
    const overlay = clipToLayer(p.clips, 1, 4 / 3)!;
    expect(overlay.layer.start).toBe(2);
    expect(overlay.layer.end - overlay.layer.start).toBe(4);
  });
  it("applique le relevé de la même image (horodatages irréguliers), pas celui de la voisine", () => {
    const st = { level: "fort" as const, amount: 1, from: 0.017, step: 1 / 30, path: [[0, 0], [0.05, 0], [-0.04, 0], [0, 0]] as [number, number][], times: [0, 0.034, 0.066, 0.102] };
    const before = stabOffset(st, 0.032), image1 = stabOffset(st, 0.034), image2 = stabOffset(st, 0.066);
    expect(before.dx).toBe(image1.dx); // tolérance 2 ms
    expect(image1.dx).toBeLessThan(0); expect(image2.dx).toBeGreaterThan(0);
    expect(stabOffset(st, 0.05).dx).toBe(image1.dx);
    expect(cleanStab(st)?.times).toEqual(st.times);
  });
  it("enregistre et restaure tous les nouveaux paramètres sans modifier les anciens projets", () => {
    const overlay: Overlay = { id: "txt", kind: "texte", content: "PANU", start: 0, end: 4, x: 0.5, y: 0.5, size: 60, color: "#fff", animated: false, font: "affiche", gradient: { to: "#ff00ff", angle: 45 }, depth: 0.5, animIn: "lettres", loop: "vague", strokeColor: "#00ff00", strokeWidth: 0.3 };
    const layer: MediaLayer = { id: "l", kind: "photo", src: "photo", name: "p", start: 0, end: 4, x: 0.5, y: 0.5, width: 1, aspect: 1, rotation: 0, opacity: 1, inPoint: 0, duration: 0, volume: 1, chroma: { color: "#00d000", tolerance: 0.3, softness: 0.1, spill: 0.6, edge: 0.3 }, volumeKeys: keys, maskPath: { pts: [[0, 0], [1, 0], [1, 1]], x: 0.5, y: 0.5, scale: 1, feather: 0.2 } };
    const p = { ...emptyProject(), clips: [newClip("first", "first", "first", 2), { ...newClip("c", "clip", "clip", 4), transition: "cube" as const, transitionDir: "haut" as const, transitionAmount: 0.6, volumeKeys: keys, effectKeys: keys, adjust: { brightness: 1, contrast: 1, saturation: 1, shadows: 0.4, highlights: -0.5, sharpness: 0.3, tint: 0.2, vignette: 0.8 } }], overlays: [overlay], layers: [layer], tracks: [sfxTrack("s", "impact-sourd", "audio", 1)!], effects: [{ id: "fx", fx: "pro-glow", start: 0, end: 4, amount: 1, amountKeys: keys }] };
    const packed = packMontage(p);
    const read = unpackMontage(JSON.stringify(packed.stored), (i) => packed.sources[i] ?? null)!;
    expect(read.clips[1]).toEqual(p.clips[1]); expect(read.overlays[0]).toEqual(overlay); expect(read.layers[0]).toEqual(layer);
    expect(read.tracks[0]).toEqual(p.tracks[0]); expect(read.effects).toEqual(p.effects);
    const old = { ...emptyProject(), clips: [newClip("o", "o", "o", 3)] };
    const stored = packMontage(old);
    expect(unpackMontage(JSON.stringify(stored.stored), (i) => stored.sources[i] ?? null)).toEqual(old);
    expect(cleanFxSpans(p.effects)[0]?.amountKeys).toEqual(keys);
  });
  it("anime les entrées, sorties et boucles avancées", () => {
    const e = { start: 0, end: 4, animIn: "glisse-gauche" as const, animOut: "tourne" as const };
    expect(elementPose(e, 0).dx).toBe(-0.35);
    expect(elementPose(e, 1)).toMatchObject({ dx: 0, alpha: 1 });
    expect(elementPose(e, 3.9).rot).not.toBe(0);
    expect(elementPose({ ...e, animIn: "lettres", loop: "vague" }, 0.1)).toMatchObject({ wave: true, letters: 0.2 });
    expect(elementPose({ ...e, loop: "arc-en-ciel" }, 1).hue).toBe(140);
  });
});
