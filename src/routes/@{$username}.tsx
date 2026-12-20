import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  notFound,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { UserX } from "lucide-react";

import { EmptyState } from "@/components/common/EmptyState";
import { AppShell } from "@/components/layout/AppShell";
import { publicProfileKey } from "@/components/profile/FollowButton";
import { ProfileHeaderBar } from "@/components/profile/ProfileHeaderBar";
import { ProfileScreen } from "@/components/profile/ProfileScreen";
import { useAuth } from "@/hooks/useAuth";
import { canEditProfile } from "@/lib/profile-rules";
import { getPublicProfile } from "@/lib/profiles.functions";

export const publicProfileQuery = (username: string) =>
  queryOptions({
    queryKey: publicProfileKey(username),
    queryFn: async () => {
      const profile = await getPublicProfile({ data: { username } });
      if (!profile) throw notFound();
      return profile;
    },
  });

export const Route = createFileRoute("/@{$username}")({
  loader: ({ params, context }) =>
    context.queryClient.ensureQueryData(publicProfileQuery(params.username)),
  head: ({ loaderData, params }) => {
    if (!loaderData) {
      return {
        meta: [
          { title: "Profil introuvable — PANU" },
          { name: "robots", content: "noindex" },
        ],
      };
    }
    const title = `${loaderData.displayName} (@${loaderData.username}) — PANU`;
    const bio = loaderData.bio?.trim();
    const description = bio
      ? (bio.length > 155 ? `${bio.slice(0, 152)}…` : bio)
      : `Découvrez le profil de ${loaderData.displayName} (@${loaderData.username}) sur PANU — panu.site`;
    const url = `https://panu.site/@${loaderData.username}`;
    const image = `https://panu.site/api/public/og/profile/${encodeURIComponent(loaderData.username)}`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "profile" },
        { property: "og:url", content: url },
        { property: "og:site_name", content: "PANU" },
        { property: "profile:username", content: loaderData.username },
        { property: "og:image", content: image },
        { property: "og:image:alt", content: `Photo de ${loaderData.displayName}` },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:image", content: image },
      ],
      links: [{ rel: "canonical", href: url }],
    };
  },
  component: PublicProfilePage,
  errorComponent: ProfileError,
  notFoundComponent: ProfileNotFound,
});

function PublicProfilePage() {
  const { username } = Route.useParams();
  const { data: profile } = useSuspenseQuery(publicProfileQuery(username));
  const { user } = useAuth();
  const isOwner = canEditProfile(user?.id, profile.id);

  return (
    <AppShell title={profile.displayName} header={<ProfileHeaderBar />}>
      <ProfileScreen profile={profile} isOwner={isOwner} />
    </AppShell>
  );
}

function ProfileNotFound() {
  const { username } = Route.useParams();
  return (
    <AppShell title="Profil introuvable">
      <EmptyState
        icon={UserX}
        title={`@${username} n'existe pas`}
        description="Ce nom d'utilisateur ne correspond à aucun compte PANU."
      />
    </AppShell>
  );
}

function ProfileError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <AppShell title="Profil">
      <div role="alert" className="px-4 py-10 text-center">
        <p className="text-sm text-muted-foreground">
          {error instanceof Error ? error.message : "Impossible de charger ce profil."}
        </p>
        <button
          type="button"
          onClick={() => {
            void router.invalidate();
            reset();
          }}
          className="mt-4 inline-flex h-10 items-center justify-center rounded-full bg-brand px-5 text-sm font-semibold text-primary-foreground"
        >
          Réessayer
        </button>
      </div>
    </AppShell>
  );
}
