/** Removes the stored files of self-destructed posts (queued by `post_due` when it deletes the post). */
export async function purgeExpiredPostMedia(limit = 100): Promise<number> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data, error } = await db.from("post_media_purge").select("path").order("queued_at").limit(limit);
  if (error) throw new Error("Purge queue unavailable");
  const paths = (data ?? []).map((row) => row.path);
  if (paths.length === 0) return 0;
  // A path republished since it was queued is kept.
  const { data: used } = await db.from("posts").select("video_path,cover_path").or(`video_path.in.(${paths.map((p) => `"${p}"`).join(",")}),cover_path.in.(${paths.map((p) => `"${p}"`).join(",")})`);
  const keep = new Set((used ?? []).flatMap((row) => [row.video_path, row.cover_path]));
  const remove = paths.filter((path) => !keep.has(path));
  if (remove.length) {
    const { error: removeError } = await db.storage.from("videos").remove(remove);
    if (removeError) throw new Error("Storage removal failed");
  }
  await db.from("post_media_purge").delete().in("path", paths);
  return remove.length;
}
