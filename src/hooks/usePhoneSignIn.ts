import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import { smsLinkStatus, smsSignInStatus } from "@/lib/sms-otp.functions";

/** Connexion par SMS ouverte à tous ? Décidé par le serveur (un vrai code a déjà été reçu et validé). */
export function usePhoneSignInOpen(): boolean {
  const status = useServerFn(smsSignInStatus);
  const query = useQuery({ queryKey: ["sms-signin-open"], queryFn: () => status(), staleTime: 5 * 60_000 });
  return query.data?.open === true;
}

/** Ce compte peut-il vérifier un numéro par SMS ? (tous une fois le service ouvert ; le fondateur seul avant) */
export function usePhoneLinkAllowed(enabled: boolean): boolean {
  const status = useServerFn(smsLinkStatus);
  const query = useQuery({ queryKey: ["sms-link-allowed"], queryFn: () => status(), enabled, staleTime: 60_000 });
  return query.data?.allowed === true;
}
