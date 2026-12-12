import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Supprime une publication au nom de la modération.
 * La base vérifie d'abord que l'appelant est administrateur ou fondateur (et protège le contenu du fondateur) ;
 * ce n'est qu'ensuite que les fichiers sont retirés du stockage.
 */
export const removePostAsStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ postId: z.string().uuid(), reason: z.string().max(300).optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: paths, error } = await context.supabase.rpc("admin_remove_post", {
      _post_id: data.postId,
      ...(data.reason ? { _reason: data.reason } : {}),
    });
    if (error) throw new Error(error.message);
    const files = paths as { media_path?: string | null; cover_path?: string | null } | null;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const targets = [files?.media_path, files?.cover_path].filter((p): p is string => Boolean(p));
    if (targets.length > 0) {
      const { error: removeError } = await supabaseAdmin.storage.from("videos").remove(targets);
      if (removeError) console.error("Nettoyage du stockage impossible", removeError.message);
    }
    return { ok: true as const };
  });

const postFilters = z.object({
  q: z.string().max(100).optional(),
  kind: z.enum(["video", "image", "audio", "text"]).optional(),
  status: z.enum(["all", "published", "hidden", "reported"]).default("all"),
  sort: z.enum(["recent", "oldest", "views", "popular"]).default("recent"),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  offset: z.number().int().min(0).max(100000).default(0),
});

export type AdminPost = {
  id: string; kind: string; title: string; caption: string | null; createdAt: string;
  authorUsername: string; authorName: string; authorCountry: string | null;
  mediaUrl: string | null; coverUrl: string | null; duration: number | null;
  hiddenAt: string | null; hiddenReason: string | null;
  views: number; likes: number; comments: number; shares: number; reports: number;
};

export const ADMIN_POSTS_PAGE = 20;

/**
 * Toutes les publications de PANU pour la modération.
 * La base décide si l'appelant a le droit de les voir ; les fichiers ne sont signés qu'après cette réponse.
 */
export const listAdminPosts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => postFilters.parse(input))
  .handler(async ({ data, context }): Promise<{ posts: AdminPost[]; total: number }> => {
    const { data: rows, error } = await context.supabase.rpc("admin_list_posts", {
      ...(data.q ? { _q: data.q } : {}),
      ...(data.kind ? { _kind: data.kind } : {}),
      ...(data.from ? { _from: data.from } : {}),
      ...(data.to ? { _to: data.to } : {}),
      _status: data.status,
      _sort: data.sort,
      _limit: ADMIN_POSTS_PAGE,
      _offset: data.offset,
    });
    if (error) throw new Error(error.message);
    const list = rows ?? [];
    const paths = [...new Set(list.flatMap((r) => [r.media_path, r.cover_path]).filter((p): p is string => Boolean(p)))];
    const urls = new Map<string, string>();
    if (paths.length > 0) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: signed } = await supabaseAdmin.storage.from("videos").createSignedUrls(paths, 60 * 60);
      for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
    }
    return {
      total: Number(list[0]?.total ?? 0),
      posts: list.map((r) => ({
        id: r.id, kind: r.kind, title: r.title, caption: r.caption, createdAt: r.created_at,
        authorUsername: r.author_username, authorName: r.author_name, authorCountry: r.author_country,
        mediaUrl: r.media_path ? (urls.get(r.media_path) ?? null) : null,
        coverUrl: r.cover_path ? (urls.get(r.cover_path) ?? null) : null,
        duration: r.media_duration,
        hiddenAt: r.hidden_at, hiddenReason: r.hidden_reason,
        views: Number(r.n_views), likes: Number(r.n_likes), comments: Number(r.n_comments), shares: Number(r.n_shares), reports: Number(r.n_reports),
      })),
    };
  });
