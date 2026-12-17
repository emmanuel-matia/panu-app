import { Link } from "@tanstack/react-router";

import { sportMinute, sportStatusLabel, type SportFreshness, type SportMatch } from "@/lib/sport-rules";
import { cn } from "@/lib/utils";

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
const dayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short" });
export const sportTime = (iso: string) => timeFormat.format(new Date(iso));
export const sportDay = (iso: string) => dayFormat.format(new Date(iso));
const sameDay = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();

export function Crest({ src, className }: { src: string | null; className?: string }) {
  return src
    ? <img src={src} alt="" loading="lazy" decoding="async" className={cn("size-5 shrink-0 object-contain", className)} />
    : <span aria-hidden className={cn("size-5 shrink-0 rounded-full bg-muted", className)} />;
}

export function StatusBadge({ match, className }: { match: SportMatch; className?: string }) {
  const live = match.phase === "live";
  return (
    <span className={cn("inline-flex items-center gap-1 text-[0.625rem] font-bold uppercase leading-tight tracking-wide", live ? "text-live-red" : match.phase === "finished" ? "text-muted-foreground" : "text-electric", className)}>
      {live && <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-live-red motion-reduce:animate-none" />}
      {sportStatusLabel(match.status)}
    </span>
  );
}

function TeamLine({ name, logo, goals, winner }: { name: string; logo: string | null; goals: number | null; winner: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Crest src={logo} />
      <span className={cn("min-w-0 flex-1 truncate text-sm", winner ? "font-bold" : "font-medium")}>{name}</span>
      <span className="w-6 shrink-0 text-right text-sm font-bold tabular-nums">{goals ?? "–"}</span>
    </div>
  );
}

export function MatchRow({ match }: { match: SportMatch }) {
  const minute = sportMinute(match.status, match.elapsed, match.extra);
  const done = match.phase === "finished" && match.home.goals != null && match.away.goals != null;
  return (
    <Link to="/sport/$matchId" params={{ matchId: String(match.id) }}
      aria-label={`${match.home.name} – ${match.away.name}, ${sportStatusLabel(match.status)}`}
      className="grid grid-cols-[4.25rem_minmax(0,1fr)] items-center gap-3 px-3 py-2.5 transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-hidden">
      <div className="flex flex-col gap-0.5">
        <span className={cn("text-sm font-bold tabular-nums", match.phase === "live" && "text-live-red")}>{match.phase === "live" ? minute ?? "" : sportTime(match.kickoff)}</span>
        <StatusBadge match={match} />
        {!sameDay(match.kickoff) && <span className="text-[0.625rem] text-muted-foreground">{sportDay(match.kickoff)}</span>}
      </div>
      <div className="min-w-0 space-y-1.5">
        <TeamLine name={match.home.name} logo={match.home.logo} goals={match.home.goals} winner={done && (match.home.goals ?? 0) > (match.away.goals ?? 0)} />
        <TeamLine name={match.away.name} logo={match.away.logo} goals={match.away.goals} winner={done && (match.away.goals ?? 0) > (match.home.goals ?? 0)} />
      </div>
    </Link>
  );
}

export function FreshnessNote({ freshness, syncedAt }: { freshness: SportFreshness; syncedAt?: string | null }) {
  const at = syncedAt === undefined ? freshness.syncedAt : syncedAt;
  return (
    <p className="text-xs text-muted-foreground" aria-live="polite">
      {at ? `Données mises à jour à ${sportTime(at)}${sameDay(at) ? "" : ` (${sportDay(at)})`}.` : "Données pas encore reçues du fournisseur."}
      {freshness.quotaReached ? " Quota quotidien du fournisseur atteint : les mises à jour reprennent après minuit (UTC)." : freshness.providerError ? " Le fournisseur n'a pas répondu à la dernière demande." : ""}
    </p>
  );
}
