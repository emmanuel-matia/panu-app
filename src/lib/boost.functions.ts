import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { audienceSchema, boostCampaignSchema, boostInputSchema, boostPlan, boostTarget, captionLinks, cleanAudience, parseBoostConfig, placementsFor, resolveObjective, type BoostPostKind } from "./boost-rules";
import { OPT_TEST_PROVIDER, safeReturnOrigin } from "./optgateway-rules";

const kindOf = (kind: string): BoostPostKind => (kind === "image" || kind === "text" || kind === "audio" ? kind : "video");

export const getBoost = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { boostOpenFor, loadBoostLimits } = await import("./boost.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { signStoragePaths, AVATAR_THUMB_PX } = await import("./supabase-public.server");
  const [open, limits] = await Promise.all([boostOpenFor(context.userId), loadBoostLimits()]);
  const { data: rows, error } = await supabaseAdmin.from("boost_campaigns").select("*").eq("user_id", context.userId).order("created_at", { ascending: false }).limit(100);
  if (error) throw new Error(error.message);
  const campaigns = z.array(boostCampaignSchema).parse(rows);
  const { data: posts, error: postsError } = await supabaseAdmin.from("posts").select("id,kind,title,caption,created_at,video_path,cover_path,media_duration").eq("author_id", context.userId).is("hidden_at", null).order("created_at", { ascending: false }).limit(60);
  if (postsError) throw new Error(postsError.message);
  const { data: me, error: meError } = await supabaseAdmin.from("profiles").select("username,display_name,avatar_url").eq("id", context.userId).maybeSingle();
  if (meError) throw new Error(meError.message);
  const { data: saved, error: savedError } = await supabaseAdmin.from("boost_audiences").select("id,name,config").eq("user_id", context.userId).order("created_at", { ascending: false }).limit(20);
  if (savedError) throw new Error(savedError.message);
  // A video shows its poster, a photo its own file; text and sound posts have no picture to sign.
  const picture = (p: (typeof posts)[number]) => p.cover_path ?? (p.kind === "image" ? p.video_path : null);
  const [media, avatars] = await Promise.all([
    signStoragePaths("videos", posts.map((p) => ({ path: picture(p), ownerId: context.userId }))),
    signStoragePaths("avatars", [{ path: me?.avatar_url ?? null, ownerId: context.userId }], undefined, AVATAR_THUMB_PX),
  ]);
  const label = (p: { kind: string; title: string | null; caption: string | null }) => (p.title?.trim() || p.caption?.trim() || ({ video: "Vidéo", image: "Photo", text: "Texte", audio: "Son" } as Record<string, string>)[p.kind] || "Publication").slice(0, 60);
  return {
    open, test: open, limits,
    creator: { username: me?.username ?? "", name: me?.display_name ?? me?.username ?? "", avatarUrl: me?.avatar_url ? (avatars.get(me.avatar_url) ?? null) : null },
    posts: posts.map((p) => { const pic = picture(p); return { id: p.id, kind: kindOf(p.kind), label: label(p), title: p.title?.trim() ?? "", caption: p.caption?.trim() ?? "", links: captionLinks(p.caption), date: p.created_at, imageUrl: pic ? (media.get(pic) ?? null) : null, duration: p.media_duration }; }),
    audiences: saved.flatMap((a) => { const parsed = audienceSchema.safeParse(a.config); return parsed.success ? [{ id: a.id, name: a.name, audience: parsed.data }] : []; }),
    campaigns: campaigns.map((c) => ({ id: c.id, postId: c.post_id, countries: c.countries, config: parseBoostConfig(c.config), days: c.days, amountMinor: c.amount_minor, exponent: c.exponent, currency: c.currency, test: c.test, status: c.status, scheduledStart: c.scheduled_start, startsAt: c.starts_at, endsAt: c.ends_at, createdAt: c.created_at, resumeUrl: c.status === "pending" ? c.checkout_url : null })),
  };
});
/** Creates the campaign as unpaid and returns OPTGateway's payment page; nothing is active before the provider confirms. */
export const startBoost = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => boostInputSchema.parse(input)).handler(async ({ context, data }) => {
    const { boostOpenFor, loadBoostLimits } = await import("./boost.server");
    if (!(await boostOpenFor(context.userId))) throw new Error("Booster n’est pas encore ouvert");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: post, error: postError } = await supabaseAdmin.from("posts").select("kind").eq("id", data.postId).eq("author_id", context.userId).is("hidden_at", null).maybeSingle();
    if (postError) throw new Error(postError.message);
    if (!post) throw new Error("Seul l’auteur peut booster cette publication");
    const kind = kindOf(post.kind);
    const objective = resolveObjective(data.objective, kind);
    if (!objective) throw new Error("Cet objectif n’est pas disponible pour cette publication");
    if (!objective.ctas.includes(data.cta)) throw new Error("Ce bouton d’action ne correspond pas à l’objectif");
    const target = boostTarget(objective, data.destination);
    if ("error" in target) throw new Error(target.error);
    const allowed = placementsFor(kind);
    if (data.placements.some((p) => !allowed.includes(p))) throw new Error("Un emplacement choisi n’accepte pas ce format");
    const limits = await loadBoostLimits();
    const plan = boostPlan(data, limits, Date.now());
    if ("error" in plan) throw new Error(plan.error);
    const audience = cleanAudience(data.audience);
    const config = { objective: data.objective, resolved: objective.id, cta: data.cta, destination: target, audience, placements: [...new Set(data.placements)].sort(), budget: { mode: data.continuous ? "daily" : data.budgetMode, dailyMinor: plan.dailyMinor }, continuous: data.continuous };
    const { data: raw, error } = await supabaseAdmin.rpc("boost_create", { _user: context.userId, _post: data.postId, _countries: audience.countries, _days: plan.days, _amount_minor: plan.amountMinor, _currency: limits.currency, _provider: OPT_TEST_PROVIDER, _test: true, _request: data.requestId, _config: config, _start: plan.start as string });
    if (error) throw new Error(error.message);
    const campaign = boostCampaignSchema.parse(raw);
    if (campaign.status !== "pending") return { id: campaign.id, url: null };
    const { createOptSession } = await import("./optgateway.server");
    const { getRequestHeader } = await import("@tanstack/react-start/server");
    const session = await createOptSession({ mode: "test", kind: "boost", id: campaign.id, amountMinor: campaign.amount_minor, exponent: campaign.exponent, currency: campaign.currency, description: `Booster PANU · ${campaign.days} jour${campaign.days > 1 ? "s" : ""}`, returnUrl: `${safeReturnOrigin(getRequestHeader("origin"))}/booster?campagne=${campaign.id}` });
    const { error: stateError } = await supabaseAdmin.rpc("boost_state", { _id: campaign.id, _provider: campaign.provider, _state: "pending", _session: session.id, _url: session.url });
    if (stateError) throw new Error(stateError.message);
    return { id: campaign.id, url: session.url };
  });
export const verifyBoost = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input)).handler(async ({ context, data }) => {
    const { loadBoost, syncBoost } = await import("./boost.server");
    const campaign = await loadBoost(data.id, context.userId);
    if (!campaign) throw new Error("Campagne introuvable");
    return syncBoost(campaign);
  });

const audienceInput = z.object({ audience: audienceSchema });
/** Real figures only: the number of PANU members matching the audience and the post's own counters. No forecast is computed here. */
export const estimateBoost = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => audienceInput.extend({ postId: z.string().uuid() }).parse(input)).handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: post, error: postError } = await supabaseAdmin.from("posts").select("id").eq("id", data.postId).eq("author_id", context.userId).maybeSingle();
    if (postError) throw new Error(postError.message);
    if (!post) throw new Error("Publication introuvable");
    const a = cleanAudience(data.audience);
    const { data: reach, error } = await supabaseAdmin.rpc("boost_audience_size", { _user: context.userId, _type: a.type, _countries: a.countries, _cities: a.cities.map((c) => c.toLowerCase()), _age_min: a.ageMin as number, _age_max: a.ageMax as number });
    if (error) throw new Error(error.message);
    const count = async (table: "post_likes" | "post_comments" | "post_shares" | "post_view_events") => {
      const { count: n, error: countError } = await supabaseAdmin.from(table).select("post_id", { count: "exact", head: true }).eq("post_id", data.postId);
      if (countError) throw new Error(countError.message);
      return n ?? 0;
    };
    const [views, likes, comments, shares] = await Promise.all([count("post_view_events"), count("post_likes"), count("post_comments"), count("post_shares")]);
    return { reach: Number(reach ?? 0), post: { views, likes, comments, shares } };
  });
export const saveBoostAudience = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => audienceInput.extend({ name: z.string().trim().min(1, "Donnez un nom à l’audience").max(60) }).parse(input)).handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { count, error: countError } = await supabaseAdmin.from("boost_audiences").select("id", { count: "exact", head: true }).eq("user_id", context.userId).neq("name", data.name);
    if (countError) throw new Error(countError.message);
    if ((count ?? 0) >= 20) throw new Error("Vous avez déjà 20 audiences enregistrées : supprimez-en une");
    const { error } = await supabaseAdmin.from("boost_audiences").upsert({ user_id: context.userId, name: data.name, config: { ...cleanAudience({ ...data.audience, type: "manual" }) } }, { onConflict: "user_id,name" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
export const deleteBoostAudience = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input)).handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("boost_audiences").delete().eq("id", data.id).eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
/** Pause, resume or stop: the database checks the owner and the state of the campaign. */
export const controlBoost = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), action: z.enum(["pause", "resume", "stop"]) }).parse(input)).handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: raw, error } = await supabaseAdmin.rpc("boost_control", { _id: data.id, _user: context.userId, _action: data.action });
    if (error) throw new Error(error.message);
    return { status: boostCampaignSchema.parse(raw).status };
  });
/** Founder only: the database re-checks founder and security confirmation, and writes the audit line. */
export const setBoostLimits = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ minMinor: z.number().int().min(100), maxMinor: z.number().int().max(10_000_000), maxDays: z.number().int().min(1).max(30), cpmMinor: z.number().int().min(1).max(100_000) }).refine((v) => v.maxMinor >= v.minMinor, "Le maximum doit dépasser le minimum").parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("boost_settings_set", { _min_minor: data.minMinor, _max_minor: data.maxMinor, _max_days: data.maxDays, _cpm_minor: data.cpmMinor });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
export const getBoostLimits = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async () => {
  const { loadBoostLimits } = await import("./boost.server");
  return loadBoostLimits();
});
