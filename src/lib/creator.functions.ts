import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { creatorContentsInputSchema, creatorContentsSchema, creatorOverviewSchema } from "./creator-rules";
import { z } from "zod";
import { creatorSourcesSchema, sourceAdminSchema, sourceSetInputSchema, sourceSwitchesSchema, switchSetInputSchema } from "./monetization-sources";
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

/** The caller's own founder-controlled sources and their state; members can read them, never change them. */
export const getMySources = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.rpc("my_creator_sources");
  if (error) throw new Error("L’état de vos sources ne peut pas être confirmé pour l’instant.");
  return creatorSourcesSchema.parse(data);
});

/** Founder only (re-checked by the database): accounts matching an identifier, with the state of their six sources. */
export const findCreatorSources = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ username: z.string().trim().max(40) }).parse(input)).handler(async ({ context, data }) => {
  const { data: result, error } = await context.supabase.rpc("creator_sources_admin", { _username: data.username });
  if (error) throw new Error(error.message);
  return sourceAdminSchema.parse(result);
});

/** Founder only: the database re-checks founder and security confirmation, and writes the audit line. */
export const setCreatorSource = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => sourceSetInputSchema.parse(input)).handler(async ({ context, data }) => {
  const { data: result, error } = await context.supabase.rpc("creator_source_set", { _user: data.userId, _source: data.source, _status: data.status, _reason: data.reason });
  if (error) throw new Error(error.message);
  return creatorSourcesSchema.parse(result);
});

/** The founder's general switch for each revenue source; every signed-in member can read it, never change it. */
export const getSourceSwitches = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.rpc("monetization_switches");
  if (error) throw new Error("L’état des sources ne peut pas être confirmé pour l’instant.");
  return sourceSwitchesSchema.parse(data);
});

/** Founder only: the database re-checks the founder and the security confirmation, then records the change in the audit log. */
export const setSourceSwitch = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => switchSetInputSchema.parse(input)).handler(async ({ context, data }) => {
  const { data: result, error } = await context.supabase.rpc("monetization_switch_set", { _source: data.source, _enabled: data.enabled });
  if (error) throw new Error(error.message);
  return sourceSwitchesSchema.parse(result);
});
