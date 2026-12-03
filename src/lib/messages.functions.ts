import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { AVATAR_THUMB_PX, signStoragePaths } from "./supabase-public.server";

export type MessageContact = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
};

export type DirectConversation = MessageContact & {
  conversationId: string;
  online: boolean;
  lastBody: string | null;
  lastPostId: string | null;
  lastSenderId: string | null;
  lastAt: string | null;
  unreadCount: number;
};

export type DirectMessage = {
  id: string;
  senderId: string;
  body: string;
  postId: string | null;
  createdAt: string;
};

/** Comptes réellement suivis par le membre ; aucun contact suggéré ou inventé. */
export const listMessageContacts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MessageContact[]> => {
    const { data: rows, error } = await context.supabase.rpc("list_follow_users", { _kind: "following" });
    if (error) throw new Error("Contacts indisponibles pour le moment.");
    const people = (rows ?? []).filter((row) => row.id !== context.userId).slice(0, 100);
    const avatars = await signStoragePaths(
      "avatars",
      people.map((row) => ({ path: row.avatar_url, ownerId: row.id })),
      300,
      AVATAR_THUMB_PX,
    );
    return people.map((row) => ({
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      avatarUrl: row.avatar_url ? (avatars.get(row.avatar_url) ?? null) : null,
    }));
  });

export const listDirectConversations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<DirectConversation[]> => {
    const { data: rows, error } = await context.supabase.rpc("list_direct_conversations");
    if (error) throw new Error("Conversations indisponibles pour le moment.");
    const avatars = await signStoragePaths(
      "avatars",
      (rows ?? []).map((row) => ({ path: row.avatar_url, ownerId: row.other_id })),
      300,
      AVATAR_THUMB_PX,
    );
    return (rows ?? []).map((row) => ({
      conversationId: row.conversation_id,
      id: row.other_id,
      username: row.username,
      displayName: row.display_name,
      avatarUrl: row.avatar_url ? (avatars.get(row.avatar_url) ?? null) : null,
      online: Boolean(row.online),
      lastBody: row.last_body,
      lastPostId: row.last_post_id,
      lastSenderId: row.last_sender_id,
      lastAt: row.last_at,
      unreadCount: Number(row.unread_count),
    }));
  });

export const listDirectMessages = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ conversationId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<DirectMessage[]> => {
    const { data: rows, error } = await context.supabase.rpc("list_direct_messages", {
      _conversation_id: data.conversationId,
    });
    if (error) throw new Error("Messages indisponibles pour le moment.");
    await context.supabase.rpc("mark_direct_conversation_read", { _conversation_id: data.conversationId });
    return (rows ?? []).map((row) => ({
      id: row.id,
      senderId: row.sender_id,
      body: row.body,
      postId: row.post_id,
      createdAt: row.created_at,
    }));
  });

const sendInput = z.object({
  recipientId: z.string().uuid(),
  body: z.string().trim().min(1).max(2000),
  postId: z.string().uuid().optional(),
});

export const sendDirectMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => sendInput.parse(input))
  .handler(async ({ data, context }): Promise<{ conversationId: string }> => {
    const { data: conversationId, error } = await context.supabase.rpc("send_direct_message", {
      _recipient_id: data.recipientId,
      _body: data.body,
      ...(data.postId ? { _post_id: data.postId } : {}),
    });
    if (error) throw new Error(error.message || "Message non envoyé. Réessayez.");
    if (!conversationId) throw new Error("Message non envoyé. Réessayez.");
    return { conversationId };
  });
