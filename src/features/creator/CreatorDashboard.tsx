import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { BarChart3, CheckCircle2, ChevronRight, Circle, Clock, Coins, Eye, Gift, Heart, History, Image as ImageIcon, LayoutList, MessageCircle, Percent, Radio, Scale, Settings2, Share2, ShieldCheck, Clapperboard, Star, Timer, TrendingUp, UserPlus, Users, Video, Wallet } from "lucide-react";
import { ProfileAvatar, useAvatarUrl } from "@/components/profile/ProfileAvatar";
import { VerifiedBadge } from "@/features/verification/VerifiedBadge";
import { useAuth } from "@/hooks/useAuth";
import { categoryMoney, compactNumber, engagementRate, moneySeries, periodTotals, QUALIFIED_VIEW_RULE, REVENUE_CATEGORIES, type PeriodSearch, type RevenueCategory } from "@/lib/creator-dashboard-rules";
import { getCreatorDashboard, getCreatorOverview } from "@/lib/creator.functions";
import { creatorConditionsMet } from "@/lib/creator-rules";
import { shownAvailable } from "@/lib/revenue-rules";
import { RevenueCounter, SourcesSummary } from "./CreatorSources";
import { MoneyChart, MoneyLines, moneyText, PeriodPicker, usePeriodRange } from "./dashboard-parts";

const CATEGORY_ICONS: Record<RevenueCategory, typeof Video> = { videos: Video, reels: Clapperboard, abonnements: Star, cadeaux: Gift, lives: Radio, publications: ImageIcon };
const nf = (n: number) => n.toLocaleString("fr-FR");

function Stat({ icon: Icon, label, value, hint }: { icon: typeof Eye; label: string; value: string; hint?: string }) {
  return <div className="flex flex-col rounded-2xl border border-border bg-surface p-3">
    <Icon className="size-4 text-accent" strokeWidth={1.75} aria-hidden="true" />
    <dt className="order-2 text-xs text-muted-foreground">{label}{hint ? <span className="mt-0.5 block text-[0.6875rem]">{hint}</span> : null}</dt>
    <dd className="order-1 mt-1.5 font-display text-lg font-semibold text-foreground">{value}</dd>
  </div>;
}

function Check({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return <li className="flex items-start gap-2 rounded-2xl border border-border bg-surface p-3">
    {ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" aria-hidden="true" /> : <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
    <span className="min-w-0 text-xs"><span className="block font-medium text-foreground">{label}</span><span className={ok ? "font-semibold text-emerald-500" : "text-muted-foreground"}>{detail}</span></span>
  </li>;
}

/** Espace Créateur home: real earnings, wallet, six revenue categories and content performance for a period. */
export function CreatorDashboard({ search, onChange }: { search: PeriodSearch; onChange: (next: PeriodSearch) => void }) {
  const { user, profile } = useAuth();
  const { data: avatarUrl } = useAvatarUrl(profile?.avatar_url);
  const { period, range, timezone } = usePeriodRange(search);
  const fetch = useServerFn(getCreatorDashboard);
  const fetchOverview = useServerFn(getCreatorOverview);
  const q = useQuery({ queryKey: ["creator-dashboard", user?.id, range?.from, period === "perso" ? range?.to : period], enabled: Boolean(user && range), queryFn: () => fetch({ data: { from: range!.from, to: range!.to, timezone } }) });
  const overview = useQuery({ queryKey: ["creator-overview", user?.id], enabled: Boolean(user), queryFn: () => fetchOverview() });
  const d = q.data;
  const verified = overview.data?.conditions.some((c) => c.key === "verified" && c.state === "met") ?? false;
  const name = profile?.display_name?.trim() || profile?.username || "Créateur";

  return <div className="space-y-5">
    <section aria-label="Votre profil de créateur" className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
      <ProfileAvatar url={avatarUrl} alt={`Photo de profil de ${name}`} size="md" />
      <div className="min-w-0">
        <h2 className="truncate font-display text-lg font-semibold text-foreground">{name}</h2>
        {profile?.username ? <p className="truncate text-sm text-muted-foreground">@{profile.username}</p> : null}
        <p className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center rounded-full bg-brand px-2.5 py-1 text-[0.6875rem] font-bold text-primary-foreground">{profile?.is_professional ? "Profil professionnel" : "Créateur"}</span>
          {verified ? <VerifiedBadge /> : null}
        </p>
      </div>
    </section>

    <PeriodPicker search={search} onChange={onChange} />

    {!range ? null : q.isPending ? <div className="h-44 animate-pulse rounded-3xl border border-border bg-surface" /> : q.isError || !d ? <p role="alert" className="text-sm text-destructive">Votre tableau de bord ne peut pas être chargé pour l’instant.</p> : (() => {
      const totals = periodTotals(d);
      const main = totals[0] ?? d.balances[0];
      const rate = engagementRate(d.performance);
      const p = d.performance;
      return <>
        <section aria-labelledby="revenus-total" className="rounded-3xl bg-brand p-4 text-primary-foreground shadow-lg">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
            <div className="min-w-0">
              <h3 id="revenus-total" className="text-sm font-medium opacity-90">Revenus totaux estimés · période choisie</h3>
              <p className="mt-1 font-display text-3xl font-bold"><MoneyLines lines={totals} empty="Aucun gain" className="text-primary-foreground" /></p>
            </div>
            <TrendingUp className="size-8 shrink-0 opacity-80" aria-hidden="true" />
          </div>
          <h4 className="mt-3 text-xs font-medium opacity-80">Votre portefeuille aujourd’hui</h4>
          {d.balances.length ? d.balances.map((b) => <dl key={b.currency} className="mt-1.5 grid grid-cols-3 gap-2 text-sm">
            <div><dt className="flex items-center gap-1 text-xs opacity-80"><Clock className="size-3.5" aria-hidden="true" />En attente</dt><dd className="font-semibold">{moneyText(b.held_minor, b.exponent, b.currency)}</dd></div>
            <div><dt className="flex items-center gap-1 text-xs opacity-80"><CheckCircle2 className="size-3.5" aria-hidden="true" />Disponibles</dt><dd className="font-semibold">{moneyText(shownAvailable(b.available_minor), b.exponent, b.currency)}</dd></div>
            <div><dt className="flex items-center gap-1 text-xs opacity-80"><Wallet className="size-3.5" aria-hidden="true" />Déjà retirés</dt><dd className="font-semibold">{moneyText(b.paid_minor, b.exponent, b.currency)}</dd></div>
          </dl>) : <p className="mt-1.5 text-sm opacity-90">Aucun gain enregistré pour l’instant : en attente, disponibles et retirés sont à zéro.</p>}
          <Link to="/espace-createur/portefeuille" className="mt-4 flex h-11 items-center justify-center gap-2 rounded-full bg-background text-sm font-semibold text-foreground"><Wallet className="size-4" aria-hidden="true" />Voir mon portefeuille<ChevronRight className="size-4" aria-hidden="true" /></Link>
        </section>

        <RevenueCounter d={d} />

        <SourcesSummary />

        <section aria-labelledby="detail-revenus">
          <div className="flex items-center justify-between gap-3">
            <h3 id="detail-revenus" className="flex items-center gap-2 text-sm font-semibold text-foreground"><BarChart3 className="size-4 text-accent" aria-hidden="true" />Détail de mes revenus</h3>
            <Link to="/espace-createur/revenus" search={search} className="inline-flex shrink-0 items-center text-sm font-semibold text-accent">Tout voir<ChevronRight className="size-4" aria-hidden="true" /></Link>
          </div>
          <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {REVENUE_CATEGORIES.map((c) => { const Icon = CATEGORY_ICONS[c.id]; return <li key={c.id}>
              <Link to="/espace-createur/revenus" search={{ ...search, categorie: c.id }} className="flex h-full items-start gap-2.5 rounded-2xl border border-border bg-surface p-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent"><Icon className="size-4" aria-hidden="true" /></span>
                <span className="min-w-0"><span className="block text-xs text-muted-foreground">{c.label}</span>
                  <span className="mt-0.5 block text-sm font-semibold text-foreground">{c.open ? <MoneyLines lines={categoryMoney(d, c.id)} empty="Aucun gain" /> : <span className="text-muted-foreground">Non ouvert</span>}</span></span>
              </Link>
            </li>; })}
          </ul>
        </section>

        <section aria-labelledby="performances">
          <h3 id="performances" className="flex items-center gap-2 text-sm font-semibold text-foreground"><Star className="size-4 text-accent" aria-hidden="true" />Performances du contenu</h3>
          <dl className="mt-2 grid grid-cols-3 gap-2">
            <Stat icon={Eye} label="Vues totales" value={compactNumber(p.views)} />
            <Stat icon={ShieldCheck} label="Vues qualifiées" value={compactNumber(p.qualified)} />
            <Stat icon={Users} label="Portée (personnes)" value={compactNumber(p.reach)} />
            <Stat icon={Heart} label="J’aime" value={compactNumber(p.likes)} />
            <Stat icon={Share2} label="Partages" value={compactNumber(p.shares)} />
            <Stat icon={MessageCircle} label="Commentaires" value={compactNumber(p.comments)} />
            <Stat icon={UserPlus} label="Nouveaux abonnés" value={compactNumber(p.followers_gained)} hint={`${nf(d.followers)} au total`} />
            <Stat icon={Percent} label="Taux d’engagement" value={rate === null ? "—" : `${rate.toLocaleString("fr-FR")} %`} />
            <Stat icon={Timer} label="Temps de visionnage" value="Non mesuré" />
          </dl>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{QUALIFIED_VIEW_RULE} Ces chiffres d’audience sont distincts de vos revenus.</p>
        </section>

        <section aria-labelledby="evolution" className="rounded-2xl border border-border bg-surface p-4">
          <h3 id="evolution" className="flex items-center gap-2 text-sm font-semibold text-foreground"><TrendingUp className="size-4 text-accent" aria-hidden="true" />Évolution de mes revenus</h3>
          {main ? <MoneyChart points={moneySeries(d.daily_money, main.currency, d.from_day, d.to_day)} exponent={main.exponent} currency={main.currency} /> : <p className="py-4 text-sm text-muted-foreground">Aucun gain enregistré pour l’instant. La courbe apparaîtra dès votre premier gain.</p>}
        </section>
      </>;
    })()}

    <section aria-labelledby="conditions">
      <div className="flex items-center justify-between gap-3">
        <h3 id="conditions" className="flex items-center gap-2 text-sm font-semibold text-foreground"><ShieldCheck className="size-4 text-accent" aria-hidden="true" />Conditions et éligibilité</h3>
        <Link to="/espace-createur/eligibilite" className="inline-flex shrink-0 items-center text-sm font-semibold text-accent">Détail<ChevronRight className="size-4" aria-hidden="true" /></Link>
      </div>
      {overview.isPending ? <p className="mt-2 text-sm text-muted-foreground">Chargement de vos conditions…</p> : overview.isError || !overview.data ? <p role="alert" className="mt-2 text-sm text-destructive">Vos conditions ne peuvent pas être confirmées pour l’instant.</p> : (() => {
        const o = overview.data; const done = o.conditions.filter((c) => c.state === "met").length; const tier = o.tiers[0];
        return <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Check ok={verified} label="Vérification du compte" detail={verified ? "Certifié" : "À compléter"} />
          <Check ok={creatorConditionsMet(o.conditions)} label="Conditions du compte" detail={`${done} / ${o.conditions.length} remplies`} />
          <Check ok={Boolean(tier?.reached)} label="Premier palier d’abonnés" detail={tier ? (tier.reached ? "Atteint" : `${nf(o.followers)} / ${nf(tier.required)} abonnés`) : "Non défini"} />
        </ul>;
      })()}
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">L’activation de la monétisation est décidée par le fondateur de PANU ; remplir les conditions ne l’active pas à elle seule.</p>
    </section>

    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <Link to="/espace-createur/revenus" search={{ ...search, categorie: "cadeaux" }} className="flex h-12 items-center justify-between gap-2 rounded-2xl bg-brand px-4 text-sm font-semibold text-primary-foreground"><span className="flex items-center gap-2"><History className="size-4" aria-hidden="true" />Historique des gains</span><ChevronRight className="size-4" aria-hidden="true" /></Link>
      <Link to="/espace-createur/eligibilite" className="flex h-12 items-center justify-between gap-2 rounded-2xl border border-border bg-surface px-4 text-sm font-semibold text-surface-foreground"><span className="flex items-center gap-2"><Scale className="size-4" aria-hidden="true" />Règles de rémunération</span><ChevronRight className="size-4" aria-hidden="true" /></Link>
    </div>

    <nav aria-label="Rubriques de l’Espace Créateur" className="grid grid-cols-2 gap-2">
      {([
        { to: "/espace-createur/contenus", label: "Mes contenus", icon: LayoutList },
        { to: "/espace-createur/statistiques", label: "Statistiques détaillées", icon: BarChart3 },
        { to: "/cadeaux", label: "Cadeaux", icon: Gift },
        { to: "/coins", label: "PANU Coins", icon: Coins },
        { to: "/espace-createur/parametres", label: "Paramètres créateur", icon: Settings2 },
      ] as const).map(({ to, label, icon: Icon }) => <Link key={to} to={to} className="flex items-center gap-2 rounded-2xl border border-border bg-surface p-3 text-sm font-medium text-surface-foreground"><Icon className="size-4 shrink-0 text-accent" aria-hidden="true" /><span className="min-w-0">{label}</span></Link>)}
    </nav>
  </div>;
}
