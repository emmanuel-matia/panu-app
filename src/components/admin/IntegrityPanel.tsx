import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Loader2, RefreshCw, ShieldAlert, XCircle } from "lucide-react";

import { getIntegrityOverview } from "@/lib/play-integrity.functions";
import {
  INTEGRITY_ACCESS_TEXT, INTEGRITY_CATEGORIES, INTEGRITY_CATEGORY_LABELS, INTEGRITY_LEVEL_LABELS, INTEGRITY_STATE_LABELS,
  type IntegrityLevel, type IntegrityState,
} from "@/lib/play-integrity-rules";

const card = "rounded-2xl border border-border bg-surface p-4";
const dateFmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—");
const STATES: IntegrityState[] = ["ok", "attention", "risk", "unevaluated"];
const LEVELS: IntegrityLevel[] = ["trusted", "attention", "risk", "unevaluated"];

/** Contrôles Play Integrity réellement vérifiés auprès de Google. Fondateur seulement ; aucun compte n'est bloqué d'ici. */
export function IntegrityPanel() {
  const load = useServerFn(getIntegrityOverview);
  const q = useQuery({ queryKey: ["admin", "integrity"], queryFn: () => load() });
  if (q.isLoading) return <p className="text-sm text-muted-foreground">Chargement…</p>;
  if (q.error || !q.data) return <p role="alert" className="text-sm text-destructive">Lecture impossible. Réessayez.</p>;
  const d = q.data;
  const ok = d.access === "ok";
  const count = (category: string, state: string) => d.categories.find((c) => c.category === category && c.state === state)?.n ?? 0;
  return (
    <div className="space-y-4">
      <section className={card} aria-label="Liaison avec Google">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          <div className="flex min-w-0 items-start gap-2">
            {ok ? <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0 text-success" /> : <XCircle aria-hidden className="mt-0.5 size-5 shrink-0 text-destructive" />}
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-foreground">Liaison avec Google Play Integrity</h3>
              <p className="text-sm text-muted-foreground">{INTEGRITY_ACCESS_TEXT[d.access]}</p>
              <p className="mt-1 text-xs text-muted-foreground">Application contrôlée : site.panu.app. Ce contrôle interroge réellement Google à chaque ouverture de cette page.</p>
            </div>
          </div>
          <button type="button" onClick={() => void q.refetch()} disabled={q.isFetching} className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-border px-3 text-xs font-semibold text-surface-foreground hover:bg-muted disabled:opacity-50">
            {q.isFetching ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <RefreshCw aria-hidden className="size-4" />} Relancer
          </button>
        </div>
      </section>

      <section className={card} aria-label="Contrôles des 30 derniers jours">
        <h3 className="text-sm font-semibold text-foreground">Contrôles des 30 derniers jours</h3>
        {d.checks_30d === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">Aucun téléphone n'a encore transmis de contrôle. Ils arriveront dès que des membres utiliseront la version de l'application Android qui contient ce contrôle.</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted-foreground">{d.checks_30d} contrôle(s) sur {d.accounts_30d} compte(s). Dernier : {dateFmt(d.last_at)}.</p>
            <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {LEVELS.map((l) => (
                <div key={l} className="rounded-xl border border-border p-2"><dt className="text-xs text-muted-foreground">{INTEGRITY_LEVEL_LABELS[l]}</dt><dd className="text-lg font-bold text-foreground">{d.levels[l] ?? 0}</dd></div>
              ))}
            </dl>
            <p className="mt-2 text-xs text-muted-foreground">Jetons refusés : {d.levels["rejected"] ?? 0} · Google indisponible : {d.levels["unavailable"] ?? 0}</p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[28rem] text-left text-xs">
                <thead><tr className="text-muted-foreground"><th className="py-1 pr-2 font-medium">Catégorie</th>{STATES.map((s) => <th key={s} className="px-2 py-1 font-medium">{INTEGRITY_STATE_LABELS[s]}</th>)}</tr></thead>
                <tbody>
                  {INTEGRITY_CATEGORIES.map((c) => (
                    <tr key={c} className="border-t border-border"><td className="py-1.5 pr-2 text-foreground">{INTEGRITY_CATEGORY_LABELS[c]}</td>{STATES.map((s) => <td key={s} className="px-2 py-1.5 text-foreground">{count(c, s)}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section className={card} aria-label="Contrôles à examiner">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground"><ShieldAlert aria-hidden className="size-4" /> Contrôles à examiner</h3>
        <p className="mt-1 text-xs text-muted-foreground">Aucun compte n'est bloqué automatiquement. Si un cas le justifie, la suspension se fait depuis « Tous les comptes », avec un motif.</p>
        {d.alerts.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">Aucun contrôle à examiner.</p> : (
          <ul className="mt-3 space-y-2">
            {d.alerts.map((a) => (
              <li key={a.id} className="rounded-xl border border-border p-3 text-sm">
                <p className="font-semibold text-foreground">
                  {a.name || a.username || "Compte"} {a.username ? <span className="font-normal text-muted-foreground">@{a.username}</span> : null}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">{dateFmt(a.at)}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {a.outcome === "rejected" ? "Jeton refusé" : INTEGRITY_LEVEL_LABELS[(a.level ?? "unevaluated") as IntegrityLevel]}
                  {a.version_code ? ` · version ${a.version_code}` : ""}{a.sdk_version ? ` · Android niveau ${a.sdk_version}` : ""}
                </p>
                {a.detail ? <p className="mt-1 text-xs text-foreground">{a.detail}</p> : null}
                <ul className="mt-1 space-y-0.5">
                  {a.signals.filter((s) => s.state === "risk" || s.state === "attention").map((s) => (
                    <li key={s.category} className="text-xs text-foreground">{INTEGRITY_STATE_LABELS[s.state]} — {s.detail}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
