import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Card, Note } from "@/components/settings/controls";
import { getCoins } from "@/lib/coins.functions";
import { getGiftSummary } from "@/lib/gifts.functions";
import { formatGiftMoney } from "@/lib/gifts-data";
import { usePaymentAccess } from "@/hooks/usePaymentAccess";
import { PayoutPanel } from "./PayoutPanel";
import { playPurchaseStage, PLAY_STAGE_LABELS } from "@/lib/play-billing-rules";

function State({ label, state, tone, children }: { label: string; state: string; tone: "on" | "wait" | "off"; children: string }) {
  return <div className="space-y-1 border-t border-border py-3 first:border-t-0">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"><p className="min-w-0 text-sm font-medium text-foreground">{label}</p><span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs ${tone === "on" ? "border-accent text-accent" : tone === "wait" ? "border-gold/50 text-gold" : "border-border text-muted-foreground"}`}>{state}</span></div>
    <p className="text-xs leading-relaxed text-muted-foreground">{children}</p>
  </div>;
}

/** Paiements : chaque rubrique affiche son état réel de configuration et ses vraies données, jamais un montant inventé. */
export function PaymentsOverview() {
  const access = usePaymentAccess();
  const fetchCoins = useServerFn(getCoins);
  const fetchSummary = useServerFn(getGiftSummary);
  const coins = useQuery({ queryKey: ["panu-coins"], queryFn: () => fetchCoins() });
  const revenue = useQuery({ queryKey: ["gift-summary", "payments"], queryFn: () => fetchSummary() });
  const stage = coins.data ? playPurchaseStage(coins.data.adapters.includes("google_play"), coins.data.catalogue.channels.some((c) => c.channel === "google_play" && c.enabled && c.verified)) : null;
  const confirmed = coins.data?.wallet.orders.filter((o) => o.status === "succeeded").length ?? 0;
  return <>
    <Card title="PANU Coins">
      {coins.isPending ? <Note>Chargement du portefeuille…</Note> : coins.isError || !coins.data ? <p role="alert" className="text-sm text-destructive">Le portefeuille n’a pas pu être chargé : aucun solde ne peut être confirmé.</p> : <>
        <p className="text-sm text-muted-foreground">Solde : <b className="text-foreground">{BigInt(coins.data.wallet.balance).toLocaleString("fr-FR")} Coins</b> · {confirmed} recharge{confirmed > 1 ? "s" : ""} confirmée{confirmed > 1 ? "s" : ""}</p>
        {stage ? <State label="Achat dans l’application Android (Google Play)" state={PLAY_STAGE_LABELS[stage].state} tone={stage === "open" ? "on" : stage === "awaiting_validation" ? "wait" : "off"}>{PLAY_STAGE_LABELS[stage].detail}</State> : null}
        <State label="iPhone, navigateur et ordinateur" state="Achat non connecté" tone="off">Votre solde, vos cadeaux et votre historique sont les mêmes sur tous vos appareils. Aucun moyen d’achat n’y est encore connecté : la recharge se fait depuis l’application Android.</State>
        {coins.data.optMode ? <>
          {coins.data.optMode === "live"
            ? <State label={`Paiement sécurisé OPTGateway (${coins.data.optMethods ?? ""})`} state="Ouvert" tone="on">Le montant du pack est débité du moyen de paiement choisi, et les Coins ne sont crédités qu’après la confirmation d’OPTGateway.</State>
            : <State label="Mobile Money, illicocash et carte (OPTGateway)" state="Mode test" tone="wait">OPTGateway est relié avec une clé de test : aucun argent réel ne circule et les essais sont réservés au fondateur et aux testeurs qu’il a désignés. Les autres membres ne voient pas ce moyen de paiement.</State>}
          <State label="Confirmation automatique d’OPTGateway" state={coins.data.optWebhook ? "Configurée" : "Secret manquant"} tone={coins.data.optWebhook ? "on" : "off"}>{coins.data.optWebhook ? "PANU vérifie la signature de chaque message d’OPTGateway, puis relit le paiement chez le prestataire." : "Sans le secret OPTGATEWAY_WEBHOOK_SECRET, un paiement n’est confirmé qu’au retour sur PANU ou avec « Vérifier le paiement »."}</State>
          {access.test ? <Button asChild variant="outline"><Link to="/booster">Booster une publication (mode test)</Link></Button> : null}
        </> : <State label="Mobile Money, carte bancaire et virement" state="Non connecté" tone="off">Aucun prestataire n’est relié à PANU pour ces moyens. Aucun paiement n’est accepté ni simulé par ce biais.</State>}
      </>}
      <Button asChild><Link to="/coins">Ouvrir mon portefeuille Coins</Link></Button>
    </Card>
    <Card title="Paiement des publicités">
      <State label="Facturation publicitaire" state="Non configurée" tone="off">PANU ne vend pas encore d’espaces publicitaires : il n’existe ni compte publicitaire, ni facture, ni prélèvement. Rien n’est affiché pour ne pas inventer de montants.</State>
    </Card>
    <Card title="Règlements">
      {revenue.isPending ? <Note>Chargement de vos revenus…</Note> : revenue.isError || !revenue.data ? <p role="alert" className="text-sm text-destructive">Vos revenus ne peuvent pas être confirmés pour l’instant.</p> : <>
        <p className="text-sm text-muted-foreground">Cadeaux reçus : <b className="text-foreground">{revenue.data.received.toLocaleString("fr-FR")}</b></p>
        <State label="Revenus des cadeaux" state={revenue.data.currencies.length ? "Enregistrés" : "Aucun revenu"} tone={revenue.data.currencies.length ? "wait" : "off"}>{revenue.data.currencies.length ? `${revenue.data.currencies.map((c) => formatGiftMoney(c.pending_minor, c.exponent, c.currency)).join(" · ")} calculés sur les paiements réellement encaissés, après frais.` : "Aucun cadeau payé avec des Coins achetés ne vous a encore été envoyé."}</State>
      </>}
      <State label="Revenus des abonnements" state="Non ouvert" tone="off">Les abonnements payants aux créateurs ne sont pas encore proposés sur PANU.</State>
      <PayoutPanel />
      <Button asChild><Link to="/tableau-de-bord">Ouvrir mon tableau de bord Revenus</Link></Button>
      <Button asChild variant="outline"><Link to="/cadeaux">Voir mes cadeaux reçus et envoyés</Link></Button>
    </Card>
    <Card>
      <Link to="/parametres/$section" params={{ section: "abonnements" }} className="text-sm font-medium text-accent underline">Voir mes crédits et mon offre</Link>
      <Link to="/abonnement" className="block text-sm font-medium text-accent underline">Premium, Pro et historique des paiements</Link>
    </Card>
  </>;
}
