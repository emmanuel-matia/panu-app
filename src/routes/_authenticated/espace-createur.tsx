import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { CreatorOverview } from "@/features/creator/CreatorOverview";

export const Route = createFileRoute("/_authenticated/espace-createur")({
  head: () => ({
    meta: [
      { title: "Espace Créateur — PANU" },
      { name: "description", content: "Votre progression par palier d’abonnés et vos conditions d’éligibilité à la monétisation sur PANU." },
      { property: "og:title", content: "Espace Créateur — PANU" },
      { property: "og:description", content: "Paliers d’abonnés, conditions d’éligibilité et seuils de vues réelles." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CreatorSpacePage,
});

function CreatorSpacePage() {
  return (
    <AppShell
      title="Espace Créateur"
      headerAction={
        <Link to="/profil" aria-label="Retour au profil" className="flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground">
          <ArrowLeft className="size-4" strokeWidth={1.75} />
        </Link>
      }
    >
      <div className="px-4 py-4">
        <CreatorOverview />
      </div>
    </AppShell>
  );
}
