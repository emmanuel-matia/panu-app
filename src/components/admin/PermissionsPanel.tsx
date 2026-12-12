import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { useStepUp } from "@/components/security/StepUp";
import { supabase } from "@/integrations/supabase/client";
import { ADMIN_PERMISSIONS, parsePermissions, type AdminPermission } from "@/lib/admin-rules";
import { isStepUpRequiredError } from "@/lib/passkey-rules";

type Admin = { id: string; username: string; display_name: string; role: string };

function AdminCard({ admin, initial }: { admin: Admin; initial: AdminPermission[] }) {
  const queryClient = useQueryClient();
  const stepUp = useStepUp();
  const [picked, setPicked] = useState<AdminPermission[]>(initial);
  const save = useMutation({
    mutationFn: async (perms: AdminPermission[]) => {
      const { error } = await supabase.rpc("admin_set_permissions", { _target: admin.id, _perms: perms });
      if (error) throw error;
    },
    onSuccess: async (_d, perms) => {
      toast.success(perms.length ? "Permissions enregistrées" : "Accès suspendu");
      setPicked(perms);
      await queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (e: Error, perms) => {
      if (isStepUpRequiredError(e.message)) stepUp.request(() => save.mutate(perms));
      else toast.error(e.message);
    },
  });
  const changed = picked.length !== initial.length || picked.some((p) => !initial.includes(p));
  return (
    <li className="rounded-2xl border border-border bg-surface p-4">
      {stepUp.dialog}
      <p className="text-sm font-semibold text-foreground">{admin.display_name} <span className="font-normal text-muted-foreground">@{admin.username}</span></p>
      <p className="text-xs text-muted-foreground">{initial.length === 0 ? "Accès suspendu : aucune permission." : `${initial.length} permission(s) accordée(s).`}</p>
      <fieldset className="mt-2 grid gap-1.5 sm:grid-cols-2">
        <legend className="sr-only">Permissions de @{admin.username}</legend>
        {ADMIN_PERMISSIONS.map((p) => (
          <label key={p.value} className="flex items-start gap-2 text-sm text-foreground">
            <input type="checkbox" className="mt-1" checked={picked.includes(p.value)} onChange={(e) => setPicked(e.target.checked ? [...picked, p.value] : picked.filter((x) => x !== p.value))} />
            {p.label}
          </label>
        ))}
      </fieldset>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={!changed || save.isPending} onClick={() => save.mutate(picked)} className="inline-flex h-9 items-center rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground disabled:opacity-50">Enregistrer les permissions</button>
        <button type="button" disabled={initial.length === 0 || save.isPending} onClick={() => save.mutate([])} className="inline-flex h-9 items-center rounded-full border border-border px-4 text-xs font-semibold text-destructive disabled:opacity-50">Suspendre l'accès</button>
      </div>
    </li>
  );
}

/** Fondateur seul : ce que chaque administrateur a le droit de faire. La base applique ces choix. */
export function PermissionsPanel() {
  const q = useQuery({
    queryKey: ["admin", "permissions"],
    queryFn: async () => {
      const [admins, perms] = await Promise.all([supabase.rpc("admin_list_admins"), supabase.rpc("admin_list_permissions")]);
      if (admins.error) throw admins.error;
      if (perms.error) throw perms.error;
      const byUser = new Map((perms.data ?? []).map((r) => [r.user_id, parsePermissions(r.permissions)]));
      return ((admins.data ?? []) as Admin[]).filter((a) => a.role !== "founder").map((a) => ({ admin: a, permissions: byUser.get(a.id) ?? [] }));
    },
  });
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-foreground">Permissions des administrateurs</h2>
      <p className="text-xs text-muted-foreground">Un administrateur ne peut agir que dans les domaines cochés ici. Les Coins, cadeaux, achats, revenus, retraits, commissions, pays de monétisation et rôles restent réservés au fondateur : aucune permission ne les ouvre.</p>
      {q.isPending ? <div className="flex justify-center py-6"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
        : q.isError ? <p role="alert" className="text-sm text-destructive">{q.error.message}</p>
        : q.data.length === 0 ? <p className="text-sm text-muted-foreground">Aucun administrateur pour l'instant.</p>
        : <ul className="space-y-3">{q.data.map((r) => <AdminCard key={`${r.admin.id}:${r.permissions.join(",")}`} admin={r.admin} initial={r.permissions} />)}</ul>}
    </section>
  );
}
