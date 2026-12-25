import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { ActionButton } from "@/components/common/ActionButton";
import { AuthShell } from "@/components/layout/AuthShell";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { COUNTRIES, countryLabel } from "@/lib/countries";
import { PHONE_SIGNIN_AVAILABLE, SMS_CODE_LENGTH, SMS_RESEND_SECONDS, guessPhoneCountry, isSmsCode, smsErrorText, toE164 } from "@/lib/phone-signin-rules";

export const Route = createFileRoute("/connexion-telephone")({
  head: () => ({
    meta: [
      { title: "Connexion par téléphone — PANU" },
      { name: "description", content: "Connectez-vous à PANU avec votre numéro de téléphone et un code reçu par SMS." },
      { property: "og:title", content: "Connexion par téléphone — PANU" },
      { property: "og:description", content: "Recevez un code par SMS pour accéder à votre compte PANU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PhoneSignInPage,
});

const field = "w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm text-foreground focus:border-ring focus:outline-none";

function PhoneSignInPage() {
  const navigate = useNavigate();
  const { session, loading } = useAuth();
  const [country, setCountry] = useState("CD");
  const [number, setNumber] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    setCountry(guessPhoneCountry(navigator.languages, COUNTRIES.map((c) => c.code)));
  }, []);

  useEffect(() => {
    if (!loading && session) void navigate({ to: "/", replace: true });
  }, [loading, session, navigate]);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  async function send(phone: string) {
    setError(null);
    setBusy(true);
    const { error: sendError } = await supabase.auth.signInWithOtp({ phone });
    setBusy(false);
    if (sendError) { setError(smsErrorText(sendError.message, "send")); return; }
    setSentTo(phone);
    setCode("");
    setWait(SMS_RESEND_SECONDS);
  }

  function submitNumber(event: React.FormEvent) {
    event.preventDefault();
    const phone = toE164(country, number);
    if (!phone) { setError("Numéro invalide pour ce pays. Vérifiez le pays et le numéro."); return; }
    void send(phone);
  }

  async function submitCode(event: React.FormEvent) {
    event.preventDefault();
    if (!sentTo) return;
    if (!isSmsCode(code)) { setError(`Saisissez les ${SMS_CODE_LENGTH} chiffres reçus par SMS.`); return; }
    setError(null);
    setBusy(true);
    const { error: verifyError } = await supabase.auth.verifyOtp({ phone: sentTo, token: code, type: "sms" });
    setBusy(false);
    if (verifyError) { setError(smsErrorText(verifyError.message, "verify")); return; }
    void navigate({ to: "/", replace: true });
  }

  if (!PHONE_SIGNIN_AVAILABLE) {
    return (
      <AuthShell
        title="Connexion par téléphone"
        subtitle="La connexion par SMS n'est pas encore activée sur PANU."
        footer={<Link to="/connexion" className="font-semibold text-accent underline">Autres moyens de connexion</Link>}
      >
        <p className="text-center text-sm text-muted-foreground">Utilisez Google ou votre e-mail en attendant.</p>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Connexion par téléphone"
      subtitle={sentTo ? `Saisissez le code envoyé par SMS au ${sentTo}.` : "Recevez un code par SMS pour vous connecter ou créer votre compte."}
      footer={<Link to="/connexion" className="font-semibold text-accent underline">Autres moyens de connexion</Link>}
    >
      {sentTo ? (
        <form className="space-y-4" onSubmit={(e) => void submitCode(e)}>
          <div className="space-y-1.5">
            <label htmlFor="sms-code" className="text-xs font-medium text-muted-foreground">Code reçu par SMS</label>
            <input id="sms-code" inputMode="numeric" autoComplete="one-time-code" maxLength={SMS_CODE_LENGTH} required value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={`${field} text-center text-lg tracking-[0.4em]`} />
          </div>
          {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
          <ActionButton type="submit" className="w-full" disabled={busy}>{busy ? "Vérification…" : "Valider le code"}</ActionButton>
          <button type="button" disabled={busy || wait > 0} onClick={() => void send(sentTo)} className="block w-full text-center text-xs text-muted-foreground underline disabled:no-underline disabled:opacity-60">
            {wait > 0 ? `Renvoyer le code dans ${wait} s` : "Renvoyer le code"}
          </button>
          <button type="button" onClick={() => { setSentTo(null); setError(null); }} className="block w-full text-center text-xs text-muted-foreground underline">Modifier le numéro</button>
        </form>
      ) : (
        <form className="space-y-4" onSubmit={submitNumber}>
          <div className="space-y-1.5">
            <label htmlFor="phone-country" className="text-xs font-medium text-muted-foreground">Pays</label>
            <select id="phone-country" value={country} onChange={(e) => setCountry(e.target.value)} className={field}>
              {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{countryLabel(c)}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="phone-number" className="text-xs font-medium text-muted-foreground">Numéro de téléphone</label>
            <input id="phone-number" type="tel" inputMode="tel" autoComplete="tel-national" required value={number} onChange={(e) => setNumber(e.target.value)} className={field} />
          </div>
          {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
          <ActionButton type="submit" className="w-full" disabled={busy}>{busy ? "Envoi du code…" : "Recevoir le code par SMS"}</ActionButton>
          <p className="text-center text-xs text-muted-foreground">Le numéro sert uniquement à vous identifier. PANU ne passe aucun appel téléphonique.</p>
        </form>
      )}
    </AuthShell>
  );
}
