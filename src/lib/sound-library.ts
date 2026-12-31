/** Bibliothèque de sons côté appareil : décodage, extraction depuis une vidéo, découpage et sons personnels (navigateur). */
import { deleteDraft, listDrafts, saveDraft } from "./create-drafts";
import { encodePcmWav, extractSeconds, parsePersonalMeta, personalArtist, sliceChannels, trimRange, type LibrarySound, type PersonalMeta } from "./sound-library-rules";

const RATE = 44100;
export type PersonalSound = LibrarySound & { file: File };

/** Décode un fichier audio ou la piste son d'une vidéo, rééchantillonné à 44,1 kHz. */
export async function decodeSound(file: Blob): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, 1, RATE);
  return ctx.decodeAudioData(await file.arrayBuffer());
}

function channelsOf(buffer: AudioBuffer): Float32Array[] {
  return Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) => buffer.getChannelData(i));
}

/** Extrait `start`…`end` en fichier WAV. */
export function bufferToWav(buffer: AudioBuffer, start: number, end: number, name: string): { file: File; seconds: number } {
  const range = trimRange(buffer.duration, start, end);
  const wav = encodePcmWav(sliceChannels(channelsOf(buffer), buffer.sampleRate, range.start, range.end), buffer.sampleRate);
  return { file: new File([wav.buffer as ArrayBuffer], `${name.replace(/\.[a-z0-9]{2,5}$/i, "")}.wav`, { type: "audio/wav" }), seconds: range.end - range.start };
}

/** Piste audio réelle d'une vidéo (cinq minutes au plus). Échoue si la vidéo n'a pas de son lisible. */
export async function extractAudioFromVideo(video: File): Promise<{ file: File; seconds: number }> {
  let buffer: AudioBuffer;
  try { buffer = await decodeSound(video); } catch { throw new Error("Aucun son lisible dans cette vidéo. Essayez une vidéo MP4 avec une piste audio."); }
  if (!buffer.numberOfChannels || buffer.duration < 0.2) throw new Error("Cette vidéo ne contient pas de son.");
  return bufferToWav(buffer, 0, extractSeconds(buffer.duration), video.name);
}

/** Durée d'un fichier audio, lue sans le décoder en entier. */
export function soundFileSeconds(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const a = new Audio();
    const done = (v: number) => { URL.revokeObjectURL(url); resolve(v); };
    a.preload = "metadata";
    a.onloadedmetadata = () => done(a.duration);
    a.onerror = () => done(Number.NaN);
    a.src = url;
  });
}

export async function listPersonalSounds(userId: string): Promise<PersonalSound[]> {
  const rows = await listDrafts(userId);
  return rows.flatMap((row) => {
    const file = row.files[0];
    if (row.kind !== "son" || !file) return [];
    const meta = parsePersonalMeta(row.text);
    return [{ key: `perso:${row.id}`, id: row.id, source: "perso" as const, title: row.title || "Mon son", artist: personalArtist(meta), duration: meta.duration, coverUrl: null, mediaUrl: null, favorite: meta.favorite, origin: meta.origin, file }];
  });
}

export async function savePersonalSound(userId: string, id: string, title: string, file: File, meta: PersonalMeta): Promise<void> {
  await saveDraft({ id, userId, kind: "son", title: title.slice(0, 100), text: JSON.stringify(meta), files: [file], updatedAt: Date.now() });
}

export async function setPersonalFavorite(userId: string, sound: PersonalSound, favorite: boolean): Promise<void> {
  const rows = await listDrafts(userId);
  const row = rows.find((r) => r.id === sound.id && r.kind === "son");
  if (!row) throw new Error("Ce son n'est plus sur cet appareil.");
  await saveDraft({ ...row, text: JSON.stringify({ ...parsePersonalMeta(row.text), favorite }) });
}

export function deletePersonalSound(userId: string, id: string): Promise<void> {
  return deleteDraft(userId, id);
}
