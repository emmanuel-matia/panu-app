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
  if (/rate limit|too many|seconds/.test(m)) return "Trop de demandes. Patientez une minute avant de réessayer.";
  if (/signups? not allowed/.test(m)) return "Aucun compte PANU n'existe pour ce numéro.";
  if (step === "verify" && /expired|invalid|token/.test(m)) return "Code incorrect ou expiré. Vérifiez le SMS ou demandez un nouveau code.";
  if (/invalid.*phone|phone.*invalid/.test(m)) return "Ce numéro n'est pas accepté. Vérifiez le pays et le numéro.";
  return step === "send" ? "Le code n'a pas pu être envoyé. Réessayez." : "La vérification a échoué. Réessayez.";
}
