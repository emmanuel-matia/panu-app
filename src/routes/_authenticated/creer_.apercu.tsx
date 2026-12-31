import { ClientOnly, createFileRoute } from "@tanstack/react-router";

import { PublishPreview } from "@/components/create/PublishPreview";

export const Route = createFileRoute("/_authenticated/creer_/apercu")({
  // `?draft=` : vidéo terminée (caméra, Studio ou galerie), gardée dans les brouillons de l'appareil.
  validateSearch: (search: Record<string, unknown>): { draft?: string } => ({
    ...(typeof search["draft"] === "string" ? { draft: search["draft"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Aperçu avant publication — PANU" },
      { name: "description", content: "Ajoutez une description, choisissez la couverture et la visibilité, puis publiez ou partagez votre vidéo." },
      { property: "og:title", content: "Aperçu avant publication — PANU" },
      { property: "og:description", content: "Dernière étape avant de publier votre vidéo sur PANU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PreviewPage,
});

function PreviewPage() {
  const { draft } = Route.useSearch();
  return (
    <ClientOnly fallback={null}>
      <PublishPreview key={draft ?? "aucun"} draftId={draft ?? null} />
    </ClientOnly>
  );
}
