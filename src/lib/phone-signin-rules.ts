import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

/** Règles de la connexion par numéro de téléphone (code reçu par SMS). */

/**
 * Passe à `true` seulement une fois le fournisseur SMS configuré par le fondateur et un vrai code reçu.
 * Tant que c'est `false`, le bouton est masqué et aucun envoi n'est tenté (sinon chaque demande échoue côté serveur).
 */
export const PHONE_SIGNIN_AVAILABLE: boolean = false;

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

/** Message affiché au membre selon la réponse du service de connexion ; jamais le texte technique. */
export function smsErrorText(message: string, step: "send" | "verify"): string {
  const m = message.toLowerCase();
  if (/provider|not enabled|disabled|unsupported|sms.*(config|fail)|error sending/.test(m)) {
    return "La connexion par SMS n'est pas encore activée sur PANU. Utilisez Google ou votre e-mail en attendant.";
  }
  if (/already|registered|exists|taken/.test(m)) {
    return "Ce numéro est déjà associé à un autre compte PANU. Connectez-vous avec ce numéro ou utilisez-en un autre.";
  }
  if (/rate limit|too many|seconds/.test(m)) return "Trop de demandes. Patientez une minute avant de réessayer.";
  if (/signups? not allowed/.test(m)) return "Aucun compte PANU n'existe pour ce numéro.";
  if (step === "verify" && /expired|invalid|token/.test(m)) return "Code incorrect ou expiré. Vérifiez le SMS ou demandez un nouveau code.";
  if (/invalid.*phone|phone.*invalid/.test(m)) return "Ce numéro n'est pas accepté. Vérifiez le pays et le numéro.";
  return step === "send" ? "Le code n'a pas pu être envoyé. Réessayez." : "La vérification a échoué. Réessayez.";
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

/** Le service a-t-il bien mis ce numéro en attente d'un code SMS (et non accepté sans vérification) ? */
export function awaitsSmsCode(pendingPhone: string | null | undefined, requested: string): boolean {
  const digits = (v: string) => v.replace(/\D/g, "");
  return Boolean(pendingPhone) && digits(pendingPhone ?? "") === digits(requested);
}
