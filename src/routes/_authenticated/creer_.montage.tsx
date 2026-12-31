import { ClientOnly, createFileRoute } from "@tanstack/react-router";

import { MontageStudio } from "@/components/create/MontageStudio";
import { parseStudioEntry, type StudioEntry } from "@/lib/create-hub-rules";

export const Route = createFileRoute("/_authenticated/creer_/montage")({
  // `?projet=` rouvre un montage enregistré sur l'appareil.
  // `?modele=` ouvre un modèle enregistré : le membre y remplace les médias avant d'entrer dans le Studio.
  // `?outil=` ouvre un nouveau montage directement sur un outil (raccourcis de l'écran Créer) ; `?effet=` met un effet à l'essai.
  validateSearch: (search: Record<string, unknown>): { projet?: string; modele?: string; outil?: StudioEntry; effet?: string } => ({
    ...(parseStudioEntry(search["outil"]) ? { outil: parseStudioEntry(search["outil"])! } : {}),
    ...(typeof search["effet"] === "string" ? { effet: search["effet"] } : {}),
    ...(typeof search["projet"] === "string" ? { projet: search["projet"] } : {}),
    ...(typeof search["modele"] === "string" ? { modele: search["modele"] } : {}),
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
  const { projet, modele, outil, effet } = Route.useSearch();
  return (
    <ClientOnly fallback={null}>
      <MontageStudio
        key={projet ?? (modele ? `modele-${modele}` : `nouveau-${outil ?? ""}-${effet ?? ""}`)}
        {...(projet ? { projectId: projet } : modele ? { templateId: modele } : { ...(outil ? { entry: outil } : {}), ...(effet ? { entryFx: effet } : {}) })}
      />
    </ClientOnly>
  );
}
