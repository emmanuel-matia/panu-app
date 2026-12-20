import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";

import { useAuth } from "@/hooks/useAuth";
import { saveProfileImage } from "@/lib/profile-media";
import { AVATAR_MIME_TYPES, validateAvatarFile, type ProfileImageKind } from "@/lib/profile-rules";

import { ImageCropper } from "./ImageCropper";

/** Boutons caméra du profil : choisir une photo sur l'appareil, la recadrer, puis l'enregistrer tout de suite. */
export function useProfileImageEditor() {
  const { user, profile, refreshProfile } = useAuth();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<ProfileImageKind>("avatar");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  function pick(next: ProfileImageKind) {
    setKind(next);
    input.current?.click();
  }
  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    event.target.value = "";
    if (!selected) return;
    const problem = validateAvatarFile(selected);
    if (problem) return void toast.error(problem);
    setFile(selected);
  }
  async function save(cropped: File) {
    if (!user || !profile) return;
    setBusy(true);
    try {
      await saveProfileImage(kind, user.id, cropped, kind === "avatar" ? profile.avatar_url : profile.cover_url);
      await refreshProfile();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["public-profile"] }),
        queryClient.invalidateQueries({ queryKey: ["avatar-url"] }),
        queryClient.invalidateQueries({ queryKey: ["posts"] }),
      ]);
      toast.success(kind === "avatar" ? "Photo de profil mise à jour" : "Photo de couverture mise à jour");
      setFile(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "L'enregistrement de la photo a échoué.");
    } finally {
      setBusy(false);
    }
  }

  const element = (
    <>
      <input ref={input} type="file" accept={AVATAR_MIME_TYPES.join(",")} onChange={onChange} className="hidden" aria-hidden="true" tabIndex={-1} />
      <ImageCropper file={file} kind={kind} busy={busy} onCancel={() => setFile(null)} onDone={(cropped) => void save(cropped)} />
    </>
  );
  return { pick, element };
}
