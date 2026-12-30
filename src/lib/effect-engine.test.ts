import { describe, expect, it } from "vitest";

import {
  applyChroma, chromaAlpha, cleanKeys, coverCrop, DEFAULT_CHROMA, easeValue, hexRgb, keyframePose, keyIndexAt, maskPoints, removeKey, shiftKeys,
  slotPlacement, splitSlots, upsertKey, type Keyframe,
} from "./effect-engine";
import { elementPose, emptyProject, freezeAt, newClip, packMontage, splitSpan, unpackMontage, type MediaLayer, type Project } from "./editor-rules";
import { fillTemplate, templateSlots } from "./montage-template";

const key = (at: number, rest: Partial<Keyframe> = {}): Keyframe => ({ at, x: 0.5, y: 0.5, scale: 1, rot: 0, opacity: 1, ease: "lineaire", ...rest });
const layer = (rest: Partial<MediaLayer> = {}): MediaLayer => ({
  id: "l1", kind: "photo", src: "a", name: "a.jpg", start: 2, end: 8, x: 0.5, y: 0.5, width: 0.4, aspect: 1, rotation: 0, opacity: 1, inPoint: 0, duration: 0, volume: 1, ...rest,
});

describe("images clés", () => {
  it("interpole entre deux images clés et tient les valeurs avant la première et après la dernière", () => {
    const keys = [key(1, { x: 0.2 }), key(3, { x: 0.8, scale: 2, opacity: 0 })];
    expect(keyframePose(keys, 0)?.x).toBe(0.2);
    expect(keyframePose(keys, 2)).toMatchObject({ x: 0.5, scale: 1.5, opacity: 0.5 });
    expect(keyframePose(keys, 9)?.x).toBe(0.8);
    expect(keyframePose([], 1)).toBeNull();
  });
  it("applique la courbe de l'image clé d'arrivée", () => {
    const slow = keyframePose([key(0, { x: 0 }), key(2, { x: 1, ease: "entree" })], 1)!;
    expect(slow.x).toBeCloseTo(0.125);
    expect(easeValue("rebond", 1)).toBeCloseTo(1);
    expect(easeValue("douce", 0.5)).toBeCloseTo(0.5);
  });
  it("pose une image clé à l'instant du curseur, puis la met à jour sans en créer une seconde", () => {
    let keys = upsertKey(undefined, 1, {}, { x: 0.3, y: 0.7 });
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatchObject({ at: 1, x: 0.3, y: 0.7, scale: 1 });
    keys = upsertKey(keys, 1.05, { x: 0.9 }, { x: 0.3, y: 0.7 });
    expect(keys).toHaveLength(1);
    expect(keys[0]?.x).toBe(0.9);
    keys = upsertKey(keys, 3, { y: 0.1 }, { x: 0.3, y: 0.7 });
    expect(keys.map((k) => k.at)).toEqual([1, 3]);
    expect(keyIndexAt(keys, 3)).toBe(1);
    expect(removeKey(keys, 1)).toHaveLength(1);
  });
  it("anime un calque : le décalage part de sa position et l'opacité suit l'image clé", () => {
    const l = layer({ keys: [key(0), key(4, { x: 0.9, y: 0.1, rot: 90, opacity: 0.5 })] });
    const mid = elementPose(l, 4);
    expect(mid.dx).toBeCloseTo(0.2);
    expect(mid.dy).toBeCloseTo(-0.2);
    expect(mid.rot).toBeCloseTo(45);
    expect(mid.alpha).toBeCloseTo(0.75);
  });
  it("garde le trajet quand un élément animé est coupé en deux", () => {
    const l = layer({ keys: [key(0, { x: 0 }), key(6, { x: 0.6 })] });
    const [head, tail] = splitSpan(l, 5, "l2")!;
    expect(elementPose(head, 4).dx).toBeCloseTo(elementPose(l, 4).dx);
    expect(elementPose(tail, 6).dx).toBeCloseTo(elementPose(l, 6).dx);
    expect(shiftKeys([key(2)], 3)[0]?.at).toBe(-1);
  });
  it("écarte les images clés illisibles d'un projet enregistré", () => {
    expect(cleanKeys([{ at: 1, x: 0.2 }, { x: 3 }, "x", { at: 2, ease: "inconnue", opacity: 4 }])).toEqual([
      key(1, { x: 0.2 }), key(2, { opacity: 1 }),
    ]);
  });
});

describe("fond vert", () => {
  it("rend le vert transparent et garde la peau, le blanc et le rouge", () => {
    const k = hexRgb(DEFAULT_CHROMA.color);
    expect(chromaAlpha(0, 208, 0, k, 0.3, 0.1)).toBe(0);
    expect(chromaAlpha(20, 190, 30, k, 0.3, 0.1)).toBe(0);
    expect(chromaAlpha(224, 172, 140, k, 0.3, 0.1)).toBe(1);
    expect(chromaAlpha(255, 255, 255, k, 0.3, 0.1)).toBe(1);
    expect(chromaAlpha(200, 20, 20, k, 0.3, 0.1)).toBe(1);
  });
  it("modifie le tampon : pixel vert effacé, pixel doré intact", () => {
    const data = new Uint8ClampedArray([0, 208, 0, 255, 245, 163, 0, 255]);
    applyChroma(data, DEFAULT_CHROMA);
    expect(data[3]).toBe(0);
    expect([...data.slice(4)]).toEqual([245, 163, 0, 255]);
  });
});

describe("composition", () => {
  it("donne un contour fermé pour chaque masque, dans la boîte du calque", () => {
    for (const shape of ["cercle", "arrondi", "coeur", "etoile", "losange"] as const) {
      const pts = maskPoints(shape);
      expect(pts.length).toBeGreaterThan(3);
      for (const [x, y] of pts) {
        expect(x).toBeGreaterThanOrEqual(-0.01);
        expect(x).toBeLessThanOrEqual(1.01);
        expect(y).toBeGreaterThanOrEqual(-0.01);
        expect(y).toBeLessThanOrEqual(1.01);
      }
    }
    expect(maskPoints("aucun")).toEqual([]);
  });
  it("partage l'écran en cases qui couvrent tout le cadre", () => {
    for (const layout of ["haut-bas", "gauche-droite", "trois", "quatre"] as const) {
      expect(splitSlots(layout).reduce((s, c) => s + c.w * c.h, 0)).toBeCloseTo(1);
    }
    expect(slotPlacement(splitSlots("haut-bas")[0]!, 720, 1280)).toEqual({ x: 0.5, y: 0.25, width: 1, aspect: 720 / 640 });
  });
  it("recadre un média pour couvrir une case sans le déformer", () => {
    expect(coverCrop(1920, 1080, 1)).toEqual({ sx: 420, sy: 0, sw: 1080, sh: 1080 });
    expect(coverCrop(1080, 1920, 1)).toEqual({ sx: 0, sy: 420, sw: 1080, sh: 1080 });
  });
});

describe("arrêt sur image", () => {
  it("coupe la vidéo et insère la photo entre les deux moitiés, sans changer le reste", () => {
    const clips = [newClip("a", "v", "v.mp4", 10)];
    const still = { ...newClip("s", "img", "Arrêt", 0, "photo"), end: 2 };
    const out = freezeAt(clips, 4, "b", still)!;
    expect(out.map((c) => c.id)).toEqual(["a", "s", "b"]);
    expect(out[0]?.end).toBe(4);
    expect(out[2]?.start).toBe(4);
    expect(freezeAt([still], 1, "b", still)).toBeNull();
  });
});

describe("modèles de montage", () => {
  const project = (): Project => ({
    ...emptyProject(),
    clips: [
      { ...newClip("c1", "p1", "un.jpg", 0, "photo"), end: 3, zoomTo: 1.3 },
      { ...newClip("c2", "v1", "deux.mp4", 20), start: 2, end: 8, speed: 2, transition: "balayage" },
      { ...newClip("c3", "p1", "un.jpg", 0, "photo"), end: 2 },
    ],
    layers: [layer({ id: "l1", src: "logo", keep: true }), layer({ id: "l2", src: "p2", keys: [key(0), key(2, { x: 0.9 })], chroma: DEFAULT_CHROMA })],
    effects: [{ id: "f", fx: "confettis", start: 0, end: 3, amount: 0.8 }],
  });
  it("liste un emplacement par média remplaçable et ignore les médias fixes", () => {
    expect(templateSlots(project()).map((s) => [s.src, s.label, s.seconds])).toEqual([["p1", "Photo 1", 3], ["v1", "Vidéo 1", 3], ["p2", "Calque 1", 6]]);
  });
  it("remplace les médias et conserve durées, transitions, images clés, fond vert et effets", () => {
    const base = project();
    const filled = fillTemplate(base, new Map([
      ["p1", { src: "mine", name: "moi.jpg", kind: "photo" as const, duration: 0, aspect: 0.75 }],
      ["v1", { src: "clip", name: "clip.mp4", kind: "video" as const, duration: 4, aspect: 1.77 }],
      ["p2", { src: "moi2", name: "moi2.png", kind: "photo" as const, duration: 0, aspect: 2 }],
      ["logo", { src: "pirate", name: "x.png", kind: "photo" as const, duration: 0, aspect: 1 }],
    ]));
    expect(filled.clips.map((c) => c.src)).toEqual(["mine", "clip", "mine"]);
    expect(filled.clips[0]).toMatchObject({ end: 3, zoomTo: 1.3 });
    expect(filled.clips[1]).toMatchObject({ start: 0, end: 4, speed: 2, transition: "balayage", duration: 4 });
    expect(filled.layers[0]?.src).toBe("logo");
    expect(filled.layers[1]).toMatchObject({ src: "moi2", aspect: 2, keys: base.layers[1]!.keys, chroma: DEFAULT_CHROMA, start: 2, end: 8 });
    expect(filled.effects).toEqual(base.effects);
  });
  it("enregistre puis relit un projet avec calques animés, fond vert, masque et fusion", () => {
    const base: Project = { ...project(), layers: [layer({ id: "l2", src: "p2", keys: [key(0), key(2, { x: 0.9, ease: "rebond" })], chroma: DEFAULT_CHROMA, mask: "cercle", blend: "ecran", cover: true })] };
    const { stored, sources } = packMontage(base);
    const back = unpackMontage(JSON.stringify(stored), (i) => sources[i] ?? null)!;
    expect(back.layers[0]).toEqual(base.layers[0]);
    expect(back.clips[1]?.transition).toBe("balayage");
  });
});
