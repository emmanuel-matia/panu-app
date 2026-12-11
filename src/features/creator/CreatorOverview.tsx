import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, BarChart3, Check, Circle, Coins, Gift, LayoutList, Settings2, Wallet } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { getCreatorOverview } from "@/lib/creator.functions";
import { BOOST_RULE, CREATOR_STAGE_TEXT, CREATOR_TIER_TEXT, creatorConditionText, creatorStage, progressToward, type CreatorOverview as Overview } from "@/lib/creator-rules";

const nf = (n: number) => n.toLocaleString("fr-FR");

function Bar({ current, required, label }: { current: number; required: number; label: string }) {
  const { percent } = progressToward(current, required);
  return <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={required} aria-valuenow={Math.min(current, required)} aria-valuetext={`${nf(current)} sur ${nf(required)}`} className="h-2 overflow-hidden rounded-full bg-muted">
    <div className="h-full rounded-full bg-linear-to-r from-indigo-500 to-blue-400" style={{ width: `${percent}%` }} />
  </div>;
}

function ContentRow({ title, unit, c }: { title: string; unit: string; c: Overview["content"]["post"] }) {
  return <li className="space-y-1.5 py-3">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 text-sm">
      <span className="min-w-0 font-medium text-foreground">{title}</span>
      <span className="shrink-0 text-xs text-muted-foreground">seuil {nf(c.required)} vues</span>
    </div>
    {c.total === 0 ? <p className="text-xs text-muted-foreground">Aucune {unit} publiée pour l’instant.</p> : <>
      <p className="text-xs text-muted-foreground">{nf(c.reached)} sur {nf(c.total)} {c.total > 1 ? `${unit}s` : unit} au seuil · meilleure : {nf(c.best)} / {nf(c.required)} vues</p>
      <Bar current={c.best} required={c.required} label={`${title} : meilleure progression vers ${nf(c.required)} vues`} />
    </>}
  </li>;
}

const LINKS = [
  { to: "/espace-createur/contenus", label: "Mes contenus", icon: LayoutList },
  { to: "/tableau-de-bord", label: "Statistiques et revenus", icon: BarChart3 },
  { to: "/cadeaux", label: "Cadeaux", icon: Gift },
  { to: "/coins", label: "PANU Coins", icon: Coins },
  { to: "/espace-createur/parametres", label: "Paramètres créateur", icon: Settings2 },
] as const;

/** Vue d'ensemble: real tier progress and account conditions. Reaching a tier is shown as reached, never as activated. */
export function CreatorOverview() {
  const { user } = useAuth();
  const fetch = useServerFn(getCreatorOverview);
  const q = useQuery({ queryKey: ["creator-overview", user?.id], enabled: Boolean(user), queryFn: () => fetch() });
  if (q.isPending) return <p className="text-sm text-muted-foreground">Chargement de votre progression…</p>;
  if (q.isError || !q.data) return <p role="alert" className="text-sm text-destructive">Votre progression ne peut pas être confirmée pour l’instant.</p>;
  const d = q.data;
  const stage = CREATOR_STAGE_TEXT[creatorStage(d)];
  const done = d.conditions.filter((c) => c.state === "met").length;
  return <div className="space-y-4">
    <section aria-labelledby="etat-titre" className="rounded-2xl border border-border bg-surface p-4">
      <p className="text-xs text-muted-foreground">Votre situation</p>
      <h2 id="etat-titre" className="mt-1 font-display text-lg font-semibold text-foreground">{stage.title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{stage.detail}</p>
      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-xl border border-border p-3"><dt className="text-xs text-muted-foreground">Abonnés</dt><dd className="text-lg font-semibold text-foreground">{nf(d.followers)}</dd></div>
        <div className="rounded-xl border border-border p-3"><dt className="text-xs text-muted-foreground">Conditions remplies</dt><dd className="text-lg font-semibold text-foreground">{done} / {d.conditions.length}</dd></div>
      </dl>
    </section>

    <section aria-labelledby="paliers-titre" className="rounded-2xl border border-border bg-surface p-4">
      <h2 id="paliers-titre" className="text-sm font-semibold text-foreground">Paliers d’abonnés</h2>
      <ol className="mt-1 divide-y divide-border">
        {d.tiers.map((t) => {
          const p = progressToward(d.followers, t.required);
          return <li key={t.level} className="space-y-1.5 py-3">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 text-sm">
              <span className="min-w-0 font-medium text-foreground">Palier {t.level} · {nf(t.required)} abonnés</span>
              <span className={`shrink-0 text-xs font-semibold ${t.reached ? "text-gold" : "text-muted-foreground"}`}>{t.reached ? "Atteint" : `${p.percent} %`}</span>
            </div>
            <p className="text-xs text-muted-foreground">{CREATOR_TIER_TEXT[t.level] ?? "Fonctions de monétisation"}</p>
            <Bar current={d.followers} required={t.required} label={`Palier ${t.level} : abonnés`} />
            <p className="text-xs text-muted-foreground">{t.reached ? `${nf(d.followers)} abonnés · activation décidée par le fondateur de PANU` : `${nf(d.followers)} / ${nf(t.required)} abonnés · encore ${nf(p.remaining)}`}</p>
          </li>;
        })}
      </ol>
      {d.withdraw_followers !== null ? <p className="text-xs leading-relaxed text-muted-foreground">Les retraits s’ouvrent à partir de {nf(d.withdraw_followers)} abonnés, avec les autres conditions de retrait. <Link to="/parametres/$section" params={{ section: "paiements" }} className="font-medium text-accent underline">Voir les conditions de retrait</Link></p> : null}
    </section>

    <section aria-labelledby="conditions-titre" className="rounded-2xl border border-border bg-surface p-4">
      <h2 id="conditions-titre" className="text-sm font-semibold text-foreground">Conditions d’éligibilité</h2>
      <ul aria-label="Conditions d’éligibilité" className="mt-1 divide-y divide-border">
        {d.conditions.map((c) => {
          const t = creatorConditionText(c);
          const ok = c.state === "met";
          return <li key={c.key} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 py-3 text-sm">
            {ok ? <Check className="mt-0.5 size-4 text-gold" aria-hidden="true" /> : <Circle className="mt-0.5 size-4 text-muted-foreground" aria-hidden="true" />}
            <span className="min-w-0"><span className="block font-medium text-foreground">{t.label}</span><span className="block text-xs text-muted-foreground">{t.detail}</span>
              {c.key === "active_days" && !ok ? <span className="mt-1.5 block"><Bar current={c.current ?? 0} required={c.required ?? 30} label="Jours d’activité du compte" /></span> : null}
              {c.key === "verified" && !ok ? <Link to="/parametres/$section" params={{ section: "panu-verified" }} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-accent underline"><BadgeCheck className="size-3.5" aria-hidden="true" />Ouvrir Panu Verified</Link> : null}
              {c.key === "age" && c.missing ? <Link to="/profil/modifier" className="mt-1 inline-block text-xs font-medium text-accent underline">Compléter mon profil</Link> : null}
            </span>
            <span className={`shrink-0 text-xs font-semibold ${ok ? "text-gold" : "text-muted-foreground"}`}>{ok ? "Remplie" : "À compléter"}</span>
          </li>;
        })}
      </ul>
    </section>

    <section aria-labelledby="seuils-titre" className="rounded-2xl border border-border bg-surface p-4">
      <h2 id="seuils-titre" className="text-sm font-semibold text-foreground">Seuils de vues réelles par contenu</h2>
      <ul className="mt-1 divide-y divide-border">
        <ContentRow title="Publications (photos, textes, audio)" unit="publication" c={d.content.post} />
        <ContentRow title="Vidéos" unit="vidéo" c={d.content.video} />
      </ul>
      <p className="text-xs leading-relaxed text-muted-foreground">Un contenu qui atteint son seuil devient validable ; la rémunération des vues n’est pas encore ouverte, aucun montant n’est donc calculé. {BOOST_RULE}</p>
    </section>

    <nav aria-label="Rubriques de l’Espace Créateur" className="grid grid-cols-2 gap-2">
      {LINKS.map(({ to, label, icon: Icon }) => <Link key={to} to={to} className="flex items-center gap-2 rounded-2xl border border-border bg-surface p-3 text-sm font-medium text-surface-foreground"><Icon className="size-4 shrink-0 text-accent" aria-hidden="true" /><span className="min-w-0">{label}</span></Link>)}
      <Link to="/parametres/$section" params={{ section: "paiements" }} className="flex items-center gap-2 rounded-2xl border border-border bg-surface p-3 text-sm font-medium text-surface-foreground"><Wallet className="size-4 shrink-0 text-accent" aria-hidden="true" /><span className="min-w-0">Retraits</span></Link>
    </nav>
  </div>;
}
