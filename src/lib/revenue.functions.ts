import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { revenueDashboardSchema, revenueInputSchema } from "./revenue-rules";

/** The caller's own verified earnings; every figure comes from the database, none is computed from Coins. */
export const getRevenueDashboard = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => revenueInputSchema.parse(input)).handler(async ({ context, data }) => {
  const { data: result, error } = await context.supabase.rpc("revenue_dashboard", { _days: data.days, _tz: data.timezone });
  if (error) throw new Error("Vos revenus ne peuvent pas être confirmés pour l’instant.");
  return revenueDashboardSchema.parse(result);
});
