import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Plus } from "lucide-react";
import { useState } from "react";

import { groupStories, StoryViewer } from "./StoriesRow";
import { ProfileAvatar, useAvatarUrl } from "@/components/profile/ProfileAvatar";
import { useAuth } from "@/hooks/useAuth";
import { listStories } from "@/lib/stories.functions";

/** Une porte d'entrée vers les publications existantes, jamais un second éditeur. */
export function HomeComposer() {
  const { user, profile } = useAuth();
  const avatar = useAvatarUrl(profile?.avatar_url);
  const fetchStories = useServerFn(listStories);
  const [viewStory, setViewStory] = useState(false);
  const stories = useQuery({
    queryKey: ["stories", user?.id],
    enabled: Boolean(user),
    queryFn: () => fetchStories(),
    staleTime: 4 * 60 * 1000,
    refetchInterval: 8 * 60 * 1000,
  });
  const mine = groupStories(stories.data ?? [], user?.id).find(group => group.authorId === user?.id);

  return (
    <section aria-label="Créer une publication" className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-3 py-3 sm:px-4">
      <div className="relative shrink-0">
        {mine ? (
          <button type="button" aria-label="Voir ma story" onClick={() => setViewStory(true)} className="block rounded-full bg-brand p-0.5">
            <ProfileAvatar url={avatar.data} alt="Votre photo de profil" size="sm" />
          </button>
        ) : (
          <Link to={user ? "/profil" : "/connexion"} aria-label="Votre profil">
            <ProfileAvatar url={user ? avatar.data : null} alt="Votre photo de profil" size="sm" />
          </Link>
        )}
        <Link to={user ? "/creer/publier" : "/connexion"} {...(user ? { search: { mode: "story" as const } } : {})} aria-label="Ajouter à votre story" className="absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full border-2 border-background bg-electric text-electric-foreground">
          <Plus className="size-3" strokeWidth={3} />
        </Link>
      </div>
      <Link to="/creer/publier" search={{ mode: "texte" }} className="flex h-11 min-w-0 items-center rounded-full border border-border bg-surface px-4 text-sm text-foreground hover:bg-muted sm:text-base">
        <span className="truncate">Quoi de neuf ?</span>
      </Link>
      <Link to={user ? "/creer/publier" : "/connexion"} aria-label="Créer une publication" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-electric text-electric-foreground shadow-glow active:scale-95">
        <Plus className="size-7" strokeWidth={2.5} />
      </Link>
      {viewStory && mine ? <StoryViewer groups={[mine]} startGroup={0} myId={user?.id} onClose={() => setViewStory(false)} /> : null}
    </section>
  );
}