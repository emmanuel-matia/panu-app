import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight, Layers } from "lucide-react";
import type { CreatorDashboard } from "@/lib/creator-dashboard-rules";
import { COUNTER_LINES, counterEmpty, counterMoney, isSwitchSource, MONETIZATION_SOURCES, SOURCE_GROUPS, SOURCE_STATUS_LABELS, sourceStatus, type SourceStatus } from "@/lib/monetization-sources";
import { useAuth } from "@/hooks/useAuth";
import { getMySources, getSourceSwitches } from "@/lib/creator.functions";
import { useStaffRole } from "@/hooks/useStaffRole";
import { SourceSwitchButtons } from "./SourceSwitches";
import { cn } from "@/lib/utils";
import { MoneyLines, moneyText } from "./dashboard-parts";

const STATUS_STYLES: Record<SourceStatus, string> = {
  accessible: "border-emerald-500/50 text-emerald-500",
  active: "border-emerald-500/50 text-emerald-500",
  autorisee: "border-accent/50 text-accent",
  desactivee: "border-border text-muted-foreground",
  suspendue: "border-destructive/60 text-destructive",
  automatique: "border-accent/50 text-accent",
  developpement: "border-border text-muted-foreground",
};

/** The founder's decisions for the signed-in member; undefined while unknown, so nothing reads as active by guess. */
export function useMySources() {
  const { user } = useAuth();
  const fetch = useServerFn(getMySources);
  return useQuery({ queryKey: ["creator-sources", user?.id], enabled: Boolean(user), staleTime: 0, refetchOnWindowFocus: true, queryFn: () => fetch() });
}

/** The founder's general switches, re-read on every visit so a change shows at once. */
export function useSourceSwitches() {
  const { user } = useAuth();
  const fetch = useServerFn(getSourceSwitches);
  return useQuery({ queryKey: ["source-switches"], enabled: Boolean(user), staleTime: 0, refetchOnWindowFocus: true, queryFn: () => fetch() });
}

export function StatusBadge({ status }: { status: SourceStatus }) {
  return <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[0.6875rem] font-semibold", STATUS_STYLES[status])}>{SOURCE_STATUS_LABELS[status]}</span>;
}

/** Global counter: all-time total from the wallet, then one line per source for the chosen period. */
export function RevenueCounter({ d }: { d: CreatorDashboard }) {
  const states = useMySources().data ?? [];
  const switches = useSourceSwitches().data ?? [];
  return <section aria-labelledby="compteur-global" className="rounded-2xl border border-border bg-surface p-4">
    <h3 id="compteur-global" className="text-sm font-semibold text-foreground">Compteur global des revenus</h3>
    <dl className="mt-1 divide-y divide-border text-sm">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 py-2.5">
        <dt className="min-w-0 font-medium text-foreground">Revenus totaux cumulés<span className="block text-xs font-normal text-muted-foreground">Depuis votre premier gain</span></dt>
        <dd className="shrink-0 text-right font-display text-base font-bold text-foreground">{d.balances.length ? d.balances.map((b) => <span key={b.currency} className="block">{moneyText(b.earned_minor, b.exponent, b.currency)}</span>) : <span className="text-sm font-normal text-muted-foreground">Aucun gain</span>}</dd>
      </div>
      {COUNTER_LINES.map((l) => <div key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 py-2">
        <dt className="min-w-0 text-muted-foreground">{l.label}</dt>
        <dd className="shrink-0 text-right font-semibold text-foreground"><MoneyLines lines={counterMoney(d, l)} empty={counterEmpty(l, states, switches)} className="font-normal" /></dd>
      </div>)}
    </dl>
    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Les lignes par source portent sur la période choisie. Chaque gain figure dans une seule ligne ; une source sans gain réel n’affiche aucun montant.</p>
  </section>;
}

/** Short entry on the dashboard: how many sources sit in each group, with the link to the full list. */
export function SourcesSummary() {
  return <section aria-labelledby="mes-sources">
    <div className="flex items-center justify-between gap-3">
      <h3 id="mes-sources" className="flex items-center gap-2 text-sm font-semibold text-foreground"><Layers className="size-4 text-accent" aria-hidden="true" />Mes sources de revenus</h3>
      <Link to="/espace-createur/sources" className="inline-flex shrink-0 items-center text-sm font-semibold text-accent">Tout voir<ChevronRight className="size-4" aria-hidden="true" /></Link>
    </div>
    <ul className="mt-2 grid grid-cols-3 gap-2">
      {SOURCE_GROUPS.map((g) => <li key={g.id}><Link to="/espace-createur/sources" hash={g.id} className="flex h-full flex-col rounded-2xl border border-border bg-surface p-3">
        <span className="font-display text-lg font-semibold text-foreground">{MONETIZATION_SOURCES.filter((s) => s.group === g.id).length}</span>
        <span className="text-xs text-muted-foreground">{g.label}</span>
      </Link></li>)}
    </ul>
  </section>;
}

/** Every revenue source with its real state for the member: accessible, automatic, in service, awaiting the founder, or in development. */
export function CreatorSources() {
  const mine = useMySources();
  const switches = useSourceSwitches();
  const founder = useStaffRole().data === "founder";
  const pending = mine.isPending || switches.isPending;
  return <div className="space-y-5">
    {mine.isError || switches.isError ? <p role="alert" className="text-sm text-destructive">L’état de vos sources ne peut pas être confirmé pour l’instant.</p> : null}
    <p className="text-sm leading-relaxed text-muted-foreground">Voici toutes les sources de revenus de PANU et leur état pour votre compte. Seules les sources « Activée pour votre compte » rapportent de l’argent aujourd’hui.</p>
    {SOURCE_GROUPS.map((g) => <section key={g.id} id={g.id} aria-labelledby={`groupe-${g.id}`} className="scroll-mt-20">
      <h2 id={`groupe-${g.id}`} className="font-display text-base font-semibold text-foreground">{g.label}</h2>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{g.intro}</p>
      <ul className="mt-2 space-y-2">
        {MONETIZATION_SOURCES.filter((s) => s.group === g.id).map((s) => <li key={s.id} className="rounded-2xl border border-border bg-surface p-3">
          <p className="text-sm font-medium text-foreground">{s.label}</p>
          <p className="mt-1.5">{s.group !== "dev" && pending ? <span className="text-xs text-muted-foreground">Vérification…</span> : <StatusBadge status={sourceStatus(s, mine.data?.find((x) => x.source === s.id), switches.data?.find((x) => x.source === s.id)?.enabled)} />}</p>
          {founder && isSwitchSource(s.id) && switches.data ? <SourceSwitchButtons source={s.id} label={s.label} enabled={switches.data.find((x) => x.source === s.id)?.enabled ?? false} /> : null}
          {s.note ? <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{s.note}</p> : null}
        </li>)}
      </ul>
    </section>)}
    <p className="text-xs leading-relaxed text-muted-foreground">Les gains déjà acquis restent conservés, même si une source est désactivée plus tard.</p>
    <Link to="/espace-createur/portefeuille" className="block text-sm font-semibold text-accent underline">Voir mon portefeuille et l’historique de mes gains</Link>
  </div>;
}
