import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { adminPayoutsSchema, holdStatusSchema, payoutDecisionSchema, payoutRequestSchema, payoutSummarySchema } from "./payouts-rules";

export const getPayouts = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.rpc("payout_summary");
  if (error) throw new Error("Vos revenus ne peuvent pas être confirmés pour l’instant.");
  return payoutSummarySchema.parse(data);
});
export const requestPayout = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => payoutRequestSchema.parse(input)).handler(async ({ context, data }) => {
  const { data: result, error } = await context.supabase.rpc("payout_request", { _request: data.requestId, _currency: data.currency, _amount_minor: Number(data.amountMinor), _method: data.method, _provider: data.provider, _country: data.country, _holder: data.holder, _account: data.account });
  if (error) throw new Error(error.message);
  return z.object({ id: z.string().uuid(), duplicate: z.boolean() }).parse(result);
});
export const cancelPayout = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input)).handler(async ({ context, data }) => {
  const { error } = await context.supabase.rpc("payout_cancel", { _id: data.id });
  if (error) throw new Error(error.message);
  return { ok: true };
});
export const getAdminPayouts = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.rpc("payout_admin_list");
  if (error) throw new Error(error.message);
  return adminPayoutsSchema.parse(data);
});
export const decidePayout = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => payoutDecisionSchema.parse(input)).handler(async ({ context, data }) => {
  const { data: result, error } = await context.supabase.rpc("payout_admin_decide", { _id: data.id, _action: data.action, _reference: data.reference, _note: data.note });
  if (error) throw new Error(error.message);
  return z.object({ id: z.string().uuid(), status: z.string() }).parse(result);
});
// Founder only: the database re-checks the founder and, for the release, the security confirmation.
export const getHoldStatus = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.rpc("payout_hold_status");
  if (error) throw new Error(error.message);
  return holdStatusSchema.parse(data);
});
export const releaseHeldEarnings = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.rpc("payout_hold_release");
  if (error) throw new Error(error.message);
  return holdStatusSchema.parse(data);
});
