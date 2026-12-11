import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { processModerationQueue } from "./moderation.server";

/** Staff only: analyses the waiting contents now instead of waiting for the hourly pass. */
export const runModerationNow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: staff } = await context.supabase.rpc("my_staff_role");
  if (!staff) throw new Error("Accès refusé.");
  return processModerationQueue(20);
});
