import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { geminiVoice, openaiVoice } from "./ai-media-adapters.server";
import { optionalKey } from "./ai-providers.server";
import { runRouted, type RoutedAttempt } from "./ai-router.server";
import { textAttempts, textCapability, type Chat, type ChatTurn } from "./ai-text.server";
import {
  ASSISTANT_ATTACHMENT_TYPES,
  ASSISTANT_CONTEXT_INFO,
  ASSISTANT_CONTEXTS,
  ASSISTANT_CONVERSATIONS_SHOWN,
  ASSISTANT_HISTORY,
  ASSISTANT_MESSAGE_MAX,
  ASSISTANT_SPEAK_MAX,
  attachmentProblem,
  conversationTitle,
  DICTATION_MAX_BASE64,
  looksLikeWav,
  speakableText,
} from "./assistant-rules";
import { AI_MEDIA_PROMPT_MIN, AI_VOICES } from "./media-rules";
import { withAssistantUsage } from "./assistant.server";

const SYSTEM_PROMPT =
  "Tu es PANU Assistant IA, l'assistant intégré à PANU, une plateforme numérique africaine. Tu aides les membres à comprendre, apprendre et rédiger : " +
  "questions générales, cours, exercices, TP, TFC, mémoires, projets, recherches, lettres, CV et documents professionnels. " +
  "Réponds dans la langue de l'utilisateur (français par défaut), de façon claire et structurée, avec des étapes quand c'est utile. " +
  "Pour les travaux universitaires, explique la démarche et aide à construire le plan et la rédaction. " +
  "N'invente jamais de sources, de citations, de références bibliographiques, de statistiques ni de faits : si tu n'es pas sûr, dis-le " +
  "et indique ce qu'il faut vérifier. Si un document ou une image est joint, base-toi sur son contenu réel. " +
  "Tu accompagnes aussi le membre dans PANU : accueil et fil des publications, Découvrir, bouton « + » pour créer (publications, photos, vidéos, stories), " +
  "directs (LIVE) avec cadeaux, profil, Communication (messages privés, messages vocaux, appels audio et vidéo), PANU MAGIC et le Studio IA " +
  "(création d'images, de vidéos, de voix et de musiques, payée en crédits IA), PANU Coins, PANU SPORT et les Paramètres. " +
  "Tu ne peux ni voir le compte du membre, ni publier, envoyer, acheter ou modifier quoi que ce soit à sa place : tu proposes des textes et des étapes, " +
  "et c'est lui qui agit. Si tu ne connais pas le fonctionnement exact d'un écran de PANU, dis-le au lieu de l'inventer.";

export type AssistantConversation = { id: string; title: string; updatedAt: string };
export type AssistantMessage = { id: number; role: "user" | "assistant"; content: string; attachmentName: string | null; provider: string | null; createdAt: string };

/** Conversations de l'utilisateur, la plus récente d'abord. */
export const listAssistantConversations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AssistantConversation[]> => {
    const { data, error } = await context.supabase
      .from("assistant_conversations")
      .select("id, title, updated_at")
      .order("updated_at", { ascending: false })
      .limit(ASSISTANT_CONVERSATIONS_SHOWN);
    if (error) throw new Error("Conversations indisponibles. Réessayez.");
    return (data ?? []).map((c) => ({ id: c.id, title: c.title, updatedAt: c.updated_at }));
  });

/** Messages d'une conversation de l'utilisateur. */
export const getAssistantMessages = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ conversationId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<AssistantMessage[]> => {
    const { data: rows, error } = await context.supabase
      .from("assistant_messages")
      .select("id, role, content, attachment_name, provider, created_at")
      .eq("conversation_id", data.conversationId)
      .order("id", { ascending: true })
      .limit(400);
    if (error) throw new Error("Conversation indisponible. Réessayez.");
    return (rows ?? []).map((m) => ({
      id: m.id,
      role: m.role === "assistant" ? "assistant" : "user",
      content: m.content,
      attachmentName: m.attachment_name,
      provider: m.provider,
      createdAt: m.created_at,
    }));
  });

/**
 * Envoie une question à PANU Assistant IA. Aucun crédit n'est débité : la demande est comptée dans les limites d'usage du membre.
 * Les derniers échanges sont relus pour garder le fil ; la pièce jointe est analysée mais jamais enregistrée.
 */
export const sendAssistantMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        conversationId: z.string().uuid().optional(),
        /** Rubrique de PANU d'où le membre écrit : oriente la réponse, n'est pas enregistrée. */
        context: z.enum(ASSISTANT_CONTEXTS).optional(),
        message: z.string().trim().min(1).max(ASSISTANT_MESSAGE_MAX),
        attachment: z
          .object({
            name: z.string().trim().min(1).max(120),
            mime: z.enum(ASSISTANT_ATTACHMENT_TYPES),
            data: z.string().min(1).max(5_700_000).regex(/^[A-Za-z0-9+/]+=*$/),
          })
          .optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<{ conversationId: string; reply: string; provider: string }> => {
    const { supabase, userId } = context;
    if (data.attachment) {
      const problem = attachmentProblem(data.attachment.mime, Math.floor((data.attachment.data.length * 3) / 4));
      if (problem) throw new Error(problem);
    }
    let history: ChatTurn[] = [];
    if (data.conversationId) {
      // La lecture passe par les droits de l'utilisateur : une conversation d'un autre compte est introuvable.
      const { data: owned } = await supabase.from("assistant_conversations").select("id").eq("id", data.conversationId).maybeSingle();
      if (!owned) throw new Error("Conversation introuvable.");
      const { data: rows } = await supabase
        .from("assistant_messages")
        .select("role, content")
        .eq("conversation_id", data.conversationId)
        .order("id", { ascending: false })
        .limit(ASSISTANT_HISTORY);
      history = (rows ?? [])
        .reverse()
        .map((m) => ({ role: m.role === "assistant" ? ("assistant" as const) : ("user" as const), content: m.content.slice(0, 6000) }));
    }
    const hint = ASSISTANT_CONTEXT_INFO[data.context ?? "general"].hint;
    const chat: Chat = {
      system: hint ? `${SYSTEM_PROMPT} ${hint}` : SYSTEM_PROMPT,
      user: data.message,
      history,
      ...(data.attachment ? { attachment: { mime: data.attachment.mime, data: data.attachment.data } } : {}),
    };
    return withAssistantUsage(userId, "message", data.message.length, async (tier) => {
      const { provider, result } = await runRouted(textCapability(chat), "L'Assistant IA", textAttempts(chat, { geminiFirst: tier }));
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      let conversationId = data.conversationId;
      if (!conversationId) {
        const { data: created, error } = await supabaseAdmin
          .from("assistant_conversations")
          .insert({ user_id: userId, title: conversationTitle(data.message) })
          .select("id")
          .single();
        if (error || !created) {
          console.error(error);
          throw new Error("La réponse n'a pas pu être enregistrée. Réessayez.");
        }
        conversationId = created.id;
      }
      const { error: saveError } = await supabaseAdmin.from("assistant_messages").insert([
        { conversation_id: conversationId, user_id: userId, role: "user", content: data.message, attachment_name: data.attachment?.name ?? null },
        { conversation_id: conversationId, user_id: userId, role: "assistant", content: result, provider },
      ]);
      if (saveError) {
        console.error(saveError);
        throw new Error("La réponse n'a pas pu être enregistrée. Réessayez.");
      }
      await supabaseAdmin.from("assistant_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
      return { value: { conversationId, reply: result, provider }, provider, charsOut: result.length };
    });
  });

/**
 * Dictée : transcrit la question enregistrée au micro. Aucun crédit : comptée dans les limites d'usage de l'assistant.
 * Le son est lu par Gemini puis oublié : il n'est jamais enregistré par PANU.
 */
export const transcribeDictation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ audio: z.string().min(100).max(DICTATION_MAX_BASE64).regex(/^[A-Za-z0-9+/]+=*$/).refine(looksLikeWav, "Enregistrement illisible.") })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<{ text: string }> => {
    const chat: Chat = {
      system:
        "Tu es un outil de transcription. Tu écris mot à mot ce qui est dit dans l'enregistrement, dans la langue parlée, " +
        "sans commentaire, sans traduction et sans répondre à la question. Si rien n'est audible, réponds par une chaîne vide.",
      user: "Transcris cet enregistrement.",
      attachment: { mime: "audio/wav", data: data.audio },
    };
    return withAssistantUsage(context.userId, "dictation", 0, async () => {
      const { provider, result } = await runRouted("vision", "La dictée", textAttempts(chat));
      return { value: { text: result.slice(0, ASSISTANT_MESSAGE_MAX) }, provider, charsOut: result.length };
    });
  });

/** Supprime une conversation de l'utilisateur et tous ses messages. */
export const deleteAssistantConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ conversationId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("assistant_conversations").delete().eq("id", data.conversationId);
    if (error) throw new Error("Suppression impossible. Réessayez.");
    return { ok: true as const };
  });

/** Renomme une conversation de l'utilisateur. */
export const renameAssistantConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ conversationId: z.string().uuid(), title: z.string().trim().min(1).max(80) }).parse(input))
  .handler(async ({ data, context }) => {
    // La lecture passe par les droits de l'utilisateur : seule sa propre conversation est trouvée, puis renommée par le serveur.
    const { data: owned } = await context.supabase.from("assistant_conversations").select("id").eq("id", data.conversationId).maybeSingle();
    if (!owned) throw new Error("Conversation introuvable.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("assistant_conversations")
      .update({ title: data.title.replace(/\s+/g, " ") })
      .eq("id", data.conversationId)
      .eq("user_id", context.userId);
    if (error) throw new Error("Le nom n'a pas pu être enregistré. Réessayez.");
    return { ok: true as const };
  });

/**
 * Lit à voix haute une réponse enregistrée de l'assistant. Gratuit, compté dans les limites d'usage.
 * Seul un message de l'assistant appartenant au membre peut être lu : aucun texte libre n'est accepté, et le son n'est pas conservé.
 */
export const speakAssistantReply = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ messageId: z.number().int().positive() }).parse(input))
  .handler(async ({ data, context }): Promise<{ audio: string; mime: string }> => {
    const { data: row } = await context.supabase.from("assistant_messages").select("content, role").eq("id", data.messageId).maybeSingle();
    if (!row || row.role !== "assistant") throw new Error("Réponse introuvable.");
    const text = speakableText(row.content, ASSISTANT_SPEAK_MAX);
    if (text.length < AI_MEDIA_PROMPT_MIN) throw new Error("Cette réponse est trop courte pour être lue.");
    const voiceId = AI_VOICES[0].id;
    const gemini = optionalKey("GEMINI_API_KEY");
    const openai = optionalKey("OPENAI_API_KEY");
    const attempts: RoutedAttempt<{ bytes: ArrayBuffer; mime: string }>[] = [
      ...(gemini ? [{ id: "gemini" as const, provider: "Gemini", run: () => geminiVoice(gemini, text, voiceId) }] : []),
      ...(openai ? [{ id: "openai" as const, provider: "OpenAI", run: () => openaiVoice(openai, text, voiceId) }] : []),
    ];
    return withAssistantUsage(context.userId, "voice", text.length, async () => {
      const { provider, result } = await runRouted("voice", "La lecture à voix haute", attempts);
      const bytes = new Uint8Array(result.bytes);
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return { value: { audio: btoa(binary), mime: result.mime }, provider, charsOut: 0 };
    });
  });
