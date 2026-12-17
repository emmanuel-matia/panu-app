import { createFileRoute } from "@tanstack/react-router";
import { PlansPage } from "@/features/plans/PlansPage";

export const Route = createFileRoute("/_authenticated/abonnement")({
  // `paiement`: subscription payment to check when the payer comes back from the payment page.
  validateSearch: (search: Record<string, unknown>): { paiement?: string } => {
    const id = search["paiement"];
    return typeof id === "string" && /^[0-9a-f-]{36}$/.test(id) ? { paiement: id } : {};
  },
  head: () => ({ meta: [
    { title: "Abonnement Premium et Pro — PANU" },
    { name: "description", content: "Offres Premium et Pro de PANU, état de votre abonnement et de vos paiements." },
    { property: "og:title", content: "Abonnement Premium et Pro — PANU" },
    { property: "og:description", content: "Offres Premium et Pro de PANU et état de vos paiements." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  component: PlansPage,
});
