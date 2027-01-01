import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Globe, Loader2, Lock, Plus, Search, Users } from "lucide-react";

import { ActionButton } from "@/components/common/ActionButton";
import { EmptyState } from "@/components/common/EmptyState";
import { useAuth } from "@/hooks/useAuth";
import { membersLabel, roleLabel } from "@/lib/group-rules";
import { fetchGroups, type GroupSummary } from "@/lib/groups.functions";
import { cn } from "@/lib/utils";

export type GroupsView = "decouvrir" | "mes" | "invitations";
const TABS: { id: GroupsView; label: string; scope: "discover" | "mine" | "invitations" }[] = [
  { id: "decouvrir", label: "Découvrir", scope: "discover" },
  { id: "mes", label: "Mes groupes", scope: "mine" },
  { id: "invitations", label: "Invitations", scope: "invitations" },
];

export function GroupAvatar({ url, name, className }: { url: string | null; name: string; className?: string }) {
  return url
    ? <img src={url} alt="" loading="lazy" className={cn("shrink-0 rounded-2xl object-cover", className)} />
    : <span aria-hidden className={cn("flex shrink-0 items-center justify-center rounded-2xl bg-brand text-lg font-bold text-primary-foreground", className)}>{name.trim().charAt(0).toUpperCase() || "G"}</span>;
}

function GroupCard({ group }: { group: GroupSummary }) {
  const Privacy = group.privacy === "private" ? Lock : Globe;
  return (
    <li>
      <Link to="/communautes/$groupId" params={{ groupId: group.id }} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-2xl border border-border bg-surface p-3 hover:bg-muted">
        <GroupAvatar url={group.avatarUrl} name={group.name} className="size-14" />
        <span className="min-w-0">
          <span className="block truncate text-base font-bold text-foreground">{group.name}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1"><Privacy className="size-3.5" aria-hidden />{group.privacy === "private" ? "Privé" : "Public"}</span>
            <span>{membersLabel(group.membersCount)}</span>
            <span>{group.category}</span>
          </span>
          {group.description ? <span className="mt-1 line-clamp-2 block text-sm text-foreground/85">{group.description}</span> : null}
          {group.disabled ? <span className="mt-1 mr-1 inline-flex rounded-full bg-destructive/20 px-2 py-0.5 text-[0.6875rem] font-semibold text-foreground">Désactivé</span> : null}
          {group.myRole ? <span className="mt-1 inline-flex rounded-full bg-primary/20 px-2 py-0.5 text-[0.6875rem] font-semibold text-foreground">{roleLabel(group.myRole)}</span>
            : group.myPending === "invite" ? <span className="mt-1 inline-flex rounded-full bg-gold px-2 py-0.5 text-[0.6875rem] font-semibold text-gold-foreground">Vous êtes invité(e)</span>
            : group.myPending === "request" ? <span className="mt-1 inline-flex rounded-full bg-muted px-2 py-0.5 text-[0.6875rem] font-semibold text-muted-foreground">Demande envoyée</span> : null}
        </span>
      </Link>
    </li>
  );
}

/** Rubrique Communautés : découvrir les groupes, mes groupes, mes invitations et créer un groupe. */
export function GroupsHome({ view, onView }: { view: GroupsView; onView: (view: GroupsView) => void }) {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => { const timer = setTimeout(() => setQ(search.trim()), 300); return () => clearTimeout(timer); }, [search]);
  const load = useServerFn(fetchGroups);
  const scope = TABS.find((tab) => tab.id === view)?.scope ?? "discover";
  const query = useQuery({ queryKey: ["groups", scope, q, user?.id], queryFn: () => load({ data: { scope, ...(q ? { q } : {}) } }) });
  const groups = query.data ?? [];

  return (
    <div className="px-3 pt-3 pb-6">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <label className="relative block">
          <span className="sr-only">Rechercher un groupe</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input value={search} maxLength={80} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher un groupe" className="h-11 w-full rounded-full border border-border bg-surface pr-4 pl-9 text-sm text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden" />
        </label>
        <Link to="/communautes/creer"><ActionButton className="h-11 gap-1.5 px-4"><Plus className="size-4" />Créer un groupe</ActionButton></Link>
      </div>
      <nav aria-label="Communautés" className="mt-3 flex gap-2 overflow-x-auto">
        {TABS.map((tab) => (
          <button key={tab.id} type="button" aria-pressed={tab.id === view} onClick={() => onView(tab.id)}
            className={cn("h-10 shrink-0 rounded-full border px-4 text-sm font-medium whitespace-nowrap", tab.id === view ? "border-primary bg-primary/20 text-foreground" : "border-border bg-surface text-muted-foreground")}>{tab.label}</button>
        ))}
      </nav>
      {query.isPending ? <p role="status" className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Chargement…</p>
        : query.isError ? <p role="alert" className="py-12 text-center text-sm text-destructive">{query.error.message}</p>
        : groups.length === 0 ? (
          <EmptyState icon={Users}
            title={q ? "Aucun groupe trouvé" : view === "mes" ? "Vous n'avez rejoint aucun groupe" : view === "invitations" ? "Aucune invitation en attente" : "Aucun groupe pour le moment"}
            description={q ? "Essayez un autre mot." : view === "invitations" ? "Les invitations à rejoindre un groupe apparaîtront ici." : "Créez le premier groupe de votre communauté ou découvrez ceux des autres membres."}
            action={view === "invitations" ? undefined : <Link to="/communautes/creer"><ActionButton>Créer un groupe</ActionButton></Link>} />
        ) : <ul className="mt-3 space-y-2">{groups.map((group) => <GroupCard key={group.id} group={group} />)}</ul>}
    </div>
  );
}
