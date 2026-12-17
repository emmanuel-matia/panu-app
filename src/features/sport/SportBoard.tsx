import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, RefreshCw, Search, Trophy } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { boardRefetchMs, groupByLeague, SPORT_TAB_LABELS, SPORT_TABS, type SportBoard as Board, type SportTab } from "@/lib/sport-rules";
import { getSportBoard } from "@/lib/sport.functions";
import { cn } from "@/lib/utils";

import { Crest, FreshnessNote, MatchRow } from "./SportParts";

const PAGE = 80;
const EMPTY: Record<SportTab, string> = {
  direct: "Aucun match en direct pour le moment.",
  aujourdhui: "Aucun match reçu pour aujourd'hui.",
  resultats: "Aucun résultat enregistré pour le moment.",
  avenir: "Aucun match à venir d'ici demain soir.",
  competitions: "Aucun match reçu pour cette compétition.",
};

export function SportBoard({ tab, league }: { tab: SportTab; league: number | undefined }) {
  const fetchBoard = useServerFn(getSportBoard);
  const client = useQueryClient();
  const key = ["sport", "board", tab, league ?? 0] as const;
  const load = (manual: boolean) => fetchBoard({ data: { tab, tz: -new Date().getTimezoneOffset(), manual, ...(league ? { league } : {}) } });
  const query = useQuery({
    queryKey: key, queryFn: () => load(false), staleTime: 30_000,
    refetchInterval: (q) => boardRefetchMs(tab, q.state.data?.matches ?? []),
  });
  const [note, setNote] = useState<string | null>(null);
  const refresh = useMutation({
    mutationFn: () => load(true),
    onSuccess: (data) => {
      const before = client.getQueryData<Board>(key)?.freshness.syncedAt;
      client.setQueryData(key, data);
      setNote(data.freshness.syncedAt !== before ? "Scores actualisés." : "Scores déjà à jour : le fournisseur limite le nombre de demandes par jour.");
    },
    onError: () => setNote("Actualisation impossible pour le moment."),
  });
  const [shown, setShown] = useState(PAGE);
  const [search, setSearch] = useState("");
  const data = query.data;
  const groups = useMemo(() => groupByLeague((data?.matches ?? []).slice(0, shown)), [data, shown]);
  const leagues = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.leagues ?? []).filter((l) => !q || l.name.toLowerCase().includes(q) || (l.country ?? "").toLowerCase().includes(q));
  }, [data, search]);
  const listing = tab === "competitions" && league == null;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-3 px-3 py-3">
      <section className="relative overflow-hidden rounded-2xl border border-border bg-linear-to-br from-primary/35 via-card to-electric/25 p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-xl font-extrabold tracking-tight sm:text-2xl"><Trophy className="size-6 shrink-0 text-gold" /> PANU SPORT</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">Le football en direct : scores, résultats et matchs à venir.</p>
          </div>
          <Button type="button" variant="outline" size="sm" className="shrink-0 rounded-full" disabled={refresh.isPending} onClick={() => { setNote(null); refresh.mutate(); }}>
            <RefreshCw className={cn("size-4", refresh.isPending && "animate-spin")} /> Actualiser
          </Button>
        </div>
        <div className="mt-2 space-y-0.5">
          {data && <FreshnessNote freshness={data.freshness} />}
          {note && <p className="text-xs font-medium text-foreground" role="status">{note}</p>}
        </div>
      </section>

      <nav aria-label="Rubriques de PANU SPORT" className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none]">
        {SPORT_TABS.map((t) => (
          <Link key={t} to="/sport" search={{ onglet: t }} aria-current={t === tab ? "page" : undefined}
            onClick={() => { setShown(PAGE); setNote(null); }}
            className={cn("flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold whitespace-nowrap transition-colors",
              t === tab ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground")}>
            {t === "direct" && <span aria-hidden className="size-2 rounded-full bg-live-red" />}
            {SPORT_TAB_LABELS[t]}
          </Link>
        ))}
      </nav>

      {query.isPending ? (
        <div className="grid gap-3 lg:grid-cols-2" aria-busy="true" aria-label="Chargement des matchs">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-36 animate-pulse rounded-2xl border border-border bg-card motion-reduce:animate-none" />)}
        </div>
      ) : query.isError || !data ? (
        <div className="rounded-2xl border border-border bg-card p-6 text-center">
          <p className="text-sm text-muted-foreground">Les matchs sont indisponibles pour le moment.</p>
          <Button type="button" variant="outline" size="sm" className="mt-3 rounded-full" onClick={() => void query.refetch()}>Réessayer</Button>
        </div>
      ) : listing ? (
        <div className="space-y-3">
          <label className="relative block">
            <span className="sr-only">Rechercher une compétition</span>
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher une compétition ou un pays"
              className="h-11 w-full rounded-full border border-input bg-card pr-4 pl-9 text-sm outline-hidden focus-visible:ring-3 focus-visible:ring-ring" />
          </label>
          {leagues.length === 0 ? <Empty text={data.leagues.length ? "Aucune compétition ne correspond à cette recherche." : "Aucune compétition reçue pour le moment."} /> : (
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {leagues.slice(0, shown).map((l) => (
                <li key={l.id} className="min-w-0">
                  <Link to="/sport" search={{ onglet: "competitions", ligue: l.id }} className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5 transition-colors hover:bg-accent/40">
                    <Crest src={l.logo} className="size-8" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{l.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{[l.country, `${l.total} match${l.total > 1 ? "s" : ""}`].filter(Boolean).join(" · ")}</span>
                    </span>
                    {l.live > 0 && <span className="shrink-0 rounded-full bg-live-red/15 px-2 py-0.5 text-[0.625rem] font-bold text-live-red">{l.live} EN DIRECT</span>}
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {leagues.length > shown && <More onClick={() => setShown((n) => n + PAGE)} label="Afficher plus de compétitions" />}
        </div>
      ) : (
        <div className="space-y-3">
          {tab === "competitions" && (
            <Link to="/sport" search={{ onglet: "competitions" }} className="inline-flex items-center gap-1 text-sm font-semibold text-electric"><ChevronLeft className="size-4" /> Toutes les compétitions</Link>
          )}
          {data.matches.length === 0 ? <Empty text={EMPTY[tab]} /> : (
            <div className="grid items-start gap-3 lg:grid-cols-2">
              {groups.map((group) => (
                <section key={group.league.id} className="overflow-hidden rounded-2xl border border-border bg-card">
                  <h2 className="flex items-center gap-2 border-b border-border bg-surface px-3 py-2">
                    <Crest src={group.league.logo} />
                    <span className="min-w-0 flex-1 truncate text-sm font-bold">{group.league.name}</span>
                    {group.league.country && <span className="shrink-0 text-xs text-muted-foreground">{group.league.country}</span>}
                  </h2>
                  <ul className="divide-y divide-border">{group.matches.map((m) => <li key={m.id}><MatchRow match={m} /></li>)}</ul>
                </section>
              ))}
            </div>
          )}
          {data.matches.length > shown && <More onClick={() => setShown((n) => n + PAGE)} label={`Afficher plus de matchs (${data.matches.length - shown} restants)`} />}
        </div>
      )}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-2xl border border-dashed border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">{text}</p>;
}
function More({ onClick, label }: { onClick: () => void; label: string }) {
  return <div className="flex justify-center"><Button type="button" variant="outline" className="rounded-full" onClick={onClick}>{label}</Button></div>;
}
