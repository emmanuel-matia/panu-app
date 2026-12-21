import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, RefreshCw, UserRound, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { EmptyState } from "@/components/common/EmptyState";
import { ACCOUNT_STATUSES, accountStatusLabel } from "@/lib/admin-rules";
import { AUDIENCE_NOTES, AUDIENCE_PERIODS, VISITOR_STATUSES, knownAvatars, pageCount, parsePeriod, resolveAvatar, type AudienceListId, type AvatarCache } from "@/lib/audience-rules";
import { listAudience, type AudienceRow } from "@/lib/audience.functions";
import { countryFlag, findCountry } from "@/lib/countries";

import { AccountDetail } from "./AccountsPanel";
import { AUDIENCE_REFRESH_MS, AudienceRefreshNote, useAudienceSummary } from "./AudiencePanel";

export type AudienceFilters = { q?: string; pays?: string; periode?: string; statut?: string; page?: number };

const btn = "inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-border px-3 text-xs font-semibold text-surface-foreground hover:bg-muted disabled:opacity-50";
const field = "h-10 min-w-0 rounded-full border border-border bg-surface px-3 text-sm text-foreground";
const nf = new Intl.NumberFormat("fr-FR");
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—");

function country(code: string | null): string {
  const c = findCountry(code);
  return c ? `${countryFlag(c.code)} ${c.name}` : "Pays non disponible";
}

function Avatar({ row }: { row: AudienceRow }) {
  return row.avatarUrl
    ? <img src={row.avatarUrl} alt="" loading="lazy" className="size-11 shrink-0 rounded-full object-cover" />
    : <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"><UserRound className="size-5" /></span>;
}

function Line({ row, list, open, onToggle }: { row: AudienceRow; list: AudienceListId; open: boolean; onToggle: () => void }) {
  const member = row.userId !== null;
  const visitorList = list === "visiteurs" || list === "uniques";
  const body = (
    <span className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 text-left">
      <Avatar row={row} />
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="min-w-0 truncate text-sm font-semibold text-foreground">{member ? row.name : "Visiteur anonyme"}</span>
          <span className="text-xs text-muted-foreground">{member ? `@${row.username}` : row.pseudonym}</span>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold ${member ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>
            {visitorList ? (member ? "Membre inscrit" : "Visiteur anonyme") : accountStatusLabel(row.status)}
          </span>
        </span>
        <span className="mt-1 block text-xs text-muted-foreground">
          {country(row.countryCode)} · {row.device ?? "Appareil non disponible"}
        </span>
        <span className="block text-xs text-muted-foreground">
          {list === "membres" ? `Inscrit le ${when(row.registeredAt)} · ` : ""}
          {list === "actifs" ? `Dernière activité : ${when(row.lastSeen)}` : `Première visite : ${when(row.firstSeen)} · Dernière visite : ${when(row.lastSeen)}`}
          {list === "actifs" ? "" : ` · ${nf.format(row.visits)} visite(s)${list === "uniques" ? " sur la période" : ""}`}
        </span>
      </span>
    </span>
  );
  if (!member || !row.userId) return <li className="p-3">{body}</li>;
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={onToggle} className="block w-full p-3 hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-primary">{body}</button>
      {open ? <div className="px-3 pb-3"><AccountDetail id={row.userId} canSuspend={false} /></div> : null}
    </li>
  );
}

/** `onChange` reçoit seulement les champs modifiés ; une valeur vide retire le filtre. */
/** Liste détaillée derrière une carte d'audience : recherche, pays, période, statut, pages, actualisation. */
export function AudienceList({ list, filters, onChange }: { list: AudienceListId; filters: AudienceFilters; onChange: (patch: AudienceFilters) => void }) {
  const fetchList = useServerFn(listAudience);
  const [draft, setDraft] = useState(filters.q ?? "");
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => setDraft(filters.q ?? ""), [filters.q]);
  const period = parsePeriod(list, filters.periode);
  const page = Math.max(filters.page ?? 0, 0);
  // Sert seulement à la liste des pays, qui change rarement : inutile de la redemander à chaque actualisation.
  const summary = useAudienceSummary("7j", 60_000);
  const avatars = useRef<AvatarCache>(new Map());
  const q = useQuery({
    queryKey: ["admin", "audience", list, filters.q ?? "", filters.pays ?? "", period, filters.statut ?? "", page],
    placeholderData: keepPreviousData,
    refetchInterval: AUDIENCE_REFRESH_MS,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const known = knownAvatars(avatars.current, Date.now());
      const result = await fetchList({ data: {
        list, period, page,
        ...(filters.q ? { q: filters.q } : {}),
        ...(filters.pays ? { country: filters.pays } : {}),
        ...(filters.statut ? { status: filters.statut } : {}),
        ...(known.length > 0 ? { known } : {}),
      } });
      const now = Date.now();
      return { ...result, rows: result.rows.map((r) => ({ ...r, avatarUrl: resolveAvatar(avatars.current, r.avatarPath, r.avatarUrl, now) })) };
    },
  });
  const set = (patch: AudienceFilters) => { setOpen(null); onChange({ page: 0, ...patch }); };
  const statuses = list === "visiteurs" || list === "uniques" ? VISITOR_STATUSES : ACCOUNT_STATUSES;
  const total = q.data?.total ?? 0;
  const pages = pageCount(total);
  const codes = summary.data?.countries ?? [];

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">{AUDIENCE_NOTES[list]}</p>
      <form className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" onSubmit={(e) => { e.preventDefault(); set({ q: draft.trim() }); }}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} type="search" aria-label="Rechercher" placeholder={list === "visiteurs" || list === "uniques" ? "Nom, identifiant ou V-1042" : "Nom ou identifiant"} className={`${field} col-span-2 px-4 sm:flex-1`} />
        <select aria-label="Pays" value={filters.pays ?? ""} onChange={(e) => set({ pays: e.target.value })} className={field}>
          <option value="">Tous les pays</option>
          {codes.map((c) => <option key={c} value={c}>{findCountry(c)?.name ?? c}</option>)}
        </select>
        <select aria-label="Période" value={period} onChange={(e) => set({ periode: e.target.value })} className={field}>
          {AUDIENCE_PERIODS[list].map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
        <select aria-label="Statut" value={filters.statut ?? ""} onChange={(e) => set({ statut: e.target.value })} className={field}>
          <option value="">Tous les statuts</option>
          {statuses.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <button type="submit" className={`${btn} h-10`}>Chercher</button>
      </form>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn} disabled={q.isFetching} onClick={() => void q.refetch()}>
          <RefreshCw aria-hidden className={`size-3.5 ${q.isFetching ? "animate-spin" : ""}`} />Actualiser
        </button>
        <p className="text-xs text-muted-foreground">
          {q.data ? `${nf.format(total)} résultat(s) · page ${page + 1} sur ${pages}` : "Chargement…"}
        </p>
      </div>
      <AudienceRefreshNote updatedAt={q.dataUpdatedAt} failed={q.isError} />
      {q.isPending ? <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
        : !q.data ? <p role="alert" className="p-4 text-sm text-destructive">{q.error?.message ?? "Liste indisponible."}</p>
        : q.data.rows.length === 0 ? <EmptyState icon={Users} title="Aucun résultat" description="Personne ne correspond à ces critères pour l'instant." />
        : (
          <>
            <ul aria-label="Résultats" className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
              {q.data.rows.map((r) => <Line key={r.id} row={r} list={list} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} />)}
            </ul>
            <div className="flex justify-between">
              <button type="button" className={btn} disabled={page === 0} onClick={() => { setOpen(null); onChange({ page: page - 1 }); }}>← Précédent</button>
              <button type="button" className={btn} disabled={page + 1 >= pages} onClick={() => { setOpen(null); onChange({ page: page + 1 }); }}>Suivant →</button>
            </div>
          </>
        )}
    </div>
  );
}
