import { createFileRoute } from "@tanstack/react-router";

import { AppShell } from "@/components/layout/AppShell";
import { GroupsHome, type GroupsView } from "@/features/groups/GroupsHome";

const VIEWS: GroupsView[] = ["decouvrir", "mes", "invitations"];

export const Route = createFileRoute("/_authenticated/communautes/")({
  validateSearch: (search: Record<string, unknown>): { vue?: GroupsView } =>
    VIEWS.includes(search["vue"] as GroupsView) ? { vue: search["vue"] as GroupsView } : {},
  head: () => ({
    meta: [
      { title: "Communautés — PANU" },
      { name: "description", content: "Découvrez les groupes PANU, retrouvez vos groupes et créez votre communauté." },
      { property: "og:title", content: "Communautés — PANU" },
      { property: "og:description", content: "Découvrez les groupes PANU, retrouvez vos groupes et créez votre communauté." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CommunitiesPage,
});

function CommunitiesPage() {
  const { vue } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <AppShell title="Communautés" subtitle="Groupes PANU">
      <GroupsHome view={vue ?? "decouvrir"} onView={(next) => void navigate({ to: ".", search: { vue: next }, replace: true })} />
    </AppShell>
  );
}
