import { describe, expect, it } from "vitest";

import {
  clipLength, clipLocal, clipSource, emptyProject, moveToLane, newClip, packMontage, snapCuts, totalLength, trackClipAt, unpackMontage, withLane,
  type Project,
} from "./editor-rules";
import {
  beatPulse, buildDepth, cleanMarkers, detectBeats, distortMap, insidePath, maskAt, maskRaw, matchPatch, parallaxMap, parallaxPlanes, profiles, profileShift,
  RAMP_PRESETS, rampLength, rampPreset, rampSource, shakeAmount, simplifyPath, stabFix, stabOffset, toggleMarker, trackPoint,
  type Stab,
} from "./motion-engine";
import { fillTemplate, templateSlots } from "./montage-template";

const video = (id: string, seconds: number) => newClip(id, `blob:${id}`, `${id}.mp4`, seconds);

describe("vitesse progressive", () => {
  it("une courbe constante à 2× divise la durée par deux", () => {
    expect(rampLength([{ t: 0, v: 2 }], 0, 10)).toBeCloseTo(5, 5);
  });
  it("la position dans le fichier et le temps de timeline sont inverses l'un de l'autre", () => {
    const ramp = rampPreset("heros", 2, 12);
    const len = rampLength(ramp, 2, 12);
    for (const local of [0, len * 0.2, len * 0.5, len * 0.9]) {
      const s = rampSource(ramp, 2, 12, local);
      expect(rampLength(ramp, 2, s)).toBeCloseTo(local, 3);
    }
    expect(rampSource(ramp, 2, 12, len)).toBeCloseTo(12, 3);
  });
  it("le ralenti progressif allonge la séquence et l'accélération la raccourcit", () => {
    expect(rampLength(rampPreset("ralenti", 0, 6), 0, 6)).toBeGreaterThan(6);
    expect(rampLength(rampPreset("flash", 0, 6), 0, 6)).toBeLessThan(6);
    expect(RAMP_PRESETS).toHaveLength(6);
  });
  it("une séquence avec courbe garde des durées cohérentes dans le montage", () => {
    const c = { ...video("a", 10), ramp: rampPreset("balle", 0, 10) };
    const len = clipLength(c);
    expect(clipLocal(c, clipSource(c, len / 3))).toBeCloseTo(len / 3, 3);
    expect(totalLength([c, video("b", 4)])).toBeCloseTo(len + 4, 5);
  });
});

describe("stabilisation", () => {
  it("retrouve le décalage entre deux images", () => {
    const w = 64, h = 40;
    const img = (dx: number) => Float32Array.from({ length: w * h }, (_, i) => 120 + 90 * Math.sin(((i % w) - dx) / 5) + 30 * Math.cos(Math.floor(i / w) / 3));
    const a = profiles(img(0), w, h), b = profiles(img(4), w, h);
    expect(profileShift(a.cols, b.cols, 8)).toBeCloseTo(4, 0);
    expect(profileShift(a.rows, b.rows, 6)).toBeCloseTo(0, 0);
  });
  it("réduit le tremblement et recadre dans la marge du niveau choisi", () => {
    const path: [number, number][] = Array.from({ length: 90 }, (_, i) => [i * 0.002 + 0.02 * Math.sin(i * 1.9), 0.015 * Math.cos(i * 2.3)]);
    const stab: Stab = { level: "moyen", amount: 1, from: 0, step: 1 / 15, path };
    const { fix, zoom } = stabFix(stab);
    const fixed = path.map((p, i): [number, number] => [p[0] + fix[i]![0], p[1] + fix[i]![1]]);
    expect(shakeAmount(fixed, 12)).toBeLessThan(shakeAmount(path, 12) * 0.5);
    expect(zoom).toBeGreaterThan(1);
    expect(zoom).toBeLessThanOrEqual(1.16 + 1e-9);
    expect(stabFix({ ...stab, amount: 0 }).zoom).toBe(1);
    expect(stabOffset(stab, 1).zoom).toBe(zoom);
    // Mesure fine : toute la durée d'une image reçoit la correction de cette image.
    const fine: Stab = { ...stab, from: 1 / 60, step: 1 / 30 };
    const third = stabFix(fine).fix[3]!;
    expect(stabOffset(fine, 3 / 30).dx).toBe(third[0]);
    expect(stabOffset(fine, 3 / 30 + 0.03).dx).toBe(third[0]);
  });
});

describe("suivi d'objet", () => {
  it("retrouve le motif déplacé", () => {
    const w = 80, h = 60;
    const frame = (ox: number, oy: number) => {
      const f = new Float32Array(w * h).fill(40);
      for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) f[(oy + y) * w + ox + x] = 60 + ((x * 7 + y * 13) % 11) * 16;
      return f;
    };
    const first = frame(20, 20);
    const tpl = new Float32Array(16 * 16);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) tpl[y * 16 + x] = first[(18 + y) * w + 18 + x]!;
    const m = matchPatch(frame(27, 24), w, h, tpl, 16, 16, 26, 26, 10);
    expect(m.x).toBe(33);
    expect(m.y).toBe(30);
  });
  it("interpole la trajectoire et s'arrête hors de la partie suivie", () => {
    const tr = { id: "o", name: "Objet 1", from: 1, step: 0.5, pts: [[0.2, 0.2], [0.4, 0.3]] as [number, number][] };
    expect(trackPoint(tr, 1.25)).toEqual({ u: expect.closeTo(0.3, 5) as number, v: expect.closeTo(0.25, 5) as number });
    expect(trackPoint(tr, 3)).toBeNull();
  });
});

describe("masque dessiné", () => {
  const square: [number, number][] = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]];
  it("simplifie un tracé au doigt sans dépasser la limite de points", () => {
    const circle = Array.from({ length: 400 }, (_, i): [number, number] => [0.5 + 0.3 * Math.cos((i / 400) * 6.283), 0.5 + 0.3 * Math.sin((i / 400) * 6.283)]);
    const out = simplifyPath(circle);
    expect(out.length).toBeLessThanOrEqual(64);
    expect(out.length).toBeGreaterThan(8);
  });
  it("dit si un point est dans la zone tracée", () => {
    expect(insidePath(square, 0.5, 0.5)).toBe(true);
    expect(insidePath(square, 0.9, 0.5)).toBe(false);
  });
  it("anime la taille et la position, et sait revenir au tracé d'origine", () => {
    const m = { pts: square, to: { x: 0.2, y: 0, scale: 0.5 } };
    expect(maskAt(m, 0)[0]).toEqual([0.2, 0.2]);
    const end = maskAt(m, 1)[0]!;
    expect(end[0]).toBeCloseTo(0.55, 5);
    expect(end[1]).toBeCloseTo(0.35, 5);
    const raw = maskRaw(m, 1, end);
    expect(raw[0]).toBeCloseTo(0.2, 5);
    expect(raw[1]).toBeCloseTo(0.2, 5);
  });
});

describe("distorsion et parallaxe", () => {
  it("une distorsion nulle ne déplace aucun pixel, une vraie en déplace", () => {
    const none = distortMap("tourbillon", 0, 20, 20);
    expect([...none].every((v, i) => v === i)).toBe(true);
    const some = distortMap("tourbillon", 1, 20, 20);
    expect([...some].filter((v, i) => v !== i).length).toBeGreaterThan(50);
  });
  it("le premier plan se déplace plus que le fond quand la caméra bouge", () => {
    const w = 60, h = 60;
    const person = new Float32Array(w * h);
    for (let y = 20; y < 60; y++) for (let x = 20; x < 40; x++) person[y * w + x] = 1;
    const depth = buildDepth(person, w, h);
    expect(depth[45 * w + 30]!).toBeGreaterThan(depth[5 * w + 5]! + 0.4);
    const map = parallaxMap(depth, w, h, { ox: 1, oy: 0, z: 0 }, 1);
    const still = parallaxMap(depth, w, h, { ox: 0, oy: 0, z: 0 }, 1);
    const moved = (i: number) => Math.abs((map[i]! % w) - (still[i]! % w));
    expect(moved(45 * w + 30)).toBeGreaterThan(0);
    // Le fond part dans le sens opposé au premier plan : c'est ce qui donne la profondeur.
    expect(Math.sign((map[45 * w + 30]! % w) - (still[45 * w + 30]! % w))).toBe(-Math.sign((map[5 * w + 5]! % w) - (still[5 * w + 5]! % w)));
  });
});

describe("parallaxe à deux plans", () => {
  it("les plans se superposent au repos et s'écartent en sens opposés quand la caméra bouge", () => {
    const rest = parallaxPlanes({ ox: 0, oy: 0, z: 0 }, 1, 720);
    expect(rest.back).toEqual(rest.front);
    const moved = parallaxPlanes({ ox: 1, oy: 0, z: 0 }, 1, 720);
    expect(moved.front.dx).toBeLessThan(0);
    expect(moved.back.dx).toBeGreaterThan(0);
    expect(Math.abs(moved.front.dx)).toBeGreaterThan(Math.abs(moved.back.dx));
    const near = parallaxPlanes({ ox: 0, oy: 0, z: 1 }, 1, 720);
    expect(near.front.scale).toBeGreaterThan(near.back.scale);
    // Le décor agrandi couvre toujours le cadre malgré son décalage.
    expect((moved.back.scale - 1) * 360).toBeGreaterThan(Math.abs(moved.back.dx));
  });
});

describe("rythme", () => {
  it("détecte un tempo régulier de 120 battements par minute", () => {
    const rate = 8000;
    const samples = new Float32Array(rate * 8);
    for (let beat = 0; beat < 16; beat++) {
      const at = Math.round((0.25 + beat * 0.5) * rate);
      for (let i = 0; i < 400; i++) samples[at + i] = Math.sin(i * 0.9) * Math.exp(-i / 90);
    }
    const r = detectBeats(samples, rate);
    expect(r.bpm).toBeGreaterThanOrEqual(117);
    expect(r.bpm).toBeLessThanOrEqual(123);
    expect(r.beats.length).toBeGreaterThanOrEqual(14);
    expect(r.beats[3]! - r.beats[2]!).toBeCloseTo(0.5, 1);
  });
  it("garde le tempo de 120 quand un temps sur quatre est accentué", () => {
    const rate = 8000;
    const samples = new Float32Array(rate * 10);
    for (let beat = 0; beat < 20; beat++) {
      const at = Math.round((0.2 + beat * 0.5) * rate);
      for (let i = 0; i < 400; i++) samples[at + i] = Math.sin(i * 0.9) * Math.exp(-i / 90) * (beat % 4 === 0 ? 1 : 0.7);
    }
    const r = detectBeats(samples, rate);
    expect(r.bpm).toBeGreaterThanOrEqual(117);
    expect(r.bpm).toBeLessThanOrEqual(123);
    expect(r.beats.length).toBeGreaterThanOrEqual(18);
  });
  it("un silence ne donne aucun repère", () => {
    expect(detectBeats(new Float32Array(16000), 8000)).toEqual({ bpm: null, beats: [] });
  });
  it("les repères s'ajoutent et se retirent à la main", () => {
    const one = toggleMarker([1, 2], 1.5);
    expect(one).toEqual([1, 1.5, 2]);
    expect(toggleMarker(one, 1.55)).toEqual([1, 2]);
    expect(cleanMarkers([3, 1, 1, -2, "x"], 2.5)).toEqual([1]);
  });
  it("l'impulsion part de chaque repère puis s'éteint", () => {
    expect(beatPulse([1, 2], 1)).toBe(1);
    expect(beatPulse([1, 2], 1.3)).toBeLessThan(0.2);
    expect(beatPulse([1, 2], 0.5)).toBe(0);
  });
  it("cale les coupes sur les repères sans toucher la dernière séquence", () => {
    const out = snapCuts([video("a", 10), video("b", 10), video("c", 10)].map((c, i) => ({ ...c, end: [3.2, 2.7, 4][i]! })), [1, 3, 6, 9]);
    expect(clipLength(out[0]!)).toBeCloseTo(3, 5);
    expect(clipLength(out[0]!) + clipLength(out[1]!)).toBeCloseTo(6, 5);
    expect(out[2]!.end).toBe(4);
  });
});

describe("pistes vidéo", () => {
  const base = (): Project => ({ ...emptyProject(), clips: [{ ...video("a", 10), end: 4 }, { ...video("b", 10), end: 3 }, { ...video("c", 10), end: 5 }] });
  it("une séquence déplacée vers une nouvelle piste garde sa place dans le temps", () => {
    const p = moveToLane(base(), 0, 1, 1, "t1")!;
    expect(p.clips.map((c) => c.id)).toEqual(["a", "c"]);
    expect(p.videoTracks).toHaveLength(1);
    expect(p.videoTracks![0]!.at).toBe(4);
    expect(trackClipAt(p.videoTracks![0]!, 5)?.clip.id).toBe("b");
    expect(trackClipAt(p.videoTracks![0]!, 8)).toBeNull();
  });
  it("la piste principale ne peut pas être vidée et le nombre de pistes est limité", () => {
    const one: Project = { ...emptyProject(), clips: [video("a", 5)] };
    expect(moveToLane(one, 0, 0, 1, "t")).toBeNull();
    let p = base();
    p = { ...p, clips: [...p.clips, video("d", 4), video("e", 4)] };
    for (const id of ["t1", "t2", "t3"]) p = moveToLane(p, 0, 0, (p.videoTracks?.length ?? 0) + 1, id)!;
    expect(p.videoTracks).toHaveLength(3);
    expect(moveToLane(p, 0, 0, 4, "t4")).toBeNull();
  });
  it("une piste vidée disparaît, et revenir sur la piste principale la supprime", () => {
    const p = moveToLane(base(), 0, 1, 1, "t1")!;
    expect(withLane(p, 1, () => []).videoTracks).toBeUndefined();
    const back = moveToLane(p, 1, 0, 0, "x")!;
    expect(back.videoTracks).toBeUndefined();
    expect(back.clips.map((c) => c.id)).toEqual(["a", "c", "b"]);
  });
});

describe("enregistrement des nouveaux réglages", () => {
  it("un projet rouvert retrouve vitesse, stabilisation, objets suivis, masque, pistes et repères", () => {
    let p: Project = { ...emptyProject(), clips: [video("a", 10), video("b", 6)] };
    p = moveToLane(p, 0, 1, 1, "t1")!;
    p = {
      ...p, markers: [1, 2.5], beat: { type: "zoom", amount: 0.6 },
      clips: p.clips.map((c) => ({
        ...c, ramp: rampPreset("heros", 0, 10), reversed: true, mblur: { mode: "directionnel", amount: 0.5, angle: 30 }, distort: { type: "vague", amount: 0.4 },
        stab: { level: "fort", amount: 0.8, from: 0, step: 0.1, path: [[0, 0], [0.01, 0], [0.02, 0.01]] },
        tracks: [{ id: "o1", name: "Objet 1", from: 0, step: 0.1, pts: [[0.5, 0.5], [0.6, 0.5]] }],
      })),
      layers: [{ id: "l1", src: "blob:l", name: "calque", kind: "photo", start: 0, end: 3, x: 0.5, y: 0.5, width: 0.4, aspect: 1, rotation: 0, opacity: 1, volume: 1, inPoint: 0, duration: 0,
        maskPath: { pts: [[0.1, 0.1], [0.9, 0.1], [0.5, 0.9]], invert: true, feather: 0.3 }, follow: { type: "objet", clip: "a", track: "o1" }, mblur: 0.5 }],
      overlays: [{ id: "o", kind: "sticker", content: "⭐", start: 0, end: 3, x: 0.5, y: 0.5, size: 90, color: "#fff", animated: false, follow: { type: "main", point: "paume" } }],
    };
    const { stored, sources } = packMontage(p);
    const back = unpackMontage(JSON.stringify(stored), (i) => sources[i] ?? null)!;
    expect(back.clips[0]!.ramp).toHaveLength(6);
    expect(back.clips[0]!.reversed).toBe(true);
    expect(back.clips[0]!.stab?.level).toBe("fort");
    expect(back.clips[0]!.tracks?.[0]?.pts).toHaveLength(2);
    expect(back.clips[0]!.mblur?.angle).toBe(30);
    expect(back.clips[0]!.distort?.type).toBe("vague");
    expect(back.videoTracks?.[0]?.clips[0]?.src).toBe("blob:b");
    expect(back.markers).toEqual([1, 2.5]);
    expect(back.beat).toEqual({ type: "zoom", amount: 0.6 });
    expect(back.layers[0]!.maskPath?.invert).toBe(true);
    expect(back.layers[0]!.follow).toEqual({ type: "objet", clip: "a", track: "o1" });
    expect(back.overlays[0]!.follow).toEqual({ type: "main", point: "paume" });
    expect(clipLength(back.clips[0]!)).toBeCloseTo(clipLength(p.clips[0]!), 6);
  });
  it("un ancien projet sans ces réglages s'ouvre inchangé", () => {
    const old = JSON.stringify({ v: 1, format: "9:16", fit: "remplir", originalVolume: 1, overlays: [], tracks: [], layers: [], clips: [(({ src: _s, ...rest }) => ({ ...rest, file: 0 }))(video("a", 8))] });
    const p = unpackMontage(old, () => "blob:a")!;
    expect(p.clips).toHaveLength(1);
    expect(p.videoTracks).toBeUndefined();
    expect(p.markers).toBeUndefined();
    expect(clipLength(p.clips[0]!)).toBe(8);
  });
  it("un modèle rempli garde la forme de la courbe de vitesse et remplace aussi les pistes supplémentaires", () => {
    let p: Project = { ...emptyProject(), clips: [{ ...video("a", 10), ramp: rampPreset("ralenti", 0, 10) }, video("b", 6)] };
    p = moveToLane(p, 0, 1, 1, "t1")!;
    expect(templateSlots(p)).toHaveLength(2);
    const filled = fillTemplate(p, new Map([
      ["blob:a", { src: "blob:n", name: "n.mp4", kind: "video" as const, duration: 5, aspect: 1 }],
      ["blob:b", { src: "blob:m", name: "m.mp4", kind: "video" as const, duration: 9, aspect: 1 }],
    ]));
    expect(filled.clips[0]!.ramp?.at(-1)?.t).toBeCloseTo(5, 5);
    expect(filled.videoTracks?.[0]?.clips[0]?.src).toBe("blob:m");
  });
});
