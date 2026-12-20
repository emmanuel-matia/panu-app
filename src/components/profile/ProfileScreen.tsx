import { Link } from "@tanstack/react-router";
import { BarChart3, PencilLine, Sparkles, UserPlus } from "lucide-react";

import { ActionButton } from "@/components/common/ActionButton";
import { useSettings } from "@/hooks/useSettings";
import type { PublicProfile } from "@/lib/profiles.functions";

import { BlockButton } from "./BlockButton";
import { CreateMenu } from "./CreateMenu";
import { FollowButton } from "./FollowButton";
import { ProfileHero } from "./ProfileHero";
import { ProfileTabs } from "./ProfileTabs";
import { ShareProfileButton } from "./ShareProfileButton";
import { useProfileImageEditor } from "./useProfileImageEditor";

const tool = "inline-flex h-10 items-center justify-center gap-2 rounded-full border border-border bg-surface px-3 text-sm font-semibold text-surface-foreground hover:bg-muted";

/** Le profil PANU, identique pour tous les comptes ; le propriétaire y trouve en plus ses outils. */
export function ProfileScreen({ profile, isOwner }: { profile: PublicProfile; isOwner: boolean }) {
  const editor = useProfileImageEditor();
  return (
    <>
      <ProfileHero
        profile={profile}
        isOwner={isOwner}
        onPickImage={isOwner ? editor.pick : undefined}
        action={
          isOwner ? (
            <Link to="/profil/modifier" className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border-2 border-primary/70 bg-surface px-5 text-sm font-semibold text-foreground shadow-glow">
              <PencilLine className="size-4" strokeWidth={1.75} /> Modifier le profil
            </Link>
          ) : (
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
      {isOwner ? <OwnerTools username={profile.username} displayName={profile.displayName} /> : null}
      {isOwner ? editor.element : null}
      <ProfileTabs
        profileId={profile.id}
        isOwner={isOwner}
        beforePanel={isOwner ? <CreateMenu /> : undefined}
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

function OwnerTools({ username, displayName }: { username: string; displayName: string }) {
  const { prefs, loading, update } = useSettings();
  return (
    <section aria-labelledby="outils-pro" className="px-4 pb-4">
      <h2 id="outils-pro" className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Outils professionnels</h2>
      <div className="grid grid-cols-2 gap-2">
        <Link to="/espace-createur" className={`${tool} border-primary/60`}><Sparkles className="size-4 shrink-0" strokeWidth={1.75} /> Espace Créateur</Link>
        <Link to="/tableau-de-bord" className={tool}><BarChart3 className="size-4 shrink-0" strokeWidth={1.75} /> Tableau de bord</Link>
        <ShareProfileButton username={username} displayName={displayName} />
        <Link to="/inviter" className={tool}><UserPlus className="size-4 shrink-0" strokeWidth={1.75} /> Inviter des amis</Link>
      </div>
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
    </section>
  );
}
