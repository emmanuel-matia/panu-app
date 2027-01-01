import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Users } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/common/EmptyState";
import { supabase } from "@/integrations/supabase/client";
import { membersLabel } from "@/lib/group-rules";

const card = "rounded-2xl border border-border bg-surface p-4";
const btn = "inline-flex h-9 items-center justify-center gap-1 rounded-full border border-border px-3 text-xs font-semibold text-surface-foreground hover:bg-muted disabled:opacity-50";

/** Supervision des groupes : liste réelle, désactivation et réactivation avec motif (inscrites au journal par la base). */
export function GroupsAdminPanel({ canDisable }: { canDisable: boolean }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => { const timer = setTimeout(() => setQ(search.trim()), 300); return () => clearTimeout(timer); }, [search]);
  const list = useQuery({
    queryKey: ["admin", "groups", q],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_list_groups", q ? { _q: q } : {});
      if (error) throw new Error("Impossible de charger les groupes.");
      return data ?? [];
    },
  });
  const toggle = useMutation({
    mutationFn: async (v: { id: string; disabled: boolean; reason?: string }) => {
      const { error } = await supabase.rpc("admin_set_group_disabled", { _group: v.id, _disabled: v.disabled, ...(v.reason ? { _reason: v.reason } : {}) });
      if (error) throw new Error(error.message.includes("fondateur") ? "Le groupe du fondateur ne peut pas être modifié." : "Action refusée.");
    },
    onSuccess: async (_d, v) => {
      toast.success(v.disabled ? "Groupe désactivé" : "Groupe réactivé");
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["admin"] }), queryClient.invalidateQueries({ queryKey: ["group"] }), queryClient.invalidateQueries({ queryKey: ["groups"] })]);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="sr-only">Rechercher un groupe ou son propriétaire</span>
        <input value={search} maxLength={80} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher un groupe ou son propriétaire"
          className="h-10 w-full rounded-full border border-border bg-background px-4 text-sm text-foreground placeholder:text-muted-foreground" />
      </label>
      {list.isPending ? <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface" />
        : list.isError ? <p role="alert" className="text-sm text-destructive">{list.error.message}</p>
        : list.data.length === 0 ? <EmptyState icon={Users} title="Aucun groupe" description={q ? "Aucun groupe ne correspond à cette recherche." : "Les groupes créés par les membres apparaîtront ici."} />
        : (
          <ul className="space-y-2">
            {list.data.map((g) => (
              <li key={g.id} className={card}>
                <p className="text-sm font-semibold break-words text-foreground">{g.name}
                  {g.disabled_at ? <span className="ml-2 rounded-full bg-destructive/15 px-2 py-0.5 text-[0.6875rem] font-semibold text-destructive">{g.disabled_by_staff ? "Désactivé par PANU" : "Désactivé par son propriétaire"}</span> : null}
                </p>
                <p className="text-xs text-muted-foreground">
                  {g.privacy === "private" ? "Privé" : "Public"} · {g.category} · {membersLabel(g.members_count)} · {g.posts_count} publication{g.posts_count > 1 ? "s" : ""}
                  {g.owner_username ? ` · propriétaire @${g.owner_username}` : ""} · créé le {new Date(g.created_at).toLocaleDateString("fr-FR")}
                </p>
                {g.open_reports > 0 ? <p className="mt-1 text-xs font-semibold text-destructive">{g.open_reports} signalement{g.open_reports > 1 ? "s" : ""} en attente</p> : null}
                {g.disabled_reason ? <p className="mt-1 text-xs text-surface-foreground">Motif : {g.disabled_reason}</p> : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link to="/communautes/$groupId" params={{ groupId: g.id }} className={btn}>Voir le groupe</Link>
                  {canDisable && !g.disabled_at ? (
                    <button type="button" disabled={toggle.isPending} className={`${btn} text-destructive`} onClick={() => {
                      const reason = window.prompt("Motif de la désactivation (obligatoire) :")?.trim();
                      if (reason) toggle.mutate({ id: g.id, disabled: true, reason });
                    }}>Désactiver</button>
                  ) : null}
                  {canDisable && g.disabled_at ? (
                    <button type="button" disabled={toggle.isPending} className={btn} onClick={() => { if (window.confirm(`Réactiver le groupe « ${g.name} » ?`)) toggle.mutate({ id: g.id, disabled: false }); }}>Réactiver</button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
