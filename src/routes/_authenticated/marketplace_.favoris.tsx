import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { FavoritesPage } from "@/features/shop/BuyerPages";

const back = <Link to="/marketplace" aria-label="Retour" className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border text-foreground"><ArrowLeft className="size-5" /></Link>;

export const Route = createFileRoute("/_authenticated/marketplace_/favoris")({
  head: () => ({ meta: [{ title: "Mes favoris — PANU Market" }, { name: "description", content: "Mes favoris sur PANU Market." }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {

  return <AppShell title="Mes favoris" subtitle="PANU Market" headerAction={back}><FavoritesPage /></AppShell>;
}
