import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Banknote, ShieldCheck, Unlock } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useStepUp } from "@/components/security/StepUp";
import { formatGiftMoney } from "@/lib/gifts-data";
import { isStepUpRequiredError } from "@/lib/passkey-rules";
import { checkPawaPayTransfer, getPayoutTransfers, launchPawaPayPayout } from "@/lib/pawapay.functions";
import { TRANSFER_STATUS_LABELS, transferIsFinal, type PayoutTransfer } from "@/lib/pawapay-rules";
import { decidePayout, getAdminPayouts, getHoldStatus, releaseHeldEarnings } from "@/lib/payouts.functions";
import { holdReleaseState, nextPayoutDay, PAYOUT_ACTION_LABELS, PAYOUT_METHODS, PAYOUT_STATUS_LABELS, payoutActionsFor, payoutDecisionSchema, type AdminPayout, type PayoutAction } from "@/lib/payouts-rules";
import { CoinField } from "./CoinControls";

const DONE: Record<string, string> = { approved: "Demande approuvée", blocked: "Demande bloquée", requested: "Demande débloquée", processing: "Paiement lancé", paid: "Paiement confirmé", rejected: "Demande refusée" };

function Row({ r, transfer }: { r: AdminPayout; transfer: PayoutTransfer | undefined }) {
  const decide = useServerFn(decidePayout);
  const launch = useServerFn(launchPawaPayPayout);
  const check = useServerFn(checkPawaPayTransfer);
  const [launchError, setLaunchError] = useState("");
  const cache = useQueryClient();
  const stepUp = useStepUp();
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const m = useMutation({ mutationFn: (input: Parameters<typeof decide>[0]) => decide(input), onSuccess: (res) => {
    void cache.invalidateQueries({ queryKey: ["admin", "payouts"] }); toast.success(DONE[res.status] ?? "Décision enregistrée");
  }, onError: (error, variables) => { if (isStepUpRequiredError(error.message)) stepUp.request(() => m.mutate(variables)); else toast.error(error.message); } });
  // Mobile Money: the real pawaPay payout. "Paiement lancé" is shown only when pawaPay took it.
  const send = useMutation({ mutationFn: () => launch({ data: { requestId: r.id } }), onMutate: () => setLaunchError(""), onSuccess: (res) => {
    void cache.invalidateQueries({ queryKey: ["admin", "payouts"] });
    if (res.outcome === "sent") toast.success("Paiement lancé chez pawaPay");
    else if (res.outcome === "rejected") { setLaunchError(`pawaPay a refusé le versement : ${res.error}`); toast.error("Versement refusé par pawaPay : la demande reste approuvée"); }
    else { setLaunchError("pawaPay n’a pas répondu : l’envoi n’est pas confirmé. Utilisez « Vérifier le statut pawaPay » avant toute autre action."); toast.error("Envoi à pawaPay non confirmé"); }
  }, onError: (error) => { if (isStepUpRequiredError(error.message)) stepUp.request(() => send.mutate()); else { setLaunchError(error.message); toast.error(error.message); } } });
  const verify = useMutation({ mutationFn: (id: string) => check({ data: { id } }), onSuccess: (res) => {
    void cache.invalidateQueries({ queryKey: ["admin", "payouts"] }); toast.success(`Statut pawaPay : ${TRANSFER_STATUS_LABELS[res.status] ?? res.status}`);
  }, onError: (error) => toast.error(error.message) });
  const busy = m.isPending || send.isPending || verify.isPending;
  function act(action: PayoutAction) {
    if (action === "launch" && r.method === "mobile_money") { send.mutate(); return; }
    const input = payoutDecisionSchema.safeParse({ id: r.id, action, reference, note });
    if (!input.success) { toast.error(input.error.errors[0]?.message ?? "Décision invalide"); return; }
    m.mutate({ data: input.data });
  }
  const actions = payoutActionsFor(r.status);
  const open = actions.length > 0;
  return <li className="space-y-2 py-4 text-sm">
    {stepUp.dialog}
    <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate font-semibold">{r.display_name || r.username} · @{r.username}</p><p className="text-gold">{formatGiftMoney(r.amount_minor, r.exponent, r.currency)}</p></div><span className={`shrink-0 text-xs ${r.status === "paid" ? "text-accent" : r.status === "rejected" ? "text-destructive" : "text-muted-foreground"}`}>{PAYOUT_STATUS_LABELS[r.status] ?? r.status}</span></div>
    <p className="break-all text-xs text-muted-foreground">{PAYOUT_METHODS.find((x) => x.value === r.method)?.label ?? r.method} · {r.provider} · {r.country}<br />Titulaire : {r.holder}<br />Compte : {r.account}</p>
    <p className="text-xs text-muted-foreground">Demandée le {new Date(r.created_at).toLocaleString("fr-FR")} · Revenus nets vérifiés du créateur : {formatGiftMoney(r.earned_minor ?? "0", r.exponent, r.currency)} · déjà versé : {formatGiftMoney(r.paid_minor ?? "0", r.exponent, r.currency)}</p>
    {r.payment_reference ? <p className="break-all text-xs text-muted-foreground">Référence du versement : {r.payment_reference}</p> : null}
    {r.decision_note ? <p className="text-xs text-muted-foreground">Note : {r.decision_note}</p> : null}
    {transfer ? <div className="space-y-1 rounded-xl border border-border p-3 text-xs text-muted-foreground">
      <p><span className="font-semibold text-foreground">pawaPay : {TRANSFER_STATUS_LABELS[transfer.status] ?? transfer.status}</span> · {transfer.operator} · {transfer.amount} {transfer.currency} → {transfer.phone}</p>
      <p className="break-all">Identifiant du versement pawaPay : {transfer.id}</p>
      {transfer.provider_transaction_id ? <p className="break-all">Référence de l’opérateur : {transfer.provider_transaction_id}</p> : null}
      {transfer.status === "failed" ? <p className="break-words text-destructive">{[transfer.failure_code, transfer.failure_message].filter(Boolean).join(" — ")}</p> : null}
      {!transferIsFinal(transfer.status) ? <Button size="sm" variant="outline" disabled={busy} onClick={() => verify.mutate(transfer.id)}>{verify.isPending ? "Vérification…" : "Vérifier le statut pawaPay"}</Button> : null}
    </div> : null}
    {launchError ? <p role="alert" className="break-words text-xs text-destructive">{launchError}</p> : null}
    {open ? <div className="space-y-2">
      {actions.includes("pay") ? <CoinField label="Référence du versement que vous avez effectué (preuve du paiement)"><Input maxLength={160} value={reference} onChange={(e) => setReference(e.target.value)} /></CoinField> : null}
      <CoinField label="Note pour le créateur (obligatoire pour bloquer ou refuser)"><Input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></CoinField>
      <div className="flex flex-wrap gap-2">
        {actions.map((a, i) => <Button key={a} size="sm" variant={i === 0 ? "default" : "outline"} disabled={busy} onClick={() => act(a)}>{a === "launch" && send.isPending ? "Envoi à pawaPay…" : PAYOUT_ACTION_LABELS[a]}</Button>)}
      </div>
    </div> : null}
  </li>;
}

/** Founder only: one-time release of the earnings still retained by the former 7-day delay. No amount is changed, only its availability. */
function HoldRelease() {
  const fetch = useServerFn(getHoldStatus);
  const release = useServerFn(releaseHeldEarnings);
  const cache = useQueryClient();
  const stepUp = useStepUp();
  const [confirming, setConfirming] = useState(false);
  const q = useQuery({ queryKey: ["admin", "payouts", "hold"], queryFn: () => fetch() });
  const m = useMutation({ mutationFn: () => release(), onSuccess: () => {
    setConfirming(false); toast.success("Anciens gains libérés");
    for (const key of [["admin", "payouts"], ["admin", "treasury"], ["payouts"]]) void cache.invalidateQueries({ queryKey: key });
  }, onError: (error) => { if (isStepUpRequiredError(error.message)) stepUp.request(() => m.mutate()); else toast.error(error.message); } });
  const d = q.data;
  const state = d ? holdReleaseState(d) : null;
  const on = state === "released" || state === "nothing_waiting";
  return <section aria-labelledby="hold-release" className="space-y-3 rounded-2xl border border-border bg-surface p-4">
    {stepUp.dialog}
    <h2 id="hold-release" className="flex items-center gap-2 text-lg font-semibold tracking-normal"><Unlock className="text-gold" />Libération des revenus</h2>
    {q.isPending ? <p className="text-sm text-muted-foreground">Chargement…</p> : q.isError || !d ? <p role="alert" className="text-sm text-destructive">État inaccessible : {q.error?.message}</p> : <>
      <dl className="space-y-1 text-sm">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3"><dt className="min-w-0 text-muted-foreground">Délai de {d.hold_days} jours</dt><dd className={`shrink-0 font-semibold ${state === "released" ? "text-accent" : "text-foreground"}`}>{state === "released" ? "Désactivé" : "Actif sur les anciens gains"}</dd></div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3"><dt className="min-w-0 text-muted-foreground">Anciens gains</dt><dd className={`shrink-0 font-semibold ${on ? "text-accent" : "text-foreground"}`}>{state === "released" && d.released_at ? `Libérés le ${new Date(d.released_at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}` : state === "nothing_waiting" ? "Aucun gain retenu" : "Retenus"}</dd></div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3"><dt className="min-w-0 text-muted-foreground">Retraits des revenus bloqués</dt><dd className={`shrink-0 font-semibold ${on ? "text-accent" : "text-foreground"}`}>{on ? "Activés" : "Pas encore activés"}</dd></div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3"><dt className="min-w-0 text-muted-foreground">Transactions suspendues pour vérification</dt><dd className="shrink-0 font-semibold text-foreground">{d.suspended_count}</dd></div>
      </dl>
      {state === "waiting" ? <>
        <ul className="space-y-1 text-sm">{d.waiting.map((w) => <li key={`${w.currency}:${w.exponent}`}>{w.earnings} gain{w.earnings > 1 ? "s" : ""} retenu{w.earnings > 1 ? "s" : ""} pour {w.creators} créateur{w.creators > 1 ? "s" : ""} : <b className="text-gold">{formatGiftMoney(w.creator_minor, w.exponent, w.currency)}</b> pour les créateurs et <b className="text-gold">{formatGiftMoney(w.panu_minor, w.exponent, w.currency)}</b> pour PANU.</li>)}</ul>
        {!confirming ? <Button onClick={() => setConfirming(true)}>Libérer les anciens gains</Button> : <div className="space-y-2 rounded-xl border border-border p-3">
          <p className="text-sm text-foreground">Cette action désactive le délai de {d.hold_days} jours et active les retraits des revenus bloqués : ces montants deviennent disponibles tout de suite, pour les créateurs et pour PANU. Elle est définitive.</p>
          <div className="flex flex-wrap gap-2"><Button disabled={m.isPending} onClick={() => m.mutate()}>{m.isPending ? "Libération…" : "Confirmer la libération"}</Button><Button variant="outline" onClick={() => setConfirming(false)}>Annuler</Button></div>
        </div>}
      </> : null}
      <p className="text-xs leading-relaxed text-muted-foreground">Aucun montant n’est modifié ni crédité une seconde fois : seul l’état « en attente » devient « disponible ». Les transactions suspendues restent suspendues, et aucun argent ne sort sans votre approbation de chaque demande de retrait.</p>
      <Button asChild size="sm" variant="outline"><Link to="/admin" search={{ onglet: "tresorerie" }}>Suspendre une transaction suspecte</Link></Button>
    </>}
  </section>;
}

/** Founder only: manual review and payment of creator withdrawal requests. The database enforces every rule. */
export function PayoutsAdmin() {
  const fetch = useServerFn(getAdminPayouts);
  const fetchTransfers = useServerFn(getPayoutTransfers);
  const q = useQuery({ queryKey: ["admin", "payouts"], queryFn: () => fetch() });
  const transfers = useQuery({ queryKey: ["admin", "payouts", "transfers"], queryFn: () => fetchTransfers() });
  // Newest attempt first: the list is ordered by creation date, descending.
  const latest = (id: string) => transfers.data?.find((t) => t.request_id === id);
  return <div className="space-y-5"><HoldRelease /><section className="space-y-3 border-t border-border pt-5">
    <h2 className="flex items-center gap-2 text-lg font-semibold tracking-normal"><Banknote className="text-gold" />Retraits des créateurs</h2>
    <p className="text-xs leading-relaxed text-muted-foreground">Aucun retrait ne part sans vous : vérifiez la demande, approuvez-la ou bloquez-la, lancez le paiement. Pour une demande Mobile Money, « Lancer le paiement » envoie le versement réel à pawaPay et la demande ne passe à « Paiement lancé » que si pawaPay l’accepte ; pour les autres moyens, confirmez le paiement avec la référence du versement réellement effectué. « Payée » est définitif et inscrit au journal.</p>
    <p className="text-xs leading-relaxed text-muted-foreground">Versements regroupés le 15 et le dernier jour du mois — prochain : {nextPayoutDay(new Date()).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" })}. Un paiement exceptionnel reste possible à tout moment.</p>
    {q.isPending ? <p className="py-6 text-sm text-muted-foreground">Chargement des demandes…</p> : q.isError || !q.data ? <p role="alert" className="text-sm text-destructive">Demandes inaccessibles : {q.error?.message}</p> : !q.data.length ? <p className="py-6 text-sm text-muted-foreground">Aucune demande de retrait.</p> : <ul className="divide-y divide-border">{q.data.map((r) => <Row key={r.id} r={r} transfer={latest(r.id)} />)}</ul>}
    <p className="flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-4 shrink-0" />Réservé au fondateur. Confirmation de sécurité requise.</p>
  </section></div>;
}
