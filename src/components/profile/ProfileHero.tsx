import { Link } from "@tanstack/react-router";
import { BadgeCheck, Camera, Globe, Lock, MapPin, UserCircle2 } from "lucide-react";
import type { ReactNode } from "react";

import { compactNumber } from "@/lib/creator-dashboard-rules";
import { accountTypeLabel, parseAccountType, publicCountry } from "@/lib/profile-categories";
import type { ProfileImageKind } from "@/lib/profile-rules";
import type { PublicProfile } from "@/lib/profiles.functions";
import { socialLabel } from "@/lib/social";

import { CategoryChip } from "./CategoryChip";

function formatJoined(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

const cameraButton = "flex items-center justify-center rounded-full border border-border bg-background/85 text-foreground shadow-md backdrop-blur-sm";
const pill = "inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[0.6875rem] font-medium text-muted-foreground";

function Counter({ value, label, children }: { value: number; label: string; children?: ((content: ReactNode) => ReactNode) | undefined }) {
  const content = (
    <>
      <span className="block font-display text-xl leading-tight font-bold text-foreground">{compactNumber(value)}</span>
      <span className="block truncate text-xs text-muted-foreground">{label}</span>
    </>
  );
  return <li className="min-w-0 px-1 text-center">{children ? children(content) : content}</li>;
}

/** Présentation officielle d'un profil : couverture, photo, identité, pays, catégorie et quatre compteurs réels. */
export function ProfileHero({
  profile,
  isOwner,
  onPickImage,
  action,
}: {
  profile: PublicProfile;
  isOwner: boolean;
  /** Boutons caméra, réservés au propriétaire. */
  onPickImage?: ((kind: ProfileImageKind) => void) | undefined;
  /** « Modifier le profil » pour le propriétaire, « Suivre » pour les autres. */
  action: ReactNode;
}) {
  const country = publicCountry(profile.countryCode);
  const links = Object.entries(profile.socialLinks);
  const type = parseAccountType(profile.accountType);
  const plural = (n: number, one: string, many: string) => (n > 1 ? many : one);

  return (
    <section aria-label={`Profil de ${profile.displayName}`}>
      <div className="relative aspect-[3/1] max-h-56 w-full overflow-hidden bg-surface-gradient">
        {profile.coverUrl ? (
          <img src={profile.coverUrl} alt={`Couverture de ${profile.displayName}`} fetchPriority="high" className="size-full object-cover" />
        ) : null}
        {isOwner && onPickImage ? (
          <button type="button" onClick={() => onPickImage("cover")} aria-label="Modifier la photo de couverture" className={`${cameraButton} absolute top-3 right-3 size-9`}>
            <Camera className="size-4" strokeWidth={2} />
          </button>
        ) : null}
      </div>

      <div className="px-4 pb-4">
        <div className="flex flex-wrap items-end gap-x-3 gap-y-3">
          <div className="relative -mt-14 shrink-0">
            <div className="rounded-full bg-brand p-1 shadow-glow">
              <div className="flex size-28 items-center justify-center overflow-hidden rounded-full border-4 border-background bg-muted">
                {profile.avatarUrl ? (
                  <img src={profile.avatarUrl} alt={`Photo de ${profile.displayName}`} className="size-full object-cover" />
                ) : (
                  <UserCircle2 className="size-14 text-muted-foreground" strokeWidth={1.5} />
                )}
              </div>
            </div>
            {isOwner && onPickImage ? (
              <button type="button" onClick={() => onPickImage("avatar")} aria-label="Modifier la photo de profil" className={`${cameraButton} absolute right-0 bottom-0 size-9`}>
                <Camera className="size-4" strokeWidth={2} />
              </button>
            ) : null}
          </div>
          <div className="min-w-0 flex-1 pb-1">
            <h1 className="flex items-center gap-1.5 font-display text-xl leading-tight font-bold text-foreground sm:text-2xl">
              <span className="line-clamp-2 min-w-0 break-words">{profile.displayName}</span>
              {profile.isVerified ? <BadgeCheck className="size-6 shrink-0 fill-electric text-electric-foreground" role="img" aria-label="Panu Verified" /> : null}
            </h1>
            <p className="truncate text-sm text-muted-foreground">@{profile.username}</p>
          </div>
          <div className={isOwner ? "shrink-0 pb-1 max-[479px]:basis-full" : "basis-full"}>{action}</div>
        </div>

        {profile.bio ? (
          <p className="mt-4 text-[0.9375rem] leading-relaxed break-words whitespace-pre-line text-surface-foreground">{profile.bio}</p>
        ) : isOwner ? (
          <Link to="/profil/modifier" className="mt-4 inline-block text-sm text-accent underline">Ajouter une biographie</Link>
        ) : null}

        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {country ? (
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="size-4" strokeWidth={1.75} aria-hidden="true" />
              <span aria-hidden="true">{country.flag}</span> {country.name}
            </span>
          ) : null}
          {country ? <span aria-hidden="true" className="h-4 w-px bg-border" /> : null}
          <span>Membre depuis {formatJoined(profile.createdAt)}</span>
        </p>

        {profile.website || links.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            {profile.website ? (
              <a href={profile.website} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-w-0 items-center gap-1 text-accent underline">
                <Globe className="size-3.5 shrink-0" strokeWidth={1.75} />
                <span className="truncate">{profile.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>
              </a>
            ) : null}
            {links.map(([key, url]) => (
              <a key={key} href={url} target="_blank" rel="noopener noreferrer nofollow" className="rounded-full border border-border px-3 py-1 font-medium text-surface-foreground hover:bg-muted">
                {socialLabel(key)}
              </a>
            ))}
          </div>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <CategoryChip categories={profile.categories} customCategory={profile.customCategory} isOwner={isOwner} />
          {profile.isFounder ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-gold px-2.5 py-1 text-[0.6875rem] font-bold text-gold-foreground">
              <BadgeCheck className="size-3.5" /> Fondateur de PANU
            </span>
          ) : null}
          {type !== "personnel" ? <span className={pill}>{accountTypeLabel(type)}</span> : null}
          {profile.online ? <span className={pill}><span className="size-2 rounded-full bg-accent" /> En ligne</span> : null}
          {profile.isLocked ? <span className={pill}><Lock className="size-3.5" /> Profil verrouillé</span> : null}
        </div>

        <ul className="mt-4 grid grid-cols-4 divide-x divide-border" aria-label="Compteurs du profil">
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
      </div>
    </section>
  );
}
