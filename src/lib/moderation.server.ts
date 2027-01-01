import { optionalKey } from "./ai-providers.server";
import {
  MAX_ATTEMPTS, MODERATION_MODEL, classifyModeration, excerptOf, providerOutcome,
  type ModerationKind, type ModerationRun, type ModerationStop, type ProviderOutcome,
} from "./moderation-rules";
import { isOwnedPath } from "./supabase-public.server";

type Content = { text: string; image: { bucket: "videos" | "avatars"; path: string } | null; postId: string | null };
type Admin = (typeof import("@/integrations/supabase/client.server"))["supabaseAdmin"];

/** Reads the public content of one queued item. `null` = the item no longer exists. Private messages are never read here. */
async function loadContent(db: Admin, kind: ModerationKind, id: string): Promise<Content | null> {
  const join = (...parts: (string | null | undefined)[]) => parts.filter((p): p is string => Boolean(p && p.trim())).join("\n");
  if (kind === "post") {
    const { data } = await db.from("posts").select("id,author_id,kind,title,caption,overlay_text,video_path,cover_path,body,poll_options,contest_prize").eq("id", id).maybeSingle();
    if (!data) return null;
    // A video is represented by its cover image: the analysis service does not read video files.
    const path = data.cover_path ?? (data.kind === "image" ? data.video_path : null);
    return { text: join(data.title, data.caption, data.overlay_text, data.contest_prize, data.poll_options?.join("\n"), data.body?.slice(0, 6000)), image: path && isOwnedPath(path, data.author_id) ? { bucket: "videos", path } : null, postId: data.id };
  }
  if (kind === "comment") {
    const { data } = await db.from("post_comments").select("body,post_id").eq("id", id).maybeSingle();
    return data ? { text: data.body, image: null, postId: data.post_id } : null;
  }
  if (kind === "live_comment") {
    const { data } = await db.from("live_comments").select("body").eq("id", id).maybeSingle();
    return data ? { text: data.body, image: null, postId: null } : null;
  }
  if (kind === "story") {
    const { data } = await db.from("stories").select("author_id,media_path,media_type,overlay_text").eq("id", id).maybeSingle();
    if (!data) return null;
    const isImage = (data.media_type ?? "").startsWith("image");
    return { text: join(data.overlay_text), image: isImage && data.media_path && isOwnedPath(data.media_path, data.author_id) ? { bucket: "videos", path: data.media_path } : null, postId: null };
  }
  const { data } = await db.from("profiles").select("id,username,display_name,bio,avatar_url").eq("id", id).maybeSingle();
  if (!data) return null;
  return { text: join(data.display_name, data.username, data.bio), image: data.avatar_url && isOwnedPath(data.avatar_url, data.id) ? { bucket: "avatars", path: data.avatar_url } : null, postId: null };
}

type Analysis = { outcome: ProviderOutcome; scores: Record<string, number> };

/** One call to the analysis service. Never throws: a network failure is reported as "retry". */
async function analyse(key: string, text: string, imageUrl: string | null): Promise<Analysis> {
  const input: unknown[] = [];
  if (text) input.push({ type: "text", text: text.slice(0, 6000) });
  if (imageUrl) input.push({ type: "image_url", image_url: { url: imageUrl } });
  try {
    const response = await fetch("https://api.openai.com/v1/moderations", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: MODERATION_MODEL, input }),
    });
    const outcome = providerOutcome(response.status);
    if (outcome !== "ok") {
      console.error(`[moderation] service answered ${response.status}`);
      return { outcome, scores: {} };
    }
    const body = (await response.json()) as { results?: { category_scores?: Record<string, number> }[] };
    return { outcome, scores: body.results?.[0]?.category_scores ?? {} };
  } catch (error) {
    console.error("[moderation] service unreachable", error instanceof Error ? error.message : "Error");
    return { outcome: "retry", scores: {} };
  }
}

/**
 * Analyses queued public contents with the project's OpenAI key (server only) and records the ones a human must review.
 * It never removes a content, never changes a role or a balance, and never throws: quota or key problems stop the pass
 * and leave the remaining items queued for the next one.
 */
export async function processModerationQueue(limit = 20): Promise<ModerationRun> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const run: ModerationRun = { stop: "none", checked: 0, flagged: 0, skipped: 0, waiting: 0 };
  const waiting = async () => {
    const { count } = await db.from("moderation_queue").select("id", { count: "exact", head: true }).eq("status", "pending").lt("attempts", MAX_ATTEMPTS);
    run.waiting = count ?? 0;
    return run;
  };
  const key = optionalKey("OPENAI_API_KEY");
  if (!key) { run.stop = "not_configured"; return waiting(); }

  const { data: items, error } = await db.from("moderation_queue").select("id,target_kind,target_id,author_id,attempts")
    .eq("status", "pending").lt("attempts", MAX_ATTEMPTS).order("created_at", { ascending: true }).limit(limit);
  if (error) { console.error("[moderation] queue unreadable", error.message); run.stop = "unavailable"; return run; }

  let failures = 0;
  for (const item of items ?? []) {
    const kind = item.target_kind as ModerationKind;
    const done = (status: "clean" | "flagged" | "skipped") =>
      db.from("moderation_queue").update({ status, processed_at: new Date().toISOString(), last_error: null }).eq("id", item.id);
    const content = await loadContent(db, kind, item.target_id);
    if (!content || (!content.text && !content.image)) { await done("skipped"); run.skipped += 1; continue; }

    let imageUrl: string | null = null;
    if (content.image) {
      const signed = await db.storage.from(content.image.bucket).createSignedUrl(content.image.path, 300);
      imageUrl = signed.data?.signedUrl ?? null;
    }
    let result = await analyse(key, content.text, imageUrl);
    // An image the service cannot read must not hide the text: analyse the text alone.
    if (result.outcome === "unsupported" && imageUrl && content.text) result = await analyse(key, content.text, null);

    if (result.outcome === "quota" || result.outcome === "key") {
      const stop: ModerationStop = result.outcome;
      await db.from("moderation_queue").update({ last_error: stop }).eq("id", item.id);
      run.stop = stop;
      break;
    }
    if (result.outcome === "unsupported") { await done("skipped"); run.skipped += 1; continue; }
    if (result.outcome === "retry") {
      await db.from("moderation_queue").update({ attempts: item.attempts + 1, last_error: "unavailable" }).eq("id", item.id);
      failures += 1;
      if (failures >= 3) { run.stop = "unavailable"; break; }
      continue;
    }

    run.checked += 1;
    const verdict = classifyModeration(result.scores);
    if (!verdict) { await done("clean"); continue; }
    const { error: flagError } = await db.from("moderation_flags").insert({
      target_kind: kind, target_id: item.target_id, author_id: item.author_id, post_id: content.postId,
      excerpt: excerptOf(content.text) || null, categories: verdict.categories, top_score: verdict.topScore, severity: verdict.severity,
    });
    // 23505 = an open alert already exists for this content.
    if (flagError && flagError.code !== "23505") { console.error("[moderation] alert not saved", flagError.message); continue; }
    await done("flagged");
    run.flagged += 1;
  }
  return waiting();
}
