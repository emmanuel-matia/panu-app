import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { BOOST_LIMITS, boostCampaignSchema, boostInputSchema } from "./boost-rules";
import { toMinorUnits } from "./coins-rules";
import { OPT_TEST_PROVIDER, safeReturnOrigin } from "./optgateway-rules";

export const getBoost = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { boostOpenFor } = await import("./boost.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const open = await boostOpenFor(context.userId);
  const { data: rows, error } = await supabaseAdmin.from("boost_campaigns").select("*").eq("user_id", context.userId).order("created_at", { ascending: false }).limit(50);
  if (error) throw new Error(error.message);
  const campaigns = z.array(boostCampaignSchema).parse(rows);
  const { data: posts, error: postsError } = await supabaseAdmin.from("posts").select("id,kind,title,caption,created_at").eq("author_id", context.userId).is("hidden_at", null).order("created_at", { ascending: false }).limit(50);
  if (postsError) throw new Error(postsError.message);
  const label = (p: { kind: string; title: string | null; caption: string | null; created_at: string }) => (p.title?.trim() || p.caption?.trim() || ({ video: "Vidéo", photo: "Photo", text: "Texte" } as Record<string, string>)[p.kind] || "Publication").slice(0, 60);
  return {
    open, test: open,
    posts: posts.map((p) => ({ id: p.id, label: label(p), date: p.created_at })),
    campaigns: campaigns.map((c) => ({ id: c.id, postId: c.post_id, country: c.audience_country, days: c.days, amountMinor: c.amount_minor, exponent: c.exponent, currency: c.currency, test: c.test, status: c.status, startsAt: c.starts_at, endsAt: c.ends_at, createdAt: c.created_at, resumeUrl: c.status === "pending" ? c.checkout_url : null })),
  };
});
/** Creates the campaign as unpaid and returns OPTGateway's payment page; nothing is active before the provider confirms. */
export const startBoost = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => boostInputSchema.parse(input)).handler(async ({ context, data }) => {
    const { boostOpenFor } = await import("./boost.server");
    if (!(await boostOpenFor(context.userId))) throw new Error("Booster n’est pas encore ouvert");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const amountMinor = toMinorUnits(data.budget, BOOST_LIMITS.exponent);
    const { data: raw, error } = await supabaseAdmin.rpc("boost_create", { _user: context.userId, _post: data.postId, _country: data.country as string, _days: data.days, _amount_minor: Number(amountMinor), _currency: BOOST_LIMITS.currency, _provider: OPT_TEST_PROVIDER, _test: true, _request: data.requestId });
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
