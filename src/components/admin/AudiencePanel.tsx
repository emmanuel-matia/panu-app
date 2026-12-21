import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronRight, Eye, Loader2, RefreshCw, UserCheck, UserPlus, Users, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { supabase } from "@/integrations/supabase/client";
import { ACTIVE_WINDOW_MINUTES, AUDIENCE_PERIODS, AUDIENCE_REFRESH_LABEL, AUDIENCE_REFRESH_SECONDS, VISIT_GAP_MINUTES, periodRange, type AudienceListId } from "@/lib/audience-rules";

export type AudienceSummary = {
  visitors_total: number; visitors_anonymous: number; visits_total: number; members_total: number; members_period: number;
  active_now: number; unique_period: number; visits_period: number; measured_since: string | null; countries: string[];
};

const nf = new Intl.NumberFormat("fr-FR");
export const AUDIENCE_REFRESH_MS = AUDIENCE_REFRESH_SECONDS * 1000;
const PERIODS = AUDIENCE_PERIODS.uniques;

const clock = (ms: number) => new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** Rappel du rythme et heure de la dernière actualisation réussie ; signale une tentative échouée sans effacer les données. */
export function AudienceRefreshNote({ updatedAt, failed }: { updatedAt: number; failed: boolean }) {
  return (
    <p className="text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
        <span aria-hidden className={`size-2 rounded-full ${failed ? "bg-destructive" : "bg-primary"}`} />{AUDIENCE_REFRESH_LABEL}
      </span>
      <span className="block">
        {updatedAt > 0 ? `Dernière actualisation réussie à ${clock(updatedAt)}` : "Première actualisation en cours…"}
        {failed ? " · la dernière tentative a échoué, nouvel essai automatique" : ""}
      </span>
    </p>
  );
}

/**
 * Compteurs de la rubrique. Le rafraîchissement s'arrête de lui-même quand l'écran est quitté ou que l'onglet
 * n'est plus visible, et deux demandes identiques ne partent jamais en même temps.
 */
export function useAudienceSummary(period: string, everyMs: number = AUDIENCE_REFRESH_MS) {
  return useQuery({
    queryKey: ["admin", "audience", "summary", period],
    refetchInterval: everyMs,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const range = periodRange(period, new Date());
      const { data, error } = await supabase.rpc("audience_summary", { _from: range.from ?? new Date().toISOString(), _to: range.to ?? new Date().toISOString() });
      if (error) throw error;
      return data as unknown as AudienceSummary;
    },
  });
}

function Card({ list, period, icon: Icon, value, label, note }: { list: AudienceListId; period?: string; icon: LucideIcon; value: number; label: string; note: string }) {
  return (
    <Link
      to="/admin/audience/$liste"
      params={{ liste: list }}
      {...(period ? { search: { periode: period } } : {})}
      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-border bg-surface p-4 hover:border-primary focus-visible:outline-2 focus-visible:outline-primary"
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Icon aria-hidden className="size-5" /></span>
      <span className="min-w-0">
        <span className="block font-display text-2xl font-bold text-foreground">{nf.format(value)}</span>
        <span className="block text-sm font-semibold text-foreground">{label}</span>
        <span className="block text-xs text-muted-foreground">{note}</span>
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
    </Link>
  );
}

/** Rubrique « Audience et fréquentation » : quatre compteurs réels, chacun ouvrant sa liste détaillée. */
export function AudiencePanel() {
  const [period, setPeriod] = useState(PERIODS[0]!.id);
  const q = useAudienceSummary(period);
  if (q.isPending) return <div className="flex justify-center py-16"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  if (!q.data) return <p role="alert" className="p-4 text-sm text-destructive">Statistiques d'audience indisponibles.</p>;
  const d = q.data;
  const periodLabel = PERIODS.find((p) => p.id === period)?.label.toLowerCase() ?? "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Période des visiteurs uniques" value={period} onChange={(e) => setPeriod(e.target.value)} className="h-10 rounded-full border border-border bg-surface px-3 text-sm text-foreground">
          {PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
        <button type="button" onClick={() => void q.refetch()} disabled={q.isFetching} className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border px-4 text-xs font-semibold text-surface-foreground hover:bg-muted disabled:opacity-50">
          <RefreshCw aria-hidden className={`size-3.5 ${q.isFetching ? "animate-spin" : ""}`} />Actualiser
        </button>
      </div>
      <AudienceRefreshNote updatedAt={q.dataUpdatedAt} failed={q.isError} />

      <div className="grid gap-3 sm:grid-cols-2">
        <Card list="visiteurs" icon={Eye} value={d.visitors_total} label="Visiteurs" note={`${nf.format(d.visits_total)} visite(s) · dont ${nf.format(d.visitors_anonymous)} anonyme(s)`} />
        <Card list="membres" icon={UserPlus} value={d.members_total} label="Membres inscrits" note={`+${nf.format(d.members_period)} sur les ${periodLabel}`} />
        <Card list="actifs" icon={UserCheck} value={d.active_now} label="Utilisateurs actifs" note={`En ligne dans les ${ACTIVE_WINDOW_MINUTES} dernières minutes`} />
        <Card list="uniques" period={period} icon={Users} value={d.unique_period} label="Visiteurs uniques" note={`${nf.format(d.visits_period)} visite(s) sur les ${periodLabel}`} />
      </div>

      <div className="rounded-2xl border border-border bg-surface p-4 text-xs leading-relaxed text-muted-foreground">
        <p className="font-semibold text-foreground">Comment PANU compte</p>
        <ul className="mt-1 list-disc space-y-1 pl-4">
          <li>{d.measured_since ? `Les visites sont enregistrées depuis le ${new Date(d.measured_since).toLocaleDateString("fr-FR", { dateStyle: "long" })}.` : "Aucune visite enregistrée pour l'instant : le comptage commence à la première visite après la mise en ligne."} Les visites antérieures n'existent pas dans la base.</li>
          <li>Une visite est comptée à l'arrivée, puis de nouveau après {VISIT_GAP_MINUTES} minutes d'absence.</li>
          <li>Un membre connecté est compté par son compte. Un visiteur sans compte reçoit un identifiant pseudonyme (par exemple V-1042) : ni nom, ni adresse IP, ni contact ne sont enregistrés.</li>
          <li>Le pays est celui indiqué par le réseau ; l'appareil est un simple résumé (par exemple « Android · Chrome »). Les robots et aperçus de liens ne sont pas comptés.</li>
        </ul>
      </div>
    </div>
  );
}
