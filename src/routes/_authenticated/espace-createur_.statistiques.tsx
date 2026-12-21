import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { CreatorStats } from "@/features/creator/CreatorStats";

export const Route = createFileRoute("/_authenticated/espace-createur_/statistiques")({
  head: () => ({
    meta: [
      { title: "Statistiques — Espace Créateur PANU" },
      { name: "description", content: "Vos vues, votre portée, vos abonnés, vos mentions J'aime et vos publications les plus consultées sur PANU." },
      { property: "og:title", content: "Statistiques — Espace Créateur PANU" },
      { property: "og:description", content: "Audience, engagement et performances réelles de vos contenus." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CreatorStatsPage,
});

function CreatorStatsPage() {
  return (
    <AppShell
      title="Statistiques"
      headerAction={
        <Link to="/espace-createur" aria-label="Retour à l’Espace Créateur" className="flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground">
          <ArrowLeft className="size-4" strokeWidth={1.75} />
        </Link>
      }
    >
      <div className="px-4 py-4">
        <CreatorStats />
      </div>
    </AppShell>
  );
}
