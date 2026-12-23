import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { OrdersPage } from "@/features/shop/BuyerPages";

const back = <Link to="/marketplace" aria-label="Retour" className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border text-foreground"><ArrowLeft className="size-5" /></Link>;

export const Route = createFileRoute("/_authenticated/marketplace_/commandes")({
  validateSearch: (s: Record<string, unknown>): { paiement?: string } => (typeof s["paiement"] === "string" && /^[0-9a-f-]{36}$/.test(s["paiement"]) ? { paiement: s["paiement"] } : {}),
  head: () => ({ meta: [{ title: "Mes commandes — PANU Market" }, { name: "description", content: "Mes commandes sur PANU Market." }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  const { paiement } = Route.useSearch();
  return <AppShell title="Mes commandes" subtitle="PANU Market" headerAction={back}><OrdersPage paymentId={paiement} /></AppShell>;
}
