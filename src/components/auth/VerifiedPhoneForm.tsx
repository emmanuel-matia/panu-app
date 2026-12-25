import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useAuth } from "@/hooks/useAuth";
import { usePhoneLinkAllowed } from "@/hooks/usePhoneSignIn";
import { supabase } from "@/integrations/supabase/client";
import { COUNTRIES, countryLabel } from "@/lib/countries";
import { SMS_CODE_LENGTH, SMS_OPEN_COUNTRIES, guessPhoneCountry, isSmsCode, smsReasonText, toE164 } from "@/lib/phone-signin-rules";
import { requestLinkCode, verifyLinkCode } from "@/lib/sms-otp.functions";

const field = "h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground";

/**
 * Rattache un numéro vérifié par SMS au compte déjà connecté (Google, e-mail…) : le membre pourra ensuite
 * se connecter avec ce numéro et retrouver ce même compte. Rien n'est affiché tant que les SMS ne sont pas ouverts.
 */
export function VerifiedPhoneForm({ discoverable }: { discoverable: boolean }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const allowed = usePhoneLinkAllowed(Boolean(user));
  const requestCode = useServerFn(requestLinkCode);
  const verifyCode = useServerFn(verifyLinkCode);
  const [country, setCountry] = useState("CD");
  const [number, setNumber] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCountry(guessPhoneCountry(navigator.languages, SMS_OPEN_COUNTRIES));
  }, []);

  if (!allowed || !user) return null;

  if (user.phone && !sentTo) {
    return <p className="mt-2 text-sm text-foreground">Numéro vérifié : •••{user.phone.slice(-3)} — il permet aussi de vous connecter.</p>;
  }

  async function sendCode() {
    const phone = toE164(country, number);
    if (!phone) { setError("Numéro invalide pour ce pays. Vérifiez le pays et le numéro."); return; }
    setError(null);
    setBusy(true);
    try {
      const result = await requestCode({ data: { phone } });
      if (!result.ok) { setError(smsReasonText(result.reason, "seconds" in result ? result.seconds : undefined)); return; }
      setSentTo(phone);
      setCode("");
    } catch {
      setError("Le code n'a pas pu être envoyé. Vérifiez votre connexion et réessayez.");
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    if (!sentTo) return;
    if (!isSmsCode(code)) { setError(`Saisissez les ${SMS_CODE_LENGTH} chiffres reçus par SMS.`); return; }
    setError(null);
    setBusy(true);
    let saveError: unknown = null;
    try {
      const result = await verifyCode({ data: { phone: sentTo, code } });
      if (!result.ok) { setError(smsReasonText(result.reason)); return; }
      ({ error: saveError } = await supabase.rpc("set_my_phone", { _phone: sentTo, _discoverable: discoverable }));
      await supabase.auth.refreshSession();
      void queryClient.invalidateQueries({ queryKey: ["sms-signin-open"] });
    } catch {
      setError("La vérification a échoué. Vérifiez votre connexion et réessayez.");
      return;
    } finally {
      setBusy(false);
    }
    setSentTo(null);
    setNumber("");
    if (saveError) toast.error("Numéro vérifié, mais non enregistré pour vos contacts. Réessayez ci-dessous.");
    else toast.success("Numéro vérifié et associé à votre compte.");
    void queryClient.invalidateQueries({ queryKey: ["my-phone"] });
  }

  return (
    <div className="mt-3 space-y-2 rounded-xl border border-border p-3">
      <p className="text-sm font-medium text-foreground">Vérifier mon numéro par SMS</p>
      {sentTo ? (
        <>
          <p className="text-xs text-muted-foreground">Code envoyé au {sentTo}.</p>
          <input inputMode="numeric" autoComplete="one-time-code" maxLength={SMS_CODE_LENGTH} value={code} aria-label="Code reçu par SMS"
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={`${field} text-center tracking-[0.4em]`} />
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => void verify()} className="h-10 rounded-full bg-brand px-5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
              {busy ? "Vérification…" : "Valider le code"}
            </button>
            <button type="button" onClick={() => { setSentTo(null); setError(null); }} className="h-10 rounded-full border border-border px-5 text-sm font-semibold text-muted-foreground">
              Modifier le numéro
            </button>
          </div>
        </>
      ) : (
        <>
          <select value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Pays" className={field}>
            {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{countryLabel(c)}</option>)}
          </select>
          <input type="tel" inputMode="tel" autoComplete="tel-national" value={number} onChange={(e) => setNumber(e.target.value)} aria-label="Numéro à vérifier" className={field} />
          <button type="button" disabled={busy || !number} onClick={() => void sendCode()} className="h-10 rounded-full bg-brand px-5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            {busy ? "Envoi du code…" : "Recevoir le code par SMS"}
          </button>
        </>
      )}
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
