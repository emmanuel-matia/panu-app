import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { creatorContentsInputSchema, creatorContentsSchema, creatorOverviewSchema } from "./creator-rules";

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
