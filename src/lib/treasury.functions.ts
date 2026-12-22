import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { giftHoldSchema, treasuryCancelSchema, treasurySchema, treasuryWithdrawSchema } from "./treasury-rules";

// Founder only: the database re-checks the founder and the security confirmation on every call.
export const getTreasury = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.rpc("treasury_summary");
  if (error) throw new Error(error.message);
  return treasurySchema.parse(data);
});
export const withdrawTreasury = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => treasuryWithdrawSchema.parse(input)).handler(async ({ context, data }) => {
  const { data: result, error } = await context.supabase.rpc("treasury_withdraw", { _currency: data.currency, _amount_minor: Number(data.amountMinor), _method: data.method, _destination: data.destination, _reference: data.reference, _note: data.note });
  if (error) throw new Error(error.message);
  return z.object({ id: z.string().uuid() }).parse(result);
});
export const cancelTreasuryWithdrawal = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => treasuryCancelSchema.parse(input)).handler(async ({ context, data }) => {
  const { error } = await context.supabase.rpc("treasury_withdrawal_cancel", { _id: data.id, _note: data.note });
  if (error) throw new Error(error.message);
  return { ok: true };
});
export const setGiftHold = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => giftHoldSchema.parse(input)).handler(async ({ context, data }) => {
  const { error } = await context.supabase.rpc("gift_hold_set", { _send: data.sendId, _hold: data.hold, _reason: data.reason });
  if (error) throw new Error(error.message);
  return { ok: true };
});
