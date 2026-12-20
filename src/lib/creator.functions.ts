import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { creatorContentsInputSchema, creatorContentsSchema, creatorOverviewSchema } from "./creator-rules";
import { creatorDashboardSchema, creatorEarningsSchema, dashboardInputSchema, earningsInputSchema } from "./creator-dashboard-rules";

/** The caller's own tier progress and account conditions, computed by the database from real rows. */
export const getCreatorOverview = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.rpc("creator_overview");
  if (error) throw new Error("Votre progression ne peut pas être confirmée pour l’instant.");
  return creatorOverviewSchema.parse(data);
});

/** The caller's own publications, videos or stories with their real views and the threshold that applies. */
export const getCreatorContents = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => creatorContentsInputSchema.parse(input)).handler(async ({ context, data }) => {
  const { data: result, error } = await context.supabase.rpc("creator_contents", { _kind: data.kind, _limit: 100 });
  if (error) throw new Error("Vos contenus ne peuvent pas être chargés pour l’instant.");
  return creatorContentsSchema.parse(result);
});

/** The caller's own Espace Créateur figures for a period: real earnings, views and lives, straight from the database. */
export const getCreatorDashboard = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => dashboardInputSchema.parse(input)).handler(async ({ context, data }) => {
  const { data: result, error } = await context.supabase.rpc("creator_dashboard", { _from: data.from, _to: data.to, _tz: data.timezone });
  if (error) throw new Error("Votre tableau de bord ne peut pas être chargé pour l’instant.");
  return creatorDashboardSchema.parse(result);
});

/** Every earning line of the caller for a period, with the creator and PANU shares. */
export const getCreatorEarnings = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => earningsInputSchema.parse(input)).handler(async ({ context, data }) => {
  const { data: result, error } = await context.supabase.rpc("creator_earnings", { _from: data.from, _to: data.to, ...(data.kind ? { _kind: data.kind } : {}), _limit: 200 });
  if (error) throw new Error("L’historique de vos gains ne peut pas être chargé pour l’instant.");
  return creatorEarningsSchema.parse(result);
});
