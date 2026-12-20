import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { UserCircle2 } from "lucide-react";

import { EmptyState } from "@/components/common/EmptyState";
import { AppShell } from "@/components/layout/AppShell";
import { publicProfileKey } from "@/components/profile/FollowButton";
import { ProfileHeaderBar } from "@/components/profile/ProfileHeaderBar";
import { ProfileScreen } from "@/components/profile/ProfileScreen";
import { useAuth } from "@/hooks/useAuth";
import { getPublicProfile } from "@/lib/profiles.functions";

export const Route = createFileRoute("/_authenticated/profil")({
  head: () => ({
    meta: [
      { title: "Profil — PANU" },
      {
        name: "description",
        content: "Votre profil PANU : contenus, audience et statistiques réelles uniquement.",
      },
      { property: "og:title", content: "Profil — PANU" },
      { property: "og:description", content: "Votre profil de créateur sur PANU." },
      { property: "og:type", content: "profile" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProfilPage,
});

function ProfilPage() {
  const { profile, loading } = useAuth();
  const query = useQuery({
    queryKey: publicProfileKey(profile?.username ?? ""),
    enabled: Boolean(profile?.username),
    queryFn: () => getPublicProfile({ data: { username: profile!.username } }),
  });

  return (
    <AppShell title="Profil" header={<ProfileHeaderBar />}>
      {loading || (profile && query.isPending) ? (
        <div className="px-4 py-6" aria-busy="true">
          <div className="h-40 animate-pulse rounded-2xl border border-border bg-surface" />
        </div>
      ) : profile && query.data ? (
        <ProfileScreen profile={query.data} isOwner />
      ) : (
        <EmptyState
          icon={UserCircle2}
          title="Profil indisponible"
          description="Nous n'avons pas pu charger votre profil. Réessayez dans un instant."
        />
      )}
    </AppShell>
  );
}
