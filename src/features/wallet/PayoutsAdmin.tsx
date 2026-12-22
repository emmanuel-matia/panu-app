import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Banknote, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useStepUp } from "@/components/security/StepUp";
import { formatGiftMoney } from "@/lib/gifts-data";
import { isStepUpRequiredError } from "@/lib/passkey-rules";
import { decidePayout, getAdminPayouts } from "@/lib/payouts.functions";
import { nextPayoutDay, PAYOUT_ACTION_LABELS, PAYOUT_METHODS, PAYOUT_STATUS_LABELS, payoutActionsFor, payoutDecisionSchema, type AdminPayout, type PayoutAction } from "@/lib/payouts-rules";
import { CoinField } from "./CoinControls";

const DONE: Record<string, string> = { approved: "Demande approuvée", blocked: "Demande bloquée", requested: "Demande débloquée", processing: "Paiement lancé", paid: "Paiement confirmé", rejected: "Demande refusée" };

function Row({ r }: { r: AdminPayout }) {
  const decide = useServerFn(decidePayout);
  const cache = useQueryClient();
  const stepUp = useStepUp();
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const m = useMutation({ mutationFn: (input: Parameters<typeof decide>[0]) => decide(input), onSuccess: (res) => {
    void cache.invalidateQueries({ queryKey: ["admin", "payouts"] }); toast.success(DONE[res.status] ?? "Décision enregistrée");
  }, onError: (error, variables) => { if (isStepUpRequiredError(error.message)) stepUp.request(() => m.mutate(variables)); else toast.error(error.message); } });
  function act(action: PayoutAction) {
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
    {open ? <div className="space-y-2">
      {actions.includes("pay") ? <CoinField label="Référence du versement que vous avez effectué (preuve du paiement)"><Input maxLength={160} value={reference} onChange={(e) => setReference(e.target.value)} /></CoinField> : null}
      <CoinField label="Note pour le créateur (obligatoire pour bloquer ou refuser)"><Input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></CoinField>
      <div className="flex flex-wrap gap-2">
        {actions.map((a, i) => <Button key={a} size="sm" variant={i === 0 ? "default" : "outline"} disabled={m.isPending} onClick={() => act(a)}>{PAYOUT_ACTION_LABELS[a]}</Button>)}
      </div>
    </div> : null}
  </li>;
}

/** Founder only: manual review and payment of creator withdrawal requests. The database enforces every rule. */
export function PayoutsAdmin() {
  const fetch = useServerFn(getAdminPayouts);
  const q = useQuery({ queryKey: ["admin", "payouts"], queryFn: () => fetch() });
  return <section className="space-y-3 border-t border-border pt-5">
    <h2 className="flex items-center gap-2 text-lg font-semibold tracking-normal"><Banknote className="text-gold" />Retraits des créateurs</h2>
    <p className="text-xs leading-relaxed text-muted-foreground">Aucun retrait ne part sans vous : vérifiez la demande, approuvez-la ou bloquez-la, lancez le paiement, puis confirmez-le avec la référence du versement réellement effectué. « Payée » est définitif et inscrit au journal.</p>
    <p className="text-xs leading-relaxed text-muted-foreground">Versements regroupés le 15 et le dernier jour du mois — prochain : {nextPayoutDay(new Date()).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" })}. Un paiement exceptionnel reste possible à tout moment.</p>
    {q.isPending ? <p className="py-6 text-sm text-muted-foreground">Chargement des demandes…</p> : q.isError || !q.data ? <p role="alert" className="text-sm text-destructive">Demandes inaccessibles : {q.error?.message}</p> : !q.data.length ? <p className="py-6 text-sm text-muted-foreground">Aucune demande de retrait.</p> : <ul className="divide-y divide-border">{q.data.map((r) => <Row key={r.id} r={r} />)}</ul>}
    <p className="flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-4 shrink-0" />Réservé au fondateur. Confirmation de sécurité requise.</p>
  </section>;
}
