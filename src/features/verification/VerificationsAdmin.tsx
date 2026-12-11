import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, Globe2, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useStepUp } from "@/components/security/StepUp";
import { CoinField } from "@/features/wallet/CoinControls";
import { COUNTRIES, countryFlag, findCountry } from "@/lib/countries";
import { formatGiftMoney } from "@/lib/gifts-data";
import { isStepUpRequiredError } from "@/lib/passkey-rules";
import { decideVerification, getAdminVerifications, getMonetizationCountries, setMonetizationCountry } from "@/lib/verification.functions";
import { VERIFICATION_CATEGORIES, VERIFICATION_STATUS_LABELS, VERIFICATION_TIERS, verificationDecisionSchema, type AdminVerification } from "@/lib/verification-rules";

function Row({ r }: { r: AdminVerification }) {
  const decide = useServerFn(decideVerification);
  const cache = useQueryClient();
  const stepUp = useStepUp();
  const [note, setNote] = useState("");
  const [reference, setReference] = useState("");
  const m = useMutation({ mutationFn: (input: Parameters<typeof decide>[0]) => decide(input), onSuccess: (res) => { void cache.invalidateQueries({ queryKey: ["admin", "verifications"] }); toast.success(res.status === "approved" ? "Badge bleu attribué" : "Demande rejetée"); },
    onError: (error, variables) => { if (isStepUpRequiredError(error.message)) stepUp.request(() => m.mutate(variables)); else toast.error(error.message); } });
  function act(action: "approve" | "reject" | "revoke") {
    const input = verificationDecisionSchema.safeParse({ id: r.id, action, note, paymentReference: reference });
    if (!input.success) { toast.error(input.error.errors[0]?.message ?? "Décision invalide"); return; }
    m.mutate({ data: input.data });
  }
  const country = findCountry(r.country_code);
  return <li className="space-y-2 py-4 text-sm">
    {stepUp.dialog}
    <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate font-semibold">{r.full_name}</p><p className="truncate text-xs text-muted-foreground">@{r.username}{r.display_name ? ` · ${r.display_name}` : ""}</p></div><span className={`shrink-0 text-xs ${r.status === "approved" ? "text-accent" : r.status === "rejected" ? "text-destructive" : "text-gold"}`}>{VERIFICATION_STATUS_LABELS[r.status]}</span></div>
    <p className="text-xs text-muted-foreground">Formule {VERIFICATION_TIERS.find((t) => t.tier === r.tier)?.name ?? r.tier} · {formatGiftMoney(r.price_minor, r.exponent, r.currency)} / mois · {VERIFICATION_CATEGORIES.find((c) => c.value === r.category)?.label ?? r.category}<br />Pays détecté : {country ? `${countryFlag(country.code)} ${country.name}` : "non détecté"} · demandée le {new Date(r.created_at).toLocaleString("fr-FR")}</p>
    {r.status === "pending" ? <div className="flex flex-wrap gap-2">
      {r.documentUrl ? <Button asChild size="sm" variant="outline"><a href={r.documentUrl} target="_blank" rel="noreferrer">Voir la pièce d’identité</a></Button> : <span className="text-xs text-destructive">Pièce introuvable</span>}
      {r.selfieUrl ? <Button asChild size="sm" variant="outline"><a href={r.selfieUrl} target="_blank" rel="noreferrer">Voir le selfie</a></Button> : <span className="text-xs text-destructive">Selfie introuvable</span>}
    </div> : null}
    {r.payment_reference ? <p className="break-all text-xs text-muted-foreground">Référence du paiement : {r.payment_reference}</p> : null}
    {r.decision_note ? <p className="text-xs text-muted-foreground">Motif : {r.decision_note}</p> : null}
    {r.status !== "rejected" ? <div className="space-y-2">
      {r.status === "pending" ? <CoinField label="Référence du paiement de la formule que vous avez vérifié (facultatif)"><Input maxLength={160} value={reference} onChange={(e) => setReference(e.target.value)} /></CoinField> : null}
      <CoinField label={r.status === "pending" ? "Motif (obligatoire pour rejeter)" : "Motif du retrait du badge"}><Input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></CoinField>
      <div className="flex flex-wrap gap-2">{r.status === "pending" ? <><Button size="sm" disabled={m.isPending} onClick={() => act("approve")}>Approuver (Attribuer Badge Bleu)</Button><Button size="sm" variant="outline" disabled={m.isPending} onClick={() => act("reject")}>Rejeter</Button></> : <Button size="sm" variant="outline" disabled={m.isPending} onClick={() => act("revoke")}>Retirer le badge</Button>}</div>
    </div> : null}
  </li>;
}

function Countries() {
  const fetch = useServerFn(getMonetizationCountries);
  const save = useServerFn(setMonetizationCountry);
  const cache = useQueryClient();
  const stepUp = useStepUp();
  const [search, setSearch] = useState("");
  const q = useQuery({ queryKey: ["admin", "monetization-countries"], queryFn: () => fetch() });
  const m = useMutation({ mutationFn: (input: Parameters<typeof save>[0]) => save(input), onSuccess: () => { void cache.invalidateQueries({ queryKey: ["admin", "monetization-countries"] }); toast.success("Pays mis à jour"); },
    onError: (error, variables) => { if (isStepUpRequiredError(error.message)) stepUp.request(() => m.mutate(variables)); else toast.error(error.message); } });
  const active = new Set(q.data ?? []);
  const term = search.trim().toLowerCase();
  const shown = COUNTRIES.filter((c) => (term ? c.name.toLowerCase().includes(term) || c.code.toLowerCase() === term : active.has(c.code)));
  return <section className="space-y-3 border-t border-border pt-5">
    {stepUp.dialog}
    <h2 className="flex items-center gap-2 text-lg font-semibold tracking-normal"><Globe2 className="text-gold" />Pays éligibles à la monétisation</h2>
    <p className="text-xs leading-relaxed text-muted-foreground">{q.data ? `${active.size} pays actifs.` : ""} Un créateur ne peut demander un retrait que si son pays détecté est actif. Recherchez un pays pour l’activer ou le désactiver.</p>
    <Input aria-label="Rechercher un pays" placeholder="Rechercher un pays" value={search} onChange={(e) => setSearch(e.target.value)} />
    {q.isPending ? <p className="py-4 text-sm text-muted-foreground">Chargement des pays…</p> : q.isError ? <p role="alert" className="text-sm text-destructive">Pays inaccessibles : {q.error.message}</p> : !shown.length ? <p className="py-4 text-sm text-muted-foreground">Aucun pays trouvé.</p> : <ul aria-label="Pays de monétisation" className="divide-y divide-border">{shown.slice(0, 60).map((c) => <li key={c.code} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2 text-sm">
      <span className="min-w-0 truncate">{countryFlag(c.code)} {c.name} <span className="text-xs text-muted-foreground">{c.dial}</span></span>
      <Button size="sm" variant={active.has(c.code) ? "outline" : "default"} disabled={m.isPending} onClick={() => m.mutate({ data: { code: c.code, active: !active.has(c.code) } })}>{active.has(c.code) ? "Désactiver" : "Activer"}</Button>
    </li>)}</ul>}
  </section>;
}

/** Founder only: review of Panu Verified requests and the list of monetization countries. */
export function VerificationsAdmin() {
  const fetch = useServerFn(getAdminVerifications);
  const q = useQuery({ queryKey: ["admin", "verifications"], queryFn: () => fetch() });
  return <>
    <section className="space-y-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold tracking-normal"><BadgeCheck className="text-accent" />Certifications Panu Verified</h2>
      <p className="text-xs leading-relaxed text-muted-foreground">Ouvrez la pièce et le selfie, comparez-les au nom légal, puis décidez. Les fichiers sont supprimés dès votre décision. Le paiement de la formule n’est pas encaissé par PANU : vérifiez-le vous-même avant d’approuver.</p>
      {q.isPending ? <p className="py-6 text-sm text-muted-foreground">Chargement des demandes…</p> : q.isError || !q.data ? <p role="alert" className="text-sm text-destructive">Demandes inaccessibles : {q.error?.message}</p> : !q.data.length ? <p className="py-6 text-sm text-muted-foreground">Aucune demande de certification.</p> : <ul className="divide-y divide-border">{q.data.map((r) => <Row key={r.id} r={r} />)}</ul>}
      <p className="flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-4 shrink-0" />Réservé au fondateur. Confirmation de sécurité requise.</p>
    </section>
    <Countries />
  </>;
}
