import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { RemixStudio } from "@/components/create/RemixStudio";
import { REMIX_MODES, type RemixMode } from "@/lib/remix-rules";

export const Route = createFileRoute("/_authenticated/creer_/remix")({
  validateSearch: (search: Record<string, unknown>): { source: string; mode?: RemixMode } => ({
    source: typeof search["source"] === "string" && /^[0-9a-f-]{36}$/i.test(search["source"]) ? search["source"] : "00000000-0000-0000-0000-000000000000",
    ...((REMIX_MODES as readonly unknown[]).includes(search["mode"]) ? { mode: search["mode"] as RemixMode } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Remixer une vidéo — PANU" },
      { name: "description", content: "Créez un remix côte à côte avec la vidéo source et publiez-le avec son attribution." },
      { property: "og:title", content: "Remixer une vidéo — PANU" },
      { property: "og:description", content: "Composition, duo, effets, fond vert et son original sur PANU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RemixPage,
});

function RemixPage() {
  const { source, mode } = Route.useSearch();
  return (
    <AppShell title="Remixer" subtitle="La publication originale est conservée" headerAction={<Link to="/" aria-label="Fermer le remix" className="flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground"><ArrowLeft className="size-4" /></Link>}>
      <div className="px-3 py-4 sm:px-4"><RemixStudio sourceId={source} {...(mode ? { initialMode: mode } : {})} /></div>
    </AppShell>
  );
}
