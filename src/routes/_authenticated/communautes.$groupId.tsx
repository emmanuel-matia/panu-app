import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Globe, Loader2, Lock, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ActionButton } from "@/components/common/ActionButton";
import { EmptyState } from "@/components/common/EmptyState";
import { AppShell } from "@/components/layout/AppShell";
import { VideoPostList } from "@/components/video/VideoPostList";
import { GroupAvatar } from "@/features/groups/GroupsHome";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { groupCan, joinLabel, joinState, membersLabel, roleLabel } from "@/lib/group-rules";
import { fetchGroup } from "@/lib/groups.functions";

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

function GroupPage() {
  const { groupId } = Route.useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const load = useServerFn(fetchGroup);
  const query = useQuery({ queryKey: ["group", groupId, user?.id], queryFn: () => load({ data: { id: groupId } }) });
  const [busy, setBusy] = useState(false);
  const group = query.data;

  async function act(leave: boolean) {
    if (busy) return;
    setBusy(true);
    const { data, error } = leave ? await supabase.rpc("group_leave", { _group: groupId }) : await supabase.rpc("group_join", { _group: groupId });
    setBusy(false);
    if (error) { toast.error(error.message.includes("propriété") ? "Transférez d'abord la propriété du groupe." : "Action impossible. Réessayez."); return; }
    toast.success(leave ? "Vous avez quitté le groupe." : data === "pending" ? "Demande envoyée à l'équipe du groupe." : "Vous avez rejoint le groupe.");
    await Promise.all([queryClient.invalidateQueries({ queryKey: ["group"] }), queryClient.invalidateQueries({ queryKey: ["groups"] }), queryClient.invalidateQueries({ queryKey: ["posts"] })]);
  }

  if (query.isPending) return <AppShell title="Groupe"><p role="status" className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Chargement…</p></AppShell>;
  if (query.isError) return <AppShell title="Groupe"><p role="alert" className="py-16 text-center text-sm text-destructive">{query.error.message}</p></AppShell>;
  if (!group) return <AppShell title="Groupe"><EmptyState icon={Users} title="Groupe introuvable" description="Ce groupe n'existe pas ou n'existe plus." action={<Link to="/communautes"><ActionButton>Voir les groupes</ActionButton></Link>} /></AppShell>;

  const state = joinState(group.myRole, group.myPending);
  const Privacy = group.privacy === "private" ? Lock : Globe;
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
        {group.description ? <p className="mt-2 text-sm break-words whitespace-pre-line text-foreground/90">{group.description}</p> : null}
        {group.rules ? <details className="mt-2 text-sm"><summary className="cursor-pointer font-semibold">Règles du groupe</summary><p className="mt-1 break-words whitespace-pre-line text-foreground/85">{group.rules}</p></details> : null}
        <div className="mt-3 flex flex-wrap gap-2">
          {state === "member" ? <ActionButton variant="outline" disabled={busy} onClick={() => void act(true)}>Quitter</ActionButton>
            : state === "owner" ? null
            : state === "requested" ? <ActionButton variant="outline" disabled={busy} onClick={() => void act(true)}>Annuler ma demande</ActionButton>
            : <ActionButton disabled={busy} onClick={() => void act(false)}>{joinLabel(state, group.joinMode)}</ActionButton>}
        </div>
      </section>
      {group.canView ? (
        <VideoPostList groupId={group.id} canModerate={groupCan(group.myRole, group.myPermissions, "posts")} social
          emptyTitle="Aucune publication dans ce groupe" emptyDescription="Les publications des membres apparaîtront ici." />
      ) : <EmptyState icon={Lock} title="Groupe privé" description="Rejoignez ce groupe pour voir ses publications et ses membres." />}
    </AppShell>
  );
}
