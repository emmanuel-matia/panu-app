import { describe, expect, it } from "vitest";
import { encodeWav, renderSfx, searchSfx, SFX_CATEGORIES, SFX_LIBRARY, SFX_RATE, sfxSeconds, sfxTrack, SFX_BY_ID } from "./sfx-library";

const rms = (x: Float32Array, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i]! ** 2; return Math.sqrt(s / Math.max(1, b - a)); };
/** Fréquence dominante approchée par le nombre de passages par zéro. */
const zeroRate = (x: Float32Array) => { let n = 0; for (let i = 1; i < x.length; i++) if (x[i - 1]! < 0 !== x[i]! < 0) n++; return (n / 2) * (SFX_RATE / x.length); };

describe("bibliothèque d'effets sonores", () => {
  it("couvre les dix familles demandées, avec des identifiants uniques", () => {
    for (const c of SFX_CATEGORIES) expect(SFX_LIBRARY.filter((d) => d.cat === c.id).length).toBeGreaterThanOrEqual(3);
    expect(new Set(SFX_LIBRARY.map((d) => d.id)).size).toBe(SFX_LIBRARY.length);
  });
  it("fabrique pour chaque son un signal audible, borné, de la bonne durée", () => {
    for (const d of SFX_LIBRARY) {
      const x = renderSfx(d.id)!;
      expect(x.length, d.id).toBe(Math.round(d.seconds * SFX_RATE));
      let peak = 0, finite = true;
      for (let i = 0; i < x.length; i++) { finite &&= Number.isFinite(x[i]!); peak = Math.max(peak, Math.abs(x[i]!)); }
      expect(finite, d.id).toBe(true);
      expect(peak, d.id).toBeGreaterThan(0.5);
      expect(peak, d.id).toBeLessThanOrEqual(0.9);
      expect(rms(x), d.id).toBeGreaterThan(0.01);
    }
  });
  it("est déterministe : deux fabrications donnent le même son", () => {
    expect(Array.from(renderSfx("explosion")!.slice(0, 2000))).toEqual(Array.from(renderSfx("explosion")!.slice(0, 2000)));
  });
  it("donne à chaque famille son caractère", () => {
    const boom = renderSfx("coup-grave")!, click = renderSfx("clic")!, rise = renderSfx("montee")!, hit = renderSfx("impact-sourd")!;
    expect(zeroRate(boom)).toBeLessThan(150);
    expect(zeroRate(click)).toBeGreaterThan(1500);
    expect(rms(rise, Math.floor(rise.length * 0.7), Math.floor(rise.length * 0.95))).toBeGreaterThan(4 * rms(rise, 0, Math.floor(rise.length * 0.25)));
    expect(rms(hit, 0, Math.floor(hit.length * 0.2))).toBeGreaterThan(4 * rms(hit, Math.floor(hit.length * 0.7)));
  });
  it("règle la durée : libre pour une ambiance, bornée pour un son bref", () => {
    expect(renderSfx("pluie", { seconds: 12 })!.length).toBe(12 * SFX_RATE);
    expect(sfxSeconds(SFX_BY_ID.get("clic")!, 5)).toBeCloseTo(0.12);
    expect(sfxSeconds(SFX_BY_ID.get("vent")!, 100)).toBe(30);
    expect(renderSfx("inconnu")).toBeNull();
    expect(sfxSeconds(SFX_BY_ID.get("clic")!, 0)).toBeCloseTo(0.03);
    expect(renderSfx("clic", { rate: 1e9 })!.length).toBe(Math.round(0.06 * 48000));
  });
  it("écrit un fichier WAV lisible", () => {
    const wav = encodeWav(new Float32Array([0, 1, -1, 0.5]), SFX_RATE);
    const v = new DataView(wav.buffer);
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe("RIFF");
    expect(v.getUint32(24, true)).toBe(SFX_RATE);
    expect(v.getUint32(40, true)).toBe(8);
    expect([v.getInt16(46, true), v.getInt16(48, true)]).toEqual([32767, -32767]);
  });
  it("pose un son sur la timeline avec volume, durée et position", () => {
    const tr = sfxTrack("t1", "whoosh-court", "blob:x", 2.5, { volume: 0.4 })!;
    expect(tr).toMatchObject({ at: 2.5, volume: 0.4, duration: 0.45, sfx: "whoosh-court", kind: "musique" });
    expect(sfxTrack("t", "rien", "x", 0)).toBeNull();
  });
  it("cherche par mot et par famille", () => {
    expect(searchSfx(null, "orage").map((d) => d.id)).toEqual(expect.arrayContaining(["tonnerre", "pluie"]));
    expect(searchSfx("clic", "").every((d) => d.cat === "clic")).toBe(true);
  });
});
