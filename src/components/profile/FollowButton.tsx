import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, Loader2, Plus, UserCheck, UserPlus } from "lucide-react";
import { useState } from "react";

import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { canFollow, nextFollowerCount } from "@/lib/profile-rules";
import type { PublicProfile } from "@/lib/profiles.functions";
import { MemberPrompt } from "@/components/auth/MemberPrompt";
import { ProfileAvatar } from "@/components/profile/ProfileAvatar";
import { cn } from "@/lib/utils";

export function publicProfileKey(username: string) {
  return ["public-profile", username.toLowerCase()] as const;
}

function isFollowingKey(viewerId: string | undefined, profileId: string) {
  return ["is-following", viewerId ?? "anon", profileId] as const;
}

export function FollowButton({
  profileId,
  username,
  compact = false,
  avatarUrl,
  avatarMode = false,
}: {
  profileId: string;
  username: string;
  /** Version pilule « Suivre » utilisée sur les publications du fil. */
  compact?: boolean;
  /** Avatar du créateur avec action Suivre, utilisé uniquement par le lecteur vidéo immersif. */
  avatarUrl?: string | null | undefined;
  avatarMode?: boolean;
}) {
  const { user, loading } = useAuth();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const viewerId = user?.id;
  const allowed = canFollow(viewerId, profileId);

  const followingQuery = useQuery({
    queryKey: isFollowingKey(viewerId, profileId),
    enabled: allowed,
    queryFn: async () => {
      if (!viewerId) return false;
      const { count, error: queryError } = await supabase
        .from("follows")
        .select("follower_id", { count: "exact", head: true })
        .eq("follower_id", viewerId)
        .eq("following_id", profileId);
      if (queryError) throw queryError;
      return (count ?? 0) > 0;
    },
  });

  const mutation = useMutation({
    mutationFn: async (wasFollowing: boolean) => {
      if (!viewerId) throw new Error("Connexion requise.");
      if (wasFollowing) {
        const { error: deleteError } = await supabase
          .from("follows")
          .delete()
          .eq("follower_id", viewerId)
          .eq("following_id", profileId);
        if (deleteError) throw deleteError;
      } else {
        const { error: insertError } = await supabase
          .from("follows")
          .insert({ follower_id: viewerId, following_id: profileId });
        // Déjà suivi (double clic) : l'état voulu est atteint.
        if (insertError && insertError.code !== "23505") throw insertError;
      }
    },
    onMutate: async (wasFollowing) => {
      setError(null);
      const followKey = isFollowingKey(viewerId, profileId);
      const profileKey = publicProfileKey(username);
      await queryClient.cancelQueries({ queryKey: followKey });
      const previousFollow = queryClient.getQueryData<boolean>(followKey);
      const previousProfile = queryClient.getQueryData<PublicProfile>(profileKey);
      queryClient.setQueryData(followKey, !wasFollowing);
      if (previousProfile) {
        queryClient.setQueryData<PublicProfile>(profileKey, {
          ...previousProfile,
          followersCount: nextFollowerCount(previousProfile.followersCount, wasFollowing),
        });
      }
      return { previousFollow, previousProfile };
    },
    onError: (_err, _vars, context) => {
      queryClient.setQueryData(isFollowingKey(viewerId, profileId), context?.previousFollow);
      if (context?.previousProfile) {
        queryClient.setQueryData(publicProfileKey(username), context.previousProfile);
      }
      setError("L'action n'a pas pu être enregistrée. Réessayez.");
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: isFollowingKey(viewerId, profileId) });
      void queryClient.invalidateQueries({ queryKey: publicProfileKey(username) });
    },
  });

  if (loading) return null;

  const compactClass =
    "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-full border border-foreground/40 bg-background/40 px-3.5 text-xs font-semibold text-foreground backdrop-blur-sm transition-colors hover:bg-background/60 disabled:opacity-60";

  if (!user) {
    if (avatarMode) {
      return (
        <MemberPrompt
          trigger={(open) => (
            <span className="relative block">
              <button type="button" onClick={open} aria-label={`Suivre @${username}`} className="block rounded-full bg-brand p-0.5 drop-shadow-md">
                <ProfileAvatar url={avatarUrl} alt={`Avatar de @${username}`} size="sm" />
              </button>
              <span className="pointer-events-none absolute -bottom-2 left-1/2 flex size-6 -translate-x-1/2 items-center justify-center rounded-full border-2 border-on-media bg-live-red text-on-media">
                <Plus className="size-3.5" strokeWidth={3} />
              </span>
            </span>
          )}
        />
      );
    }
    return <MemberPrompt label="Suivre" className={compact ? compactClass : "mt-5 w-full"} />;
  }

  if (!allowed) return null;

  const isFollowing = followingQuery.data === true;
  const busy = followingQuery.isPending || mutation.isPending;

  if (avatarMode) {
    return (
      <span className="relative block">
        <button
          type="button"
          aria-label={isFollowing ? `Ne plus suivre @${username}` : `Suivre @${username}`}
          aria-pressed={isFollowing}
          disabled={followingQuery.isPending}
          onClick={() => mutation.mutate(isFollowing)}
          title={error ?? undefined}
          className="block rounded-full bg-brand p-0.5 drop-shadow-md disabled:opacity-60"
        >
          <ProfileAvatar url={avatarUrl} alt={`Avatar de @${username}`} size="sm" />
        </button>
        <span className={cn("pointer-events-none absolute -bottom-2 left-1/2 flex size-6 -translate-x-1/2 items-center justify-center rounded-full border-2 border-on-media text-on-media", isFollowing ? "bg-communication" : "bg-live-red")}>
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : isFollowing ? <Check className="size-3.5" strokeWidth={3} /> : <Plus className="size-3.5" strokeWidth={3} />}
        </span>
      </span>
    );
  }

  if (compact) {
    return (
      <button
        type="button"
        aria-pressed={isFollowing}
        disabled={followingQuery.isPending}
        onClick={() => mutation.mutate(isFollowing)}
        title={error ?? undefined}
        className={cn(compactClass, isFollowing && "border-border", error && "border-destructive")}
      >
        {busy ? <Loader2 className="size-3.5 animate-spin" strokeWidth={1.75} /> : null}
        {isFollowing ? "Suivi" : "Suivre"}
      </button>
    );
  }


  return (
    <div className="mt-5">
      <button
        type="button"
        aria-pressed={isFollowing}
        disabled={followingQuery.isPending}
        onClick={() => mutation.mutate(isFollowing)}
        className={cn(
          "inline-flex h-10 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60",
          isFollowing
            ? "border border-border bg-surface text-surface-foreground hover:bg-muted"
            : "bg-brand text-primary-foreground hover:opacity-90",
        )}
      >
        {busy ? (
          <Loader2 className="size-4 animate-spin" strokeWidth={1.75} />
        ) : isFollowing ? (
          <UserCheck className="size-4" strokeWidth={1.75} />
        ) : (
          <UserPlus className="size-4" strokeWidth={1.75} />
        )}
        {isFollowing ? "Suivi · Ne plus suivre" : "Suivre"}
      </button>
      {error ? (
        <p role="alert" className="mt-2 text-center text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
