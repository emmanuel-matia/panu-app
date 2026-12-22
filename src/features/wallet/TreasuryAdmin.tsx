import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Landmark, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useStepUp } from "@/components/security/StepUp";
import { formatGiftMoney } from "@/lib/gifts-data";
import { isStepUpRequiredError } from "@/lib/passkey-rules";
import { PAYOUT_METHODS } from "@/lib/payouts-rules";
import { cancelTreasuryWithdrawal, getTreasury, setGiftHold, withdrawTreasury } from "@/lib/treasury.functions";
import { checkTreasuryAmount, COMMISSION_STATE_LABELS, giftHoldSchema, treasuryCancelSchema, treasuryWithdrawSchema, type Treasury, type TreasuryBalance, type TreasuryCommission } from "@/lib/treasury-rules";
import { CoinField, CoinSelect } from "./CoinControls";

const KEY = ["admin", "treasury"];
const when = (iso: string) => new Date(iso).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
const shown = (minor: string) => (BigInt(minor) < 0n ? "0" : minor);

function useGuarded<T>(fn: (input: T) => Promise<unknown>, done: string) {
  const cache = useQueryClient();
  const stepUp = useStepUp();
  const m = useMutation({ mutationFn: fn, onSuccess: () => {
    void cache.invalidateQueries({ queryKey: KEY }); void cache.invalidateQueries({ queryKey: ["payouts"] }); toast.success(done);
  }, onError: (error: Error, variables: T) => { if (isStepUpRequiredError(error.message)) stepUp.request(() => m.mutate(variables)); else toast.error(error.message); } });
  return { m, dialog: stepUp.dialog };
}

function WithdrawForm({ balance }: { balance: TreasuryBalance }) {
  const send = useServerFn(withdrawTreasury);
  const { m, dialog } = useGuarded((input: Parameters<typeof send>[0]) => send(input), "Retrait de PANU enregistré");
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<string>("mobile_money");
  const [destination, setDestination] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  function submit() {
    const check = checkTreasuryAmount(amount, balance);
    if (!check.ok) { toast.error(check.reason); return; }
    const input = treasuryWithdrawSchema.safeParse({ currency: balance.currency, amountMinor: check.amountMinor, method, destination, reference, note });
    if (!input.success) { toast.error(input.error.errors[0]?.message ?? "Retrait invalide"); return; }
    m.mutate({ data: input.data }, { onSuccess: () => { setOpen(false); setAmount(""); setReference(""); setNote(""); } });
  }
  if (BigInt(balance.available_minor) <= 0n) return <p className="text-xs text-muted-foreground">Aucun revenu de PANU n’est disponible au retrait dans cette devise.</p>;
  return <div className="space-y-3">
    {dialog}
    {!open ? <Button size="sm" onClick={() => setOpen(true)}>Retirer des revenus de PANU</Button> : <form aria-label="Retrait des revenus de PANU" className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <CoinField label={`Montant retiré (${balance.currency})`}><Input required inputMode="decimal" maxLength={17} value={amount} onChange={(e) => setAmount(e.target.value)} /></CoinField>
      <CoinSelect label="Méthode" value={method} onChange={setMethod} options={[...PAYOUT_METHODS.map((x) => ({ value: x.value as string, label: x.label as string })), { value: "other", label: "Autre" }]} />
      <CoinField label="Compte qui reçoit les fonds"><Input required maxLength={160} value={destination} onChange={(e) => setDestination(e.target.value)} /></CoinField>
      <CoinField label="Référence du retrait effectué"><Input required maxLength={160} value={reference} onChange={(e) => setReference(e.target.value)} /></CoinField>
      <CoinField label="Note (facultative)"><Input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></CoinField>
      <div className="flex gap-2"><Button type="submit" size="sm" disabled={m.isPending}>{m.isPending ? "Enregistrement…" : "Enregistrer le retrait"}</Button><Button type="button" size="sm" variant="outline" onClick={() => setOpen(false)}>Fermer</Button></div>
      <p className="text-xs text-muted-foreground">PANU n’envoie pas d’argent automatiquement : effectuez le retrait vous-même, puis inscrivez-le ici avec sa référence.</p>
    </form>}
  </div>;
}

function CommissionRow({ c }: { c: TreasuryCommission }) {
  const hold = useServerFn(setGiftHold);
  const { m, dialog } = useGuarded((input: Parameters<typeof hold>[0]) => hold(input), c.state === "suspended" ? "Transaction rétablie" : "Transaction suspendue");
  const [reason, setReason] = useState("");
  const [asking, setAsking] = useState(false);
  function act(next: boolean) {
    const input = giftHoldSchema.safeParse({ sendId: c.send_id, hold: next, reason });
    if (!input.success) { toast.error(input.error.errors[0]?.message ?? "Décision invalide"); return; }
    m.mutate({ data: input.data }, { onSuccess: () => { setAsking(false); setReason(""); } });
  }
  return <li className="space-y-1 py-3 text-sm">
    {dialog}
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
      <span className="min-w-0 truncate font-medium text-foreground">{c.gift_name}{c.quantity > 1 ? ` × ${c.quantity}` : ""} · @{c.sender_username ?? "?"} → @{c.recipient_username ?? "?"}</span>
      <span className={`shrink-0 font-semibold ${c.state === "refunded" ? "text-muted-foreground line-through" : "text-gold"}`}>{formatGiftMoney(c.panu_minor, c.exponent, c.currency)}</span>
    </div>
    <p className="text-xs text-muted-foreground">{when(c.created_at)} · net encaissé {formatGiftMoney(c.net_minor, c.exponent, c.currency)} · créateur {formatGiftMoney(c.creator_minor, c.exponent, c.currency)} · PANU {c.panu_percent.toLocaleString("fr-FR")} % · <span className={c.state === "available" ? "font-semibold text-accent" : c.state === "suspended" ? "font-semibold text-destructive" : ""}>{COMMISSION_STATE_LABELS[c.state]}</span></p>
    <p className="break-all text-xs text-muted-foreground">Transaction {c.send_id} · paiement {c.payment_reference ?? c.order_reference ?? "sans référence"} ({c.provider})</p>
    {c.hold_reason ? <p className="text-xs text-destructive">Motif de la suspension : {c.hold_reason}</p> : null}
    {c.state === "suspended" ? <Button size="sm" variant="outline" disabled={m.isPending} onClick={() => act(false)}>Rétablir</Button> : c.state === "refunded" ? null : asking ? <div className="space-y-2">
      <CoinField label="Motif de la suspension"><Input maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></CoinField>
      <div className="flex gap-2"><Button size="sm" variant="destructive" disabled={m.isPending} onClick={() => act(true)}>Suspendre cette transaction</Button><Button size="sm" variant="outline" onClick={() => setAsking(false)}>Fermer</Button></div>
    </div> : <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>Suspendre pour vérification</Button>}
  </li>;
}

function WithdrawalRow({ w }: { w: Treasury["withdrawals"][number] }) {
  const cancel = useServerFn(cancelTreasuryWithdrawal);
  const { m, dialog } = useGuarded((input: Parameters<typeof cancel>[0]) => cancel(input), "Retrait annulé");
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState(false);
  function act() {
    const input = treasuryCancelSchema.safeParse({ id: w.id, note });
    if (!input.success) { toast.error(input.error.errors[0]?.message ?? "Annulation invalide"); return; }
    m.mutate({ data: input.data }, { onSuccess: () => setAsking(false) });
  }
  return <li className="space-y-1 py-3 text-sm">
    {dialog}
    <div className="flex items-start justify-between gap-3"><span className={`font-semibold ${w.status === "cancelled" ? "text-muted-foreground line-through" : "text-foreground"}`}>{formatGiftMoney(w.amount_minor, w.exponent, w.currency)}</span><span className="text-xs text-muted-foreground">{w.status === "cancelled" ? "Annulé" : "Enregistré"}</span></div>
    <p className="break-all text-xs text-muted-foreground">{when(w.created_at)} · {PAYOUT_METHODS.find((x) => x.value === w.method)?.label ?? "Autre"} · {w.destination}<br />Référence : {w.reference}{w.note ? ` · ${w.note}` : ""}</p>
    {w.status === "cancelled" ? <p className="text-xs text-muted-foreground">Annulé le {w.cancelled_at ? when(w.cancelled_at) : ""} : {w.cancel_note}</p> : asking ? <div className="space-y-2">
      <CoinField label="Motif de l’annulation"><Input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></CoinField>
      <div className="flex gap-2"><Button size="sm" variant="destructive" disabled={m.isPending} onClick={act}>Annuler ce retrait</Button><Button size="sm" variant="outline" onClick={() => setAsking(false)}>Fermer</Button></div>
    </div> : <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>Corriger une erreur de saisie</Button>}
  </li>;
}

/** Founder only: PANU's own share of gift payments, its history and its withdrawals — separate from creator wallets. */
export function TreasuryAdmin() {
  const fetch = useServerFn(getTreasury);
  const q = useQuery({ queryKey: KEY, queryFn: () => fetch(), refetchInterval: 30_000 });
  if (q.isPending) return <p className="py-10 text-center text-sm text-muted-foreground">Chargement de la trésorerie…</p>;
  if (q.isError || !q.data) return <p role="alert" className="py-6 text-sm text-destructive">Trésorerie inaccessible : {q.error?.message}</p>;
  const d = q.data;
  return <div className="space-y-6">
    <p className="flex items-center gap-2 text-sm leading-relaxed text-muted-foreground"><Landmark className="size-5 shrink-0 text-gold" aria-hidden="true" />Part de PANU sur les cadeaux{d.panu_percent !== null ? ` (${d.panu_percent.toLocaleString("fr-FR")} % aujourd’hui)` : ""}, calculée sur le montant net réellement encaissé. Ces revenus sont séparés des portefeuilles des créateurs.</p>
    {!d.balances.length ? <p className="rounded-2xl border border-border bg-surface p-4 text-sm text-muted-foreground">Aucune commission pour l’instant.</p> : d.balances.map((b) => <section key={b.currency} aria-label={`Trésorerie en ${b.currency}`} className="space-y-3 rounded-2xl border border-border bg-surface p-4">
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-xs text-muted-foreground">Total des commissions sur les cadeaux</dt><dd className="text-lg font-semibold text-foreground">{formatGiftMoney(b.total_minor, b.exponent, b.currency)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Solde disponible de PANU</dt><dd className="text-lg font-semibold text-gold">{formatGiftMoney(shown(b.available_minor), b.exponent, b.currency)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">En attente de confirmation</dt><dd className="font-semibold text-foreground">{formatGiftMoney(b.pending_minor, b.exponent, b.currency)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Déjà retiré par PANU</dt><dd className="font-semibold text-foreground">{formatGiftMoney(b.withdrawn_minor, b.exponent, b.currency)}</dd></div>
      </dl>
      {BigInt(b.refunded_minor) > 0n ? <p className="text-xs text-muted-foreground">Commissions annulées par des achats remboursés : {formatGiftMoney(b.refunded_minor, b.exponent, b.currency)} (non comptées).</p> : null}
      {BigInt(b.pending_minor) > 0n ? <p className="text-xs text-muted-foreground">« En attente » réunit les anciens gains que vous n’avez pas encore libérés (Revenus et retraits → Libération des revenus) et les transactions suspendues pour vérification.</p> : null}
      <WithdrawForm balance={b} />
    </section>)}
    <section className="space-y-2" aria-labelledby="treasury-withdrawals">
      <h3 id="treasury-withdrawals" className="text-sm font-semibold text-foreground">Historique des retraits du fondateur</h3>
      {!d.withdrawals.length ? <p className="text-sm text-muted-foreground">Aucun retrait enregistré.</p> : <ul className="divide-y divide-border">{d.withdrawals.map((w) => <WithdrawalRow key={w.id} w={w} />)}</ul>}
    </section>
    <section className="space-y-2" aria-labelledby="treasury-commissions">
      <h3 id="treasury-commissions" className="text-sm font-semibold text-foreground">Historique des commissions</h3>
      {!d.commissions.length ? <p className="text-sm text-muted-foreground">Aucune commission pour l’instant.</p> : <ul className="divide-y divide-border">{d.commissions.map((c) => <CommissionRow key={c.id} c={c} />)}</ul>}
      {d.commission_count > d.commissions.length ? <p className="text-xs text-muted-foreground">Les {d.commissions.length} commissions les plus récentes sont affichées, sur {d.commission_count}.</p> : null}
    </section>
    <p className="flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-4 shrink-0" />Réservé au fondateur. Chaque retrait ou suspension demande la confirmation de sécurité et s’inscrit au journal.</p>
  </div>;
}
