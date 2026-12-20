import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bell, Search, Settings } from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

const iconButton = "relative flex size-10 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-muted";

/** En-tête du profil : logo PANU, slogan, recherche, notifications, paramètres. */
export function ProfileHeaderBar() {
  const { session } = useAuth();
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
    <header className="sticky top-0 z-20 border-b border-border bg-background/90 px-4 py-2.5 backdrop-blur-md">
      <div className="mx-auto grid w-full max-w-2xl grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <Link to="/" className="flex min-w-0 items-center gap-2.5" aria-label="PANU — accueil">
          <img src="/icons/icon-192.png" alt="" width="40" height="40" className="size-10 shrink-0 rounded-xl" />
          <span className="min-w-0">
            <span className="block font-display text-xl leading-tight font-bold text-foreground">PANU</span>
            <span className="block truncate text-[0.6875rem] text-muted-foreground">Plateforme Africaine Numérique</span>
          </span>
        </Link>
        <div className="flex items-center">
          <Link to="/decouvrir" aria-label="Rechercher" className={iconButton}>
            <Search className="size-5" strokeWidth={1.75} />
          </Link>
          {session ? (
            <>
              <Link to="/notifications" aria-label="Notifications" className={iconButton}>
                <Bell className="size-5" strokeWidth={1.75} />
                {unread > 0 ? (
                  <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[0.625rem] font-bold text-destructive-foreground">
                    {unread > 9 ? "9+" : unread}
                  </span>
                ) : null}
              </Link>
              <Link to="/parametres" aria-label="Paramètres" className={iconButton}>
                <Settings className="size-5" strokeWidth={1.75} />
              </Link>
            </>
          ) : (
            <Link to="/connexion" className="ml-1 shrink-0 rounded-full bg-electric px-3 py-2 text-xs font-semibold text-electric-foreground">
              Connexion
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
