import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { FeedPost } from "./posts.functions";
import { mapPostRows, type PostRow } from "./posts.server";

const MAX_SAVED_SOUNDS = 40;

/** Sons enregistrés en favori par le membre connecté (les plus récents d'abord), lus avec ses propres droits. */
export const listSavedSounds = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<FeedPost[]> => {
    const { data: saves, error } = await context.supabase
      .from("post_saves")
      .select("post_id, created_at")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .order("post_id")
      .limit(300);
    if (error) {
      console.error(error);
      throw new Error("Impossible de charger vos favoris.");
    }
    if (!saves?.length) return [];
    // Les lectures directes de publications sont réservées à leur auteur : on ne repère ici que les identifiants des sons.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: audio, error: kindError } = await supabaseAdmin.from("posts").select("id").eq("kind", "audio").in("id", saves.map((s) => s.post_id));
    if (kindError) {
      console.error(kindError);
      throw new Error("Impossible de charger vos favoris.");
    }
    const audioIds = new Set((audio ?? []).map((row) => row.id));
    const ids = saves.map((s) => s.post_id).filter((id) => audioIds.has(id)).slice(0, MAX_SAVED_SOUNDS);
    const results = await Promise.all(ids.map((id) => context.supabase.rpc("list_posts", { _mode: "recent", _post_id: id })));
    const rows: PostRow[] = [];
    for (const r of results) {
      if (r.error) {
        console.error(r.error);
        throw new Error("Impossible de charger vos favoris.");
      }
      if (r.data?.[0]) rows.push(r.data[0]);
    }
    return mapPostRows(rows);
  });
