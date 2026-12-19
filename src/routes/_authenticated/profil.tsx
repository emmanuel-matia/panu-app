import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { BarChart3, PencilLine, PlusSquare, Settings, Sparkles, UserCircle2, UserPlus } from "lucide-react";

import { ActionButton } from "@/components/common/ActionButton";
import { EmptyState } from "@/components/common/EmptyState";
import { AppShell } from "@/components/layout/AppShell";
import { publicProfileKey } from "@/components/profile/FollowButton";
import { ProfileAvatar, useAvatarUrl } from "@/components/profile/ProfileAvatar";
import { ProfileDetails } from "@/components/profile/ProfileDetails";
import { ShareProfileButton } from "@/components/profile/ShareProfileButton";
import { ProfileTabs } from "@/components/profile/ProfileTabs";
import { useAuth } from "@/hooks/useAuth";
import { useSettings } from "@/hooks/useSettings";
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
  const { prefs, loading: settingsLoading, update } = useSettings();
  const { data: avatarUrl } = useAvatarUrl(profile?.avatar_url);
  const stats = useQuery({
    queryKey: publicProfileKey(profile?.username ?? ""),
    enabled: Boolean(profile?.username),
    queryFn: () => getPublicProfile({ data: { username: profile!.username } }),
  });

  return (
    <AppShell
      title="Profil"
      headerAction={
        <Link
          to="/parametres"
          aria-label="Paramètres"
          className="flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground"
        >
          <Settings className="size-4" strokeWidth={1.75} />
        </Link>
      }
    >
      {loading ? (
        <div className="px-4 py-6">
          <div className="h-20 animate-pulse rounded-2xl border border-border bg-surface" />
        </div>
      ) : profile ? (
        <>
          <div className="h-28 w-full overflow-hidden bg-surface-gradient">
            {stats.data?.coverUrl ? (
              <img src={stats.data.coverUrl} alt="Votre photo de couverture" className="size-full object-cover" />
            ) : null}
          </div>
          <section className="px-4 pb-4">
            <div className="-mt-9 flex items-end gap-4">
              <ProfileAvatar url={avatarUrl} alt={`Avatar de ${profile.display_name}`} size="xl" />
              <div className="min-w-0 pb-1">
                <h2 className="truncate font-display text-lg font-semibold text-foreground">
                  {profile.display_name}
                </h2>
                <p className="truncate text-sm text-muted-foreground">@{profile.username}</p>
              </div>
            </div>
            {profile.bio ? (
              <p className="mt-3 text-sm whitespace-pre-line text-surface-foreground">{profile.bio}</p>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">Aucune biographie pour le moment.</p>
            )}
            <ProfileDetails
              username={profile.username}
              createdAt={profile.created_at}
              location={
                [profile.city, profile.country].filter(Boolean).join(", ") || profile.location || null
              }
              website={profile.website}
              socialLinks={profile.social_links}
              postsCount={stats.data?.postsCount ?? 0}
              followersCount={stats.data?.followersCount ?? 0}
              followingCount={stats.data?.followingCount ?? 0}
              isFounder={stats.data?.isFounder ?? false}
              isVerified={stats.data?.isVerified ?? false}
              isProfessional={profile.is_professional}
              isLocked={profile.is_locked}
              countsLinkable
            />
          </section>

          {!prefs.friends_prompt_dismissed && !settingsLoading ? (
            <div className="mx-4 mb-4 rounded-2xl border border-border bg-surface p-4">
              <p className="text-sm font-semibold text-foreground">Retrouvez vos amis sur PANU</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Facultatif : choisissez des contacts pour voir lesquels sont déjà inscrits. Vous pouvez ignorer cette étape.
              </p>
              <div className="mt-3 flex gap-2">
                <Link to="/amis" className="inline-flex h-9 items-center rounded-full bg-brand px-4 text-xs font-semibold text-primary-foreground">
                  Retrouver mes amis
                </Link>
                <button
                  type="button"
                  onClick={() => update.mutate({ prefs: { friends_prompt_dismissed: true } })}
                  className="h-9 rounded-full border border-border px-4 text-xs font-semibold text-muted-foreground"
                >
                  Plus tard
                </button>
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2 px-4 pb-4">
            <Link
              to="/profil/modifier"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-brand text-sm font-semibold text-primary-foreground"
            >
              <PencilLine className="size-4" strokeWidth={1.75} />
              Modifier le profil
            </Link>
            <Link
              to="/tableau-de-bord"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-border bg-surface text-sm font-semibold text-surface-foreground"
            >
              <BarChart3 className="size-4" strokeWidth={1.75} />
              Tableau de bord
            </Link>
            <Link
              to="/espace-createur"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-border bg-surface text-sm font-semibold text-surface-foreground"
            >
              <Sparkles className="size-4" strokeWidth={1.75} />
              Espace Créateur
            </Link>
            <Link
              to="/creer"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-border bg-surface text-sm font-semibold text-surface-foreground"
            >
              <PlusSquare className="size-4" strokeWidth={1.75} />
              Créer une publication
            </Link>
            <Link
              to="/creer/publier"
              search={{ mode: "story" }}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-border bg-surface text-sm font-semibold text-surface-foreground"
            >
              <Sparkles className="size-4" strokeWidth={1.75} />
              Ajouter une story
            </Link>
            <ShareProfileButton username={profile.username} displayName={profile.display_name} />
            <Link
              to="/inviter"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-border bg-surface text-sm font-semibold text-surface-foreground"
            >
              <UserPlus className="size-4" strokeWidth={1.75} />
              Inviter des amis
            </Link>
          </div>

          <ProfileTabs
            profileId={profile.id}
            isOwner
            ownerActions={{
              publications: (
                <Link to="/creer">
                  <ActionButton>Créer une publication</ActionButton>
                </Link>
              ),
              videos: (
                <Link to="/creer/publier" search={{ mode: "video" }}>
                  <ActionButton>Publier une vidéo</ActionButton>
                </Link>
              ),
              photos: (
                <Link to="/creer">
                  <ActionButton>Publier une image</ActionButton>
                </Link>
              ),
              stories: (
                <Link to="/creer/publier" search={{ mode: "story" }}>
                  <ActionButton>Créer une story</ActionButton>
                </Link>
              ),
            }}
          />
        </>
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
