import { Link } from "@tanstack/react-router";
import { BadgeCheck, Camera, Globe, Lock, MapPin, MoreHorizontal, Pencil, Share2, UserCircle2, UserPlus } from "lucide-react";
import type { ReactNode } from "react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { compactNumber } from "@/lib/creator-dashboard-rules";
import { accountTypeLabel, publicCountry } from "@/lib/profile-categories";
import type { ProfileImageKind } from "@/lib/profile-rules";
import type { PublicProfile } from "@/lib/profiles.functions";
import { socialLabel } from "@/lib/social";

import { CategoryChip } from "./CategoryChip";
import { ProfileBio } from "./ProfileBio";
import { shareProfile } from "./ShareProfileButton";

function formatJoined(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

const cameraButton = "flex items-center justify-center rounded-full border border-border bg-background/85 text-foreground shadow-md backdrop-blur-sm";
const roundButton = "flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-foreground hover:bg-muted";
const pill = "inline-flex h-8 items-center gap-1 rounded-full border border-border px-3 text-[0.8125rem] font-medium text-muted-foreground";

function Counter({ value, label, children }: { value: number; label: string; children?: ((content: ReactNode) => ReactNode) | undefined }) {
  const content = (
    <>
      <span className="block font-display text-lg leading-tight font-bold text-foreground">{compactNumber(value)}</span>
      <span className="block truncate text-xs text-muted-foreground">{label}</span>
    </>
  );
  return <li className="min-w-0 px-1 text-center">{children ? children(content) : content}</li>;
}

/** Présentation officielle d'un profil : couverture, photo, identité, type de compte et catégorie, quatre compteurs réels, biographie compacte. */
export function ProfileHero({
  profile,
  isOwner,
  onPickImage,
  visitorActions,
}: {
  profile: PublicProfile;
  isOwner: boolean;
  /** Boutons caméra, réservés au propriétaire. */
  onPickImage?: ((kind: ProfileImageKind) => void) | undefined;
  /** « Suivre », « Partager » et « Bloquer », pour les visiteurs. */
  visitorActions?: ReactNode | undefined;
}) {
  const country = publicCountry(profile.countryCode);
  const links = Object.entries(profile.socialLinks);
  const plural = (n: number, one: string, many: string) => (n > 1 ? many : one);

  return (
    <section aria-label={`Profil de ${profile.displayName}`}>
      <div className="relative aspect-[5/2] max-h-64 w-full overflow-hidden bg-surface-gradient">
        {profile.coverUrl ? (
          <img src={profile.coverUrl} alt={`Couverture de ${profile.displayName}`} fetchPriority="high" className="size-full object-cover" />
        ) : null}
        {isOwner && onPickImage ? (
          <button type="button" onClick={() => onPickImage("cover")} aria-label="Modifier la photo de couverture" className={`${cameraButton} absolute right-3 bottom-7 size-9`}>
            <Camera className="size-4" strokeWidth={2} />
          </button>
        ) : null}
      </div>

      <div className="relative -mt-5 rounded-t-3xl bg-background px-4 pb-3">
        <div className="absolute -top-14 left-4">
          <div className="rounded-full bg-brand p-1 shadow-glow">
            <div className="flex size-24 items-center justify-center overflow-hidden rounded-full border-4 border-background bg-muted">
              {profile.avatarUrl ? (
                <img src={profile.avatarUrl} alt={`Photo de ${profile.displayName}`} className="size-full object-cover" />
              ) : (
                <UserCircle2 className="size-12 text-muted-foreground" strokeWidth={1.5} />
              )}
            </div>
          </div>
          {isOwner && onPickImage ? (
            <button type="button" onClick={() => onPickImage("avatar")} aria-label="Modifier la photo de profil" className={`${cameraButton} absolute right-0 bottom-0 size-8`}>
              <Camera className="size-4" strokeWidth={2} />
            </button>
          ) : null}
        </div>

        <div className="flex h-14 items-center justify-end gap-2">
          {isOwner ? (
            <>
              <Link to="/profil/modifier" aria-label="Modifier le profil" className={roundButton}>
                <Pencil className="size-4" strokeWidth={2} />
              </Link>
              <DropdownMenu>
                <DropdownMenuTrigger aria-label="Plus d'actions du profil" className={roundButton}>
                  <MoreHorizontal className="size-5" strokeWidth={2} />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem onSelect={() => void shareProfile(profile.username, profile.displayName)}>
                    <Share2 className="size-4" strokeWidth={1.75} /> Partager le profil
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/inviter"><UserPlus className="size-4" strokeWidth={1.75} /> Inviter des amis</Link>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : null}
        </div>

        <h1 className="flex items-center gap-1.5 font-display text-2xl leading-tight font-bold text-foreground">
          <span className="line-clamp-2 min-w-0 break-words">{profile.displayName}</span>
          {profile.isVerified ? <BadgeCheck className="size-6 shrink-0 fill-electric text-electric-foreground" role="img" aria-label="Panu Verified" /> : null}
        </h1>
        <p className="truncate text-sm text-muted-foreground">@{profile.username}</p>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <CategoryChip categories={profile.categories} customCategory={profile.customCategory} isOwner={isOwner} />
          <span className={pill}>{accountTypeLabel(profile.accountType)}</span>
          {profile.isFounder ? (
            <span className="inline-flex h-8 items-center gap-1 rounded-full bg-gold px-3 text-[0.8125rem] font-bold text-gold-foreground">
              <BadgeCheck className="size-3.5" /> Fondateur de PANU
            </span>
          ) : null}
          {profile.online ? <span className={pill}><span className="size-2 rounded-full bg-accent" /> En ligne</span> : null}
          {profile.isLocked ? <span className={pill}><Lock className="size-3.5" /> Profil verrouillé</span> : null}
        </div>

        <ul className="mt-3.5 grid grid-cols-4 divide-x divide-border" aria-label="Compteurs du profil">
          <Counter value={profile.postsCount} label={plural(profile.postsCount, "Publication", "Publications")}>
            {(content) => <a href="#contenus-profil" className="block">{content}</a>}
          </Counter>
          <Counter value={profile.followersCount} label={plural(profile.followersCount, "Abonné", "Abonnés")}>
            {isOwner ? (content) => <Link to="/personnes" search={{ onglet: "abonnes" }} className="block">{content}</Link> : undefined}
          </Counter>
          <Counter value={profile.followingCount} label={plural(profile.followingCount, "Suivi", "Suivis")}>
            {isOwner ? (content) => <Link to="/personnes" search={{ onglet: "abonnements" }} className="block">{content}</Link> : undefined}
          </Counter>
          <Counter value={profile.likesCount} label="J'aime reçus" />
        </ul>

        {profile.bio ? (
          <ProfileBio text={profile.bio} />
        ) : isOwner ? (
          <Link to="/profil/modifier" className="mt-3 inline-block text-sm text-accent underline">Ajouter une biographie</Link>
        ) : null}

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
          {country ? (
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span aria-hidden="true">{country.flag}</span> {country.name}
            </span>
          ) : null}
          <span>Membre depuis {formatJoined(profile.createdAt)}</span>
          {profile.website ? (
            <a href={profile.website} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-w-0 items-center gap-1 text-accent underline">
              <Globe className="size-3.5 shrink-0" strokeWidth={1.75} />
              <span className="truncate">{profile.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>
            </a>
          ) : null}
          {links.map(([key, url]) => (
            <a key={key} href={url} target="_blank" rel="noopener noreferrer nofollow" className="font-medium text-accent underline">
              {socialLabel(key)}
            </a>
          ))}
        </div>

        {visitorActions ? <div className="mt-3">{visitorActions}</div> : null}
      </div>
    </section>
  );
}
