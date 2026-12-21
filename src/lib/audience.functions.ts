import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { AUDIENCE_LISTS, AUDIENCE_PAGE, AVATAR_KNOWN_MAX, parsePeriod, periodRange, visitorPseudonym } from "./audience-rules";
import { trackVisit } from "./audience.server";
import { AVATAR_THUMB_PX, signStoragePaths } from "./supabase-public.server";

/** Appelé par chaque navigateur qui ouvre PANU : compte la visite, sans rien renvoyer. */
export const recordVisit = createServerFn({ method: "POST" }).handler(async () => {
  await trackVisit();
  return { ok: true as const };
});

export type AudienceRow = {
  id: string; userId: string | null; username: string | null; name: string | null;
  /** `avatarUrl` est nul quand l'écran a déjà le lien de `avatarPath` (voir `known`). */
  avatarPath: string | null; avatarUrl: string | null;
  pseudonym: string | null; countryCode: string | null; device: string | null;
  firstSeen: string | null; lastSeen: string | null; visits: number; registeredAt: string | null; status: string;
};

const listInput = z.object({
  list: z.enum(AUDIENCE_LISTS),
  q: z.string().max(100).optional(),
  country: z.string().regex(/^[A-Za-z]{2}$/).optional(),
  status: z.string().max(30).optional(),
  period: z.string().max(10).optional(),
  page: z.number().int().min(0).max(100000).default(0),
  /** Photos dont l'écran possède déjà un lien valide : elles ne sont pas signées à nouveau. */
  known: z.array(z.string().max(300)).max(AVATAR_KNOWN_MAX).optional(),
});

/**
 * Liste détaillée derrière une carte d'audience. La base refuse tout appelant qui n'est pas le fondateur ;
 * les photos ne sont signées qu'après cette réponse.
 */
export const listAudience = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => listInput.parse(input))
  .handler(async ({ data, context }): Promise<{ rows: AudienceRow[]; total: number }> => {
    const range = periodRange(parsePeriod(data.list, data.period), new Date());
    const { data: rows, error } = await context.supabase.rpc("audience_list", {
      _kind: data.list === "membres" ? "members" : data.list === "actifs" ? "active" : "visitors",
      ...(data.q ? { _q: data.q } : {}),
      ...(data.country ? { _country: data.country } : {}),
      ...(data.status ? { _status: data.status } : {}),
      ...(range.from ? { _from: range.from } : {}),
      ...(range.to ? { _to: range.to } : {}),
      _limit: AUDIENCE_PAGE,
      _offset: data.page * AUDIENCE_PAGE,
    });
    if (error) throw new Error(error.message);
    const list = rows ?? [];
    const known = new Set(data.known ?? []);
    const signed = await signStoragePaths(
      "avatars",
      list.flatMap((r) => (r.avatar_url && r.user_id && !known.has(r.avatar_url) ? [{ path: r.avatar_url, ownerId: r.user_id }] : [])),
      undefined,
      AVATAR_THUMB_PX,
    );
    return {
      total: Number(list[0]?.total ?? 0),
      rows: list.map((r) => ({
        id: r.row_id, userId: r.user_id ?? null, username: r.username ?? null, name: r.display_name ?? null,
        avatarPath: r.avatar_url ?? null,
        avatarUrl: r.avatar_url ? (signed.get(r.avatar_url) ?? null) : null,
        pseudonym: r.user_id ? null : visitorPseudonym(Number(r.label)),
        countryCode: r.country_code ?? null, device: r.device ?? null,
        firstSeen: r.first_seen_at ?? null, lastSeen: r.last_seen_at ?? null, visits: Number(r.visits ?? 0),
        registeredAt: r.registered_at ?? null, status: r.account_status,
      })),
    };
  });
