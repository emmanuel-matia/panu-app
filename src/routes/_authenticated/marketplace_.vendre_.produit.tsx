import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { ProductFormPage } from "@/features/shop/ProductForm";

const back = <Link to="/marketplace/vendre" aria-label="Retour" className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border text-foreground"><ArrowLeft className="size-5" /></Link>;

export const Route = createFileRoute("/_authenticated/marketplace_/vendre_/produit")({
  validateSearch: (s: Record<string, unknown>): { id?: string } => (typeof s["id"] === "string" && /^[0-9a-f-]{36}$/.test(s["id"]) ? { id: s["id"] } : {}),
  head: () => ({ meta: [{ title: "Produit — PANU Market" }, { name: "description", content: "Produit sur PANU Market." }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  const { id } = Route.useSearch();
  return <AppShell title="Produit" subtitle="PANU Market" headerAction={back}><ProductFormPage id={id} /></AppShell>;
}
