import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { CreatorOverview } from "@/features/creator/CreatorOverview";

export const Route = createFileRoute("/_authenticated/espace-createur_/eligibilite")({
  head: () => ({
    meta: [
      { title: "Conditions et règles de rémunération — Espace Créateur PANU" },
      { name: "description", content: "Paliers d’abonnés, conditions d’éligibilité et seuils de vues réelles de la monétisation sur PANU." },
      { property: "og:title", content: "Conditions et règles de rémunération — Espace Créateur PANU" },
      { property: "og:description", content: "Paliers d’abonnés, conditions d’éligibilité et seuils de vues réelles de la monétisation sur PANU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: EligibilityPage,
});

function EligibilityPage() {
  return (
    <AppShell title="Conditions et règles" headerAction={<Link to="/espace-createur" aria-label="Retour à l’Espace Créateur" className="flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground"><ArrowLeft className="size-4" strokeWidth={1.75} /></Link>}>
      <div className="px-4 py-4">
        <CreatorOverview />
      </div>
    </AppShell>
  );
}
