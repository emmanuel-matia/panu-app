import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { findCountry } from "./countries";
import { detectTerritory } from "./territory.server";
import { adminVerificationsSchema, countryToggleSchema, territoryInputSchema, verificationDecisionSchema, verificationStateSchema, verificationSubmitSchema, type AdminVerification } from "./verification-rules";

const BUCKET = "identity-documents";
async function removeFiles(paths: (string | null | undefined)[]) {
  const targets = paths.filter((p): p is string => Boolean(p));
  if (!targets.length) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.storage.from(BUCKET).remove(targets);
  if (error) console.error("identity file removal failed", error.message);
}

/** Public: country reported by the network, used only to pre-fill the sign-up country list. */
export const detectCountry = createServerFn({ method: "GET" }).handler(async () => ({ countryCode: detectTerritory().countryCode }));

/** Saves the detected territory on the caller's profile. Only the server can write these fields. */
export const recordTerritory = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => territoryInputSchema.parse(input)).handler(async ({ context, data }) => {
  const seen = detectTerritory();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const timezone = seen.timezone ?? (data.timezone || null);
  const patch = seen.countryCode
    ? { country_code: seen.countryCode, country_name: seen.countryName, dial_code: seen.dialCode, last_ip_region: seen.region, detected_network: seen.network, timezone, territory_detected_at: new Date().toISOString() }
    : timezone ? { timezone } : null;
  if (patch) {
    const { error } = await supabaseAdmin.from("profiles").update(patch).eq("id", context.userId);
    if (error) throw new Error("Le pays n’a pas pu être enregistré.");
  }
  const declared = findCountry(data.declaredCountry);
  if (declared) await supabaseAdmin.from("profiles").update({ country: declared.name }).eq("id", context.userId).is("country", null);
  return { detected: Boolean(seen.countryCode), countryCode: seen.countryCode };
});

export const getVerification = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.rpc("verification_state");
  if (error) throw new Error("Votre certification ne peut pas être confirmée pour l’instant.");
  return verificationStateSchema.parse(data);
});
export const submitVerification = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => verificationSubmitSchema.parse(input)).handler(async ({ context, data }) => {
  if (!data.document.startsWith(`${context.userId}/`) || !data.selfie.startsWith(`${context.userId}/`)) throw new Error("Fichiers invalides");
  const { data: result, error } = await context.supabase.rpc("verification_submit", { _tier: data.tier, _full_name: data.fullName, _category: data.category, _document: data.document, _selfie: data.selfie, _consent: data.consent });
  if (error) throw new Error(error.message);
  return z.object({ id: z.string().uuid(), status: z.string() }).parse(result);
});
/** Withdrawing a pending request deletes the request and both files. */
export const cancelVerification = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.rpc("verification_cancel");
  if (error) throw new Error(error.message);
  const files = z.object({ document: z.string(), selfie: z.string() }).parse(data);
  await removeFiles([files.document, files.selfie]);
  return { ok: true };
});
/** Founder only (the database decides); files are signed for a short time and only after that check passed. */
export const getAdminVerifications = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }): Promise<AdminVerification[]> => {
  const { data, error } = await context.supabase.rpc("verification_admin_list");
  if (error) throw new Error(error.message);
  const rows = adminVerificationsSchema.parse(data);
  const pending = rows.filter((r) => r.status === "pending");
  const signed = new Map<string, string>();
  if (pending.length) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: urls } = await supabaseAdmin.storage.from(BUCKET).createSignedUrls(pending.flatMap((r) => [r.id_document_url, r.selfie_url]), 600);
    for (const u of urls ?? []) if (u.path && u.signedUrl) signed.set(u.path, u.signedUrl);
  }
  return rows.map((r) => ({ ...r, documentUrl: signed.get(r.id_document_url) ?? null, selfieUrl: signed.get(r.selfie_url) ?? null }));
});
export const decideVerification = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => verificationDecisionSchema.parse(input)).handler(async ({ context, data }) => {
  const { data: result, error } = await context.supabase.rpc("verification_admin_decide", { _id: data.id, _action: data.action, _note: data.note, _payment_reference: data.paymentReference });
  if (error) throw new Error(error.message);
  const done = z.object({ id: z.string().uuid(), status: z.string(), document: z.string(), selfie: z.string() }).parse(result);
  // Identity files are kept only while a request is pending: removed once it is approved, rejected or revoked.
  await removeFiles([done.document, done.selfie]);
  return { id: done.id, status: done.status };
});
export const getMonetizationCountries = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.rpc("monetization_countries_admin");
  if (error) throw new Error(error.message);
  return z.array(z.string()).parse(data);
});
export const setMonetizationCountry = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => countryToggleSchema.parse(input)).handler(async ({ context, data }) => {
  const { error } = await context.supabase.rpc("monetization_country_set", { _code: data.code, _active: data.active });
  if (error) throw new Error(error.message);
  return { ok: true };
});
