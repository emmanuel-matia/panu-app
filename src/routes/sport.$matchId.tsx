import { createFileRoute } from "@tanstack/react-router";

import { AppShell } from "@/components/layout/AppShell";
import { SportMatchView } from "@/features/sport/SportMatchView";

export const Route = createFileRoute("/sport/$matchId")({
  head: () => ({
    meta: [
      { title: "Fiche du match — PANU SPORT" },
      { name: "description", content: "Score, déroulement, statistiques et compositions du match sur PANU SPORT." },
      { property: "og:title", content: "Fiche du match — PANU SPORT" },
      { property: "og:description", content: "Score, déroulement, statistiques et compositions du match." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MatchPage,
});

function MatchPage() {
  const { matchId } = Route.useParams();
  const id = Number(matchId);
  return (
    <AppShell title="PANU SPORT" subtitle="Fiche du match">
      {Number.isInteger(id) && id > 0 ? <SportMatchView id={id} /> : (
        <p className="mx-auto max-w-3xl px-3 py-8 text-center text-sm text-muted-foreground">Ce match n'est pas connu de PANU SPORT.</p>
      )}
    </AppShell>
  );
}
