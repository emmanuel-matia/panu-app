import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Flag, Globe, Loader2, Lock, PenSquare, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ActionButton } from "@/components/common/ActionButton";
import { EmptyState } from "@/components/common/EmptyState";
import { AppShell } from "@/components/layout/AppShell";
import { VideoPostList } from "@/components/video/VideoPostList";
import { ReportPostDialog } from "@/components/video/ReportPostDialog";
import { GroupInviteSheet, GroupMembers, GroupRequests, GroupSettings } from "@/features/groups/GroupManage";
import { GroupAvatar } from "@/features/groups/GroupsHome";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { canPostInGroup, groupCan, groupTabs, joinLabel, joinState, membersLabel, roleLabel, type GroupTab } from "@/lib/group-rules";
import { fetchGroup } from "@/lib/groups.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/communautes/$groupId")({
  head: () => ({
    meta: [
      { title: "Groupe — PANU" },
      { name: "description", content: "Espace d'un groupe PANU : présentation, membres et publications." },
      { property: "og:title", content: "Groupe — PANU" },
      { property: "og:description", content: "Espace d'un groupe PANU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: GroupPage,
});

const TAB_LABELS: Record<GroupTab, string> = { fil: "Publications", apropos: "À propos", membres: "Membres", demandes: "Demandes", reglages: "Réglages" };

function GroupPage() {
  const { groupId } = Route.useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const load = useServerFn(fetchGroup);
  const query = useQuery({ queryKey: ["group", groupId, user?.id], queryFn: () => load({ data: { id: groupId } }) });
  const [busy, setBusy] = useState(false);
  const [wanted, setWanted] = useState<GroupTab>("fil");
  const [inviting, setInviting] = useState(false);
  const [reporting, setReporting] = useState(false);
  const group = query.data;

  async function act(leave: boolean) {
    if (busy || (leave && group?.myRole && !window.confirm("Quitter ce groupe ?"))) return;
    setBusy(true);
    const { data, error } = leave ? await supabase.rpc("group_leave", { _group: groupId }) : await supabase.rpc("group_join", { _group: groupId });
    setBusy(false);
    if (error) { toast.error(error.message.includes("propriété") ? "Transférez d'abord la propriété du groupe (onglet Membres)." : "Action impossible. Réessayez."); return; }
    toast.success(leave ? (group?.myRole ? "Vous avez quitté le groupe." : "Demande annulée.") : data === "pending" ? "Demande envoyée à l'équipe du groupe." : "Vous avez rejoint le groupe.");
    await Promise.all([queryClient.invalidateQueries({ queryKey: ["group"] }), queryClient.invalidateQueries({ queryKey: ["groups"] }), queryClient.invalidateQueries({ queryKey: ["posts"] }), queryClient.invalidateQueries({ queryKey: ["group-members"] })]);
  }

  if (query.isPending) return <AppShell title="Groupe"><p role="status" className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Chargement…</p></AppShell>;
  if (query.isError) return <AppShell title="Groupe"><p role="alert" className="py-16 text-center text-sm text-destructive">{query.error.message}</p></AppShell>;
  if (!group) return <AppShell title="Groupe"><EmptyState icon={Users} title="Groupe introuvable" description="Ce groupe n'existe pas ou n'existe plus." action={<Link to="/communautes"><ActionButton>Voir les groupes</ActionButton></Link>} /></AppShell>;

  const state = joinState(group.myRole, group.myPending);
  const Privacy = group.privacy === "private" ? Lock : Globe;
  const tabs = groupTabs(group.myRole, group.myPermissions, group.canView);
  const tab = tabs.includes(wanted) ? wanted : (tabs[0] ?? "apropos");
  const active = !group.disabled;
  return (
    <AppShell title={group.name} subtitle="Communautés">
      <div className="relative">
        <div className="aspect-[3/1] w-full overflow-hidden bg-surface-gradient">{group.coverUrl ? <img src={group.coverUrl} alt="" className="size-full object-cover" /> : null}</div>
        <GroupAvatar url={group.avatarUrl} name={group.name} className="absolute -bottom-8 left-4 size-20 border-4 border-background" />
      </div>
      <section className="px-4 pt-11 pb-3">
        <h2 className="text-xl font-bold break-words">{group.name}</h2>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1"><Privacy className="size-4" aria-hidden />{group.privacy === "private" ? "Groupe privé" : "Groupe public"}</span>
          <span>{membersLabel(group.membersCount)}</span><span>{group.category}</span>
          {group.myRole ? <span className="rounded-full bg-primary/20 px-2 py-0.5 text-xs font-semibold text-foreground">{roleLabel(group.myRole)}</span> : null}
        </p>
        {group.disabled ? (
          <p role="status" className="mt-3 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-foreground">
            {group.disabledByStaff ? "Ce groupe a été désactivé par PANU." : "Ce groupe est désactivé par son propriétaire."}
            {group.disabledReason ? ` Motif : ${group.disabledReason}` : ""} Il n'est plus visible et personne ne peut y publier.
          </p>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-2">
          {canPostInGroup(group.myRole, group.disabled) ? <Link to="/creer/publier" search={{ groupe: group.id }}><ActionButton className="gap-1.5"><PenSquare className="size-4" />Publier</ActionButton></Link> : null}
          {group.myRole && active ? <ActionButton variant="outline" className="gap-1.5" onClick={() => setInviting(true)}><UserPlus className="size-4" />Inviter</ActionButton> : null}
          {state === "member" ? <ActionButton variant="outline" disabled={busy} onClick={() => void act(true)}>Quitter</ActionButton>
            : state === "owner" ? null
            : !active ? null
            : state === "requested" ? <ActionButton variant="outline" disabled={busy} onClick={() => void act(true)}>Annuler ma demande</ActionButton>
            : <ActionButton disabled={busy} onClick={() => void act(false)}>{joinLabel(state, group.joinMode)}</ActionButton>}
          {state === "invited" ? <ActionButton variant="outline" disabled={busy} onClick={() => void act(true)}>Refuser</ActionButton> : null}
          {state !== "owner" ? <ActionButton variant="outline" className="gap-1.5" onClick={() => setReporting(true)}><Flag className="size-4" />Signaler</ActionButton> : null}
        </div>
      </section>
      <nav aria-label="Sections du groupe" className="flex gap-2 overflow-x-auto border-b border-border px-3 pb-2">
        {tabs.map((id) => (
          <button key={id} type="button" aria-pressed={id === tab} onClick={() => setWanted(id)}
            className={cn("h-10 shrink-0 rounded-full border px-4 text-sm font-medium whitespace-nowrap", id === tab ? "border-primary bg-primary/20 text-foreground" : "border-border bg-surface text-muted-foreground")}>
            {TAB_LABELS[id]}{id === "demandes" && group.pendingRequests > 0 ? ` (${group.pendingRequests})` : ""}
          </button>
        ))}
      </nav>
      {tab === "fil" ? (group.canView || group.myRole ? (
        <VideoPostList groupId={group.id} canModerate={groupCan(group.myRole, group.myPermissions, "posts")} social
          emptyTitle="Aucune publication dans ce groupe" emptyDescription="Les publications des membres apparaîtront ici." />
      ) : null) : null}
      {tab === "apropos" ? (
        <section className="space-y-4 px-4 py-4 text-sm">
          {!group.canView && !group.myRole ? <p className="flex items-center gap-2 rounded-xl border border-border bg-surface p-3 text-muted-foreground"><Lock className="size-4 shrink-0" aria-hidden />Groupe privé : rejoignez-le pour voir ses publications et ses membres.</p> : null}
          <div><h3 className="font-bold">Description</h3><p className="mt-1 break-words whitespace-pre-line text-foreground/90">{group.description || "Aucune description."}</p></div>
          <div><h3 className="font-bold">Règles du groupe</h3><p className="mt-1 break-words whitespace-pre-line text-foreground/90">{group.rules || "Aucune règle particulière."}</p></div>
          <div><h3 className="font-bold">Informations</h3>
            <ul className="mt-1 space-y-1 text-foreground/90">
              <li>{group.privacy === "private" ? "Privé : seuls les membres voient les publications et les membres." : "Public : tout membre PANU voit les publications et les membres."}</li>
              <li>{group.joinMode === "approval" ? "Adhésion sur approbation de l'équipe du groupe." : "Adhésion libre."}</li>
              <li>Catégorie : {group.category}</li>
              <li>Créé le {new Date(group.createdAt).toLocaleDateString("fr-FR")}</li>
            </ul>
          </div>
        </section>
      ) : null}
      {tab === "membres" ? <GroupMembers group={group} /> : null}
      {tab === "demandes" ? <GroupRequests group={group} /> : null}
      {tab === "reglages" ? <GroupSettings group={group} /> : null}
      <GroupInviteSheet group={group} open={inviting} onClose={() => setInviting(false)} />
      {reporting ? <ReportPostDialog groupId={group.id} onClose={() => setReporting(false)} /> : null}
    </AppShell>
  );
}
