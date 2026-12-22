import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Note } from "@/components/settings/controls";
import { formatGiftMoney } from "@/lib/gifts-data";
import { cancelPayout, getPayouts, requestPayout } from "@/lib/payouts.functions";
import { COUNTRIES, countryFlag, findCountry } from "@/lib/countries";
import { getVerification } from "@/lib/verification.functions";
import { checkPayoutAmount, OTHER_SERVICE, PAYOUT_METHODS, PAYOUT_METHODS_CLOSED, PAYOUT_TERRITORY_SOON, payoutMethodsFor, PAYOUT_STATUS_LABELS, payoutCriterionText, payoutEligible, payoutIsOpen, payoutMonthlyLeft, payoutRequestSchema, nextPayoutDay } from "@/lib/payouts-rules";
import { CoinField, CoinSelect } from "./CoinControls";

/** Creator side of manual withdrawals: real balances, one open request, paid by the founder by hand. */
export function PayoutPanel() {
  const fetch = useServerFn(getPayouts);
  const send = useServerFn(requestPayout);
  const cancel = useServerFn(cancelPayout);
  const cache = useQueryClient();
  const q = useQuery({ queryKey: ["payouts"], queryFn: () => fetch() });
  const fetchState = useServerFn(getVerification);
  const territory = useQuery({ queryKey: ["verification"], queryFn: () => fetchState() });
  const detected = territory.data?.territory.country_code ?? null;
  const [open, setOpen] = useState(false);
  const [currency, setCurrency] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<string>("mobile_money");
  const [service, setService] = useState<string>("M-Pesa");
  const [other, setOther] = useState("");
  const [country, setCountry] = useState("");
  // Le pays détecté pré-remplit le pays du compte et les moyens proposés.
  useEffect(() => { if (detected && !country) { setCountry(detected); const first = payoutMethodsFor(detected)[0]; if (first) { setMethod(first.value); setService(first.services[0]); } } }, [detected, country]);
  const [holder, setHolder] = useState("");
  const [account, setAccount] = useState("");
  const request = useRef<string | null>(null);
  const refresh = () => { void cache.invalidateQueries({ queryKey: ["payouts"] }); };
  const submit = useMutation({ mutationFn: (input: Parameters<typeof send>[0]) => send(input), onSuccess: () => { request.current = null; setOpen(false); setAmount(""); refresh(); toast.success("Demande de retrait envoyée"); }, onError: (e) => toast.error(e.message) });
  const undo = useMutation({ mutationFn: (id: string) => cancel({ data: { id } }), onSuccess: () => { refresh(); toast.success("Demande annulée"); }, onError: (e) => toast.error(e.message) });
  if (q.isPending) return <Note>Chargement de vos retraits…</Note>;
  if (q.isError || !q.data) return <p role="alert" className="text-sm text-destructive">Vos retraits ne peuvent pas être confirmés pour l’instant.</p>;
  const { balances, requests, minimums, rules, eligibility } = q.data;
  const eligible = payoutEligible(eligibility);
  const monthLeft = payoutMonthlyLeft(q.data.month_count, rules.monthly_max);
  const withdrawable = balances.filter((b) => b.minimum_minor !== null);
  const balance = withdrawable.find((b) => b.currency === currency) ?? withdrawable[0];
  const hasOpen = balance ? requests.some((r) => r.currency === balance.currency && payoutIsOpen(r.status)) : false;
  const canAsk = Boolean(eligible && monthLeft > 0 && balance && balance.minimum_minor !== null && !hasOpen && BigInt(balance.available_minor) >= BigInt(balance.minimum_minor));
  const methods = payoutMethodsFor(country || detected);
  const def = methods.find((m) => m.value === method) ?? methods[0] ?? PAYOUT_METHODS[0];
  const soon = eligibility.some((c) => c.key === "territory" && c.state !== "met" && !c.missing);
  const minimumText = minimums.map((m) => formatGiftMoney(m.minimum_minor, m.exponent, m.currency)).join(" · ");
  function submitForm() {
    if (!balance) return;
    const check = checkPayoutAmount(amount, balance, hasOpen);
    if (!check.ok) { toast.error(check.reason); return; }
    request.current ??= crypto.randomUUID();
    const input = payoutRequestSchema.safeParse({ requestId: request.current, currency: balance.currency, amountMinor: check.amountMinor, method, provider: service === OTHER_SERVICE ? other : service, country, holder, account });
    if (!input.success) { toast.error(input.error.errors[0]?.message ?? "Demande invalide"); return; }
    submit.mutate({ data: input.data });
  }
  return <div className="space-y-3 border-t border-border py-3">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"><p className="min-w-0 text-sm font-medium text-foreground">Retraits</p><span className="shrink-0 rounded-full border border-gold/50 px-2 py-0.5 text-xs text-gold">Traités à la main</span></div>
    <p className="text-xs leading-relaxed text-muted-foreground">Minimum de retrait : {minimumText || "non défini"}. Maximum : {rules.monthly_max} retraits par mois ({monthLeft} restant{monthLeft > 1 ? "s" : ""} ce mois-ci). Un gain de cadeau confirmé est disponible tout de suite. Chaque demande est vérifiée, approuvée puis payée manuellement par PANU ; aucun versement n’est automatique. Les versements sont regroupés le 15 et le dernier jour du mois (prochain : {nextPayoutDay(new Date()).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" })}).</p>
    {soon ? <p role="status" className="rounded-xl border border-gold/50 p-3 text-sm text-foreground">{PAYOUT_TERRITORY_SOON}. <span className="text-xs text-muted-foreground">Vous gardez l’accès complet à PANU ; seuls les retraits attendent l’ouverture de votre pays.</span></p> : null}
    <div><h4 className="text-xs font-semibold text-muted-foreground">Conditions de retrait</h4><ul aria-label="Conditions de retrait" className="divide-y divide-border">{eligibility.map((c) => { const t = payoutCriterionText(c); return <li key={c.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-2 text-sm">
      <div className="min-w-0"><p>{t.label}</p><p className="text-xs text-muted-foreground">{t.detail}</p></div>
      <span className={`shrink-0 text-xs ${c.state === "met" ? "text-accent" : c.state === "unmet" ? "text-destructive" : "text-muted-foreground"}`}>{c.state === "met" ? "Remplie" : c.state === "unmet" ? "Non remplie" : "Pas encore disponible"}</span>
    </li>; })}</ul>{!eligible ? <p className="mt-2 text-xs text-muted-foreground">Le retrait s’ouvre lorsque toutes les conditions sont remplies.</p> : null}</div>
    {!balances.length ? <p className="text-sm text-muted-foreground">Aucun revenu à retirer pour l’instant.</p> : <ul className="divide-y divide-border">{balances.map((b) => <li key={`${b.currency}:${b.exponent}`} className="space-y-0.5 py-2 text-sm">
      <p>Disponible : <b className="text-gold">{formatGiftMoney(BigInt(b.available_minor) < 0n ? "0" : b.available_minor, b.exponent, b.currency)}</b></p>
      {BigInt(b.held_minor) > 0n ? <p className="text-xs text-muted-foreground">En attente (gains pas encore libérés par PANU ou en cours de vérification) : {formatGiftMoney(b.held_minor, b.exponent, b.currency)}</p> : null}
      <p className="text-xs text-muted-foreground">En cours de retrait : {formatGiftMoney(b.reserved_minor, b.exponent, b.currency)} · Déjà versé : {formatGiftMoney(b.paid_minor, b.exponent, b.currency)}</p>
      {b.minimum_minor === null ? <p className="text-xs text-muted-foreground">Les retraits ne sont pas encore ouverts dans cette devise.</p> : null}
    </li>)}</ul>}
    {canAsk && !open ? <Button size="sm" onClick={() => { setCurrency(balance?.currency ?? ""); setOpen(true); }}>Demander un retrait</Button> : null}
    {eligible && monthLeft === 0 ? <p className="text-xs text-muted-foreground">Vous avez atteint le maximum de {rules.monthly_max} retraits pour ce mois.</p> : null}
    {eligible && monthLeft > 0 && balance && !canAsk && !hasOpen && balance.minimum_minor !== null ? <p className="text-xs text-muted-foreground">Le retrait s’ouvre dès que vos revenus disponibles atteignent {formatGiftMoney(balance.minimum_minor, balance.exponent, balance.currency)}.</p> : null}
    {open && balance ? <form onSubmit={(e) => { e.preventDefault(); submitForm(); }} className="space-y-3" aria-label="Demande de retrait">
      {withdrawable.length > 1 ? <CoinSelect label="Devise" value={balance.currency} onChange={setCurrency} options={withdrawable.map((b) => ({ value: b.currency, label: b.currency }))} /> : null}
      <CoinField label={`Montant à retirer (${balance.currency})`}><Input required inputMode="decimal" maxLength={17} value={amount} onChange={(e) => { setAmount(e.target.value); request.current = null; }} /></CoinField>
      <CoinField label="Pays du compte qui reçoit le versement"><select required value={country} onChange={(e) => { const next = e.target.value; setCountry(next); const first = payoutMethodsFor(next)[0]; if (first) { setMethod(first.value); setService(first.services[0]); } }} className="w-full rounded-md border border-input bg-surface px-3 py-2 text-sm text-foreground"><option value="">Sélectionner un pays</option>{COUNTRIES.map((c) => <option key={c.code} value={c.code}>{countryFlag(c.code)} {c.name}</option>)}</select></CoinField>
      <CoinSelect label="Méthode de retrait" value={method} onChange={(v) => { setMethod(v); setService(PAYOUT_METHODS.find((m) => m.value === v)?.services[0] ?? OTHER_SERVICE); }} options={methods.map((m) => ({ value: m.value, label: m.label }))} />
      <CoinSelect label="Service" value={service} onChange={setService} options={[...def.services.map((s) => ({ value: s, label: s })), { value: OTHER_SERVICE, label: "Autre service de mon pays" }]} />
      {service === OTHER_SERVICE ? <CoinField label="Nom du service"><Input required maxLength={60} value={other} onChange={(e) => setOther(e.target.value)} /></CoinField> : null}
      <CoinField label="Nom du titulaire du compte"><Input required maxLength={120} value={holder} onChange={(e) => setHolder(e.target.value)} /></CoinField>
      <CoinField label={def.accountLabel}><Input required maxLength={120} inputMode={def.phone ? "tel" : "text"} autoComplete="off" value={account} onChange={(e) => setAccount(e.target.value)} /></CoinField>
      <p className="text-xs text-muted-foreground">{PAYOUT_METHODS_CLOSED.join(" et ")} : pas encore disponibles pour les retraits.</p>
      <div className="flex gap-2"><Button type="submit" size="sm" disabled={submit.isPending}>{submit.isPending ? "Envoi…" : "Envoyer la demande"}</Button><Button type="button" size="sm" variant="outline" onClick={() => setOpen(false)}>Fermer</Button></div>
    </form> : null}
    {requests.length ? <div><h4 className="text-xs font-semibold text-muted-foreground">Mes demandes de retrait</h4><ul className="divide-y divide-border">{requests.map((r) => <li key={r.id} className="space-y-1 py-2 text-sm">
      <div className="flex items-start justify-between gap-3"><span className="font-semibold">{formatGiftMoney(r.amount_minor, r.exponent, r.currency)}</span><span className={`text-xs ${r.status === "paid" ? "text-accent" : r.status === "rejected" ? "text-destructive" : "text-muted-foreground"}`}>{PAYOUT_STATUS_LABELS[r.status] ?? r.status}</span></div>
      <p className="break-all text-xs text-muted-foreground">{new Date(r.created_at).toLocaleDateString("fr-FR")} · {r.provider} · {r.account}</p>
      {findCountry(r.country) ? <p className="text-xs text-muted-foreground">{countryFlag(r.country)} {findCountry(r.country)?.name}</p> : null}
      {r.payment_reference ? <p className="break-all text-xs text-muted-foreground">Référence du versement : {r.payment_reference}</p> : null}
      {r.decision_note ? <p className="text-xs text-muted-foreground">Note de PANU : {r.decision_note}</p> : null}
      {r.status === "requested" ? <Button size="sm" variant="outline" disabled={undo.isPending} onClick={() => undo.mutate(r.id)}>Annuler ma demande</Button> : null}
    </li>)}</ul></div> : null}
  </div>;
}
