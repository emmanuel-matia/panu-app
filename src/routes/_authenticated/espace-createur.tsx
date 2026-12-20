import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Settings } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { CreatorDashboard } from "@/features/creator/CreatorDashboard";
import { parsePeriodSearch, type PeriodSearch } from "@/lib/creator-dashboard-rules";

export const Route = createFileRoute("/_authenticated/espace-createur")({
  validateSearch: (search: Record<string, unknown>): PeriodSearch => parsePeriodSearch(search),
  head: () => ({
    meta: [
      { title: "Espace Créateur — PANU" },
      { name: "description", content: "Vos revenus par catégorie, votre portefeuille et les performances réelles de vos contenus sur PANU." },
      { property: "og:title", content: "Espace Créateur — PANU" },
      { property: "og:description", content: "Revenus, portefeuille, performances et conditions d’éligibilité." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CreatorSpacePage,
});

function CreatorSpacePage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <AppShell
      title="Espace Créateur"
      headerAction={
        <span className="flex items-center gap-2">
          <Link to="/profil" aria-label="Retour au profil" className="flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground">
            <ArrowLeft className="size-4" strokeWidth={1.75} />
          </Link>
          <Link to="/espace-createur/parametres" aria-label="Paramètres créateur" className="flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground">
            <Settings className="size-4" strokeWidth={1.75} />
          </Link>
        </span>
      }
    >
      <div className="px-4 py-4">
        <CreatorDashboard search={search} onChange={(next) => void navigate({ to: ".", search: next, replace: true })} />
      </div>
    </AppShell>
  );
}
