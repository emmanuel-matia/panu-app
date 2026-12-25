import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { ActionButton } from "@/components/common/ActionButton";
import { PhoneButton } from "@/components/auth/PhoneButton";
import { AuthShell } from "@/components/layout/AuthShell";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { COUNTRIES, countryLabel } from "@/lib/countries";
import { ACCOUNT_TYPES, parseAccountType, type AccountType } from "@/lib/profile-categories";
import { savePendingCountry } from "@/lib/territory-sync";
import { detectCountry } from "@/lib/verification.functions";
import { capturePendingReferral, readPendingReferral } from "@/lib/invite";
import { CONSENT_VERSION, makePendingConsent, savePendingConsent } from "@/lib/legal-consent";
import { cleanReferralCode } from "@/lib/prefs";
import { isUsernameAvailable, normalizeUsername } from "@/lib/profiles";

export const Route = createFileRoute("/inscription")({
  head: () => ({
    meta: [
      { title: "Inscription — PANU" },
      {
        name: "description",
        content:
          "Créez votre compte PANU et rejoignez la plateforme africaine numérique des créateurs.",
      },
      { property: "og:title", content: "Inscription — PANU" },
      {
        property: "og:description",
        content: "Rejoignez PANU : créez, partagez, apprenez, achetez, gagnez.",
      },
    ],
  }),
  component: InscriptionPage,
});

function InscriptionPage() {
  const navigate = useNavigate();
  const { session, loading } = useAuth();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [referral, setReferral] = useState("");
  const [country, setCountry] = useState("");
  const [accountType, setAccountType] = useState<AccountType>("personnel");
  const [countryTouched, setCountryTouched] = useState(false);
  // Pays pré-rempli par la détection du réseau ; la personne peut le corriger.
  useEffect(() => {
    let active = true;
    detectCountry().then((r) => { if (active && r.countryCode) setCountry((current) => current || r.countryCode || ""); }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmationEnvoyee, setConfirmationEnvoyee] = useState(false);

  useEffect(() => {
    capturePendingReferral(window.location.search);
    setReferral(readPendingReferral() ?? "");
  }, []);

  useEffect(() => {
    if (!loading && session) {
      void navigate({ to: "/profil", replace: true });
    }
  }, [loading, session, navigate]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const normalized = normalizeUsername(username);
    if (normalized.length < 3) {
      setError(
        "Le nom d'utilisateur doit contenir au moins 3 caractères (lettres, chiffres, . ou _).",
      );
      return;
    }
    if (password.length < 8) {
      setError("Le mot de passe doit contenir au moins 8 caractères.");
      return;
    }

    const typedReferral = referral.trim();
    if (typedReferral && !cleanReferralCode(typedReferral)) {
      setError("Ce code de parrainage n'est pas valide (6 à 12 lettres ou chiffres).");
      return;
    }
    const code = cleanReferralCode(typedReferral);
    if (code) capturePendingReferral(`?ref=${code}`);

    if (!accepted) {
      setError("Vous devez accepter les CGU et la Politique de confidentialité pour créer un compte.");
      return;
    }

    setSubmitting(true);

    if (!(await isUsernameAvailable(normalized))) {
      setSubmitting(false);
      setError("Ce nom d'utilisateur est déjà pris.");
      return;
    }

    // Preuve du consentement : enregistrée en base dès la première connexion (même sur un autre appareil).
    const consent = makePendingConsent("inscription");
    savePendingConsent(consent);
    if (country) savePendingCountry(country);

    const { data, error: signUpError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/connexion`,
        data: { username: normalized, display_name: normalized, legal_consent: consent, account_type: accountType, ...(country ? { country_code: country } : {}) },
      },
    });

    setSubmitting(false);

    if (signUpError) {
      setError(
        signUpError.message === "User already registered"
          ? "Un compte existe déjà avec cette adresse e-mail."
          : signUpError.message,
      );
      return;
    }

    if (!data.session) {
      setConfirmationEnvoyee(true);
      return;
    }

    void navigate({ to: "/profil", replace: true });
  }

  if (confirmationEnvoyee) {
    return (
      <AuthShell
        title="Vérifiez votre e-mail"
        subtitle="Une dernière étape avant d'entrer dans PANU."
        footer={
          <Link to="/connexion" className="font-semibold text-accent underline">
            Retour à la connexion
          </Link>
        }
      >
        <p className="text-sm text-surface-foreground">
          Nous avons envoyé un lien de confirmation à <strong>{email}</strong>. Ouvrez ce
          lien pour activer votre compte, puis connectez-vous.
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Rejoignez PANU"
      subtitle="Créez. Partagez. Apprenez. Achetez. Gagnez."
      footer={
        <>
          Vous avez déjà un compte ?{" "}
          <Link to="/connexion" className="font-semibold text-accent underline">
            Se connecter
          </Link>
        </>
      }
    >
      <PhoneButton className="mb-4" />
      <form className="space-y-4" onSubmit={handleSubmit}>
        <div className="space-y-1.5">
          <label htmlFor="username" className="text-xs font-medium text-muted-foreground">
            Nom d'utilisateur
          </label>
          <input
            id="username"
            type="text"
            required
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm text-foreground focus:border-ring focus:outline-none"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="signup-email" className="text-xs font-medium text-muted-foreground">
            Adresse e-mail
          </label>
          <input
            id="signup-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm text-foreground focus:border-ring focus:outline-none"
          />
        </div>
        <div className="space-y-1.5">
          <label
            htmlFor="signup-password"
            className="text-xs font-medium text-muted-foreground"
          >
            Mot de passe
          </label>
          <input
            id="signup-password"
            type="password"
            required
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm text-foreground focus:border-ring focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="signup-account-type" className="text-xs font-medium text-muted-foreground">
            Type de compte
          </label>
          <select
            id="signup-account-type"
            value={accountType}
            onChange={(event) => setAccountType(parseAccountType(event.target.value))}
            className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm text-foreground focus:border-ring focus:outline-none"
          >
            {ACCOUNT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">Modifiable à tout moment depuis « Modifier le profil ».</p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="signup-country" className="text-xs font-medium text-muted-foreground">
            Pays{country && !countryTouched ? " (détecté automatiquement)" : ""}
          </label>
          <select
            id="signup-country"
            value={country}
            onChange={(event) => { setCountry(event.target.value); setCountryTouched(true); }}
            className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm text-foreground focus:border-ring focus:outline-none"
          >
            <option value="">Sélectionner votre pays</option>
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>{countryLabel(c)}</option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="signup-referral" className="text-xs font-medium text-muted-foreground">
            Code de parrainage (facultatif)
          </label>
          <input
            id="signup-referral"
            type="text"
            autoCapitalize="characters"
            maxLength={12}
            value={referral}
            onChange={(event) => setReferral(event.target.value.toUpperCase())}
            className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm text-foreground focus:border-ring focus:outline-none"
          />
        </div>

        <label htmlFor="signup-consent" className="flex items-start gap-3 text-xs leading-relaxed text-muted-foreground">
          <input
            id="signup-consent"
            type="checkbox"
            checked={accepted}
            onChange={(event) => setAccepted(event.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-primary"
          />
          <span>
            J'ai lu et j'accepte les{" "}
            <Link to="/conditions" target="_blank" className="font-semibold text-accent underline">
              Conditions générales d'utilisation
            </Link>{" "}
            et la{" "}
            <Link to="/confidentialite" target="_blank" className="font-semibold text-accent underline">
              Politique de confidentialité
            </Link>{" "}
            de PANU (version {CONSENT_VERSION}).
          </span>
        </label>

        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}

        <ActionButton type="submit" className="w-full" disabled={submitting || !accepted}>
          {submitting ? "Création du compte…" : "Créer mon compte"}
        </ActionButton>
      </form>
    </AuthShell>
  );
}
