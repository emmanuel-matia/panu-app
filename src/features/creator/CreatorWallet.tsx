import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Clock, Hourglass, Wallet } from "lucide-react";
import { PayoutPanel } from "@/features/wallet/PayoutPanel";
import { getPayouts } from "@/lib/payouts.functions";
import { shownAvailable } from "@/lib/revenue-rules";
import { moneyText } from "./dashboard-parts";

/** Portefeuille du créateur: the same balances and manual withdrawals as Paiements, gathered in one place. */
export function CreatorWallet() {
  const fetch = useServerFn(getPayouts);
  const q = useQuery({ queryKey: ["payouts"], queryFn: () => fetch() });
  return <div className="space-y-4">
    {q.isPending ? <div className="h-32 animate-pulse rounded-3xl border border-border bg-surface" /> : q.isError || !q.data ? <p role="alert" className="text-sm text-destructive">Votre portefeuille ne peut pas être confirmé pour l’instant.</p> : !q.data.balances.length ? <section className="rounded-3xl bg-brand p-4 text-primary-foreground">
      <h2 className="text-sm font-medium opacity-90">Gains disponibles</h2>
      <p className="mt-1 font-display text-2xl font-bold">Aucun gain</p>
      <p className="mt-1 text-sm opacity-90">Vos gains en attente, disponibles et retirés apparaîtront ici dès votre premier revenu.</p>
    </section> : q.data.balances.map((b) => <section key={b.currency} aria-label={`Portefeuille en ${b.currency}`} className="rounded-3xl bg-brand p-4 text-primary-foreground">
      <h2 className="flex items-center gap-1.5 text-sm font-medium opacity-90"><CheckCircle2 className="size-4" aria-hidden="true" />Gains disponibles</h2>
      <p className="mt-1 font-display text-3xl font-bold">{moneyText(shownAvailable(b.available_minor), b.exponent, b.currency)}</p>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
        <div><dt className="flex items-center gap-1 text-xs opacity-80"><Clock className="size-3.5" aria-hidden="true" />En attente</dt><dd className="font-semibold">{moneyText(b.held_minor, b.exponent, b.currency)}</dd></div>
        <div><dt className="flex items-center gap-1 text-xs opacity-80"><Hourglass className="size-3.5" aria-hidden="true" />Retrait en cours</dt><dd className="font-semibold">{moneyText(b.reserved_minor, b.exponent, b.currency)}</dd></div>
        <div><dt className="flex items-center gap-1 text-xs opacity-80"><Wallet className="size-3.5" aria-hidden="true" />Déjà retirés</dt><dd className="font-semibold">{moneyText(b.paid_minor, b.exponent, b.currency)}</dd></div>
      </dl>
      <p className="mt-2 text-xs opacity-80">Total gagné : {moneyText(b.earned_minor, b.exponent, b.currency)}</p>
    </section>)}

    <section className="rounded-2xl border border-border bg-surface px-4"><PayoutPanel /></section>

    <section className="rounded-2xl border border-border bg-surface p-4 text-sm">
      <h2 className="font-semibold text-foreground">Frais et justificatifs</h2>
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-muted-foreground">
        <li>PANU ne prélève aucun frais sur une demande de retrait aujourd’hui. Votre opérateur ou votre banque peut appliquer les siens à la réception.</li>
        <li>Aucune retenue fiscale n’est appliquée par PANU pour l’instant.</li>
        <li>Justificatif demandé : votre identité, vérifiée par Panu Verified, et un compte de réception à votre nom.</li>
      </ul>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm font-semibold text-accent">
        <Link to="/espace-createur/revenus" search={{ categorie: "cadeaux" }} className="underline">Historique des gains</Link>
        <Link to="/parametres/$section" params={{ section: "panu-verified" }} className="underline">Panu Verified</Link>
        <Link to="/coins" className="underline">PANU Coins</Link>
      </div>
    </section>
  </div>;
}
