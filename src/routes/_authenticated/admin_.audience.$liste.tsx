import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Loader2, ShieldAlert } from "lucide-react";

import { AudienceList, type AudienceFilters } from "@/components/admin/AudienceList";
import { OwnerShell } from "@/components/admin/OwnerShell";
import { EmptyState } from "@/components/common/EmptyState";
import { AppShell } from "@/components/layout/AppShell";
import { useStaffRole } from "@/hooks/useStaffRole";
import { tabsFor } from "@/lib/admin-rules";
import { AUDIENCE_TITLES, parseAudienceList } from "@/lib/audience-rules";

const text = (value: unknown, max: number): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined;

export const Route = createFileRoute("/_authenticated/admin_/audience/$liste")({
  validateSearch: (search: Record<string, unknown>): AudienceFilters => {
    const q = text(search["q"], 100);
    const pays = text(search["pays"], 2);
    const periode = text(search["periode"], 10);
    const statut = text(search["statut"], 30);
    const page = Number(search["page"]);
    return {
      ...(q ? { q } : {}),
      ...(pays ? { pays } : {}),
      ...(periode ? { periode } : {}),
      ...(statut ? { statut } : {}),
      ...(Number.isInteger(page) && page > 0 ? { page } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "Audience et fréquentation — Administration PANU" },
      { name: "description", content: "Listes détaillées de l'audience de PANU, réservées au fondateur." },
      { property: "og:title", content: "Audience et fréquentation — Administration PANU" },
      { property: "og:description", content: "Listes détaillées de l'audience de PANU, réservées au fondateur." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AudienceListPage,
});

function AudienceListPage() {
  const role = useStaffRole();
  const { liste } = Route.useParams();
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const list = parseAudienceList(liste);

  if (role.isPending) {
    return <AppShell title="Administration"><div className="flex justify-center py-16"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div></AppShell>;
  }
  if (role.data !== "founder") {
    return <AppShell title="Administration"><EmptyState icon={ShieldAlert} title="Accès réservé" description="Cette rubrique est réservée au fondateur de PANU." /></AppShell>;
  }
  const back = (
    <Link to="/admin" search={{ onglet: "audience" }} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-semibold text-surface-foreground hover:bg-muted">
      <ArrowLeft aria-hidden className="size-4" />Retour à Audience et fréquentation
    </Link>
  );
  return (
    <OwnerShell role="founder" tabs={tabsFor("founder", [])} current="audience">
      {back}
      {list ? (
        <>
          <h2 className="font-display text-lg font-bold text-foreground">{AUDIENCE_TITLES[list]}</h2>
          <AudienceList
            list={list}
            filters={filters}
            onChange={(patch) => void navigate({
              to: ".",
              replace: true,
              search: (prev) => {
                const next = { ...prev, ...patch };
                return {
                  ...(next.q ? { q: next.q } : {}),
                  ...(next.pays ? { pays: next.pays } : {}),
                  ...(next.periode ? { periode: next.periode } : {}),
                  ...(next.statut ? { statut: next.statut } : {}),
                  ...(next.page ? { page: next.page } : {}),
                };
              },
            })}
          />
        </>
      ) : <EmptyState icon={ShieldAlert} title="Liste introuvable" description="Cette liste d'audience n'existe pas." />}
    </OwnerShell>
  );
}
