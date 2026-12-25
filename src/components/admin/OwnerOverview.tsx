import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BadgeCheck, Clock, Coins, Globe2, Loader2, Users, Wallet, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { supabase } from "@/integrations/supabase/client";
import { auditLabel, type AdminTab } from "@/lib/admin-rules";
import { usePhoneSignInOpen } from "@/hooks/usePhoneSignIn";

type Money = { currency: string; exponent: number; gross_minor: number; net_minor: number };
type Dashboard = {
  users_total: number; users_30d: number; users_verified: number; verifications_pending: number; users_deactivated: number; users_suspended: number; admins: number;
  posts_total: number; videos_total: number; posts_hidden: number; posts_removed: number; views_total: number; creators: number;
  reports_open: number; flags_open: number; countries_total: number; countries_active: number;
  coins_circulating: number; orders_succeeded: number; orders_pending: number; orders_failed: number; sales: Money[];
  gifts_sent: number; gift_coins: number; payouts_requested: number; payouts_paid: number;
  grants: { username: string; name: string; coins: number; at: string }[];
  recent_posts: { id: string; kind: string; title: string; username: string; hidden: boolean; views: number; at: string }[];
  activity: { action: string; actor: string | null; target: string | null; at: string }[];
};

const nf = new Intl.NumberFormat("fr-FR");
const card = "rounded-2xl border border-border bg-surface p-4";
const when = (iso: string) => new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
const money = (m: Money) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: m.currency }).format(m.net_minor / 10 ** m.exponent);
const KIND: Record<string, string> = { video: "Vidéo", image: "Photo", audio: "Audio", text: "Texte" };

function Kpi({ icon: Icon, value, label, note }: { icon: LucideIcon; value: ReactNode; label: string; note?: string }) {
  return (
    <div className={`${card} flex items-center gap-3`}>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Icon aria-hidden className="size-5" /></span>
      <div className="min-w-0">
        <p className="font-display text-xl font-bold text-foreground">{value}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
        {note ? <p className="text-[0.6875rem] text-muted-foreground">{note}</p> : null}
      </div>
    </div>
  );
}

function Section({ title, to, action, children }: { title: string; to: AdminTab; action: string; children: ReactNode }) {
  return (
    <section className={card}>
      <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <h2 className="truncate text-base font-semibold text-foreground">{title}</h2>
        <Link to="/admin" search={{ onglet: to }} className="rounded-full border border-border px-3 py-1 text-xs font-semibold text-primary">{action} →</Link>
      </div>
      {children}
    </section>
  );
}

function Line({ label, value }: { label: string; value: ReactNode }) {
  return <div className="flex items-center justify-between gap-3 py-1.5 text-sm"><span className="text-muted-foreground">{label}</span><span className="font-semibold text-foreground">{value}</span></div>;
}

/** Vue générale du fondateur : uniquement des chiffres lus dans la base. */
export function OwnerOverview() {
  const smsOpen = usePhoneSignInOpen();
  const q = useQuery({
    queryKey: ["admin", "owner-dashboard"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("owner_dashboard");
      if (error) throw error;
      return data as unknown as Dashboard;
    },
  });
  if (q.isPending) return <div className="flex justify-center py-16"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  if (q.isError || !q.data) return <p role="alert" className="p-4 text-sm text-destructive">Statistiques indisponibles.</p>;
  const d = q.data;
  const others = Math.max(d.users_total - d.users_verified - d.verifications_pending - d.users_deactivated - d.users_suspended, 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi icon={Users} value={nf.format(d.users_total)} label="Utilisateurs" note={`+${nf.format(d.users_30d)} en 30 jours`} />
        <Kpi icon={BadgeCheck} value={nf.format(d.users_verified)} label="Comptes certifiés" />
        <Kpi icon={Clock} value={nf.format(d.verifications_pending)} label="En attente de validation" />
        <Kpi icon={Coins} value={nf.format(d.coins_circulating)} label="Coins en circulation" />
        <Kpi icon={Wallet} value={d.sales.length ? d.sales.map(money).join(" · ") : "0"} label="Ventes de Coins encaissées (net vérifié)" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Gestion des vidéos" to="videos" action="Voir toutes">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div><p className="font-display text-xl font-bold text-foreground">{nf.format(d.videos_total)}</p><p className="text-xs text-muted-foreground">Vidéos</p></div>
            <div><p className="font-display text-xl font-bold text-foreground">{nf.format(d.views_total)}</p><p className="text-xs text-muted-foreground">Vues</p></div>
            <div><p className="font-display text-xl font-bold text-foreground">{nf.format(d.posts_removed)}</p><p className="text-xs text-muted-foreground">Supprimées</p></div>
          </div>
          <Line label="Publications (tous types)" value={nf.format(d.posts_total)} />
          <Line label="Masquées actuellement" value={nf.format(d.posts_hidden)} />
          <Line label="Créateurs ayant publié" value={nf.format(d.creators)} />
        </Section>

        <Section title="Cadeaux et Coins" to="coins" action="Gérer">
          <Line label="Achats confirmés" value={nf.format(d.orders_succeeded)} />
          <Line label="Achats en attente" value={nf.format(d.orders_pending)} />
          <Line label="Achats échoués ou annulés" value={nf.format(d.orders_failed)} />
          <Line label="Cadeaux envoyés" value={`${nf.format(d.gifts_sent)} (${nf.format(d.gift_coins)} Coins)`} />
          <p className="mt-2 text-xs font-semibold text-foreground">Dernières attributions du fondateur</p>
          {d.grants.length === 0 ? <p className="text-xs text-muted-foreground">Aucune attribution pour l'instant.</p> : (
            <ul className="text-sm">{d.grants.map((g) => <li key={g.at} className="flex justify-between gap-2 py-1"><span className="min-w-0 truncate">{g.name} <span className="text-muted-foreground">@{g.username}</span></span><span className="shrink-0 text-muted-foreground">{nf.format(g.coins)} Coins · {when(g.at)}</span></li>)}</ul>
          )}
        </Section>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Section title="Comptes utilisateurs" to="utilisateurs" action="Voir tous">
          <Line label="Certifiés" value={nf.format(d.users_verified)} />
          <Line label="En attente de validation" value={nf.format(d.verifications_pending)} />
          <Line label="Suspendus" value={nf.format(d.users_suspended)} />
          <Line label="Désactivés par le membre" value={nf.format(d.users_deactivated)} />
          <Line label="Autres" value={nf.format(others)} />
          <Line label="Administrateurs" value={nf.format(d.admins)} />
        </Section>

        <Section title="Pays et SMS" to="certifications" action="Gérer les pays">
          <Line label="Pays ouverts à la monétisation" value={`${nf.format(d.countries_active)} / ${nf.format(d.countries_total)}`} />
          <Line label="Vérification par SMS" value={smsOpen ? "Ouverte à tous" : "En attente de votre premier code vérifié"} />
          <p className="mt-1 flex items-start gap-2 text-xs text-muted-foreground"><Globe2 aria-hidden className="mt-0.5 size-4 shrink-0" />Fournisseur SMS relié : Coussema, RD Congo (+243) uniquement. Le solde et les coûts se consultent chez le fournisseur.</p>
        </Section>

        <Section title="Monétisation" to="paiements" action="Gérer">
          <Line label="Retraits demandés" value={nf.format(d.payouts_requested)} />
          <Line label="Retraits payés" value={nf.format(d.payouts_paid)} />
          <Line label="Signalements ouverts" value={nf.format(d.reports_open)} />
          <Line label="Alertes de modération IA" value={nf.format(d.flags_open)} />
        </Section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Publications récentes" to="videos" action="Voir toutes">
          {d.recent_posts.length === 0 ? <p className="text-sm text-muted-foreground">Aucune publication.</p> : (
            <ul className="divide-y divide-border">
              {d.recent_posts.map((p) => (
                <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2 text-sm">
                  <span className="min-w-0"><span className="block truncate font-medium text-foreground">{p.title || "Sans titre"}</span><span className="block truncate text-xs text-muted-foreground">{KIND[p.kind] ?? p.kind} · @{p.username} · {nf.format(p.views)} vues</span></span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold ${p.hidden ? "bg-muted text-muted-foreground" : "bg-success/15 text-foreground"}`}>{p.hidden ? "Masquée" : "Publiée"}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Activités récentes de l'équipe" to="journal" action="Voir tout">
          {d.activity.length === 0 ? <p className="text-sm text-muted-foreground">Aucune action enregistrée.</p> : (
            <ul className="divide-y divide-border">
              {d.activity.map((a) => (
                <li key={`${a.at}-${a.action}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2 text-sm">
                  <span className="min-w-0 truncate text-foreground">{auditLabel(a.action)}{a.target ? ` · @${a.target}` : ""} <span className="text-muted-foreground">par @{a.actor ?? "?"}</span></span>
                  <span className="shrink-0 text-xs text-muted-foreground">{when(a.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
      <p className="text-xs text-muted-foreground">Tous les chiffres proviennent des données réelles de PANU.</p>
    </div>
  );
}
