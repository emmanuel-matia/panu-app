import { supabase } from "@/integrations/supabase/client";

import { uploadImageTarget } from "./data-saver-rules";
import { compressImage } from "./image-compress";
import { avatarStoragePath, coverStoragePath, type ProfileImageKind } from "./profile-rules";

/** Envoie une photo de profil ou de couverture (compressée) dans le dossier du membre et renvoie son chemin. */
export async function uploadProfileImage(kind: ProfileImageKind, userId: string, original: File): Promise<string> {
  const rawPath = (kind === "avatar" ? avatarStoragePath : coverStoragePath)(userId, original.type, Date.now());
  const file = await compressImage(original, uploadImageTarget("balanced"));
  const ext = file.type === "image/webp" ? "webp" : file.type === "image/jpeg" ? "jpg" : null;
  const path = ext && file !== original ? rawPath.replace(/\.[^./]+$/, "." + ext) : rawPath;
  const upload = await supabase.storage.from("avatars").upload(path, file, { contentType: file.type, upsert: false });
  if (upload.error) throw new Error("L'envoi de la photo a échoué. Réessayez.");
  return path;
}

/** Supprime l'ancienne photo une fois la nouvelle enregistrée sur le profil. */
export async function removeProfileImage(path: string | null | undefined, keep: string | null | undefined) {
  if (path && path !== keep && !path.startsWith("http")) await supabase.storage.from("avatars").remove([path]);
}

/** Remplace directement la photo de profil ou la couverture du membre connecté. */
export async function saveProfileImage(kind: ProfileImageKind, userId: string, file: File, previous: string | null) {
  const path = await uploadProfileImage(kind, userId, file);
  const { error } = await supabase.from("profiles").update(kind === "avatar" ? { avatar_url: path } : { cover_url: path }).eq("id", userId);
  if (error) {
    await supabase.storage.from("avatars").remove([path]);
    throw new Error("L'enregistrement de la photo a échoué. Réessayez.");
  }
  await removeProfileImage(previous, path);
}
