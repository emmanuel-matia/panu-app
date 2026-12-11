import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { creatorOverviewSchema } from "./creator-rules";

/** The caller's own tier progress and account conditions, computed by the database from real rows. */
export const getCreatorOverview = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.rpc("creator_overview");
  if (error) throw new Error("Votre progression ne peut pas être confirmée pour l’instant.");
  return creatorOverviewSchema.parse(data);
});
