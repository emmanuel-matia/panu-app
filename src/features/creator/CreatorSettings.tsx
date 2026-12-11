import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { VerifiedBadge } from "@/features/verification/VerifiedBadge";
import { countryFlag, findCountry } from "@/lib/countries";
import { getCreatorOverview } from "@/lib/creator.functions";
import { creatorConditionText, maskAccount } from "@/lib/creator-rules";
import { getPayouts } from "@/lib/payouts.functions";
import { PAYOUT_METHODS, PAYOUT_STATUS_LABELS, PAYOUT_TERRITORY_SOON, payoutMethodsFor } from "@/lib/payouts-rules";
import { getVerification } from "@/lib/verification.functions";
import { VERIFICATION_CATEGORIES, VERIFICATION_STATUS_LABELS, VERIFICATION_TIERS } from "@/lib/verification-rules";

const day = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const card = "rounded-2xl border border-border bg-surface p-4";
const linkClass = "mt-3 inline-block text-sm font-medium text-accent underline";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-2 text-sm"><dt className="min-w-0 text-muted-foreground">{label}</dt><dd className="min-w-0 break-words text-foreground">{children}</dd></div>;
}

/** Paramètres créateur: read-only real state of certification, detected territory and receiving options. */
export function CreatorSettings() {
  const { user } = useAuth();
  const fetchVerification = useServerFn(getVerification);
  const fetchOverview = useServerFn(getCreatorOverview);
  const fetchPayouts = useServerFn(getPayouts);
  const v = useQuery({ queryKey: ["verification"], enabled: Boolean(user), queryFn: () => fetchVerification() });
  const o = useQuery({ queryKey: ["creator-overview", user?.id], enabled: Boolean(user), queryFn: () => fetchOverview() });
  const pay = useQuery({ queryKey: ["payouts"], enabled: Boolean(user), queryFn: () => fetchPayouts() });
  const prof = useQuery({
    queryKey: ["creator-territory", user?.id], enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("dial_code, timezone, territory_detected_at").eq("id", user?.id ?? "").maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  if (v.isPending || o.isPending || pay.isPending || prof.isPending) return <p className="text-sm text-muted-foreground">Chargement de vos paramètres créateur…</p>;
  if (v.isError || !v.data || o.isError || !o.data || pay.isError || !pay.data || prof.isError) return <p role="alert" className="text-sm text-destructive">Vos paramètres créateur ne peuvent pas être confirmés pour l’instant.</p>;

  const state = v.data;
  const req = state.request;
  const tierName = req ? VERIFICATION_TIERS.find((t) => t.tier === req.tier)?.name ?? req.tier : null;
  const category = req ? VERIFICATION_CATEGORIES.find((c) => c.value === req.category)?.label ?? req.category : null;
  const verifiedCondition = o.data.conditions.find((c) => c.key === "verified");
  const code = state.territory.country_code;
  const country = findCountry(code);
  const dial = prof.data?.dial_code ?? country?.dial ?? null;
  const methods = payoutMethodsFor(code);
  const last = pay.data.requests[0];
  const lastMethod = last ? PAYOUT_METHODS.find((m) => m.value === last.method)?.label ?? "Autre service" : null;

  return <div className="space-y-4">
    <section aria-labelledby="certif-titre" className={card}>
      <h2 id="certif-titre" className="text-sm font-semibold text-foreground">Certification Panu Verified</h2>
      <dl className="mt-1 divide-y divide-border">
        <Row label="Statut">{state.verified ? <span className="inline-flex items-center gap-1.5 font-medium"><VerifiedBadge />{state.founder ? "Certifié d’office (fondateur)" : "Compte certifié"}</span> : req ? VERIFICATION_STATUS_LABELS[req.status] ?? req.status : "Non certifié"}</Row>
        {req && !state.founder ? <>
          <Row label="Formule">{tierName}</Row>
          <Row label="Catégorie">{category}</Row>
          <Row label="Nom légal">{req.full_name}</Row>
          <Row label="Demande envoyée le">{day(req.created_at)}</Row>
          {req.reviewed_at ? <Row label="Décision le">{day(req.reviewed_at)}</Row> : null}
          {req.status === "rejected" && req.decision_note ? <Row label="Motif">{req.decision_note}</Row> : null}
        </> : null}
        {verifiedCondition ? <Row label="Monétisation">{verifiedCondition.state === "met" ? "Certification acceptée pour la monétisation" : creatorConditionText(verifiedCondition).detail}</Row> : null}
      </dl>
      <Link to="/parametres/$section" params={{ section: "panu-verified" }} className={linkClass}>{state.verified ? "Voir ma certification" : req?.status === "pending" ? "Suivre ma demande" : "Demander le badge bleu"}</Link>
    </section>

    <section aria-labelledby="territoire-titre" className={card}>
      <h2 id="territoire-titre" className="text-sm font-semibold text-foreground">Territoire détecté</h2>
      {code ? <dl className="mt-1 divide-y divide-border">
        <Row label="Pays">{countryFlag(code)} {state.territory.country_name ?? country?.name ?? code}</Row>
        {dial ? <Row label="Indicatif">{dial}</Row> : null}
        {prof.data?.timezone ? <Row label="Fuseau horaire">{prof.data.timezone}</Row> : null}
        {prof.data?.territory_detected_at ? <Row label="Dernière détection">{day(prof.data.territory_detected_at)}</Row> : null}
        <Row label="Monétisation">{state.territory.active ? "Ouverte dans votre pays" : PAYOUT_TERRITORY_SOON}</Row>
      </dl> : <p className="mt-2 text-sm text-muted-foreground">Votre pays n’a pas encore été détecté sur ce compte.{prof.data?.timezone ? ` Fuseau horaire connu : ${prof.data.timezone}.` : ""} Il sera enregistré à votre prochaine connexion depuis votre réseau habituel.</p>}
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Le pays est détecté automatiquement par PANU à la connexion et ne peut pas être modifié à la main. Votre adresse IP n’est pas conservée.</p>
    </section>

    <section aria-labelledby="reception-titre" className={card}>
      <h2 id="reception-titre" className="text-sm font-semibold text-foreground">Réception des revenus</h2>
      <p className="mt-1 text-xs text-muted-foreground">{code ? `Moyens proposés pour ${state.territory.country_name ?? code}` : "Moyens proposés tant que votre pays n’est pas détecté"} · versement manuel par PANU après vérification</p>
      <ul aria-label="Moyens de réception" className="mt-1 divide-y divide-border">
        {methods.map((m) => <li key={m.value} className="py-2 text-sm"><span className="block font-medium text-foreground">{m.label}</span><span className="block text-xs text-muted-foreground">{m.services.join(" · ")}</span></li>)}
        <li className="py-2 text-sm"><span className="block font-medium text-foreground">Autre service</span><span className="block text-xs text-muted-foreground">À préciser dans votre demande de retrait</span></li>
      </ul>
      <h3 className="mt-3 text-xs font-semibold text-muted-foreground">Dernier compte utilisé</h3>
      {last ? <dl className="divide-y divide-border">
        <Row label="Moyen">{lastMethod} · {last.provider}</Row>
        <Row label="Titulaire">{last.holder}</Row>
        <Row label="Compte">{maskAccount(last.account)}</Row>
        <Row label="Demande">{day(last.created_at)} · {PAYOUT_STATUS_LABELS[last.status] ?? last.status}</Row>
      </dl> : <p className="py-2 text-sm text-muted-foreground">Aucune demande de retrait pour l’instant. Vous indiquerez votre compte de réception à votre première demande.</p>}
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">PANU n’enregistre pas de compte de réception par défaut : il est indiqué à chaque demande. Le versement vers un compte Google Play n’est pas possible.</p>
      <Link to="/parametres/$section" params={{ section: "paiements" }} className={linkClass}>Ouvrir Paiements et retraits</Link>
    </section>
  </div>;
}
