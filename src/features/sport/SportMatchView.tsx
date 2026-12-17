import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeftRight, ChevronLeft, CircleDot, MonitorPlay, RefreshCw, Square } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { sportMinute, statShare, type SportDetails } from "@/lib/sport-rules";
import { getSportMatch } from "@/lib/sport.functions";
import { cn } from "@/lib/utils";

import { Crest, FreshnessNote, sportDay, sportTime, StatusBadge } from "./SportParts";

const SECTIONS = [["deroulement", "Déroulement"], ["statistiques", "Statistiques"], ["compositions", "Compositions"]] as const;
type Section = (typeof SECTIONS)[number][0];

export function SportMatchView({ id }: { id: number }) {
  const fetchMatch = useServerFn(getSportMatch);
  const client = useQueryClient();
  const key = ["sport", "match", id] as const;
  const query = useQuery({
    queryKey: key, queryFn: () => fetchMatch({ data: { id } }), staleTime: 30_000,
    refetchInterval: (q) => (q.state.data?.match.phase === "live" ? 60_000 : q.state.data?.match.phase === "upcoming" ? 300_000 : false),
  });
  const refresh = useMutation({ mutationFn: () => fetchMatch({ data: { id, manual: true } }), onSuccess: (data) => client.setQueryData(key, data) });
  const [section, setSection] = useState<Section>("deroulement");
  const back = <Link to="/sport" className="inline-flex items-center gap-1 text-sm font-semibold text-electric"><ChevronLeft className="size-4" /> Tous les matchs</Link>;

  if (query.isPending) return <div className="mx-auto w-full max-w-3xl space-y-3 px-3 py-3">{back}<div className="h-56 animate-pulse rounded-2xl border border-border bg-card motion-reduce:animate-none" aria-busy="true" aria-label="Chargement du match" /></div>;
  if (query.isError || !query.data) {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-3 px-3 py-3">{back}
        <p className="rounded-2xl border border-dashed border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
          {query.isError ? "Ce match est indisponible pour le moment." : "Ce match n'est pas connu de PANU SPORT."}
        </p>
      </div>
    );
  }
  const { match, details, venue, referee, freshness, detailsSyncedAt } = query.data;
  const minute = sportMinute(match.status, match.elapsed, match.extra);
  const played = match.home.goals != null && match.away.goals != null;
  const facts = [
    ["Compétition", [match.league.name, match.league.country].filter(Boolean).join(" · ")],
    ["Journée", match.league.round], ["Coup d'envoi", `${sportDay(match.kickoff)} à ${sportTime(match.kickoff)}`],
    ["Mi-temps", match.halftime ? `${match.halftime[0]} – ${match.halftime[1]}` : null],
    ["Tirs au but", match.penalties ? `${match.penalties[0]} – ${match.penalties[1]}` : null],
    ["Stade", venue], ["Arbitre", referee],
  ].filter((f): f is [string, string] => Boolean(f[1]));

  return (
    <div className="mx-auto w-full max-w-3xl space-y-3 px-3 py-3">
      <div className="flex items-center justify-between gap-3">
        {back}
        <Button type="button" variant="outline" size="sm" className="rounded-full" disabled={refresh.isPending} onClick={() => refresh.mutate()}>
          <RefreshCw className={cn("size-4", refresh.isPending && "animate-spin")} /> Actualiser
        </Button>
      </div>

      <section className="rounded-2xl border border-border bg-linear-to-br from-primary/30 via-card to-electric/20 p-4">
        <p className="flex items-center justify-center gap-2 text-xs font-semibold text-muted-foreground"><Crest src={match.league.logo} className="size-4" /><span className="truncate">{match.league.name}{match.league.round ? ` · ${match.league.round}` : ""}</span></p>
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
          <TeamHead name={match.home.name} logo={match.home.logo} />
          <div className="flex flex-col items-center gap-1 px-1">
            {played ? <span className="text-4xl font-extrabold tabular-nums sm:text-5xl">{match.home.goals} – {match.away.goals}</span>
              : <span className="text-2xl font-extrabold tabular-nums">{sportTime(match.kickoff)}</span>}
            <StatusBadge match={match} className="text-xs" />
            {minute && <span className="text-sm font-bold text-live-red tabular-nums">{minute}</span>}
          </div>
          <TeamHead name={match.away.name} logo={match.away.logo} />
        </div>
        <div className="mt-3 text-center"><FreshnessNote freshness={freshness} syncedAt={detailsSyncedAt ?? freshness.syncedAt} /></div>
      </section>

      <div role="tablist" aria-label="Détails du match" className="grid grid-cols-3 gap-1 rounded-full border border-border bg-card p-1">
        {SECTIONS.map(([value, label]) => (
          <button key={value} type="button" role="tab" aria-selected={section === value} onClick={() => setSection(value)}
            className={cn("h-9 rounded-full text-xs font-semibold transition-colors sm:text-sm", section === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{label}</button>
        ))}
      </div>

      <section className="rounded-2xl border border-border bg-card p-3" role="tabpanel">
        {!details ? <Missing text={match.phase === "upcoming" ? "Le déroulement, les statistiques et les compositions arrivent à l'approche du coup d'envoi." : "Le fournisseur n'a pas encore transmis la fiche de ce match."} />
          : section === "deroulement" ? <Events details={details} />
          : section === "statistiques" ? <Stats details={details} />
          : <Lineups details={details} home={match.home.name} away={match.away.name} />}
      </section>

      <section className="rounded-2xl border border-border bg-card p-3">
        <h2 className="mb-2 text-sm font-bold">Informations</h2>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
          {facts.map(([label, value]) => (<div key={label} className="contents"><dt className="text-muted-foreground">{label}</dt><dd className="min-w-0 text-right font-medium break-words">{value}</dd></div>))}
        </dl>
        <p className="mt-3 flex items-start gap-2 border-t border-border pt-3 text-xs text-muted-foreground"><MonitorPlay className="mt-0.5 size-4 shrink-0" /> Aucune diffusion vidéo autorisée n'est disponible pour ce match : PANU SPORT affiche le score et les événements.</p>
      </section>
    </div>
  );
}

function TeamHead({ name, logo }: { name: string; logo: string | null }) {
  return <div className="flex min-w-0 flex-col items-center gap-2 text-center"><Crest src={logo} className="size-14 sm:size-16" /><span className="line-clamp-2 text-sm font-bold break-words">{name}</span></div>;
}
function Missing({ text }: { text: string }) {
  return <p className="px-2 py-6 text-center text-sm text-muted-foreground">{text}</p>;
}

function EventIcon({ kind }: { kind: SportDetails["events"][number]["kind"] }) {
  if (kind === "goal") return <CircleDot className="size-4 shrink-0 text-success" />;
  if (kind === "card-yellow") return <Square className="size-3.5 shrink-0 fill-gold text-gold" />;
  if (kind === "card-red") return <Square className="size-3.5 shrink-0 fill-live-red text-live-red" />;
  if (kind === "subst") return <ArrowLeftRight className="size-4 shrink-0 text-electric" />;
  return <MonitorPlay className="size-4 shrink-0 text-muted-foreground" />;
}
function Events({ details }: { details: SportDetails }) {
  if (details.events.length === 0) return <Missing text="Aucun événement transmis pour ce match." />;
  return (
    <ol className="divide-y divide-border">
      {details.events.map((e, i) => {
        const text = (
          <div className={cn("flex min-w-0 items-center gap-2", e.side === "away" && "flex-row-reverse text-right")}>
            <EventIcon kind={e.kind} />
            <span className="min-w-0"><span className="block truncate text-sm font-semibold">{e.player ?? e.label}</span>
              <span className="block truncate text-xs text-muted-foreground">{e.player ? e.label : ""}{e.assist ? `${e.kind === "subst" ? " · remplace " : " · passe de "}${e.assist}` : ""}</span></span>
          </div>
        );
        return (
          <li key={i} className="grid grid-cols-[minmax(0,1fr)_2.75rem_minmax(0,1fr)] items-center gap-2 py-2">
            {e.side === "home" ? text : <span />}
            <span className="text-center text-xs font-bold tabular-nums text-muted-foreground">{e.minute != null ? `${e.minute}${e.extra ? `+${e.extra}` : ""}'` : "–"}</span>
            {e.side === "away" ? text : <span />}
          </li>
        );
      })}
    </ol>
  );
}
function Stats({ details }: { details: SportDetails }) {
  if (details.stats.length === 0) return <Missing text="Le fournisseur ne transmet pas de statistiques pour ce match." />;
  return (
    <ul className="space-y-3">
      {details.stats.map((s) => {
        const share = statShare(s.home, s.away);
        return (
          <li key={s.label}>
            <div className="flex items-center justify-between gap-2 text-sm"><span className="font-bold tabular-nums">{s.home}</span><span className="text-xs text-muted-foreground">{s.label}</span><span className="font-bold tabular-nums">{s.away}</span></div>
            {share != null && <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden><span className="bg-primary" style={{ width: `${share}%` }} /><span className="flex-1 bg-electric" /></div>}
          </li>
        );
      })}
    </ul>
  );
}
function Lineups({ details, home, away }: { details: SportDetails; home: string; away: string }) {
  if (details.lineups.length === 0) return <Missing text="Les compositions ne sont pas transmises pour ce match." />;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {details.lineups.map((l) => (
        <div key={l.side} className="min-w-0">
          <h3 className="truncate text-sm font-bold">{l.side === "home" ? home : away}</h3>
          <p className="text-xs text-muted-foreground">{[l.formation, l.coach ? `Entraîneur : ${l.coach}` : null].filter(Boolean).join(" · ")}</p>
          <PlayerList title="Titulaires" players={l.start} />
          {l.subs.length > 0 && <PlayerList title="Remplaçants" players={l.subs} />}
        </div>
      ))}
    </div>
  );
}
function PlayerList({ title, players }: { title: string; players: SportDetails["lineups"][number]["start"] }) {
  return (
    <>
      <h4 className="mt-2 text-xs font-semibold text-muted-foreground uppercase">{title}</h4>
      <ul className="mt-1 space-y-1">{players.map((p, i) => <li key={i} className="flex items-center gap-2 text-sm"><span className="w-6 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{p.number ?? ""}</span><span className="min-w-0 truncate">{p.name}</span></li>)}</ul>
    </>
  );
}
