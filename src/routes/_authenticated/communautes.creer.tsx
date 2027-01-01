import { createFileRoute } from "@tanstack/react-router";

import { AppShell } from "@/components/layout/AppShell";
import { GroupForm } from "@/features/groups/GroupForm";

export const Route = createFileRoute("/_authenticated/communautes/creer")({
  head: () => ({
    meta: [
      { title: "Créer un groupe — PANU" },
      { name: "description", content: "Créez votre groupe PANU : nom, description, photos, catégorie, règles, type et adhésion." },
      { property: "og:title", content: "Créer un groupe — PANU" },
      { property: "og:description", content: "Créez votre groupe PANU et réunissez votre communauté." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <AppShell title="Créer un groupe" subtitle="Communautés">
      <GroupForm />
    </AppShell>
  ),
});
