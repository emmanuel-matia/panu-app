import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { MyContents } from "@/features/creator/MyContents";

export const Route = createFileRoute("/_authenticated/espace-createur_/contenus")({
  head: () => ({
    meta: [
      { title: "Mes contenus — Espace Créateur PANU" },
      { name: "description", content: "Vos publications, vidéos et stories avec leurs vues réelles et leur état face aux seuils de monétisation." },
      { property: "og:title", content: "Mes contenus — Espace Créateur PANU" },
      { property: "og:description", content: "Vues réelles, seuil atteint, validable ou boosté pour chaque contenu." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MyContentsPage,
});

function MyContentsPage() {
  return (
    <AppShell
      title="Mes contenus"
      headerAction={
        <Link to="/espace-createur" aria-label="Retour à l’Espace Créateur" className="flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground">
          <ArrowLeft className="size-4" strokeWidth={1.75} />
        </Link>
      }
    >
      <div className="px-4 py-4">
        <MyContents />
      </div>
    </AppShell>
  );
}
