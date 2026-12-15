import { ClientOnly, createFileRoute } from "@tanstack/react-router";

import { MontageStudio } from "@/components/create/MontageStudio";

export const Route = createFileRoute("/_authenticated/creer_/montage")({
  // `?projet=` rouvre un montage enregistré sur l'appareil.
  validateSearch: (search: Record<string, unknown>): { projet?: string } => ({
    ...(typeof search["projet"] === "string" ? { projet: search["projet"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Studio de montage — PANU" },
      { name: "description", content: "Assemblez vos vidéos et photos, ajoutez transitions, effets, textes et musique, puis exportez sur PANU." },
      { property: "og:title", content: "Studio de montage — PANU" },
      { property: "og:description", content: "Montage vidéo et photo sur téléphone : formats, transitions, zooms, textes et musique." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MontagePage,
});

function MontagePage() {
  const { projet } = Route.useSearch();
  return (
    <ClientOnly fallback={null}>
      <MontageStudio key={projet ?? "nouveau"} {...(projet ? { projectId: projet } : {})} />
    </ClientOnly>
  );
}
