/** PANU Template Engine : un modèle est un projet de montage complet (pistes, calques, images clés, effets,
 * transitions, sons) dont certains médias sont des emplacements à remplacer. Règles pures. */
import { clampClipTrim, clipLength, MIN_CLIP, PHOTO_MAX_SECONDS, type Clip, type ClipKind, type MediaLayer, type Project } from "./editor-rules";

export interface TemplateSlot {
  /** Source d'origine dans le projet (un même fichier utilisé plusieurs fois = un seul emplacement). */
  src: string;
  kind: ClipKind;
  /** « Photo 1 », « Vidéo 2 », « Calque 1 »… */
  label: string;
  /** Durée visible la plus longue de ce média dans le modèle. */
  seconds: number;
  where: "principale" | "calque";
}

/** Emplacements remplaçables d'un projet, dans l'ordre d'apparition ; les médias marqués fixes (`keep`) sont exclus. */
export function templateSlots(p: Project): TemplateSlot[] {
  const slots: TemplateSlot[] = [];
  const counts = { photo: 0, video: 0, calque: 0 };
  const add = (src: string, kind: ClipKind, seconds: number, where: TemplateSlot["where"]) => {
    const known = slots.find((s) => s.src === src);
    if (known) {
      known.seconds = Math.max(known.seconds, seconds);
      return;
    }
    const label = where === "calque" ? `Calque ${++counts.calque}` : kind === "photo" ? `Photo ${++counts.photo}` : `Vidéo ${++counts.video}`;
    slots.push({ src, kind, label, seconds, where });
  };
  for (const c of [...p.clips, ...(p.videoTracks ?? []).flatMap((t) => t.clips)]) if (!c.keep) add(c.src, c.kind, clipLength(c), "principale");
  for (const l of p.layers) if (!l.keep) add(l.src, l.kind, l.end - l.start, "calque");
  return slots;
}

export interface SlotMedia {
  src: string;
  name: string;
  kind: ClipKind;
  /** Durée du fichier (vidéos) ; 0 pour une photo. */
  duration: number;
  /** Largeur / hauteur. */
  aspect: number;
}

function fillClip(c: Clip, m: SlotMedia): Clip {
  // Mesures propres à l'ancien fichier (stabilisation, objets suivis, inversion) : elles ne valent pas pour le nouveau.
  const { ramp, stab: _s, tracks: _t, reversed: _r, ...rest } = c;
  const shown = c.end - c.start;
  const base = { ...rest, src: m.src, name: m.name, kind: m.kind };
  if (m.kind === "photo") return { ...base, duration: PHOTO_MAX_SECONDS, start: 0, end: Math.min(PHOTO_MAX_SECONDS, Math.max(MIN_CLIP, clipLength(c))), speed: 1, volume: 1 };
  const trim = clampClipTrim(0, Math.min(m.duration, shown), m.duration);
  // La courbe de vitesse garde sa forme, étendue sur le nouvel extrait.
  const scaled = ramp?.length && shown > 0 ? ramp.map((p) => ({ t: trim.start + ((p.t - c.start) / shown) * (trim.end - trim.start), v: p.v })) : null;
  return { ...base, duration: m.duration, ...trim, ...(scaled ? { ramp: scaled } : {}) };
}

function fillLayer(l: MediaLayer, m: SlotMedia): MediaLayer {
  const len = l.end - l.start;
  return {
    ...l, src: m.src, name: m.name, kind: m.kind, inPoint: 0, duration: m.kind === "video" ? m.duration : 0,
    // Une boîte d'écran partagé garde ses proportions ; sinon le calque prend celles du nouveau média.
    aspect: l.cover ? l.aspect : m.aspect,
    end: m.kind === "video" ? l.start + Math.max(MIN_CLIP, Math.min(len, m.duration)) : l.end,
  };
}

/** Projet du modèle où chaque emplacement rempli reçoit le média du membre ; tout le reste (durées, images clés,
 * effets, transitions, sons, textes) est conservé. Les emplacements non remplis gardent le média du modèle. */
export function fillTemplate(p: Project, media: ReadonlyMap<string, SlotMedia>): Project {
  return {
    ...p,
    clips: p.clips.map((c) => { const m = c.keep ? undefined : media.get(c.src); return m ? fillClip(c, m) : c; }),
    ...(p.videoTracks ? { videoTracks: p.videoTracks.map((t) => ({ ...t, clips: t.clips.map((c) => { const m = c.keep ? undefined : media.get(c.src); return m ? fillClip(c, m) : c; }) })) } : {}),
    layers: p.layers.map((l) => { const m = l.keep ? undefined : media.get(l.src); return m ? fillLayer(l, m) : l; }),
  };
}
