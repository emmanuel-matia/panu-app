import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { CreatorSources } from "@/features/creator/CreatorSources";

export const Route = createFileRoute("/_authenticated/espace-createur_/sources")({
  head: () => ({
    meta: [
      { title: "Sources de revenus — Espace Créateur PANU" },
      { name: "description", content: "Sources de revenus automatiques, activées par le fondateur ou en développement, et leur état pour votre compte PANU." },
      { property: "og:title", content: "Sources de revenus — Espace Créateur PANU" },
      { property: "og:description", content: "Sources de revenus automatiques, activées par le fondateur ou en développement, et leur état pour votre compte PANU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SourcesPage,
});

function SourcesPage() {
  return (
    <AppShell title="Sources de revenus" headerAction={<Link to="/espace-createur" aria-label="Retour à l’Espace Créateur" className="flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground"><ArrowLeft className="size-4" strokeWidth={1.75} /></Link>}>
      <div className="px-4 py-4">
        <CreatorSources />
      </div>
    </AppShell>
  );
}
