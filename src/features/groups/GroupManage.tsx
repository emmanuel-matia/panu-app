import { Fragment, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Lock, Search, UserPlus } from "lucide-react";
import { toast } from "sonner";

import { ActionButton } from "@/components/common/ActionButton";
import { EmptyState } from "@/components/common/EmptyState";
import { PersonRow, useSignedAvatars, type Person } from "@/components/profile/PersonRow";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { HubAvatar, useMemberSearch } from "@/features/communication/ContactPicker";
import { GroupForm } from "@/features/groups/GroupForm";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import {
  assignableRoles, canRemoveMember, GROUP_CAPS, groupCan, ownerCanReactivate, parseGroupRole, roleLabel, transferNameMatches, type GroupRole,
} from "@/lib/group-rules";
import type { GroupDetail } from "@/lib/groups.functions";

const small = "inline-flex h-9 shrink-0 items-center justify-center rounded-full border border-border px-3 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50";
const field = "mt-1 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden";
const PAGE = 50;

function useRefreshGroup() {
  const queryClient = useQueryClient();
  return () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["group"] }), queryClient.invalidateQueries({ queryKey: ["groups"] }),
    queryClient.invalidateQueries({ queryKey: ["group-members"] }), queryClient.invalidateQueries({ queryKey: ["group-requests"] }),
  ]);
}

type Member = Person & { role: GroupRole; permissions: string[] };

function MemberEditor({ group, member, onDone }: { group: GroupDetail; member: Member; onDone: () => void }) {
  const refresh = useRefreshGroup();
  const roles = assignableRoles(group.myRole, group.myPermissions, member.role);
  const [role, setRole] = useState<GroupRole>(member.role);
  const [caps, setCaps] = useState<string[]>(member.permissions);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(action: () => PromiseLike<{ error: { message: string } | null }>, ok: string) {
    if (busy) return;
    setBusy(true);
    const { error } = await action();
    setBusy(false);
    if (error) { toast.error("Action refusée : vous n'avez pas ce droit dans ce groupe."); return; }
    toast.success(ok);
    await refresh();
    onDone();
  }

  return (
    <div className="space-y-3 border-t border-border bg-surface px-4 py-3">
      {roles.length > 0 ? (
        <fieldset>
          <legend className="text-sm font-semibold">Rôle de @{member.username}</legend>
          <div role="radiogroup" aria-label="Rôle" className="mt-2 flex flex-wrap gap-2">
            {roles.map((item) => (
              <button key={item} type="button" role="radio" aria-checked={role === item} onClick={() => setRole(item)}
                className={`h-9 rounded-full border px-3 text-xs font-semibold ${role === item ? "border-primary bg-primary/20 text-foreground" : "border-border text-muted-foreground"}`}>{roleLabel(item)}</button>
            ))}
          </div>
          {role === "admin" ? (
            <div className="mt-3 space-y-1">
              <p className="text-xs text-muted-foreground">Permissions de cet administrateur :</p>
              {GROUP_CAPS.map((cap) => (
                <label key={cap.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={caps.includes(cap.id)}
                    onChange={(event) => setCaps(event.target.checked ? [...caps, cap.id] : caps.filter((c) => c !== cap.id))} />
                  {cap.label}
                </label>
              ))}
            </div>
          ) : null}
          <ActionButton className="mt-3 h-9 px-4 text-xs" disabled={busy}
            onClick={() => void run(() => supabase.rpc("group_set_role", { _group: group.id, _user: member.id, _role: role, _permissions: role === "admin" ? caps : [] }), "Rôle enregistré.")}>
            Enregistrer le rôle
          </ActionButton>
        </fieldset>
      ) : null}
      {canRemoveMember(group.myRole, group.myPermissions, member.role) ? (
        <button type="button" disabled={busy} className={`${small} text-destructive`}
          onClick={() => { if (window.confirm(`Retirer @${member.username} du groupe ?`)) void run(() => supabase.rpc("group_remove_member", { _group: group.id, _user: member.id }), "Membre retiré."); }}>
          Retirer du groupe
        </button>
      ) : null}
      {group.myRole === "owner" ? (
        <div className="rounded-xl border border-border p-3">
          <p className="text-sm font-semibold">Transférer la propriété à @{member.username}</p>
          <p className="mt-1 text-xs text-muted-foreground">Vous deviendrez administrateur. Pour confirmer, retapez le nom du groupe.</p>
          <label className="block"><span className="sr-only">Nom du groupe pour confirmer le transfert</span>
            <input value={typed} onChange={(event) => setTyped(event.target.value)} placeholder={group.name} className={field} />
          </label>
          <button type="button" disabled={busy || !transferNameMatches(typed, group.name)} className={`${small} mt-2`}
            onClick={() => void run(() => supabase.rpc("group_transfer_ownership", { _group: group.id, _user: member.id, _confirm_name: typed }), "Propriété transférée.")}>
            Transférer la propriété
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Équipe et membres du groupe ; les actions proposées suivent les droits réels, que la base revérifie. */
export function GroupMembers({ group }: { group: GroupDetail }) {
  const { user } = useAuth();
  const [open, setOpen] = useState<string | null>(null);
  const query = useInfiniteQuery({
    queryKey: ["group-members", group.id],
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<Member[]> => {
      const { data, error } = await supabase.rpc("list_group_members", { _group: group.id, _offset: pageParam, _limit: PAGE });
      if (error) throw new Error("Impossible de charger les membres.");
      return (data ?? []).map((row) => ({ id: row.user_id, username: row.username, display_name: row.display_name, avatar_url: row.avatar_url, role: parseGroupRole(row.role) ?? "member", permissions: row.permissions ?? [] }));
    },
    getNextPageParam: (last, pages) => (last.length === PAGE ? pages.length * PAGE : undefined),
  });
  const members = query.data?.pages.flat() ?? [];
  const avatars = useSignedAvatars(members);
  if (query.isPending) return <p role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Chargement…</p>;
  if (query.isError) return <p role="alert" className="py-10 text-center text-sm text-destructive">{query.error.message}</p>;
  const staff = members.filter((m) => m.role !== "member");
  const others = members.filter((m) => m.role === "member");

  const row = (member: Member) => {
    const manageable = member.id !== user?.id && (assignableRoles(group.myRole, group.myPermissions, member.role).length > 0
      || canRemoveMember(group.myRole, group.myPermissions, member.role) || group.myRole === "owner");
    const caps = member.role === "admin" ? GROUP_CAPS.filter((cap) => member.permissions.includes(cap.id)).map((cap) => cap.label.toLowerCase()) : [];
    return (
      <Fragment key={member.id}>
        <PersonRow person={member} avatarUrl={member.avatar_url ? (avatars[member.avatar_url] ?? null) : null}
          subtitle={`${roleLabel(member.role)}${caps.length ? ` · ${caps.join(", ")}` : ""}`}
          action={manageable ? <button type="button" aria-expanded={open === member.id} className={small} onClick={() => setOpen(open === member.id ? null : member.id)}>Gérer</button> : undefined} />
        {manageable && open === member.id ? <li><MemberEditor group={group} member={member} onDone={() => setOpen(null)} /></li> : null}
      </Fragment>
    );
  };
  return (
    <div className="pb-6">
      <h3 className="px-4 pt-4 pb-1 text-sm font-bold">Administrateurs et modérateurs</h3>
      <ul className="divide-y divide-border">{staff.map(row)}</ul>
      <h3 className="px-4 pt-4 pb-1 text-sm font-bold">Membres</h3>
      {others.length === 0 ? <p className="px-4 py-3 text-sm text-muted-foreground">Aucun autre membre pour le moment.</p> : <ul className="divide-y divide-border">{others.map(row)}</ul>}
      {query.hasNextPage ? <div className="px-4 pt-3"><ActionButton variant="outline" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>Afficher plus de membres</ActionButton></div> : null}
    </div>
  );
}

/** Demandes d'adhésion à traiter et invitations envoyées. */
export function GroupRequests({ group }: { group: GroupDetail }) {
  const refresh = useRefreshGroup();
  const [busy, setBusy] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["group-requests", group.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("list_group_requests", { _group: group.id });
      if (error) throw new Error("Impossible de charger les demandes.");
      return data ?? [];
    },
  });
  const rows = query.data ?? [];
  const people = rows.map((r) => ({ id: r.user_id, username: r.username, display_name: r.display_name, avatar_url: r.avatar_url }));
  const avatars = useSignedAvatars(people);

  async function review(userId: string, accept: boolean, ok: string) {
    setBusy(userId);
    const { error } = await supabase.rpc("group_review_request", { _group: group.id, _user: userId, _accept: accept });
    setBusy(null);
    if (error) { toast.error("Action refusée ou demande déjà traitée."); await refresh(); return; }
    toast.success(ok);
    await refresh();
  }

  if (query.isPending) return <p role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Chargement…</p>;
  if (query.isError) return <p role="alert" className="py-10 text-center text-sm text-destructive">{query.error.message}</p>;
  const requests = rows.filter((r) => r.kind === "request");
  const invites = rows.filter((r) => r.kind === "invite");
  const person = (r: (typeof rows)[number]) => ({ id: r.user_id, username: r.username, display_name: r.display_name, avatar_url: r.avatar_url });
  return (
    <div className="pb-6">
      <h3 className="px-4 pt-4 pb-1 text-sm font-bold">Demandes d'adhésion</h3>
      {requests.length === 0 ? <p className="px-4 py-3 text-sm text-muted-foreground">Aucune demande en attente.</p> : (
        <ul className="divide-y divide-border">
          {requests.map((r) => (
            <PersonRow key={r.user_id} person={person(r)} avatarUrl={r.avatar_url ? (avatars[r.avatar_url] ?? null) : null} subtitle="souhaite rejoindre"
              action={<span className="flex shrink-0 gap-1.5">
                <button type="button" disabled={busy === r.user_id} className={`${small} border-primary bg-primary/20`} onClick={() => void review(r.user_id, true, "Demande acceptée.")}>Accepter</button>
                <button type="button" disabled={busy === r.user_id} className={small} onClick={() => void review(r.user_id, false, "Demande refusée.")}>Refuser</button>
              </span>} />
          ))}
        </ul>
      )}
      <h3 className="px-4 pt-4 pb-1 text-sm font-bold">Invitations envoyées</h3>
      {invites.length === 0 ? <p className="px-4 py-3 text-sm text-muted-foreground">Aucune invitation en attente.</p> : (
        <ul className="divide-y divide-border">
          {invites.map((r) => (
            <PersonRow key={r.user_id} person={person(r)} avatarUrl={r.avatar_url ? (avatars[r.avatar_url] ?? null) : null} subtitle={r.actor_username ? `invité(e) par @${r.actor_username}` : "invité(e)"}
              action={<button type="button" disabled={busy === r.user_id} className={small} onClick={() => void review(r.user_id, false, "Invitation annulée.")}>Annuler</button>} />
          ))}
        </ul>
      )}
    </div>
  );
}

/** Inviter des membres PANU : recherche réelle, une invitation = une notification. */
export function GroupInviteSheet({ group, open, onClose }: { group: GroupDetail; open: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const refresh = useRefreshGroup();
  const [query, setQuery] = useState("");
  const [sent, setSent] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const search = useMemberSearch(open ? query : "", user?.id);

  async function invite(id: string) {
    setBusy(id);
    const { data, error } = await supabase.rpc("group_invite", { _group: group.id, _user: id });
    setBusy(null);
    if (error) { toast.error(error.message.includes("50 invitations") ? "Vous avez déjà envoyé 50 invitations en 24 heures." : "Invitation impossible pour ce compte."); return; }
    setSent((prev) => ({ ...prev, [id]: data === "member" ? "Déjà membre" : data === "pending" ? "Demande en attente" : "Invitation envoyée" }));
    await refresh();
  }

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) { setQuery(""); onClose(); } }}>
      <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-3xl">
        <SheetHeader>
          <SheetTitle>Inviter des personnes</SheetTitle>
          <SheetDescription>Cherchez un membre PANU : il reçoit une invitation à rejoindre « {group.name} ».</SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-6">
          <label className="relative block">
            <span className="sr-only">Rechercher un membre à inviter</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input value={query} maxLength={60} onChange={(event) => setQuery(event.target.value)} placeholder="Nom ou @identifiant"
              className="h-11 w-full rounded-full border border-border bg-background pr-4 pl-9 text-sm text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden" />
          </label>
          {query.trim().length < 2 ? <p className="py-6 text-center text-sm text-muted-foreground">Tapez au moins deux lettres.</p>
            : search.isPending ? <p role="status" className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Recherche…</p>
            : search.isError ? <p role="alert" className="py-6 text-center text-sm text-destructive">{search.error.message}</p>
            : (search.data ?? []).length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">Aucun membre trouvé.</p>
            : (
              <ul className="mt-3 divide-y divide-border">
                {(search.data ?? []).map((person) => (
                  <li key={person.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2.5">
                    <HubAvatar url={person.avatarUrl} className="size-10" />
                    <span className="min-w-0"><span className="block truncate text-sm font-semibold">{person.displayName}</span><span className="block truncate text-xs text-muted-foreground">@{person.username}</span></span>
                    {sent[person.id] ? <span className="text-xs font-semibold text-muted-foreground">{sent[person.id]}</span>
                      : <button type="button" disabled={busy === person.id} className={`${small} gap-1 border-primary bg-primary/20`} onClick={() => void invite(person.id)}><UserPlus className="size-3.5" />Inviter</button>}
                  </li>
                ))}
              </ul>
            )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Réglages : modification (selon la permission), puis désactivation et suppression réservées au propriétaire. */
export function GroupSettings({ group }: { group: GroupDetail }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const refresh = useRefreshGroup();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const owner = group.myRole === "owner";

  async function setDisabled(disabled: boolean) {
    if (busy || (disabled && !window.confirm("Désactiver ce groupe ? Plus personne ne le verra ni ne pourra y publier tant que vous ne le réactivez pas."))) return;
    setBusy(true);
    const { error } = await supabase.rpc("group_set_disabled", { _group: group.id, _disabled: disabled });
    setBusy(false);
    if (error) { toast.error(error.message.includes("PANU") ? "Ce groupe a été désactivé par PANU : vous ne pouvez pas le réactiver." : "Action refusée."); return; }
    toast.success(disabled ? "Groupe désactivé." : "Groupe réactivé.");
    await refresh();
  }
  async function remove() {
    if (busy || !window.confirm("Supprimer définitivement ce groupe, ses membres et toutes ses publications ?")) return;
    setBusy(true);
    const { error } = await supabase.rpc("group_delete", { _group: group.id, _confirm_name: typed });
    if (error) { setBusy(false); toast.error("Suppression refusée."); return; }
    // Les images du groupe rangées dans mon dossier n'ont plus d'usage.
    const mine = [group.avatarPath, group.coverPath].filter((path): path is string => Boolean(path) && path!.split("/")[0] === user?.id);
    if (mine.length) await supabase.storage.from("avatars").remove(mine);
    await refresh();
    toast.success("Groupe supprimé.");
    await navigate({ to: "/communautes", search: { vue: "mes" } });
  }

  return (
    <div className="pb-8">
      {groupCan(group.myRole, group.myPermissions, "settings") ? <GroupForm group={group} /> : <EmptyState icon={Lock} title="Modification réservée" description="Le propriétaire ne vous a pas accordé la modification du groupe." />}
      {owner ? (
        <section aria-label="Désactiver ou supprimer" className="mx-3 space-y-4 rounded-2xl border border-destructive/40 p-4">
          <div>
            <h3 className="text-sm font-bold">{group.disabled ? "Groupe désactivé" : "Désactiver le groupe"}</h3>
            <p className="mt-1 text-xs text-muted-foreground">{group.disabledByStaff ? "Ce groupe a été désactivé par PANU. Seule l'équipe PANU peut le réactiver." : "Un groupe désactivé est masqué pour tout le monde ; rien n'est supprimé et vous pouvez le réactiver."}</p>
            {group.disabled ? (ownerCanReactivate(group.myRole, group.disabled, group.disabledByStaff) ? <ActionButton className="mt-2 h-9 px-4 text-xs" disabled={busy} onClick={() => void setDisabled(false)}>Réactiver le groupe</ActionButton> : null)
              : <button type="button" disabled={busy} className={`${small} mt-2`} onClick={() => void setDisabled(true)}>Désactiver le groupe</button>}
          </div>
          <div>
            <h3 className="text-sm font-bold text-destructive">Supprimer le groupe</h3>
            <p className="mt-1 text-xs text-muted-foreground">Définitif : le groupe, ses membres et toutes ses publications sont supprimés. Retapez le nom du groupe pour confirmer.</p>
            <label className="block"><span className="sr-only">Nom du groupe pour confirmer la suppression</span>
              <input value={typed} onChange={(event) => setTyped(event.target.value)} placeholder={group.name} className={field} />
            </label>
            <button type="button" disabled={busy || !transferNameMatches(typed, group.name)} className={`${small} mt-2 border-destructive text-destructive`} onClick={() => void remove()}>Supprimer définitivement</button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
