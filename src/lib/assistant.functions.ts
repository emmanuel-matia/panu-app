import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { runRouted } from "./ai-router.server";
import { textAttempts, textCapability, type Chat, type ChatTurn } from "./ai-text.server";
import {
  ASSISTANT_ATTACHMENT_TYPES,
  ASSISTANT_CONVERSATIONS_SHOWN,
  ASSISTANT_HISTORY,
  ASSISTANT_MESSAGE_MAX,
  attachmentProblem,
  conversationTitle,
  DICTATION_MAX_BASE64,
  looksLikeWav,
} from "./assistant-rules";
import { withCredits } from "./credits.server";

const SYSTEM_PROMPT =
  "Tu es l'Assistant IA de PANU, une plateforme numérique africaine. Tu aides les membres à comprendre, apprendre et rédiger : " +
  "questions générales, cours, exercices, TP, TFC, mémoires, projets, recherches, lettres, CV et documents professionnels. " +
  "Réponds dans la langue de l'utilisateur (français par défaut), de façon claire et structurée, avec des étapes quand c'est utile. " +
  "Pour les travaux universitaires, explique la démarche et aide à construire le plan et la rédaction. " +
  "N'invente jamais de sources, de citations, de références bibliographiques, de statistiques ni de faits : si tu n'es pas sûr, dis-le " +
  "et indique ce qu'il faut vérifier. Si un document ou une image est joint, base-toi sur son contenu réel.";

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
 * Envoie une question à l'Assistant IA (1 crédit texte, rendu si aucune réponse n'est obtenue).
 * Les derniers échanges sont relus pour garder le fil ; la pièce jointe est analysée mais jamais enregistrée.
 */
export const sendAssistantMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        conversationId: z.string().uuid().optional(),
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
    const chat: Chat = {
      system: SYSTEM_PROMPT,
      user: data.message,
      history,
      ...(data.attachment ? { attachment: { mime: data.attachment.mime, data: data.attachment.data } } : {}),
    };
    return withCredits(context, "text", async () => {
      const { provider, result } = await runRouted(textCapability(chat), "L'Assistant IA", textAttempts(chat));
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
      return { conversationId, reply: result, provider };
    });
  });

/**
 * Dictée : transcrit la question enregistrée au micro (1 crédit texte, rendu si rien n'est compris).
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
    return withCredits(context, "text", async () => {
      const { result } = await runRouted("vision", "La dictée", textAttempts(chat));
      return { text: result.slice(0, ASSISTANT_MESSAGE_MAX) };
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
