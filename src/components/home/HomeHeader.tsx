import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bell, Search, Sparkles } from "lucide-react";

import { CommunicationMenu } from "./CommunicationMenu";
import { ProfileAvatar, useAvatarUrl } from "@/components/profile/ProfileAvatar";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

/** En-tête de l'accueil : logo PANU, PANU MAGIC, recherche, communication, notifications, profil. */
export function HomeHeader() {
  const { session, profile, loading } = useAuth();
  const avatar = useAvatarUrl(profile?.avatar_url);
  const unreadQuery = useQuery({
    queryKey: ["unread-notifications", session?.user.id],
    enabled: Boolean(session),
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("unread_notifications_count");
      if (error) throw error;
      return Number(data ?? 0);
    },
  });
  const unread = unreadQuery.data ?? 0;

  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background/90 px-4 py-3 backdrop-blur-md max-[400px]:px-2">
      <div className="mx-auto flex w-full max-w-2xl items-center gap-2 max-[400px]:gap-1">
        <Link to="/" className="flex shrink-0 items-center gap-2" aria-label="PANU — accueil">
          <img src="/icons/icon-192.png" alt="" width="40" height="40" className="size-10 rounded-xl" />
          <span className="font-display text-xl font-bold text-foreground max-[479px]:hidden">PANU</span>
        </Link>
        <Link
          to="/magic"
          aria-label="PANU MAGIC — intelligence artificielle"
          className="magic-button flex h-9 shrink-0 items-center gap-1 rounded-full px-2.5 text-[0.6875rem] font-extrabold tracking-wide whitespace-nowrap sm:px-3 sm:text-xs"
        >
          <Sparkles aria-hidden className="magic-twinkle size-3.5 shrink-0" strokeWidth={2.25} />
          <span className="max-[359px]:hidden">PANU MAGIC</span>
        </Link>
        <Link
          to="/decouvrir"
          aria-label="Rechercher"
          className="flex h-10 min-w-10 flex-1 items-center justify-center gap-2 rounded-full border border-border bg-surface px-3 text-sm text-muted-foreground min-[480px]:justify-start"
        >
          <Search className="size-4 shrink-0" strokeWidth={1.75} />
          <span className="truncate max-[479px]:hidden">Rechercher</span>
        </Link>
        <CommunicationMenu />
        <Link
          to="/notifications"
          aria-label="Notifications"
          className="relative flex size-10 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-muted"
        >
          <Bell className="size-5" strokeWidth={1.75} />
          {unread > 0 ? (
            <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[0.625rem] font-bold text-destructive-foreground">
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </Link>
        {loading ? (
          <span className="size-10 shrink-0 rounded-full border border-border" />
        ) : session ? (
          <Link to="/profil" aria-label="Mon profil" className="shrink-0 rounded-full">
            <ProfileAvatar url={avatar.data ?? null} alt={`Avatar de ${profile?.display_name ?? "mon profil"}`} size="sm" />
          </Link>
        ) : (
          <Link
            to="/connexion"
            className="shrink-0 rounded-full bg-electric px-3 py-2 text-xs font-semibold text-electric-foreground max-[380px]:px-2.5 max-[359px]:px-2 max-[359px]:text-[0.6875rem]"
          >
            Connexion
          </Link>
        )}
      </div>
    </header>
  );
}
