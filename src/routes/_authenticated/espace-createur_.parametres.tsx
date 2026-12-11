import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { CreatorSettings } from "@/features/creator/CreatorSettings";

export const Route = createFileRoute("/_authenticated/espace-createur_/parametres")({
  head: () => ({
    meta: [
      { title: "Paramètres créateur — Espace Créateur PANU" },
      { name: "description", content: "Votre certification Panu Verified, votre territoire détecté et vos moyens de réception des revenus." },
      { property: "og:title", content: "Paramètres créateur — Espace Créateur PANU" },
      { property: "og:description", content: "Certification, territoire et réception des revenus du créateur." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CreatorSettingsPage,
});

function CreatorSettingsPage() {
  return (
    <AppShell
      title="Paramètres créateur"
      headerAction={
        <Link to="/espace-createur" aria-label="Retour à l’Espace Créateur" className="flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground">
          <ArrowLeft className="size-4" strokeWidth={1.75} />
        </Link>
      }
    >
      <div className="px-4 py-4">
        <CreatorSettings />
      </div>
    </AppShell>
  );
}
