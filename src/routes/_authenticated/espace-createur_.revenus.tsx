import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { CreatorRevenue } from "@/features/creator/CreatorRevenue";
import { parseCategory, parsePeriodSearch, type PeriodSearch, type RevenueCategory } from "@/lib/creator-dashboard-rules";

export const Route = createFileRoute("/_authenticated/espace-createur_/revenus")({
  validateSearch: (search: Record<string, unknown>): PeriodSearch & { categorie?: RevenueCategory } => {
    const categorie = parseCategory(search["categorie"]);
    return { ...parsePeriodSearch(search), ...(categorie ? { categorie } : {}) };
  },
  head: () => ({
    meta: [
      { title: "Détail de mes revenus — Espace Créateur PANU" },
      { name: "description", content: "Vos revenus PANU par catégorie, avec le détail de chaque transaction et les chiffres réels de vos contenus." },
      { property: "og:title", content: "Détail de mes revenus — Espace Créateur PANU" },
      { property: "og:description", content: "Vos revenus PANU par catégorie, avec le détail de chaque transaction et les chiffres réels de vos contenus." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RevenuePage,
});

function RevenuePage() {
  const { categorie, ...period } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <AppShell title="Détail de mes revenus" headerAction={<Link to="/espace-createur" aria-label="Retour à l’Espace Créateur" className="flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground"><ArrowLeft className="size-4" strokeWidth={1.75} /></Link>}>
      <div className="px-4 py-4">
        <CreatorRevenue search={period} category={categorie ?? "cadeaux"} onChange={(next) => void navigate({ to: ".", search: next, replace: true })} />
      </div>
    </AppShell>
  );
}
