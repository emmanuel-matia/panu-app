import { createFileRoute } from "@tanstack/react-router";
import { BoostPage } from "@/features/boost/BoostPage";

export const Route = createFileRoute("/_authenticated/booster")({
  // `campagne`: campaign to check when the payer comes back from the payment page.
  validateSearch: (search: Record<string, unknown>): { campagne?: string } => {
    const id = search["campagne"];
    return typeof id === "string" && /^[0-9a-f-]{36}$/.test(id) ? { campagne: id } : {};
  },
  head: () => ({ meta: [
    { title: "Booster — Promouvoir une publication sur PANU" },
    { name: "description", content: "Créez une campagne Booster pour une de vos publications et suivez l’état de son paiement." },
    { property: "og:title", content: "Booster — Promouvoir une publication sur PANU" },
    { property: "og:description", content: "Campagnes Booster PANU : audience, durée, budget et état du paiement." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  component: BoostPage,
});
