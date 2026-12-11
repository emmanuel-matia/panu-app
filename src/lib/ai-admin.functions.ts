import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { checkProvider, providerKeyPresent, type AiCheck } from "./ai-admin.server";
import { optionalKey } from "./ai-providers.server";
import { loadAiConfig } from "./ai-router.server";
import { AI_PROVIDERS, type AiProviderId } from "./ai-routing-rules";

/** Clés IA enregistrées mais reliées à aucun adaptateur du moteur PANU pour l'instant. */
const UNLINKED_KEYS = [
  { name: "HF_TOKEN", service: "Hugging Face" },
  { name: "HEDRA_API_KEY", service: "Hedra" },
  { name: "DID_API_KEY", service: "D-ID" },
  { name: "SYNC_API_KEY", service: "Sync" },
] as const;

export type AiAdminState = {
  providers: { provider: string; enabled: boolean; updated_at: string }[];
  routing: Record<string, string[]>;
  checks: Record<string, AiCheck & { checked_at: string }>;
  usage: { provider: string; capability: string; ok: number; failed: number }[];
  last: { provider: string; capability: string; ok: boolean; message: string | null; created_at: string }[];
  errors: { provider: string; capability: string; message: string | null; created_at: string }[];
  /** Présence de la clé côté serveur : jamais la valeur. */
  keys: Record<string, boolean>;
  unlinked: { name: string; service: string; present: boolean }[];
};

/** État du moteur IA pour le fondateur (la base refuse tout autre compte). */
export const getAiAdminState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AiAdminState> => {
    const { data, error } = await context.supabase.rpc("ai_admin_state");
    if (error) throw new Error(error.message);
    const state = data as unknown as Omit<AiAdminState, "keys" | "unlinked">;
    return {
      ...state,
      keys: Object.fromEntries(AI_PROVIDERS.map((p) => [p, providerKeyPresent(p)])),
      unlinked: UNLINKED_KEYS.map((k) => ({ ...k, present: optionalKey(k.name) !== null })),
    };
  });

/** Lance les tests de connexion réels (un fournisseur ou tous) et enregistre le résultat. Fondateur seulement. */
export const testAiProviders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ provider: z.enum(AI_PROVIDERS).optional() }).parse(input))
  .handler(async ({ data, context }): Promise<{ tested: number }> => {
    // La lecture de l'état sert de contrôle : la base lève une erreur si l'appelant n'est pas le fondateur.
    const gate = await context.supabase.rpc("ai_admin_state");
    if (gate.error) throw new Error(gate.error.message);
    const targets: AiProviderId[] = data.provider ? [data.provider] : [...AI_PROVIDERS];
    const results = await Promise.all(targets.map(async (p) => ({ provider: p, check: await checkProvider(p) })));
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("ai_provider_checks").upsert(
      results.map((r) => ({
        provider: r.provider,
        ok: r.check.ok,
        summary: r.check.summary,
        details: r.check.details,
        checked_at: new Date().toISOString(),
      })),
    );
    if (error) {
      console.error(error);
      throw new Error("Tests effectués mais résultat non enregistré. Réessayez.");
    }
    return { tested: results.length };
  });

/** Active ou désactive un fournisseur, puis recharge la configuration du moteur. */
export const setAiProviderEnabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ provider: z.enum(AI_PROVIDERS), enabled: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("ai_admin_set_provider", { _provider: data.provider, _enabled: data.enabled });
    if (error) throw new Error(error.message);
    await loadAiConfig(true);
    return { ok: true as const };
  });

/** Enregistre l'ordre de priorité d'un type de demande. */
export const setAiRoute = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        capability: z.enum(["text", "vision", "image", "photo_edit", "voice", "music", "video"]),
        order: z.array(z.enum(AI_PROVIDERS)).min(1).max(8),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("ai_admin_set_route", { _capability: data.capability, _order: data.order });
    if (error) throw new Error(error.message);
    await loadAiConfig(true);
    return { ok: true as const };
  });
