import { createFileRoute } from "@tanstack/react-router";
import { CoinsPage } from "@/features/wallet/CoinsPage";

export const Route = createFileRoute("/_authenticated/coins")({
  // `paiement`: order to check when the payer comes back from the payment page.
  validateSearch: (search: Record<string, unknown>): { paiement?: string } => {
    const id = search["paiement"];
    return typeof id === "string" && /^[0-9a-f-]{36}$/.test(id) ? { paiement: id } : {};
  },
  head: () => ({ meta: [
    { title: "PANU Coins — Portefeuille et recharges" },
    { name: "description", content: "Votre solde PANU Coins, les packs disponibles et l’historique sécurisé de vos achats." },
    { property: "og:title", content: "PANU Coins — Portefeuille et recharges" },
    { property: "og:description", content: "Le portefeuille PANU Coins et le suivi des recharges confirmées." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  component: CoinsPage,
});