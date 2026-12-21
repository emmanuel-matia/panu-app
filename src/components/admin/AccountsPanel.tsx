import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Ban, Loader2, RotateCcw, Users } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/common/EmptyState";
import { supabase } from "@/integrations/supabase/client";
import { ACCOUNT_STATUSES, accountStatusLabel, auditLabel, type AdminPermission, type StaffRole } from "@/lib/admin-rules";
import { PLAN_LABELS, type Plan } from "@/lib/credits";

import { ReasonForm } from "./ContentPanel";

const btn = "inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-border px-3 text-xs font-semibold text-surface-foreground hover:bg-muted disabled:opacity-50";
const field = "h-10 rounded-full border border-border bg-surface px-3 text-sm text-foreground";
const nf = new Intl.NumberFormat("fr-FR");
const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—");
const ROLE_LABEL: Record<string, string> = { founder: "Fondateur", admin: "Administrateur", user: "Membre" };
const METHOD: Record<string, string> = { google: "Google", email: "E-mail et mot de passe", phone: "Numéro de téléphone", apple: "Apple" };
const TONE: Record<string, string> = {
  suspended: "bg-destructive/15 text-destructive", validated: "bg-success/15 text-foreground", pending: "bg-gold/25 text-foreground",
  rejected: "bg-muted text-muted-foreground", verification_needed: "bg-muted text-muted-foreground",
};

type Account = {
  id: string; username: string; display_name: string; country_name: string | null; dial_code: string | null; created_at: string;
  last_seen_at: string | null; deactivated_at: string | null; role: string; plan: string; status: string;
  posts_count: number; followers_count: number; reports_against: number; email: string | null; total: number;
};

type Detail = {
  id: string; username: string; display_name: string; bio: string | null; country_name: string | null; country_code: string | null; dial_code: string | null; timezone: string | null;
  created_at: string; last_seen_at: string | null; deactivated_at: string | null; suspended_at: string | null; suspended_reason: string | null; suspended_by: string | null;
  status: string; role: string; plan: string; verified: boolean;
  verification: { status: string; tier: string; created_at: string; reviewed_at: string | null; note: string | null } | null;
  posts: number; videos: number; posts_hidden: number; comments: number; followers: number; following: number; views: number;
  reports_open: number; reports_total: number; last_post_at: string | null;
  decisions: { action: string; actor: string | null; reason: string | null; title: string | null; at: string }[];
  email?: string | null; email_confirmed?: boolean; phone_confirmed?: boolean; last_sign_in_at?: string | null; sign_in_methods?: string[]; coins?: number; payouts?: number;
};

function StatusBadge({ status }: { status: string }) {
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold ${TONE[status] ?? "bg-muted text-muted-foreground"}`}>{accountStatusLabel(status)}</span>;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex justify-between gap-3 py-1 text-sm"><dt className="text-muted-foreground">{label}</dt><dd className="min-w-0 text-right font-medium text-foreground">{children}</dd></div>;
}

export function AccountDetail({ id, canSuspend }: { id: string; canSuspend: boolean }) {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const q = useQuery({
    queryKey: ["admin", "account", id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_user_detail", { _target: id });
      if (error) throw error;
      return data as unknown as Detail;
    },
  });
  const suspend = useMutation({
    mutationFn: async (v: { suspended: boolean; reason?: string }) => {
      const { error } = await supabase.rpc("admin_set_suspended", { _target: id, _suspended: v.suspended, ...(v.reason ? { _reason: v.reason } : {}) });
      if (error) throw error;
    },
    onSuccess: async (_d, v) => { toast.success(v.suspended ? "Compte suspendu" : "Compte réactivé"); setAsking(false); await queryClient.invalidateQueries({ queryKey: ["admin"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (q.isPending) return <div className="flex justify-center py-6"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  if (q.isError) return <p role="alert" className="py-3 text-sm text-destructive">{q.error.message}</p>;
  const d = q.data;
  const founderView = d.email !== undefined;

  return (
    <div className="mt-3 space-y-3 rounded-xl border border-border bg-background p-3">
      {d.suspended_at ? <p className="rounded-lg bg-destructive/10 p-2 text-sm text-foreground">Suspendu le {when(d.suspended_at)}{d.suspended_by ? ` par @${d.suspended_by}` : ""} — {d.suspended_reason}</p> : null}
      <div className="grid gap-x-6 sm:grid-cols-2">
        <dl>
          <Row label="Pays détecté">{d.country_name ?? "Non détecté"}{d.dial_code ? ` (${d.dial_code})` : ""}</Row>
          <Row label="Fuseau horaire">{d.timezone ?? "—"}</Row>
          <Row label="Inscription">{when(d.created_at)}</Row>
          <Row label="Dernière présence">{when(d.last_seen_at)}</Row>
          <Row label="Dernière publication">{when(d.last_post_at)}</Row>
          <Row label="Rôle">{ROLE_LABEL[d.role] ?? d.role}</Row>
          <Row label="Offre">{PLAN_LABELS[d.plan as Plan] ?? d.plan}</Row>
          <Row label="Certification Panu Verified">{d.verified ? "Certifié" : d.verification ? `${accountStatusLabel(d.verification.status === "approved" ? "validated" : d.verification.status)} · demande du ${when(d.verification.created_at)}` : "Aucune demande"}</Row>
          {d.deactivated_at ? <Row label="Désactivé par le membre">{when(d.deactivated_at)}</Row> : null}
        </dl>
        <dl>
          <Row label="Publications">{nf.format(d.posts)} (dont {nf.format(d.videos)} vidéos)</Row>
          <Row label="Publications masquées">{nf.format(d.posts_hidden)}</Row>
          <Row label="Vues reçues">{nf.format(d.views)}</Row>
          <Row label="Commentaires écrits">{nf.format(d.comments)}</Row>
          <Row label="Abonnés / abonnements">{nf.format(d.followers)} / {nf.format(d.following)}</Row>
          <Row label="Signalements reçus">{nf.format(d.reports_total)} (dont {nf.format(d.reports_open)} ouverts)</Row>
          {founderView ? <>
            <Row label="E-mail"><span className="break-all">{d.email ?? "—"}{d.email ? (d.email_confirmed ? " · confirmé" : " · non confirmé") : ""}</span></Row>
            <Row label="Téléphone vérifié par SMS">{d.phone_confirmed ? "Oui" : "Non"}</Row>
            <Row label="Moyens de connexion">{(d.sign_in_methods ?? []).map((m) => METHOD[m] ?? m).join(", ") || "—"}</Row>
            <Row label="Dernière connexion">{when(d.last_sign_in_at)}</Row>
            <Row label="Solde PANU Coins">{nf.format(d.coins ?? 0)}</Row>
            <Row label="Demandes de retrait">{nf.format(d.payouts ?? 0)}</Row>
          </> : null}
        </dl>
      </div>
      <div>
        <p className="text-xs font-semibold text-foreground">Historique des décisions</p>
        {d.decisions.length === 0 ? <p className="text-xs text-muted-foreground">Aucune décision de l'équipe sur ce compte.</p> : (
          <ul className="divide-y divide-border">
            {d.decisions.map((x) => (
              <li key={`${x.at}-${x.action}`} className="py-1.5 text-xs text-muted-foreground">
                <span className="font-semibold text-foreground">{auditLabel(x.action)}</span>{x.title ? ` · ${x.title}` : ""}{x.reason ? ` — ${x.reason}` : ""} · par @{x.actor ?? "?"} · {when(x.at)}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Link to="/@{$username}" params={{ username: d.username }} className={btn}>Voir le profil public</Link>
        {canSuspend && d.role !== "founder" ? (d.suspended_at
          ? <button type="button" className={btn} disabled={suspend.isPending} onClick={() => suspend.mutate({ suspended: false })}><RotateCcw aria-hidden className="size-3.5" />Réactiver le compte</button>
          : <button type="button" className={`${btn} text-destructive`} onClick={() => setAsking(!asking)}><Ban aria-hidden className="size-3.5" />Suspendre le compte</button>) : null}
      </div>
      {asking ? <ReasonForm title={`Suspendre @${d.username} : il ne pourra plus publier, commenter, écrire ni lancer de direct ; ses publications disparaîtront des fils.`} confirm="Suspendre le compte" busy={suspend.isPending} onCancel={() => setAsking(false)} onSubmit={(reason) => suspend.mutate({ suspended: true, reason })} /> : null}
    </div>
  );
}

/** Tous les comptes : recherche, statut, fiche détaillée, suspension selon la permission accordée. */
export function AccountsPanel({ role, permissions }: { role: StaffRole; permissions: readonly AdminPermission[] }) {
  const [draft, setDraft] = useState("");
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const SIZE = 30;
  const q = useQuery({
    queryKey: ["admin", "accounts", term, status, page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_list_accounts", { ...(term ? { _q: term } : {}), _status: status, _limit: SIZE, _offset: page * SIZE });
      if (error) throw error;
      return (data ?? []) as Account[];
    },
  });
  const total = Number(q.data?.[0]?.total ?? 0);
  const pages = Math.max(Math.ceil(total / SIZE), 1);
  return (
    <div className="space-y-3">
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setTerm(draft.trim()); setPage(0); }}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} type="search" aria-label="Rechercher un utilisateur" placeholder={role === "founder" ? "Nom, identifiant ou e-mail" : "Nom ou identifiant"} className={`${field} min-w-0 flex-1 px-4`} />
        <select aria-label="Statut du compte" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} className={field}>
          <option value="all">Tous les statuts</option>
          {ACCOUNT_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <button type="submit" className={btn}>Chercher</button>
      </form>
      {q.isPending ? <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
        : q.isError ? <p role="alert" className="p-4 text-sm text-destructive">{q.error.message}</p>
        : (q.data ?? []).length === 0 ? <EmptyState icon={Users} title="Aucun compte" description="Aucun compte ne correspond à cette recherche." />
        : (
          <>
            <p className="text-xs text-muted-foreground" aria-live="polite">{nf.format(total)} compte(s) · page {page + 1} sur {pages}</p>
            <ul aria-label="Comptes" className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
              {(q.data ?? []).map((u) => (
                <li key={u.id} className="p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="min-w-0 truncate text-sm font-semibold text-foreground">{u.display_name} <span className="font-normal text-muted-foreground">@{u.username}</span></p>
                    <StatusBadge status={u.status} />
                    {u.role !== "user" ? <span className={`shrink-0 rounded-full px-2 py-0.5 text-[0.6875rem] font-bold ${u.role === "founder" ? "bg-gold text-gold-foreground" : "bg-accent text-accent-foreground"}`}>{ROLE_LABEL[u.role]}</span> : null}
                  </div>
                  {u.email ? <p className="truncate text-xs text-muted-foreground">{u.email}</p> : null}
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {u.country_name ?? "Pays non détecté"}{u.dial_code ? ` (${u.dial_code})` : ""} · Offre {PLAN_LABELS[u.plan as Plan] ?? u.plan} · {nf.format(u.posts_count)} publication(s) · {nf.format(u.followers_count)} abonné(s) · inscrit le {when(u.created_at)}
                    {u.reports_against > 0 ? ` · ${u.reports_against} signalement(s)` : ""}{u.deactivated_at ? " · désactivé par le membre" : ""}
                  </p>
                  <button type="button" className={`${btn} mt-2`} aria-expanded={open === u.id} onClick={() => setOpen(open === u.id ? null : u.id)}>{open === u.id ? "Fermer la fiche" : "Ouvrir la fiche"}</button>
                  {open === u.id ? <AccountDetail id={u.id} canSuspend={permissions.includes("users_suspend")} /> : null}
                </li>
              ))}
            </ul>
            <div className="flex justify-between">
              <button type="button" className={btn} disabled={page === 0} onClick={() => setPage(page - 1)}>← Précédent</button>
              <button type="button" className={btn} disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Suivant →</button>
            </div>
          </>
        )}
    </div>
  );
}
