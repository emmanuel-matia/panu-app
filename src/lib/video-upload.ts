import * as tus from "tus-js-client";

import { supabase } from "@/integrations/supabase/client";

/**
 * Envoie un fichier dans le stockage « videos » en suivant la progression.
 * (Le client standard ne fournit pas la progression, d'où l'envoi direct.)
 */
export async function uploadVideoWithProgress(
  path: string,
  file: Blob,
  contentType: string,
  onProgress: (percent: number) => void,
  maxLabel = "200 Mo",
): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Session expirée : reconnectez-vous pour publier.");

  const baseUrl = import.meta.env["VITE_SUPABASE_URL"] as string;
  const apiKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string;
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${baseUrl}/storage/v1/object/videos/${encodedPath}`);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("apikey", apiKey);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.setRequestHeader("cache-control", "3600");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
        return;
      }
      let message = "L'envoi de la vidéo a échoué.";
      try {
        const body = JSON.parse(xhr.responseText) as { message?: string; statusCode?: string };
        if (body.statusCode === "413" || /size/i.test(body.message ?? "")) {
          message = `Vidéo trop lourde pour le stockage : ${maxLabel} maximum.`;
        }
      } catch {
        // réponse non JSON : on garde le message générique
      }
      reject(new Error(message));
    };
    xhr.onerror = () => reject(new Error("Connexion interrompue pendant l'envoi. Réessayez."));
    xhr.send(file);
  });
}


const RESUME_KEY = "panu-upload-resume:";

/**
 * Envoi par morceaux avec reprise : un transfert coupé repart du dernier morceau reçu, même après
 * avoir quitté l'écran. Le chemin de stockage est gardé avec la trace de reprise, pour que la reprise
 * et la publication parlent du même fichier. Renvoie le chemin réellement utilisé.
 */
export async function uploadVideoResumable(
  file: File,
  contentType: string,
  makePath: () => string,
  onProgress: (percent: number) => void,
): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Session expirée : reconnectez-vous pour publier.");
  const baseUrl = import.meta.env["VITE_SUPABASE_URL"] as string;
  const apiKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string;
  const mark = `${RESUME_KEY}${data.session?.user.id}:${file.name}:${file.size}:${file.lastModified}`;
  const remembered = window.localStorage.getItem(mark);
  let path = remembered ?? makePath();

  const attempt = (resume: boolean) => new Promise<void>((resolve, reject) => {
    const upload = new tus.Upload(file, {
      endpoint: `${baseUrl}/storage/v1/upload/resumable`,
      retryDelays: [0, 2000, 5000, 10000, 20000],
      headers: { authorization: `Bearer ${token}`, apikey: apiKey, "x-upsert": "false" },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      fingerprint: async () => mark,
      metadata: { bucketName: "videos", objectName: path, contentType, cacheControl: "3600" },
      chunkSize: 6 * 1024 * 1024,
      onProgress: (sent, total) => { if (total) onProgress(Math.min(99, Math.round((sent / total) * 100))); },
      onSuccess: () => { window.localStorage.removeItem(mark); onProgress(100); resolve(); },
      onError: (error) => reject(error),
    });
    void upload.findPreviousUploads().then((previous) => {
      const last = resume ? previous[0] : undefined;
      if (last) upload.resumeFromPreviousUpload(last);
      upload.start();
    }).catch(reject);
  });

  try {
    window.localStorage.setItem(mark, path);
    await attempt(Boolean(remembered));
  } catch (error) {
    const status = (error as tus.DetailedError).originalResponse?.getStatus?.() ?? 0;
    if (status === 413) throw new Error("Vidéo trop lourde pour le stockage : 200 Mo maximum.");
    if (status === 401 || status === 403) throw new Error("Session expirée : reconnectez-vous pour publier.");
    if (status === 409 || status === 404 || status === 410) {
      // Trace de reprise périmée (fichier déjà envoyé ou transfert expiré) : nouvel envoi complet sous un nouveau chemin.
      window.localStorage.removeItem(mark);
      path = makePath();
      window.localStorage.setItem(mark, path);
      try { await attempt(false); } catch { throw new Error("Connexion interrompue pendant l'envoi. Appuyez sur « Reprendre l'envoi »."); }
    } else {
      throw new Error("Connexion interrompue pendant l'envoi. Appuyez sur « Reprendre l'envoi » : le transfert repartira d'où il s'est arrêté.");
    }
  }
  return path;
}
