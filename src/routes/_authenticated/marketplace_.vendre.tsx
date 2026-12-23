import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { SELLER_TABS, SellerSpace, type SellerTab } from "@/features/shop/SellerSpace";

const back = <Link to="/marketplace" aria-label="Retour" className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border text-foreground"><ArrowLeft className="size-5" /></Link>;

export const Route = createFileRoute("/_authenticated/marketplace_/vendre")({
  validateSearch: (s: Record<string, unknown>): { onglet?: SellerTab } => { const t = SELLER_TABS.find((x) => x.id === s["onglet"]); return t && t.id !== "tableau" ? { onglet: t.id } : {}; },
  head: () => ({ meta: [{ title: "Espace vendeur — PANU Market" }, { name: "description", content: "Espace vendeur sur PANU Market." }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  const tab = Route.useSearch().onglet ?? "tableau";
  return <AppShell title="Espace vendeur" subtitle="PANU Market" headerAction={back}><SellerSpace tab={tab} /></AppShell>;
}
