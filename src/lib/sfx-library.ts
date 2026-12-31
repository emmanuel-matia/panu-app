/** Bibliothèque d'effets sonores PANU : chaque son est fabriqué par calcul sur l'appareil (aucun fichier externe,
 * aucun service, aucun droit à vérifier). `renderSfx` est pur et déterministe ; `sfxFile` en fait un fichier WAV
 * que le Studio traite comme n'importe quel son du projet (piste audio, volume, découpe, fondus, export). */
import type { AudioTrack } from "./editor-rules";

export type SfxCategory = "whoosh" | "impact" | "explosion" | "clic" | "notification" | "ambiance" | "transition" | "cinema" | "electronique" | "nature";
export const SFX_CATEGORIES: { id: SfxCategory; label: string }[] = [
  { id: "whoosh", label: "Whoosh" }, { id: "impact", label: "Impacts" }, { id: "explosion", label: "Explosions" }, { id: "clic", label: "Clics" },
  { id: "notification", label: "Notifications" }, { id: "ambiance", label: "Ambiances" }, { id: "transition", label: "Sons de transition" },
  { id: "cinema", label: "Cinéma" }, { id: "electronique", label: "Électronique" }, { id: "nature", label: "Nature" },
];
export const SFX_RATE = 32000;
export const SFX_MIN_SECONDS = 0.03;
export const SFX_MAX_SECONDS = 30;

type Buf = Float32Array;
interface Ctx { n: number; rate: number; seconds: number }
export interface SfxDef {
  id: string;
  label: string;
  cat: SfxCategory;
  /** Durée naturelle du son. */
  seconds: number;
  /** Son continu : sa durée se choisit librement (ambiances, nappes) ; sinon elle s'étire dans la limite de ½ à 2 fois. */
  loop?: true;
  words: string;
  make: (c: Ctx) => Buf;
}

/* ---------- Outils de synthèse ---------- */

const TAU = Math.PI * 2;
function rng(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2147483648 - 1;
  };
}
type Curve = number | ((p: number, t: number) => number);
const at = (c: Curve, p: number, t: number) => (typeof c === "number" ? c : c(p, t));
const line = (a: number, b: number) => (p: number) => a + (b - a) * p;
const expo = (a: number, b: number) => (p: number) => a * (b / a) ** p;

function noise(c: Ctx, seed: number): Buf {
  const r = rng(seed);
  const out = new Float32Array(c.n);
  for (let i = 0; i < c.n; i++) out[i] = r();
  return out;
}
/** Oscillateur à fréquence variable ; `shape` : sinus, carré, scie ou triangle. */
function tone(c: Ctx, freq: Curve, shape: "sin" | "carre" | "scie" | "tri" = "sin"): Buf {
  const out = new Float32Array(c.n);
  let ph = 0;
  for (let i = 0; i < c.n; i++) {
    ph += at(freq, i / c.n, i / c.rate) / c.rate;
    const x = ph - Math.floor(ph);
    out[i] = shape === "sin" ? Math.sin(TAU * x) : shape === "carre" ? (x < 0.5 ? 1 : -1) : shape === "scie" ? 2 * x - 1 : 1 - 4 * Math.abs(x - 0.5);
  }
  return out;
}
/** Filtre à état variable (passe-bas, passe-bande ou passe-haut) à fréquence variable. */
function filter(c: Ctx, x: Buf, kind: "bas" | "bande" | "haut", cutoff: Curve, q = 0.8): Buf {
  const out = new Float32Array(x.length);
  let low = 0, band = 0;
  for (let i = 0; i < x.length; i++) {
    const fc = Math.min(c.rate / 6.5, Math.max(20, at(cutoff, i / x.length, i / c.rate)));
    const f = 2 * Math.sin((Math.PI * fc) / c.rate);
    low += f * band;
    const high = x[i]! - low - q * band;
    band += f * high;
    out[i] = kind === "bas" ? low : kind === "bande" ? band : high;
  }
  return out;
}
function shape(c: Ctx, x: Buf, gain: Curve): Buf {
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = x[i]! * at(gain, i / x.length, i / c.rate);
  return out;
}
function mix(...parts: [Buf, number][]): Buf {
  const out = new Float32Array(parts[0]![0].length);
  for (const [b, g] of parts) for (let i = 0; i < out.length && i < b.length; i++) out[i] = out[i]! + b[i]! * g;
  return out;
}
/** Place `b` à `at` secondes dans un tampon de la longueur du son. */
function place(c: Ctx, b: Buf, atSeconds: number, gain = 1, into?: Buf): Buf {
  const out = into ?? new Float32Array(c.n);
  const o = Math.round(atSeconds * c.rate);
  for (let i = 0; i < b.length && o + i < out.length; i++) if (o + i >= 0) out[o + i] = out[o + i]! + b[i]! * gain;
  return out;
}
const sub = (c: Ctx, seconds: number): Ctx => ({ rate: c.rate, seconds, n: Math.max(1, Math.round(seconds * c.rate)) });
/** Enveloppes : frappe (attaque courte puis décroissance), cloche (monte puis redescend), tenue (fondus aux deux bouts). */
const hit = (decay = 5, attack = 0.004) => (p: number, t: number) => Math.min(1, t / attack) * Math.exp(-decay * p);
const bell = (peak = 0.5, sharp = 1) => (p: number) => (p < peak ? p / peak : (1 - p) / (1 - peak)) ** sharp;
const hold = (edge = 0.08) => (p: number) => Math.min(1, p / edge, (1 - p) / edge);
const sat = (x: Buf, drive: number): Buf => x.map((v) => Math.tanh(v * drive));
/** Écho simple : copies retardées de plus en plus faibles. */
function echo(c: Ctx, x: Buf, delay: number, feedback: number, taps = 4): Buf {
  const out = new Float32Array(x);
  for (let k = 1; k <= taps; k++) place(c, x, delay * k, feedback ** k, out);
  return out;
}

/* ---------- Catalogue ---------- */

const s = (id: string, label: string, cat: SfxCategory, seconds: number, words: string, make: (c: Ctx) => Buf, loop = false): SfxDef => ({
  id, label, cat, seconds, words, make, ...(loop ? { loop: true as const } : {}),
});

const whoosh = (c: Ctx, seed: number, lo: number, hi: number, peak: number) =>
  shape(c, filter(c, noise(c, seed), "bande", (p) => lo + (hi - lo) * bell(peak)(p), 0.5), bell(peak, 1.6));
const chime = (c: Ctx, freq: number, decay = 5) =>
  shape(c, mix([tone(c, freq), 1], [tone(c, freq * 2.01), 0.35], [tone(c, freq * 3.02), 0.12]), hit(decay));
const drops = (c: Ctx, seed: number, perSecond: number, make: (r: () => number) => Buf, gain: number) => {
  const r = rng(seed);
  const out = new Float32Array(c.n);
  const count = Math.round(perSecond * c.seconds);
  for (let k = 0; k < count; k++) place(c, make(r), ((r() + 1) / 2) * c.seconds, gain * (0.4 + 0.6 * Math.abs(r())), out);
  return out;
};

export const SFX_LIBRARY: SfxDef[] = [
  s("whoosh-court", "Whoosh court", "whoosh", 0.45, "swish passage rapide air", (c) => whoosh(c, 1, 500, 3800, 0.45)),
  s("whoosh-long", "Whoosh long", "whoosh", 1.1, "passage lent air souffle", (c) => whoosh(c, 2, 300, 2600, 0.6)),
  s("whoosh-grave", "Whoosh grave", "whoosh", 0.8, "passage lourd basse", (c) => mix([whoosh(c, 3, 90, 700, 0.5), 1.4], [shape(c, tone(c, line(110, 55)), bell(0.5, 2)), 0.5])),
  s("swish", "Swish aigu", "whoosh", 0.3, "lame fouet rapide", (c) => whoosh(c, 4, 1800, 5200, 0.35)),

  s("impact-sourd", "Impact sourd", "impact", 0.7, "coup boum choc", (c) => mix([shape(c, tone(c, expo(150, 42)), hit(6)), 1], [shape(c, filter(c, noise(c, 5), "bas", 900), hit(22)), 0.6])),
  s("impact-metal", "Impact métallique", "impact", 0.9, "métal clang fer", (c) => mix(
    [shape(c, mix([tone(c, 523), 1], [tone(c, 811), 0.7], [tone(c, 1289), 0.5], [tone(c, 2063), 0.3]), hit(7)), 0.7],
    [shape(c, filter(c, noise(c, 6), "haut", 2500), hit(40)), 0.5],
  )),
  s("coup-grave", "Coup de basse", "impact", 1.2, "sub drop 808 basse", (c) => sat(shape(c, tone(c, expo(120, 34)), hit(3.2)), 1.8)),
  s("claquement", "Claquement", "impact", 0.25, "clap main snap", (c) => {
    const burst = shape(sub(c, 0.02), filter(sub(c, 0.02), noise(sub(c, 0.02), 7), "bande", 1500, 0.6), hit(3));
    const out = place(c, burst, 0, 0.7);
    place(c, burst, 0.012, 0.8, out);
    return mix([out, 1], [shape(c, filter(c, noise(c, 8), "bande", 1300, 0.5), (p, t) => (t < 0.024 ? 0 : Math.exp(-14 * p))), 1]);
  }),

  s("explosion", "Explosion", "explosion", 1.8, "boum détonation", (c) => sat(mix(
    [shape(c, filter(c, noise(c, 9), "bas", expo(3200, 120)), hit(4.5, 0.002)), 1.6],
    [shape(c, tone(c, expo(95, 30)), hit(4)), 1.1],
  ), 1.6)),
  s("explosion-lointaine", "Explosion lointaine", "explosion", 2.4, "grondement loin sourd", (c) => mix(
    [shape(c, filter(c, noise(c, 10), "bas", expo(500, 70)), hit(3, 0.06)), 2.2], [shape(c, tone(c, expo(60, 28)), hit(3, 0.05)), 0.8],
  )),
  s("boum-basse", "Boum de basse", "explosion", 1.4, "bass drop impact trailer", (c) => sat(mix(
    [shape(c, tone(c, expo(200, 30)), hit(3.4)), 1.3], [shape(c, filter(c, noise(c, 11), "bas", 400), hit(12)), 0.8],
  ), 2.2)),

  s("clic", "Clic", "clic", 0.06, "bouton souris tap", (c) => shape(c, mix([tone(c, 2400), 0.7], [noise(c, 12), 0.5]), hit(9, 0.0005))),
  s("clic-double", "Double clic", "clic", 0.2, "bouton deux", (c) => {
    const one = shape(sub(c, 0.05), mix([tone(sub(c, 0.05), 2200), 0.7], [noise(sub(c, 0.05), 13), 0.5]), hit(9, 0.0005));
    return place(c, one, 0.11, 1, place(c, one, 0));
  }),
  s("declic", "Déclic d'appareil photo", "clic", 0.22, "obturateur photo shutter", (c) => {
    const k = sub(c, 0.045);
    const tick = shape(k, filter(k, noise(k, 14), "bande", 3200, 0.4), hit(6, 0.0005));
    return place(c, tick, 0.09, 0.8, place(c, tick, 0));
  }),
  s("pop", "Pop", "clic", 0.14, "bulle bouchon", (c) => shape(c, tone(c, expo(380, 1100)), hit(7, 0.002))),

  s("notif-douce", "Notification douce", "notification", 0.9, "ding message carillon", (c) => {
    const k = sub(c, 0.7);
    return place(c, chime(k, 1175), 0.16, 0.8, place(c, chime(k, 880), 0, 0.8));
  }),
  s("notif-cloche", "Clochette", "notification", 1.3, "cloche bell ding", (c) => shape(c, mix([tone(c, 1568), 1], [tone(c, 3140), 0.5], [tone(c, 4712), 0.28], [tone(c, 6290), 0.12]), hit(5.5))),
  s("notif-message", "Message reçu", "notification", 0.7, "sms trois notes", (c) => {
    const k = sub(c, 0.35);
    return [784, 988, 1319].reduce<Buf>((out, f, i) => place(c, chime(k, f, 6), i * 0.11, 0.7, out), new Float32Array(c.n));
  }),
  s("succes", "Succès", "notification", 0.9, "réussite gagné validation", (c) => {
    const k = sub(c, 0.5);
    return [523, 659, 784, 1047].reduce<Buf>((out, f, i) => place(c, chime(k, f, 4.5), i * 0.09, 0.6, out), new Float32Array(c.n));
  }),
  s("erreur", "Erreur", "notification", 0.5, "refus buzz faux", (c) => {
    const k = sub(c, 0.2);
    const buzz = shape(k, filter(k, tone(k, 196, "scie"), "bas", 1400), hold(0.1));
    return place(c, shape(k, filter(k, tone(k, 156, "scie"), "bas", 1200), hold(0.1)), 0.24, 0.7, place(c, buzz, 0, 0.7));
  }),

  s("vent", "Vent", "ambiance", 6, "air souffle tempête", (c) => shape(c, filter(c, noise(c, 15), "bande", (_p, t) => 520 + 300 * Math.sin(t * 0.9) + 140 * Math.sin(t * 2.3), 0.35),
    (p, t) => hold(0.12)(p) * (0.65 + 0.35 * Math.sin(t * 0.7 + 1))), true),
  s("pluie", "Pluie", "ambiance", 6, "averse gouttes orage", (c) => shape(c, mix(
    [filter(c, noise(c, 16), "haut", 2600), 0.5], [filter(c, noise(c, 17), "bande", 900, 0.6), 0.35],
    [drops(c, 18, 26, (r) => { const k = sub(c, 0.018); return shape(k, tone(k, 2400 + 1800 * Math.abs(r())), hit(5, 0.0005)); }, 0.5), 1],
  ), hold(0.1)), true),
  s("mer", "Vagues", "ambiance", 8, "océan plage ressac", (c) => shape(c, filter(c, noise(c, 19), "bas", (_p, t) => 500 + 900 * (0.5 + 0.5 * Math.sin(t * 0.8)) ** 2),
    (p, t) => hold(0.1)(p) * (0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * 0.8 - 0.6)) ** 1.5)), true),
  s("feu", "Feu de camp", "ambiance", 6, "crépitement flammes braise", (c) => shape(c, mix(
    [filter(c, noise(c, 20), "bas", 420), 1.1],
    [drops(c, 21, 14, (r) => { const k = sub(c, 0.012); return shape(k, noise(k, Math.floor(Math.abs(r()) * 1e6) + 1), hit(6, 0.0003)); }, 0.9), 1],
  ), hold(0.1)), true),
  s("nuit", "Nuit d'été", "ambiance", 6, "grillons insectes soir", (c) => shape(c, mix(
    [shape(c, tone(c, 4300), (_p, t) => (Math.sin(TAU * 36 * t) > 0.2 ? 1 : 0) * (Math.sin(TAU * 1.6 * t) > -0.2 ? 1 : 0)), 0.22],
    [shape(c, tone(c, 3650), (_p, t) => (Math.sin(TAU * 29 * t + 1) > 0.3 ? 1 : 0) * (Math.sin(TAU * 1.1 * t + 2) > 0 ? 1 : 0)), 0.16],
    [filter(c, noise(c, 22), "bas", 300), 0.18],
  ), hold(0.1)), true),

  s("montee", "Montée", "transition", 2, "riser tension avant drop", (c) => shape(c, mix(
    [filter(c, noise(c, 23), "bande", expo(300, 5000), 0.3), 0.8], [tone(c, expo(180, 1400), "scie"), 0.18],
  ), (p) => p ** 2 * Math.min(1, (1 - p) / 0.02))),
  s("descente", "Descente", "transition", 1.6, "downer chute fin", (c) => shape(c, mix(
    [filter(c, noise(c, 24), "bande", expo(4500, 200), 0.3), 0.8], [tone(c, expo(900, 60)), 0.4],
  ), (p) => Math.min(1, p / 0.02) * (1 - p) ** 1.6)),
  s("balayage", "Balayage", "transition", 0.9, "sweep filtre passage", (c) => shape(c, filter(c, noise(c, 25), "bande", (p) => 400 + 4200 * Math.sin(Math.PI * p), 0.18), bell(0.5))),
  s("cymbale-inverse", "Cymbale inversée", "transition", 1.5, "reverse aspiration", (c) => shape(c, filter(c, noise(c, 26), "haut", 3000), (p) => p ** 3 * Math.min(1, (1 - p) / 0.01))),

  s("braam", "Braam", "cinema", 2.6, "trailer cuivre bande-annonce", (c) => sat(shape(c, filter(c, mix(
    [tone(c, 55, "scie"), 1], [tone(c, 55.6, "scie"), 1], [tone(c, 82.4, "scie"), 0.6], [tone(c, 110.3, "scie"), 0.4],
  ), "bas", (p) => 300 + 1500 * Math.exp(-3 * p)), (p, t) => Math.min(1, t / 0.05) * Math.exp(-1.8 * p) * Math.min(1, (1 - p) / 0.1)), 1.4)),
  s("tension", "Nappe de tension", "cinema", 6, "suspense drone angoisse", (c) => shape(c, mix(
    [tone(c, 73.4), 0.6], [tone(c, 77.8), 0.5], [tone(c, (_p, t) => 440 + 6 * Math.sin(t * 5)), 0.08], [filter(c, noise(c, 27), "bande", 1800, 0.15), 0.25],
  ), hold(0.2)), true),
  s("battement", "Battement de cœur", "cinema", 2, "coeur pouls suspense", (c) => {
    const k = sub(c, 0.22);
    const thump = shape(k, tone(k, expo(90, 42)), hit(5, 0.006));
    const out = new Float32Array(c.n);
    for (let b = 0; b + 0.5 < c.seconds; b += 1) { place(c, thump, b, 1, out); place(c, thump, b + 0.28, 0.7, out); }
    return out;
  }, true),
  s("coup-cinema", "Coup de cinéma", "cinema", 2.2, "hit trailer percussion", (c) => echo(c, sat(mix(
    [shape(c, tone(c, expo(110, 36)), hit(5)), 1.2], [shape(c, filter(c, noise(c, 28), "bas", expo(2500, 200)), hit(9, 0.002)), 0.9],
  ), 1.8), 0.19, 0.4, 5)),

  s("laser", "Laser", "electronique", 0.35, "tir pew science-fiction", (c) => shape(c, tone(c, expo(2600, 280), "scie"), hit(4, 0.002))),
  s("bip", "Bip", "electronique", 0.16, "beep signal", (c) => shape(c, tone(c, 1320, "carre"), (p) => hold(0.08)(p) * 0.6)),
  s("glitch-son", "Glitch", "electronique", 0.5, "bug numérique saccade", (c) => {
    const r = rng(29);
    const count = Math.ceil(c.seconds * 40) + 1;
    const segments = Array.from({ length: count }, () => ({ f: 200 + 2600 * Math.abs(r()), on: r() > -0.4 ? 1 : 0 }));
    const seg = (t: number) => segments[Math.min(count - 1, Math.floor(t * 40))]!;
    return shape(c, tone(c, (_p, t) => seg(t).f, "carre"), (p, t) => seg(t).on * 0.6 * hold(0.02)(p));
  }),
  s("scintillement", "Scintillement", "electronique", 1.1, "magie étincelle arpège", (c) => {
    const k = sub(c, 0.3);
    return [1319, 1568, 1976, 2637, 3136, 3951].reduce<Buf>((out, f, i) => place(c, chime(k, f, 5), i * 0.07, 0.5, out), new Float32Array(c.n));
  }),
  s("power-up", "Mise sous tension", "electronique", 0.8, "charge démarrage monte", (c) => shape(c, filter(c, tone(c, expo(110, 1760), "scie"), "bas", expo(500, 5000)), (p) => hold(0.06)(p) * (0.4 + 0.6 * p))),
  s("power-down", "Extinction", "electronique", 0.9, "arrêt panne descend", (c) => shape(c, filter(c, tone(c, expo(1400, 50), "scie"), "bas", expo(4500, 300)), (p) => Math.min(1, p / 0.02) * (1 - p))),

  s("oiseaux", "Oiseaux", "nature", 5, "chant matin forêt", (c) => shape(c, drops(c, 30, 2.4, (r) => {
    const k = sub(c, 0.1 + 0.08 * Math.abs(r()));
    const base = 2400 + 1600 * Math.abs(r()), sweep = 500 + 900 * Math.abs(r()), waves = 2 + Math.round(2 * Math.abs(r()));
    return shape(k, tone(k, (p) => base + sweep * Math.sin(p * Math.PI * waves)), bell(0.3));
  }, 0.5), hold(0.05)), true),
  s("goutte", "Goutte d'eau", "nature", 0.4, "eau plic ploc", (c) => shape(c, tone(c, (p) => 700 + 1500 * p ** 0.4), hit(7, 0.003))),
  s("tonnerre", "Tonnerre", "nature", 4, "orage foudre grondement", (c) => sat(mix(
    [shape(c, filter(c, noise(c, 31), "bas", expo(1800, 90)), (p, t) => Math.min(1, t / 0.01) * Math.exp(-3 * p) * (0.7 + 0.3 * Math.sin(t * 23))), 2],
    [shape(c, filter(c, noise(c, 32), "bas", 140), (p) => bell(0.25)(p)), 1.6],
  ), 1.3)),
  s("ruisseau", "Ruisseau", "nature", 6, "rivière eau qui coule", (c) => shape(c, mix(
    [filter(c, noise(c, 33), "bande", (_p, t) => 1500 + 500 * Math.sin(t * 3.1) + 300 * Math.sin(t * 7.7), 0.5), 0.6],
    [drops(c, 34, 16, (r) => { const k = sub(c, 0.03); const f = 900 + 1400 * Math.abs(r()); return shape(k, tone(k, (p) => f * (1 + 0.5 * p)), hit(4, 0.002)); }, 0.35), 1],
  ), hold(0.1)), true),
];
export const SFX_BY_ID: ReadonlyMap<string, SfxDef> = new Map(SFX_LIBRARY.map((d) => [d.id, d]));

export function searchSfx(category: SfxCategory | null, query: string): SfxDef[] {
  const q = query.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const plain = (v: string) => v.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return SFX_LIBRARY.filter((d) => (q ? plain(`${d.label} ${d.words}`).includes(q) : category === null || d.cat === category));
}

/** Durée réellement produite pour une durée demandée : libre pour un son continu, de ½ à 2 fois la durée naturelle sinon. */
export function sfxSeconds(def: SfxDef, wanted?: number): number {
  if (wanted === undefined || !Number.isFinite(wanted)) return def.seconds;
  const [lo, hi] = def.loop ? [0.5, SFX_MAX_SECONDS] : [Math.max(SFX_MIN_SECONDS, def.seconds / 2), def.seconds * 2];
  return Math.min(hi, Math.max(lo, wanted));
}

/** Échantillons mono (-1…1) du son `id`, normalisés ; null si le son n'existe pas. */
export function renderSfx(id: string, opts: { seconds?: number; rate?: number } = {}): Float32Array | null {
  const def = SFX_BY_ID.get(id);
  if (!def) return null;
  const rate = typeof opts.rate === "number" && Number.isFinite(opts.rate) ? Math.min(48000, Math.max(8000, Math.round(opts.rate))) : SFX_RATE;
  const seconds = sfxSeconds(def, opts.seconds);
  const out = def.make({ rate, seconds, n: Math.max(1, Math.round(seconds * rate)) });
  let peak = 0;
  for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]!));
  const g = peak > 0 ? 0.89 / peak : 0;
  // Quelques millisecondes de fondu aux deux bouts : aucun claquement au début ni à la fin.
  const edge = Math.min(Math.floor(out.length / 4), Math.round(rate * 0.004));
  for (let i = 0; i < out.length; i++) out[i] = out[i]! * g * Math.min(1, edge ? (i + 1) / edge : 1, edge ? (out.length - i) / edge : 1);
  return out;
}

/** Fichier WAV (PCM 16 bits, mono) des échantillons. */
export function encodeWav(samples: Float32Array, rate: number): Uint8Array {
  const out = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(out.buffer);
  const text = (o: number, t: string) => { for (let i = 0; i < t.length; i++) out[o + i] = t.charCodeAt(i); };
  text(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); text(8, "WAVE"); text(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); text(36, "data"); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i]!)) * 32767), true);
  return out;
}

/** Fichier du son, prêt à rejoindre les fichiers du projet (navigateur). */
export function sfxFile(id: string, opts: { seconds?: number } = {}): File | null {
  const samples = renderSfx(id, opts);
  if (!samples) return null;
  const wav = encodeWav(samples, SFX_RATE);
  return new File([wav.buffer as ArrayBuffer], `panu-son-${id}.wav`, { type: "audio/wav" });
}

/** Piste audio d'un son de la bibliothèque posé à `at` secondes ; `src` est l'adresse du fichier fabriqué par `sfxFile`. */
export function sfxTrack(trackId: string, id: string, src: string, atSeconds: number, opts: { seconds?: number; volume?: number } = {}): AudioTrack | null {
  const def = SFX_BY_ID.get(id);
  if (!def) return null;
  const duration = sfxSeconds(def, opts.seconds);
  return {
    id: trackId, kind: "musique", src, name: def.label, at: Math.max(0, atSeconds), volume: Math.min(1, Math.max(0, opts.volume ?? 0.8)),
    effect: "aucun", duration, sfx: id,
  };
}

/** Lecteur d'essai des sons locaux (navigateur) : un seul son à la fois, annulable, sans fichier temporaire ni requête réseau.
 * Le futur écran appelle `play(id)` avant l'ajout, puis `stop()` quand il se ferme ; le son ajouté reste un fichier WAV normal. */
export class SfxPreview {
  private context: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private token = 0;
  private volume = 0.8;

  setVolume(v: number): void {
    this.volume = Math.min(1, Math.max(0, v));
    if (this.gain && this.context) this.gain.gain.setTargetAtTime(this.volume, this.context.currentTime, 0.01);
  }
  stop(): void {
    this.token++;
    if (this.source) { this.source.onended = null; this.source.stop(); this.source.disconnect(); this.source = null; }
  }
  async play(id: string, opts: { seconds?: number; volume?: number; onEnd?: () => void } = {}): Promise<boolean> {
    this.stop();
    const token = this.token;
    const samples = renderSfx(id, opts);
    if (!samples) return false;
    this.context ??= new AudioContext();
    await this.context.resume();
    if (token !== this.token) return false;
    if (!this.gain) { this.gain = this.context.createGain(); this.gain.connect(this.context.destination); }
    if (opts.volume !== undefined) this.setVolume(opts.volume);
    this.gain.gain.value = this.volume;
    const buf = this.context.createBuffer(1, samples.length, SFX_RATE);
    buf.getChannelData(0).set(samples);
    this.source = this.context.createBufferSource();
    this.source.buffer = buf;
    this.source.connect(this.gain);
    this.source.onended = () => { if (token === this.token) { this.source?.disconnect(); this.source = null; opts.onEnd?.(); } };
    this.source.start();
    return true;
  }
  async dispose(): Promise<void> {
    this.stop();
    this.gain?.disconnect(); this.gain = null;
    if (this.context) await this.context.close();
    this.context = null;
  }
}
