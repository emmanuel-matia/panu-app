import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

/** Règles de la connexion par numéro de téléphone (code reçu par SMS). */

/** Pays où l'envoi de SMS a été ouvert par le fondateur (lancement : RD Congo seule). */
export const SMS_OPEN_COUNTRIES: readonly string[] = ["CD"];
/** Durée de validité d'un code. */
export const SMS_CODE_TTL_SECONDS = 600;
/** Plafond d'envois par 24 h, tous numéros confondus : au-delà, les envois se suspendent d'eux-mêmes. */
export const SMS_DAILY_CAP = 200;

export const SMS_CODE_LENGTH = 6;
/** Délai avant de pouvoir redemander un code. */
export const SMS_RESEND_SECONDS = 60;

/** Numéro international complet (+243…), ou `null` si le numéro n'est pas valide pour ce pays. */
export function toE164(countryCode: string, raw: string): string | null {
  const parsed = parsePhoneNumberFromString(raw.trim(), countryCode as CountryCode);
  return parsed?.isValid() ? parsed.number : null;
}

export function isSmsCode(value: string): boolean {
  return new RegExp(`^\\d{${SMS_CODE_LENGTH}}$`).test(value);
}

/** Le pays de ce numéro international est-il ouvert aux SMS ? */
export function isSmsCountryOpen(e164: string): boolean {
  const country = parsePhoneNumberFromString(e164)?.country;
  return Boolean(country && SMS_OPEN_COUNTRIES.includes(country));
}

/** Texte du SMS : le code, sa durée, et rien d'autre. */
export function smsText(code: string): string {
  return `PANU : votre code de verification est ${code}. Il expire dans ${SMS_CODE_TTL_SECONDS / 60} minutes. Ne le partagez avec personne.`;
}

export type SmsReason =
  | "closed" | "country" | "invalid" | "wait" | "phone_limit" | "ip_limit" | "daily_cap" | "unavailable"
  | "none" | "expired" | "locked" | "wrong" | "taken" | "session";

/** Message affiché au membre ; jamais le texte technique du fournisseur. */
export function smsReasonText(reason: SmsReason, seconds?: number): string {
  switch (reason) {
    case "closed": return "La connexion par SMS n'est pas encore ouverte sur PANU. Utilisez Google ou votre e-mail en attendant.";
    case "country": return "Les SMS PANU sont ouverts pour la RD Congo (+243) pour le moment.";
    case "invalid": return "Ce numéro n'est pas accepté. Vérifiez le pays et le numéro.";
    case "wait": return `Un code vient d'être envoyé. Patientez ${seconds ?? SMS_RESEND_SECONDS} s avant d'en demander un autre.`;
    case "phone_limit": return "Trop de codes demandés pour ce numéro. Réessayez dans une heure.";
    case "ip_limit": return "Trop de demandes depuis cette connexion. Réessayez dans une heure.";
    case "daily_cap":
    case "unavailable": return "L'envoi de SMS est momentanément indisponible. Réessayez plus tard ou utilisez Google ou votre e-mail.";
    case "none": return "Aucun code en attente pour ce numéro. Demandez un nouveau code.";
    case "expired": return "Ce code a expiré. Demandez un nouveau code.";
    case "locked": return "Trop d'essais incorrects. Demandez un nouveau code.";
    case "wrong": return "Code incorrect. Vérifiez le SMS et réessayez.";
    case "taken": return "Ce numéro est déjà associé à un autre compte PANU. Connectez-vous avec ce numéro ou utilisez-en un autre.";
    case "session": return "Code vérifié, mais la session n'a pas pu s'ouvrir. Réessayez.";
  }
}

/**
 * Pays proposé par défaut pour l'indicatif, d'après la langue de l'appareil (« fr-CD » → CD).
 * Simple suggestion : le membre peut toujours choisir un autre pays.
 */
export function guessPhoneCountry(locales: readonly string[], known: readonly string[], fallback = "CD"): string {
  for (const locale of locales) {
    const region = /[-_]([A-Za-z]{2})\b/.exec(locale)?.[1]?.toUpperCase();
    if (region && known.includes(region)) return region;
  }
  return fallback;
}

export type SignInMethod = "google" | "apple" | "email" | "phone";

export const SIGN_IN_METHOD_LABELS: Record<SignInMethod, string> = {
  google: "Google",
  apple: "Apple",
  email: "E-mail et mot de passe",
  phone: "Numéro de téléphone (code SMS)",
};

/** Méthodes de connexion réellement rattachées à ce compte PANU, sans doublon. */
export function linkedSignInMethods(account: {
  identities?: readonly { provider: string }[] | null | undefined;
  phone?: string | null | undefined;
}): SignInMethod[] {
  const found = new Set<SignInMethod>();
  for (const identity of account.identities ?? []) {
    if (identity.provider === "google" || identity.provider === "apple" || identity.provider === "email" || identity.provider === "phone") {
      found.add(identity.provider);
    }
  }
  if (account.phone) found.add("phone");
  return (["google", "apple", "email", "phone"] as const).filter((m) => found.has(m));
}
