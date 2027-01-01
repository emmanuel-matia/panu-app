import { PushAdminPanel } from "@/features/communication/PushAdminPanel";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Loader2, ShieldAlert } from "lucide-react";
import { z } from "zod";

import {
  AdminsPanel,
  AuditPanel,
  OverviewPanel,
  PlansPanel,
  ReportsPanel,
} from "@/components/admin/AdminPanels";
import { AiProvidersPanel } from "@/components/admin/AiProvidersPanel";
import { AssistantAdminPanel } from "@/components/admin/AssistantAdminPanel";
import { IntegrityPanel } from "@/components/admin/IntegrityPanel";
import { ModerationPanel } from "@/components/admin/ModerationPanel";
import { TemplatesPanel } from "@/components/admin/TemplatesPanel";
import { SharePanel } from "@/components/admin/SharePanel";
import { CoinsAdmin } from "@/features/wallet/CoinsAdmin";
import { PayoutsAdmin } from "@/features/wallet/PayoutsAdmin";
import { TreasuryAdmin } from "@/features/wallet/TreasuryAdmin";
import { PaymentGatewayAdmin, PaymentModeBanner } from "@/features/wallet/PaymentGatewayAdmin";
import { VerificationsAdmin } from "@/features/verification/VerificationsAdmin";
import { MarketAdmin } from "@/features/shop/MarketAdmin";
import { GiftsAdmin } from "@/features/gifts/GiftsAdmin";
import { CommentsPanel, ContentHistoryPanel, ContentPanel } from "@/components/admin/ContentPanel";
import { GroupsAdminPanel } from "@/components/admin/GroupsAdminPanel";
import { AccountsPanel } from "@/components/admin/AccountsPanel";
import { AudiencePanel } from "@/components/admin/AudiencePanel";
import { OwnerOverview } from "@/components/admin/OwnerOverview";
import { OwnerShell } from "@/components/admin/OwnerShell";
import { PermissionsPanel } from "@/components/admin/PermissionsPanel";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { EmptyState } from "@/components/common/EmptyState";
import { AppShell } from "@/components/layout/AppShell";
import { usePasskeyCount } from "@/components/security/StepUp";
import { useStaffRole } from "@/hooks/useStaffRole";
import { ADMIN_TABS, parsePermissions, tabLabel, tabsFor, type AdminTab } from "@/lib/admin-rules";

/** Anciennes adresses de rubriques, conservées pour les liens déjà enregistrés. */
const LEGACY: Record<string, AdminTab> = { monetisation: "coins" };

const searchSchema = z.object({ onglet: z.string().max(40).optional() });

export const Route = createFileRoute("/_authenticated/admin")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Administration — PANU" },
      { name: "description", content: "Espace d'administration de PANU réservé à l'équipe." },
      { property: "og:title", content: "Administration — PANU" },
      { property: "og:description", content: "Espace réservé à l'équipe PANU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminPage,
});

function AdminPage() {
  const role = useStaffRole();
  const passkeys = usePasskeyCount();
  const search = Route.useSearch();
  const permissions = useQuery({
    queryKey: ["admin", "my-permissions", role.data],
    enabled: Boolean(role.data),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_admin_permissions");
      if (error) throw error;
      return parsePermissions(data);
    },
  });

  if (role.isPending || (role.data && permissions.isPending)) {
    return (
      <AppShell title="Administration">
        <div className="flex justify-center py-16"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
      </AppShell>
    );
  }
  if (!role.data) {
    return (
      <AppShell title="Administration">
        <EmptyState icon={ShieldAlert} title="Accès réservé" description="Cet espace est réservé au fondateur et aux administrateurs de PANU." />
      </AppShell>
    );
  }
  const tabs = tabsFor(role.data, permissions.data ?? []);
  const asked = search.onglet ? (LEGACY[search.onglet] ?? search.onglet) : "apercu";
  const current: AdminTab = ADMIN_TABS.find((t) => t === asked && tabs.includes(t)) ?? "apercu";
  const founder = role.data === "founder";

  return (
    <OwnerShell role={role.data} tabs={tabs} current={current}>
      {passkeys.data === 0 ? (
        <Link to="/parametres/$section" params={{ section: "securite" }} className="block rounded-2xl border border-gold bg-surface p-3 text-xs leading-relaxed text-surface-foreground">
          <span className="font-semibold text-foreground">Protection renforcée recommandée.</span> Enregistrez l'empreinte ou le code de votre téléphone (passkey) pour sécuriser ce compte. Appuyez ici.
        </Link>
      ) : null}
      {current !== "apercu" ? <h2 className="font-display text-lg font-bold text-foreground">{tabLabel(current)}</h2> : null}
      {current === "apercu" ? (founder ? <><PaymentModeBanner /><OwnerOverview /></> : <OverviewPanel role={role.data} />) : null}
      {current === "audience" ? <AudiencePanel /> : null}
      {current === "utilisateurs" ? <AccountsPanel role={role.data} permissions={permissions.data ?? []} /> : null}
      {current === "certifications" ? <VerificationsAdmin /> : null}
      {current === "administrateurs" ? <><AdminsPanel /><PermissionsPanel /></> : null}
      {current === "videos" ? <ContentPanel permissions={permissions.data ?? []} /> : null}
      {current === "groupes" ? <GroupsAdminPanel canDisable={founder || (permissions.data ?? []).includes("content_hide")} /> : null}
      {current === "commentaires" ? <CommentsPanel /> : null}
      {current === "signalements" ? <><ModerationPanel /><ReportsPanel /></> : null}
      {current === "suppressions" ? <ContentHistoryPanel /> : null}
      {current === "cadeaux" ? <GiftsAdmin /> : null}
      {current === "coins" ? <CoinsAdmin /> : null}
      {current === "passerelle" ? <PaymentGatewayAdmin /> : null}
      {current === "tresorerie" ? <TreasuryAdmin /> : null}
      {current === "paiements" ? <PayoutsAdmin /> : null}
      {current === "abonnements" ? <PlansPanel /> : null}
      {current === "market" ? <MarketAdmin founder={founder} /> : null}
      {current === "assistant" ? <AssistantAdminPanel /> : null}
      {current === "ia" ? <AiProvidersPanel /> : null}
      {current === "integrite" ? <IntegrityPanel /> : null}
      {current === "notifications" ? <PushAdminPanel founder={founder} /> : null}
      {current === "modeles" ? <TemplatesPanel /> : null}
      {current === "partage" ? <SharePanel /> : null}
      {current === "journal" ? <AuditPanel /> : null}
    </OwnerShell>
  );
}
