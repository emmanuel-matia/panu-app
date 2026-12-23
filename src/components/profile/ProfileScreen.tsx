import { Link } from "@tanstack/react-router";
import { ChevronRight, Star, Store } from "lucide-react";

import { ActionButton } from "@/components/common/ActionButton";
import { useSettings } from "@/hooks/useSettings";
import type { PublicProfile } from "@/lib/profiles.functions";

import { BlockButton } from "./BlockButton";
import { FollowButton } from "./FollowButton";
import { ProfileHero } from "./ProfileHero";
import { ProfileTabs } from "./ProfileTabs";
import { ShareProfileButton } from "./ShareProfileButton";
import { useProfileImageEditor } from "./useProfileImageEditor";

/** Le profil PANU, identique pour tous les comptes ; le propriétaire y trouve en plus ses outils. */
export function ProfileScreen({ profile, isOwner }: { profile: PublicProfile; isOwner: boolean }) {
  const editor = useProfileImageEditor();
  return (
    <>
      <ProfileHero
        profile={profile}
        isOwner={isOwner}
        onPickImage={isOwner ? editor.pick : undefined}
        visitorActions={
          isOwner ? undefined : (
            <div className="flex flex-wrap items-center gap-2">
              {profile.followPolicy === "nobody" ? (
                <p className="text-sm text-muted-foreground">Ce compte n'accepte pas de nouveaux abonnés.</p>
              ) : (
                <div className="min-w-32 flex-1"><FollowButton profileId={profile.id} username={profile.username} /></div>
              )}
              <ShareProfileButton username={profile.username} displayName={profile.displayName} label="Partager" />
              <BlockButton profileId={profile.id} username={profile.username} />
            </div>
          )
        }
      />
      {isOwner ? <OwnerTools /> : null}
      {isOwner ? editor.element : null}
      <ProfileTabs
        profileId={profile.id}
        isOwner={isOwner}
        ownerActions={{
          publications: <Link to="/creer/publier"><ActionButton>Créer une publication</ActionButton></Link>,
          photos: <Link to="/creer/publier" search={{ mode: "photo" }}><ActionButton>Publier une photo</ActionButton></Link>,
          reels: <Link to="/creer/camera"><ActionButton>Créer un Reel</ActionButton></Link>,
          stories: <Link to="/creer/publier" search={{ mode: "story" }}><ActionButton>Créer une story</ActionButton></Link>,
        }}
      />
    </>
  );
}

/** Accès unique aux outils professionnels : la carte Espace Créateur. */
function OwnerTools() {
  const { prefs, loading, update } = useSettings();
  return (
    <div className="px-4 pb-3">
      <Link to="/espace-createur" className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-primary/40 bg-primary/10 px-3.5 py-3 hover:bg-primary/15">
        <span className="flex size-10 items-center justify-center rounded-xl bg-brand text-primary-foreground"><Star className="size-5 fill-current" /></span>
        <span className="min-w-0">
          <span className="block font-display text-base leading-tight font-bold text-foreground">Espace Créateur</span>
          <span className="block truncate text-xs text-muted-foreground">Accédez à tous vos outils professionnels</span>
        </span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden="true" />
      </Link>
      <Link to="/marketplace/vendre" className="mt-2 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-border bg-surface px-3.5 py-3 hover:bg-muted">
        <span className="flex size-10 items-center justify-center rounded-xl border border-border text-electric"><Store className="size-5" /></span>
        <span className="min-w-0">
          <span className="block font-display text-base leading-tight font-bold text-foreground">Ma boutique</span>
          <span className="block truncate text-xs text-muted-foreground">Vendez vos produits sur PANU Market</span>
        </span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden="true" />
      </Link>
      {!prefs.friends_prompt_dismissed && !loading ? (
        <div className="mt-3 rounded-2xl border border-border bg-surface p-4">
          <p className="text-sm font-semibold text-foreground">Retrouvez vos amis sur PANU</p>
          <p className="mt-1 text-xs text-muted-foreground">Facultatif : choisissez des contacts pour voir lesquels sont déjà inscrits. Vous pouvez ignorer cette étape.</p>
          <div className="mt-3 flex gap-2">
            <Link to="/amis" className="inline-flex h-9 items-center rounded-full bg-brand px-4 text-xs font-semibold text-primary-foreground">Retrouver mes amis</Link>
            <button type="button" onClick={() => update.mutate({ prefs: { friends_prompt_dismissed: true } })} className="h-9 rounded-full border border-border px-4 text-xs font-semibold text-muted-foreground">Plus tard</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
