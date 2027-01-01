import type { Database } from "@/integrations/supabase/types";

import { extrasFromRow, hideQuietCounts } from "./post-extras";
import { premiumState } from "./plan-rules";
import type { FeedPost } from "./posts.functions";
import { AVATAR_THUMB_PX, signStoragePaths,createViewerServerClient } from "./supabase-public.server";

export type PostRow = Database["public"]["Functions"]["list_posts"]["Returns"][number];

/** Transforme les lignes de `list_posts` en publications avec liens signés. */
export async function mapPostRows(rows: PostRow[]): Promise<FeedPost[]> {
  if (rows.length === 0) return [];
  const {data:counts,error}=await createViewerServerClient().rpc('post_view_counts',{_ids:rows.map(r=>r.id)});
  if(error)throw new Error('Compteurs de vues indisponibles.');
  // Badge Panu Verified : décidé par le serveur uniquement.
  const {data:badges}=await createViewerServerClient().rpc('verified_badges',{_ids:[...new Set(rows.map(r=>r.author_id))]});
  const verified=new Set((badges??[]) as string[]);
  // Contenu réservé : la base dit quelles publications le sont et si ce visiteur en est exclu ; sans réponse, rien n'est signé.
  const {data:premiumRows,error:premiumError}=await createViewerServerClient().rpc('post_premium',{_ids:rows.map(r=>r.id)});
  if(premiumError)throw new Error('Publications indisponibles pour le moment.');
  const premium=(id:string)=>premiumState(id,premiumRows??[]);
  const open=rows.filter(r=>!premium(r.id).locked);
  // Format et options : lecture complémentaire, jamais bloquante pour le fil.
  const {data:extraRows}=await createViewerServerClient().rpc('post_extras',{_ids:rows.map(r=>r.id)});
  const extras=new Map((extraRows??[]).map(e=>[e.post_id,extrasFromRow(e)]));
  const [media, avatars] = await Promise.all([
    signStoragePaths(
      "videos",
      open.flatMap((r) => [
        { path: r.media_path as string | null, ownerId: r.author_id },
        { path: r.cover_path, ownerId: r.author_id },
      ]),
    ),
    signStoragePaths(
      "avatars",
      rows.map((r) => ({ path: r.author_avatar_url, ownerId: r.author_id })),
      undefined,
      AVATAR_THUMB_PX,
    ),
  ]);
  return rows.map((r) => ({
    id: r.id,
    kind: (r.kind === "image" || r.kind === "audio" || r.kind === "text" ? r.kind : "video") as FeedPost["kind"],
    authorId: r.author_id,
    authorUsername: r.author_username,
    authorDisplayName: r.author_display_name,
    authorAvatarUrl: r.author_avatar_url ? (avatars.get(r.author_avatar_url) ?? null) : null,
    authorLocation: r.author_location,
    authorVerified: verified.has(r.author_id),
    title: r.title,
    caption: r.caption,
    ...premium(r.id),
    mediaPath: premium(r.id).locked ? null : ((r.media_path as string | null) ?? null),
    mediaUrl: r.media_path && !premium(r.id).locked ? (media.get(r.media_path) ?? null) : null,
    coverPath: premium(r.id).locked ? null : r.cover_path,
    coverUrl: r.cover_path && !premium(r.id).locked ? (media.get(r.cover_path) ?? null) : null,
    mediaDuration: r.media_duration,
    category: r.category,
    trimStart: r.trim_start,
    trimEnd: r.trim_end,
    volume: r.volume,
    overlayText: r.overlay_text,
    source: r.source,
    allowRemix: r.allow_remix,
    remixOf: r.remix_of,
    remixOfUsername: r.remix_of_username,
    remixOfTitle: r.remix_of_title,
    createdAt: r.created_at,
    likesCount: Number(r.likes_count),
    commentsCount: Number(r.comments_count),
    sharesCount: Number(r.shares_count),
    viewsCount: Number(counts?.find(c=>c.post_id===r.id)?.total_views??0),
    uniqueViewersCount: Number(counts?.find(c=>c.post_id===r.id)?.unique_viewers??0),
    savesCount: Number(r.saves_count),
    likedByMe: Boolean(r.liked_by_me),
    savedByMe: Boolean(r.saved_by_me),
    score: Number(r.score),
    ...(extras.has(r.id)?{extras:extras.get(r.id)!}:{}),
  })).map(hideQuietCounts);
}


/** Ajoute les J'aime, commentaires et partages des visiteurs sans compte aux compteurs des membres. */
export async function withPublicEngagement(posts: FeedPost[]): Promise<FeedPost[]> {
  const { engagementRows } = await import("./public-interactions.server");
  return Promise.all(
    posts.map(async (p) => {
      const extra = await engagementRows("post", p.id);
      const n = (a: string) => extra.filter((r) => r.action === a).length;
      return hideQuietCounts({ ...p, likesCount: p.likesCount + n("like"), commentsCount: p.commentsCount + n("comment"), sharesCount: p.sharesCount + n("share") });
    }),
  );
}
