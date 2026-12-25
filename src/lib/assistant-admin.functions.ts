import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { ASSISTANT_MODEL_TIERS, type AssistantModelTier } from "./assistant-rules";

export type AssistantAdminState = {
  settings: { enabled: boolean; hourly_limit: number; daily_limit: number; model_tier: AssistantModelTier; updated_at: string };
  stats: {
    users_24h: number; users_7d: number; users_30d: number;
    conversations_total: number; conversations_7d: number; members_total: number; replies_total: number;
    requests_24h: number; requests_7d: number; requests_30d: number; failed_7d: number;
    chars_in_30d: number; chars_out_30d: number; since: string | null;
  };
  by_provider: { provider: string; replies: number; chars_in: number; chars_out: number }[];
  by_day: { day: string; requests: number; users: number }[];
};

/** Réglages et consommation de PANU Assistant IA (la base refuse tout autre compte que le fondateur). */
export const getAssistantAdminState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AssistantAdminState> => {
    const { data, error } = await context.supabase.rpc("assistant_admin_state");
    if (error) throw new Error(error.message);
    return data as unknown as AssistantAdminState;
  });

/** Active, désactive ou règle PANU Assistant IA. Fondateur seulement (contrôlé et journalisé par la base). */
export const setAssistantSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        enabled: z.boolean(),
        hourlyLimit: z.number().int().min(1).max(1000),
        dailyLimit: z.number().int().min(1).max(5000),
        modelTier: z.enum(ASSISTANT_MODEL_TIERS),
      })
      .refine((v) => v.dailyLimit >= v.hourlyLimit, "La limite par jour doit être au moins égale à la limite par heure.")
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("assistant_admin_set", {
      _enabled: data.enabled,
      _hourly: data.hourlyLimit,
      _daily: data.dailyLimit,
      _model_tier: data.modelTier,
    });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });
