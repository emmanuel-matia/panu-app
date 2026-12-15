import { createFileRoute } from "@tanstack/react-router";

import { AppShell } from "@/components/layout/AppShell";
import { CommunicationHub } from "@/features/communication/CommunicationHub";
import { hubMode, hubTab, type HubMode, type HubTab } from "@/lib/communication-hub-rules";

export const Route = createFileRoute("/_authenticated/communication")({
  validateSearch: (search: Record<string, unknown>): { onglet?: HubTab; mode?: HubMode } => {
    const tab = hubTab(search["onglet"]), mode = hubMode(search["mode"]);
    return { ...(tab === "tous" ? {} : { onglet: tab }), ...(mode ? { mode } : {}) };
  },
  head: () => ({
    meta: [
      { title: "PANU Communication — messages et appels" },
      { name: "description", content: "Conversations privées, messages vocaux, appels audio et vidéo PANU." },
      { property: "og:title", content: "PANU Communication" },
      { property: "og:description", content: "Restez connecté avec votre réseau : messages et appels PANU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CommunicationPage,
});

function CommunicationPage() {
  const { onglet, mode } = Route.useSearch();
  return (
    <AppShell title="PANU Communication" header={<span className="hidden" />}>
      <CommunicationHub tab={onglet ?? "tous"} mode={mode} />
    </AppShell>
  );
}
