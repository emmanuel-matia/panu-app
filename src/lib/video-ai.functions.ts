import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { FAL_KEY_NAMES, optionalKey, providerError, requireProviderKey } from "./ai-providers.server";
import { uploadMagichourImage } from "./ai-magichour.server";
import { runRouted } from "./ai-router.server";
import { refundCredits, withCredits } from "./credits.server";
import {
  pollGeminiVideo,
  pollMagichourVideo,
  pollOpenrouterVideo,
  startGeminiVideo,
  startMagichourVideo,
  startOpenrouterVideo,
  type VideoPoll,
} from "./ai-video-adapters.server";
import { AI_PROVIDER_KEYS } from "./ai-routing-rules";
import { AI_DURATIONS, AI_PROMPT_MAX, AI_PROMPT_MIN, PIXVERSE_JOB_PREFIX, videoJobProvider } from "./video-rules";
import { toBrowserUrl } from "./supabase-public.server";
import { assertOwnPhotoPath, deleteInputPhoto, loadRunnableTemplate, readInputPhoto, recordTemplateUse } from "./templates.server";
import { AI_CREDIT_COSTS } from "./credits";

/**
 * Génération vidéo : le moteur central essaie les fournisseurs vidéo actifs dans l'ordre choisi par le fondateur
 * (Magic Hour, puis Google Gemini et OpenRouter ; Fal.ai et PixVerse seulement s'ils sont réactivés). Le suivi d'une vidéo déjà lancée
 * reste possible même si son fournisseur est désactivé ensuite.
 * Le fournisseur est mémorisé dans l'identifiant de tâche : `gm_<id>` Gemini, `or_<id>` OpenRouter, `px_<id>` PixVerse, `mh_<id>` Magic Hour,
 * identifiant Fal sinon.
 */
const FAL_QUEUE_URL = "https://queue.fal.run";
const VIDEO_MODEL = "fal-ai/kling-video/v2.5-turbo/pro/text-to-video";
const VIDEO_IMAGE_MODEL = "fal-ai/kling-video/v2.5-turbo/pro/image-to-video";
/** Les URL de suivi utilisent l'identifiant racine du modèle. */
const VIDEO_APP = "fal-ai/kling-video";
const PIXVERSE_URL = "https://app-api.pixverse.ai/openapi/v2";
const PIXVERSE_MODEL = "v5";
const PIXVERSE_PREFIX = PIXVERSE_JOB_PREFIX;
const REQUEST_ID = /^[A-Za-z0-9_-]{1,100}$/;
const PIXVERSE_ID = /^px_\d{1,30}$/;

export type AiVideoStatus =
  | { status: "queued" | "in_progress"; progress: number | null; provider: string; queuePosition: number | null }
  | { status: "completed"; videoPath: string; videoUrl: string; provider: string }
  | { status: "failed"; error: string };

type PixverseBody<T> = { ErrCode?: number; ErrMsg?: string; Error?: { Type?: string; Message?: string }; Resp?: T | null };

/** Appel PixVerse : en-têtes API-KEY + Ai-trace-id unique, réponse `{ ErrCode, ErrMsg, Resp }`. */
async function pixverse<T>(key: string, path: string, init?: { method: "POST"; body: unknown }): Promise<T> {
  const response = await fetch(`${PIXVERSE_URL}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      "API-KEY": key,
      "Ai-trace-id": crypto.randomUUID(),
      ...(init ? { "Content-Type": "application/json" } : {}),
    },
    ...(init ? { body: JSON.stringify(init.body) } : {}),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw await providerError("PixVerse", response);
  const body = (await response.json()) as PixverseBody<T>;
  if (body.ErrCode !== 0 || !body.Resp) {
    console.error(`[PixVerse] ${body.ErrCode}: ${body.ErrMsg}`);
    if (body.Error?.Type === "INSUFFICIENT_CREDITS" || /balance|credit/i.test(body.ErrMsg ?? "")) {
      throw new Error("PixVerse : solde de crédits insuffisant sur votre compte PixVerse.");
    }
    throw new Error(`PixVerse a refusé la demande. ${body.ErrMsg ?? ""}`.trim());
  }
  return body.Resp;
}

async function startFal(
  key: string,
  prompt: string,
  duration: number,
  aspectRatio: string,
  imageUrl?: string,
): Promise<string> {
  const response = await fetch(`${FAL_QUEUE_URL}/${imageUrl ? VIDEO_IMAGE_MODEL : VIDEO_MODEL}`, {
    method: "POST",
    headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(
      imageUrl
        ? { prompt, image_url: imageUrl, duration: String(duration) }
        : { prompt, duration: String(duration), aspect_ratio: aspectRatio },
    ),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw await providerError("Fal.ai", response);
  const job = (await response.json()) as { request_id?: string };
  if (!job.request_id || !REQUEST_ID.test(job.request_id) || job.request_id.startsWith(PIXVERSE_PREFIX)) {
    throw new Error("Fal.ai n'a pas renvoyé d'identifiant de génération.");
  }
  return job.request_id;
}

async function startPixverse(key: string, prompt: string, duration: number, aspectRatio: string): Promise<string> {
  const resp = await pixverse<{ video_id?: number }>(key, "/video/text/generate", {
    method: "POST",
    body: {
      model: PIXVERSE_MODEL,
      prompt,
      // PixVerse v5 accepte 5 ou 8 secondes.
      duration: duration > 5 ? 8 : 5,
      quality: "540p",
      aspect_ratio: aspectRatio,
    },
  });
  if (!resp.video_id) throw new Error("PixVerse n'a pas renvoyé d'identifiant de génération.");
  return `${PIXVERSE_PREFIX}${resp.video_id}`;
}

/** PixVerse à partir d'une photo : envoi de l'image puis génération. */
async function startPixverseFromPhoto(
  key: string,
  prompt: string,
  duration: number,
  photo: { bytes: ArrayBuffer; mime: string },
): Promise<string> {
  const form = new FormData();
  form.append("image", new Blob([photo.bytes], { type: photo.mime }), "photo.jpg");
  const upload = await fetch(`${PIXVERSE_URL}/image/upload`, {
    method: "POST",
    headers: { "API-KEY": key, "Ai-trace-id": crypto.randomUUID() },
    body: form,
    signal: AbortSignal.timeout(30_000),
  });
  if (!upload.ok) throw await providerError("PixVerse", upload);
  const uploaded = (await upload.json()) as PixverseBody<{ img_id?: number }>;
  if (uploaded.ErrCode !== 0 || !uploaded.Resp?.img_id) {
    if (/balance|credit/i.test(uploaded.ErrMsg ?? "")) throw new Error("PixVerse : solde de crédits insuffisant sur votre compte PixVerse.");
    throw new Error(`PixVerse a refusé la photo. ${uploaded.ErrMsg ?? ""}`.trim());
  }
  const resp = await pixverse<{ video_id?: number }>(key, "/video/img/generate", {
    method: "POST",
    body: { model: PIXVERSE_MODEL, prompt, duration: duration > 5 ? 8 : 5, quality: "540p", img_id: uploaded.Resp.img_id },
  });
  if (!resp.video_id) throw new Error("PixVerse n'a pas renvoyé d'identifiant de génération.");
  return `${PIXVERSE_PREFIX}${resp.video_id}`;
}

const VIDEO_PROVIDER_LABELS = { gemini: "Google Gemini", openrouter: "OpenRouter", pixverse: "PixVerse", magichour: "Magic Hour", fal: "Fal.ai" } as const;

function providerOf(jobId: string) {
  return VIDEO_PROVIDER_LABELS[videoJobProvider(jobId)];
}

/** Le fondateur voit la raison exacte d'un échec (clé refusée, crédits insuffisants) ; les membres gardent un message général. */
async function callerIsFounder(context: { supabase: { rpc: (fn: "is_founder", args: { _uid: string }) => PromiseLike<{ data: boolean | null }> }; userId: string }) {
  const { data } = await context.supabase.rpc("is_founder", { _uid: context.userId });
  return data === true;
}

/** Photo source temporaire d'une vidéo « image vers vidéo » (même dossier privé que les modèles). */
const INPUT_PHOTO_PATH = /^[0-9a-f-]{36}\/input-[0-9]{10,16}-[a-z0-9]{4,12}\.jpg$/;

/**
 * Lance une génération vidéo par IA pour l'utilisateur connecté : à partir d'un texte, ou d'une photo
 * qu'il vient d'envoyer dans son dossier privé (`photoPath`), animée selon sa description.
 */
export const startAiVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        prompt: z.string().trim().min(AI_PROMPT_MIN).max(AI_PROMPT_MAX),
        duration: z.union([z.literal(AI_DURATIONS[0]), z.literal(AI_DURATIONS[1])]),
        aspectRatio: z.enum(["9:16", "16:9"]),
        photoPath: z.string().max(200).regex(INPUT_PHOTO_PATH).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<{ jobId: string; provider: string }> => {
    const photoPath = data.photoPath;
    if (photoPath) assertOwnPhotoPath(context.userId, photoPath);
    const fal = optionalKey(...FAL_KEY_NAMES);
    const px = optionalKey("PIXVERSE_API_KEY");
    const openrouter = optionalKey("OPENROUTER_API_KEY");
    const gemini = optionalKey("GEMINI_API_KEY");
    const magichour = optionalKey(...AI_PROVIDER_KEYS.magichour);
    const detailed = await callerIsFounder(context);
    try {
      return await withCredits(context, "video", async () => {
        let signedPhoto: string | undefined;
        if (photoPath) {
          const { data: s, error } = await context.supabase.storage.from("ai-images").createSignedUrl(photoPath, 60 * 60 * 6);
          if (error || !s) throw new Error("Photo introuvable. Choisissez-la à nouveau.");
          signedPhoto = s.signedUrl;
        }
        const attempts = [
          ...(magichour
            ? [
                {
                  id: "magichour" as const,
                  // Avec une photo : elle est d'abord envoyée chez Magic Hour, puis animée.
                  run: async () =>
                    startMagichourVideo(
                      magichour,
                      data.prompt,
                      data.duration,
                      data.aspectRatio,
                      photoPath ? await uploadMagichourImage(magichour, await readInputPhoto(context, photoPath)) : undefined,
                    ),
                },
              ]
            : []),
          ...(gemini
            ? [
                {
                  id: "gemini" as const,
                  run: async () =>
                    startGeminiVideo(
                      gemini,
                      data.prompt,
                      data.duration,
                      data.aspectRatio,
                      photoPath ? await readInputPhoto(context, photoPath) : undefined,
                    ),
                },
              ]
            : []),
          ...(openrouter
            ? [
                {
                  id: "openrouter" as const,
                  run: () => startOpenrouterVideo(openrouter, data.prompt, data.duration, data.aspectRatio, signedPhoto),
                },
              ]
            : []),
          ...(fal
            ? [{ id: "fal" as const, provider: "Fal.ai", run: () => startFal(fal, data.prompt, data.duration, data.aspectRatio, signedPhoto) }]
            : []),
          ...(px
            ? [
                {
                  id: "pixverse" as const,
                  provider: "PixVerse",
                  run: async () =>
                    photoPath
                      ? startPixverseFromPhoto(px, data.prompt, data.duration, await readInputPhoto(context, photoPath))
                      : startPixverse(px, data.prompt, data.duration, data.aspectRatio),
                },
              ]
            : []),
        ];
        const { provider, result: externalId } = await runRouted("video", "La génération vidéo", attempts, { detailed });
        const jobId = await insertVideoJob({
          userId: context.userId,
          externalId,
          prompt: data.prompt,
          creditCost: AI_CREDIT_COSTS.video,
          ...(photoPath ? { inputPath: photoPath } : {}),
        });
        return { jobId, provider };
      });
    } catch (e) {
      // Échec avant la création de la tâche : la photo temporaire n'a plus d'utilité.
      await deleteInputPhoto(context, photoPath);
      throw e;
    }
  });

/** Les tâches vidéo sont créées par le serveur uniquement (le navigateur n'a plus le droit d'en écrire). */
async function insertVideoJob(job: {
  userId: string;
  externalId: string;
  prompt: string;
  creditCost: number;
  templateId?: string;
  inputPath?: string;
}): Promise<string> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: row, error } = await supabaseAdmin
    .from("video_jobs")
    .insert({
      user_id: job.userId,
      gateway_job_id: job.externalId,
      prompt: job.prompt,
      status: "queued",
      credit_cost: job.creditCost,
      template_id: job.templateId ?? null,
      input_path: job.inputPath ?? null,
    })
    .select("id")
    .single();
  if (error || !row) {
    console.error(error);
    throw new Error("La génération a démarré mais n'a pas pu être enregistrée.");
  }
  return row.id;
}

/**
 * Lance la vidéo d'un modèle PANU (texte ou photo). Le modèle est relu en base : le navigateur n'envoie
 * que les réponses du formulaire. Crédits débités au lancement et rendus (montant exact) si la vidéo échoue.
 */
export const startTemplateVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(60),
        inputs: z.record(z.string().max(100), z.string().max(700)),
        photoPath: z.string().max(200).optional(),
        duration: z.union([z.literal(AI_DURATIONS[0]), z.literal(AI_DURATIONS[1])]).optional(),
        aspectRatio: z.enum(["9:16", "16:9"]).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<{ jobId: string; provider: string }> => {
    const t = await loadRunnableTemplate(context, data.slug, data.inputs);
    if (t.kind !== "video") throw new Error("Ce modèle ne crée pas de vidéo.");
    if (t.inputKind === "photo") {
      if (!data.photoPath) throw new Error("Ajoutez une photo pour utiliser ce modèle.");
      assertOwnPhotoPath(context.userId, data.photoPath);
    }
    const duration = data.duration ?? t.settings.duration ?? 5;
    const aspect = data.aspectRatio ?? t.settings.aspect ?? "9:16";
    const fal = optionalKey(...FAL_KEY_NAMES);
    const px = optionalKey("PIXVERSE_API_KEY");
    const openrouter = optionalKey("OPENROUTER_API_KEY");
    const gemini = optionalKey("GEMINI_API_KEY");
    const magichour = optionalKey(...AI_PROVIDER_KEYS.magichour);
    const photoPath = t.inputKind === "photo" ? (data.photoPath as string) : undefined;
    try {
      return await withCredits(
        context,
        "video",
        async () => {
          let signedPhoto: string | undefined;
          if (photoPath) {
            const { data: s, error } = await context.supabase.storage.from("ai-images").createSignedUrl(photoPath, 60 * 60 * 6);
            if (error || !s) throw new Error("Photo introuvable. Choisissez-la à nouveau.");
            signedPhoto = s.signedUrl;
          }
          const attempts = [
            ...(magichour
              ? [
                  {
                    id: "magichour" as const,
                    // Modèle avec photo : la photo est d'abord envoyée chez Magic Hour, puis animée.
                    run: async () =>
                      startMagichourVideo(
                        magichour,
                        t.prompt,
                        duration,
                        aspect,
                        photoPath ? await uploadMagichourImage(magichour, await readInputPhoto(context, photoPath)) : undefined,
                      ),
                  },
                ]
              : []),
            ...(gemini
              ? [
                  {
                    id: "gemini" as const,
                    run: async () =>
                      startGeminiVideo(gemini, t.prompt, duration, aspect, photoPath ? await readInputPhoto(context, photoPath) : undefined),
                  },
                ]
              : []),
            ...(openrouter
              ? [{ id: "openrouter" as const, run: () => startOpenrouterVideo(openrouter, t.prompt, duration, aspect, signedPhoto) }]
              : []),
            ...(fal ? [{ id: "fal" as const, provider: "Fal.ai", run: () => startFal(fal, t.prompt, duration, aspect, signedPhoto) }] : []),
            ...(px
              ? [
                  {
                    id: "pixverse" as const,
                    provider: "PixVerse",
                    run: async () =>
                      photoPath
                        ? startPixverseFromPhoto(px, t.prompt, duration, await readInputPhoto(context, photoPath))
                        : startPixverse(px, t.prompt, duration, aspect),
                  },
                ]
              : []),
          ];
          const { provider, result: externalId } = await runRouted("video", "La génération vidéo", attempts);
          const jobId = await insertVideoJob({
            userId: context.userId,
            externalId,
            prompt: t.summary,
            creditCost: t.cost,
            templateId: t.id,
            ...(photoPath ? { inputPath: photoPath } : {}),
          });
          return { jobId, provider };
        },
        t.cost,
      );
    } catch (e) {
      // Échec avant la création de la tâche : la photo temporaire n'a plus d'utilité.
      await deleteInputPhoto(context, photoPath);
      throw e;
    }
  });

type Poll = VideoPoll;

async function pollFal(requestId: string): Promise<Poll> {
  const key = requireProviderKey(FAL_KEY_NAMES, "La génération vidéo (Fal.ai)");
  const base = `${FAL_QUEUE_URL}/${VIDEO_APP}/requests/${requestId}`;
  const statusRes = await fetch(`${base}/status`, { headers: { Authorization: `Key ${key}` } });
  if (statusRes.status === 404) return { state: "failed", message: "Génération introuvable chez Fal.ai." };
  if (!statusRes.ok) throw await providerError("Fal.ai", statusRes);
  const job = (await statusRes.json()) as {
    status?: "IN_QUEUE" | "IN_PROGRESS" | "COMPLETED";
    queue_position?: number;
  };
  if (job.status !== "COMPLETED") {
    return {
      state: job.status === "IN_PROGRESS" ? "in_progress" : "queued",
      queuePosition: typeof job.queue_position === "number" ? job.queue_position : null,
    };
  }
  const resultRes = await fetch(base, { headers: { Authorization: `Key ${key}` } });
  if (!resultRes.ok) return { state: "failed", message: (await providerError("Fal.ai", resultRes)).message };
  const result = (await resultRes.json()) as { video?: { url?: string } };
  const url = result.video?.url;
  if (!url?.startsWith("https://")) return { state: "failed", message: "Fal.ai n'a renvoyé aucune vidéo." };
  return { state: "done", url };
}

async function pollPixverse(jobId: string): Promise<Poll> {
  const key = requireProviderKey("PIXVERSE_API_KEY", "La génération vidéo (PixVerse)");
  const resp = await pixverse<{ status?: number; url?: string }>(
    key,
    `/video/result/${jobId.slice(PIXVERSE_PREFIX.length)}`,
  );
  // 1 = terminée, 5 = en cours, 7 = refusée par la modération, 8 = échec.
  if (resp.status === 1) {
    if (!resp.url?.startsWith("https://")) return { state: "failed", message: "PixVerse n'a renvoyé aucune vidéo." };
    return { state: "done", url: resp.url };
  }
  if (resp.status === 7) return { state: "failed", message: "PixVerse a refusé ce contenu (modération)." };
  if (resp.status === 8) return { state: "failed", message: "PixVerse n'a pas pu générer cette vidéo." };
  return { state: "in_progress", queuePosition: null };
}

/** Suit une génération ; à la fin, enregistre la vidéo dans le stockage de l'utilisateur. */
export const checkAiVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ jobId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<AiVideoStatus> => {
    const { supabase, userId } = context;
    const { data: row, error } = await supabase
      .from("video_jobs")
      .select("id, gateway_job_id, status, video_path, error, credit_cost, template_id, input_path")
      .eq("id", data.jobId)
      .maybeSingle();
    if (error || !row) throw new Error("Génération introuvable.");
    const provider = providerOf(row.gateway_job_id);

    const signed = async (path: string) => {
      const { data: s, error: e } = await supabase.storage.from("videos").createSignedUrl(path, 60 * 60 * 6);
      if (e || !s) throw new Error("Vidéo enregistrée mais impossible de l'afficher.");
      return toBrowserUrl(s.signedUrl);
    };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const cleanupInput = () => deleteInputPhoto(context, row.input_path);
    const fail = async (message: string): Promise<AiVideoStatus> => {
      // Le passage à « failed » est atomique : seul l'appel qui change réellement le statut rembourse (jamais deux fois).
      const { data: changed } = await supabaseAdmin
        .from("video_jobs")
        .update({ status: "failed", error: message })
        .eq("id", row.id)
        .not("status", "in", "(failed,completed)")
        .select("id");
      if (changed && changed.length > 0) await refundCredits(userId, "video", row.credit_cost ?? AI_CREDIT_COSTS.video);
      await cleanupInput();
      return { status: "failed", error: `${message} Vos crédits ont été rendus.` };
    };

    if (row.status === "completed" && row.video_path) {
      return { status: "completed", videoPath: row.video_path, videoUrl: await signed(row.video_path), provider };
    }
    if (row.status === "failed") {
      return { status: "failed", error: row.error ?? "La génération a échoué." };
    }
    // L'identifiant n'est jamais injecté tel quel dans une URL sans vérification.
    const source = videoJobProvider(row.gateway_job_id);
    if (source === "pixverse" ? !PIXVERSE_ID.test(row.gateway_job_id) : source === "fal" && !REQUEST_ID.test(row.gateway_job_id)) {
      return fail(`Génération introuvable chez ${provider}.`);
    }

    const poll =
      source === "gemini"
        ? await pollGeminiVideo(requireProviderKey("GEMINI_API_KEY", "La génération vidéo (Google Gemini)"), row.gateway_job_id)
        : source === "openrouter"
        ? await pollOpenrouterVideo(requireProviderKey("OPENROUTER_API_KEY", "La génération vidéo (OpenRouter)"), row.gateway_job_id)
        : source === "magichour"
          ? await pollMagichourVideo(requireProviderKey(AI_PROVIDER_KEYS.magichour, "La génération vidéo (Magic Hour)"), row.gateway_job_id)
        : source === "pixverse"
          ? await pollPixverse(row.gateway_job_id)
          : await pollFal(row.gateway_job_id);
    if (poll.state === "failed") return fail(poll.message);
    if (poll.state !== "done") {
      if (poll.state !== row.status) {
        await supabaseAdmin.from("video_jobs").update({ status: poll.state }).eq("id", row.id);
      }
      return { status: poll.state, progress: poll.progress ?? null, provider, queuePosition: poll.queuePosition };
    }

    // On copie tout de suite la vidéo chez nous : le lien du fournisseur peut expirer.
    let bytes: ArrayBuffer;
    if ("bytes" in poll) {
      bytes = poll.bytes;
    } else {
      const contentRes = await fetch(poll.url, poll.headers ? { headers: poll.headers } : undefined);
      if (!contentRes.ok) throw new Error("Vidéo générée mais téléchargement impossible. Réessayez.");
      bytes = await contentRes.arrayBuffer();
    }

    const path = `${userId}/ai-${row.id}.mp4`;
    const upload = await supabase.storage.from("videos").upload(path, bytes, { contentType: "video/mp4", upsert: false });
    if (upload.error && !/exists|duplicate/i.test(upload.error.message)) {
      console.error(upload.error);
      throw new Error("Vidéo générée mais impossible de l'enregistrer. Réessayez.");
    }
    const { data: done } = await supabaseAdmin
      .from("video_jobs")
      .update({ status: "completed", video_path: path })
      .eq("id", row.id)
      .neq("status", "completed")
      .select("id");
    // Compteur du modèle : une seule fois par vidéo réussie.
    if (done && done.length > 0 && row.template_id) await recordTemplateUse(row.template_id, userId, row.id);
    await cleanupInput();
    return { status: "completed", videoPath: path, videoUrl: await signed(path), provider };
  });

/** Dernière génération vidéo encore en cours (pour reprendre le suivi après un rechargement). */
export const latestRunningAiVideo = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ jobId: string; prompt: string; createdAt: string } | null> => {
    const { data } = await context.supabase
      .from("video_jobs")
      .select("id, prompt, created_at, status")
      .in("status", ["queued", "in_progress"])
      .gt("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return data ? { jobId: data.id, prompt: data.prompt, createdAt: data.created_at } : null;
  });
