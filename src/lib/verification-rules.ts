import { z } from "zod";
import { findCountry } from "./countries";

/** Panu Verified plans chosen by the founder. Prices come from the database; only the wording lives here. */
export const VERIFICATION_TIERS = [
  { tier: "protection", name: "Protection", popular: false, features: ["Badge bleu Panu Verified", "Protection active de l’identité contre l’usurpation et le clonage de profil"] },
  { tier: "standard", name: "Standard", popular: false, features: ["Badge bleu Panu Verified", "Protection d’identité de base", "Assistance standard"] },
  { tier: "pro", name: "Pro", popular: true, features: ["Badge bleu Panu Verified", "Boost de visibilité", "Outils créateurs PANU", "Support prioritaire"] },
  { tier: "business", name: "Business / VIP", popular: false, features: ["Badge officiel entreprise / personnalité", "Protection renforcée", "Référencement prioritaire"] },
] as const;
export const VERIFICATION_CATEGORIES = [
  { value: "personal", label: "Compte personnel" }, { value: "creator", label: "Créateur de contenu" },
  { value: "business", label: "Entreprise ou marque" }, { value: "public_figure", label: "Personnalité publique" },
] as const;
export const VERIFICATION_STEPS = ["Formule", "Identité", "Pièce", "Envoi"] as const;
export const VERIFICATION_STATUS_LABELS: Record<string, string> = { pending: "En attente de validation", approved: "Approuvée", rejected: "Rejetée" };
export const VERIFICATION_FILE_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export const VERIFICATION_FILE_MAX = 10 * 1024 * 1024;

const tierValues = ["protection", "standard", "pro", "business"] as const;
const categoryValues = ["personal", "creator", "business", "public_figure"] as const;
const path = z.string().min(40).max(200).regex(/^[0-9a-f-]{36}\/[A-Za-z0-9._-]+$/);
export const verificationSubmitSchema = z.object({
  tier: z.enum(tierValues), category: z.enum(categoryValues),
  fullName: z.string().trim().min(3, "Indiquez votre nom légal complet").max(120),
  document: path, selfie: path,
  consent: z.literal(true, { errorMap: () => ({ message: "Votre accord est nécessaire pour l’examen de vos fichiers" }) }),
}).refine((v) => v.document !== v.selfie, { message: "La pièce et le selfie doivent être deux fichiers différents", path: ["selfie"] });
export const verificationDecisionSchema = z.object({
  id: z.string().uuid(), action: z.enum(["approve", "reject", "revoke"]), note: z.string().trim().max(300).default(""), paymentReference: z.string().trim().max(160).default(""),
}).superRefine((v, ctx) => { if (v.action !== "approve" && v.note.length < 4) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["note"], message: "Indiquez le motif" }); });

const integerString = z.union([z.string().regex(/^\d+$/), z.number().int().safe()]).transform(String);
const tierSchema = z.object({ tier: z.string(), price_minor: integerString, currency: z.string(), exponent: z.number().int() });
const requestSchema = z.object({
  id: z.string().uuid(), tier: z.string(), price_minor: integerString, currency: z.string(), exponent: z.number().int(), full_name: z.string(),
  country_code: z.string().nullable(), category: z.string(), status: z.enum(["pending", "approved", "rejected"]), decision_note: z.string(), created_at: z.string(), reviewed_at: z.string().nullable(),
});
export const verificationStateSchema = z.object({
  verified: z.boolean(), founder: z.boolean(), tiers: z.array(tierSchema),
  territory: z.object({ country_code: z.string().nullable(), country_name: z.string().nullable(), active: z.boolean() }),
  request: requestSchema.nullable(),
});
export const adminVerificationsSchema = z.array(requestSchema.extend({
  user_id: z.string().uuid(), username: z.string(), display_name: z.string().nullable(), country_name: z.string().nullable(),
  id_document_url: z.string(), selfie_url: z.string(), payment_reference: z.string().nullable(),
}));
export type VerificationState = z.infer<typeof verificationStateSchema>;
export type AdminVerification = z.infer<typeof adminVerificationsSchema>[number] & { documentUrl: string | null; selfieUrl: string | null };

/** A member can start a request only without a pending or approved one; the database enforces the same rule. */
export function canStartVerification(state: Pick<VerificationState, "verified" | "request">): boolean {
  return !state.verified && state.request?.status !== "pending" && state.request?.status !== "approved";
}
export function checkVerificationFile(file: { type: string; size: number }): string | null {
  if (!(VERIFICATION_FILE_TYPES as readonly string[]).includes(file.type)) return "Format accepté : JPEG, PNG, WebP ou PDF.";
  if (file.size > VERIFICATION_FILE_MAX) return "Fichier trop lourd (10 Mo au maximum).";
  if (file.size === 0) return "Fichier vide.";
  return null;
}
export function verificationFileName(kind: "piece" | "selfie", type: string, id: string): string {
  const ext = type === "application/pdf" ? "pdf" : type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  return `${kind}-${id}.${ext}`;
}
export const territoryInputSchema = z.object({
  timezone: z.string().trim().max(64).regex(/^[A-Za-z0-9_+\-/]*$/).default(""),
  declaredCountry: z.string().trim().toUpperCase().default("").transform((v) => findCountry(v)?.code ?? ""),
});
export const countryToggleSchema = z.object({ code: z.string().trim().toUpperCase().refine((v) => findCountry(v) !== null, "Pays inconnu"), active: z.boolean() });
