import { createFileRoute } from "@tanstack/react-router";

import { AppShell } from "@/components/layout/AppShell";
import { SportBoard } from "@/features/sport/SportBoard";
import { SPORT_TABS, sportTab, type SportTab } from "@/lib/sport-rules";

export const Route = createFileRoute("/sport/")({
  validateSearch: (search: Record<string, unknown>): { onglet?: SportTab; ligue?: number } => {
    const ligue = Number(search["ligue"]);
    return {
      ...(SPORT_TABS.some((t) => t === search["onglet"]) ? { onglet: sportTab(search["onglet"]) } : {}),
      ...(Number.isInteger(ligue) && ligue > 0 ? { ligue } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "PANU SPORT — Football en direct, scores et résultats" },
      { name: "description", content: "Suivez le football sur PANU : matchs en direct, scores du jour, résultats, rencontres à venir et compétitions." },
      { property: "og:title", content: "PANU SPORT — Football en direct" },
      { property: "og:description", content: "Matchs en direct, scores, résultats et rencontres à venir sur PANU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SportPage,
});

function SportPage() {
  const { onglet, ligue } = Route.useSearch();
  const tab = sportTab(onglet);
  return (
    <AppShell title="PANU SPORT" subtitle="Football en direct">
      <SportBoard tab={tab} league={tab === "competitions" ? ligue : undefined} />
    </AppShell>
  );
}
