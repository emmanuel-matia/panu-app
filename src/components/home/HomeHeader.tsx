import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bell, Search, Menu, User, Settings, Users, Plus } from "lucide-react";

import { HomeAccessMenu } from "./HomeShortcuts";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Phone } from "lucide-react";
import { ProfileAvatar, useAvatarUrl } from "@/components/profile/ProfileAvatar";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

/** En-tête de l'accueil : menu, logo PANU, PANU IA, Accès et actions personnelles. */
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
    <header className="sticky top-0 z-20 border-b border-border bg-background/90 px-2 py-2.5 backdrop-blur-md sm:px-4 max-[359px]:px-1">
      <div className="mx-auto flex w-full max-w-2xl items-center gap-0.5 sm:gap-2 max-[359px]:gap-0">
        <DropdownMenu>
          <DropdownMenuTrigger aria-label="Menu PANU" className="flex size-8 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-muted max-[359px]:size-7">
            <Menu className="size-6" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60 rounded-2xl p-2">
            <DropdownMenuLabel>Menu PANU</DropdownMenuLabel>
            <DropdownMenuItem asChild><Link to={session ? "/profil" : "/connexion"}><User />Mon profil</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link to="/parametres"><Settings />Paramètres et confidentialité</Link></DropdownMenuItem>
            <DropdownMenuLabel>Communautés</DropdownMenuLabel>
            <DropdownMenuItem asChild><Link to="/communautes"><Users />Découvrir les groupes</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link to="/communautes" search={{ vue: "mes" }}><Users />Mes groupes</Link></DropdownMenuItem>
            <DropdownMenuItem asChild><Link to="/communautes/creer"><Plus />Créer un groupe</Link></DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Link to="/" className="flex shrink-0 items-center gap-2" aria-label="PANU — accueil">
          <img src="/icons/icon-192.png" alt="" width="32" height="32" className="size-8 rounded-xl max-[359px]:size-7" />
        </Link>
        <Link
          to="/magic"
          aria-label="PANU IA — intelligence artificielle"
          className="flex h-8 shrink-0 items-center rounded-full px-1.5 text-[0.625rem] font-extrabold text-foreground sm:px-2 sm:text-xs max-[359px]:px-1"
        >
          <span>PANU <span className="rounded-md bg-brand px-1 py-0.5 text-primary-foreground">IA</span></span>
        </Link>
        <HomeAccessMenu />
        <Link
          to="/decouvrir"
          aria-label="Rechercher"
          className="flex size-8 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-muted max-[359px]:size-7 ml-auto"
        >
          <Search className="size-5 shrink-0" strokeWidth={1.75} />
        </Link>
        <Link to="/communication" aria-label="Communication" className="flex size-8 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-muted max-[359px]:size-7">
          <Phone className="size-5" strokeWidth={1.75} />
        </Link>
        <Link
          to="/notifications"
          aria-label="Notifications"
          className="relative flex size-8 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-muted max-[359px]:size-7"
        >
          <Bell className="size-5" strokeWidth={1.75} />
          {unread > 0 ? (
            <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[0.625rem] font-bold text-destructive-foreground">
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </Link>
        {loading ? (
          <span className="size-8 shrink-0 rounded-full border border-border" />
        ) : session ? (
          <Link to="/profil" aria-label="Mon profil" className="shrink-0 rounded-full max-[359px]:[&>div]:size-7">
            <ProfileAvatar url={avatar.data ?? null} alt={`Avatar de ${profile?.display_name ?? "mon profil"}`} size="xs" />
          </Link>
        ) : (
          <Link to="/connexion" aria-label="Connexion" className="flex size-8 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-muted max-[359px]:size-7">
            <User className="size-5" />
          </Link>
        )}
      </div>
    </header>
  );
}
