import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { feedHasMore, mixFeedLists, VIDEO_FEED_PAGE } from "./feed-rules";
import type { PostExtras } from "./post-extras";
import { mapPostRows, withPublicEngagement, type PostRow } from "./posts.server";
import { createViewerServerClient, AVATAR_THUMB_PX, signStoragePaths } from "./supabase-public.server";

export type FeedMode = "recent" | "following" | "trending";

export type FeedPost = {
  id: string;
  kind: "video" | "image" | "audio" | "text";
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string | null;
  authorLocation: string | null;
  /** Réservée aux abonnés Premium / Pro ; `locked` : ce visiteur n'y a pas accès (aucun lien de média n'est alors fourni). */
  premiumOnly: boolean;
  locked: boolean;
  /** Compte certifié Panu Verified (décidé par le serveur). */
  authorVerified: boolean;
  title: string;
  caption: string | null;
  /** null pour une publication texte (aucun fichier). */
  mediaPath: string | null;
  mediaUrl: string | null;
  coverPath: string | null;
  coverUrl: string | null;
  mediaDuration: number | null;
  category: string | null;
  trimStart: number;
  trimEnd: number | null;
  volume: number;
  overlayText: string | null;
  source: string;
  allowRemix: boolean;
  remixOf: string | null;
  remixOfUsername: string | null;
  remixOfTitle: string | null;
  createdAt: string;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  viewsCount: number;
  uniqueViewersCount: number;
  savesCount: number;
  likedByMe: boolean;
  savedByMe: boolean;
  score: number;
  /** Format et options (sondage, article, concours, étiquette, programmation…) ; absent si la base ne répond pas. */
  extras?: PostExtras;
};

/** @deprecated conservé pour compatibilité : toutes les publications sont des FeedPost. */
export type VideoPost = FeedPost;

/**
 * Fil public : récents, abonnements (comptes suivis par le visiteur connecté),
 * tendances (vues, J'aime, commentaires, partages et récence), un auteur ou une publication.
 */
export const listPosts = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) =>
    z
      .object({
        mode: z.enum(["recent", "following", "trending"]).default("recent"),
        authorId: z.string().uuid().optional(),
        postId: z.string().uuid().optional(),
        /** Chargement progressif : nombre de publications déjà reçues, et taille de la page (30 au plus). */
        offset: z.number().int().min(0).max(100000).optional(),
        limit: z.number().int().min(1).max(30).optional(),
        kind: z.enum(["video", "image", "audio", "text"]).optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data }): Promise<FeedPost[]> => {
    const client = createViewerServerClient();
    const { data: rows, error } = await client.rpc("list_posts", {
      _mode: data.mode,
      ...(data.authorId ? { _author_id: data.authorId } : {}),
      ...(data.postId ? { _post_id: data.postId } : {}),
      ...(data.offset !== undefined ? { _offset: data.offset } : {}),
      ...(data.limit !== undefined ? { _limit: data.limit } : {}),
      ...(data.kind ? { _kind: data.kind } : {}),
    });
    if (error) {
      console.error(error);
      throw new Error("Impossible de charger les publications pour le moment.");
    }
    return withPublicEngagement(await mapPostRows(rows ?? []));
  });

/**
 * Fil vidéo continu : mélange à tour de rôle les vidéos des comptes suivis, les vidéos populaires et les
 * vidéos récentes des autres membres. `done` indique qu'il ne reste plus rien à charger.
 */
export const listVideoFeed = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ offset: z.number().int().min(0).max(100000).default(0) }).parse(input ?? {}))
  .handler(async ({ data }): Promise<{ posts: FeedPost[]; done: boolean }> => {
    const client = createViewerServerClient();
    const page = (mode: FeedMode) => client.rpc("list_posts", { _mode: mode, _kind: "video", _offset: data.offset, _limit: VIDEO_FEED_PAGE });
    const [following, trending, recent] = await Promise.all([page("following"), page("trending"), page("recent")]);
    if (recent.error) {
      console.error(recent.error);
      throw new Error("Impossible de charger les vidéos pour le moment.");
    }
    const rows = mixFeedLists([following.data ?? [], trending.data ?? [], recent.data ?? []]);
    // Les vidéos récentes contiennent toutes les autres : leur dernière page termine le fil.
    return { posts: await withPublicEngagement(await mapPostRows(rows)), done: !feedHasMore(recent.data?.length ?? 0, VIDEO_FEED_PAGE) };
  });

/** Publications enregistrées par l'utilisateur connecté (les plus récentes d'abord). */
export const listSavedPosts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<FeedPost[]> => {
    const { data: saves, error } = await context.supabase
      .from("post_saves")
      .select("post_id, created_at")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) {
      console.error(error);
      throw new Error("Impossible de charger vos enregistrements.");
    }
    if (!saves?.length) return [];
    const results = await Promise.all(
      saves.map((s) => context.supabase.rpc("list_posts", { _mode: "recent", _post_id: s.post_id })),
    );
    const rows: PostRow[] = [];
    for (const r of results) {
      if (r.error) {
        console.error(r.error);
        throw new Error("Impossible de charger vos enregistrements.");
      }
      if (r.data?.[0]) rows.push(r.data[0]);
    }
    return mapPostRows(rows);
  });

export type PostComment = {
  id: string;
  parentId: string | null;
  body: string;
  createdAt: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string | null;
  canDelete: boolean;
  publicInteraction?: boolean;
};

/** Commentaires d'une publication (lecture publique, droit de suppression calculé par la base). */
export const listComments = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ postId: z.string().uuid() }).parse(input))
  .handler(async ({ data }): Promise<PostComment[]> => {
    const client = createViewerServerClient();
    const { data: rows, error } = await client.rpc("list_comments", { _post_id: data.postId });
    if (error) {
      console.error(error);
      throw new Error("Impossible de charger les commentaires.");
    }
    const avatars = await signStoragePaths(
      "avatars",
      (rows ?? []).map((r) => ({ path: r.author_avatar_url, ownerId: r.author_id })),
      undefined,
      AVATAR_THUMB_PX,
    );
    const {publicCommentRows,verifiedPublicUser}=await import('./public-interactions.server');
    const extra=await publicCommentRows('post',data.postId);const uid=await verifiedPublicUser();
    const {data:staff}=uid?await client.rpc('my_staff_role'):{data:null};
    const {data:post}=await client.rpc('list_posts',{_post_id:data.postId});
    const guestComments:PostComment[]=extra.map(r=>({id:r.id,parentId:r.parent_id,body:r.body??'',createdAt:r.created_at,authorId:r.user_id??'',authorUsername:r.username??'',authorDisplayName:r.display_name,authorAvatarUrl:null,canDelete:Boolean(uid&&(uid===r.user_id||uid===post?.[0]?.author_id||staff)),publicInteraction:true}));
    return [...(rows ?? []).map((r) => ({
      id: r.id,
      parentId: r.parent_id,
      body: r.body,
      createdAt: r.created_at,
      authorId: r.author_id,
      authorUsername: r.author_username,
      authorDisplayName: r.author_display_name,
      authorAvatarUrl: r.author_avatar_url ? (avatars.get(r.author_avatar_url) ?? null) : null,
      canDelete: Boolean(r.can_delete),
    })),...guestComments].sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
  });
