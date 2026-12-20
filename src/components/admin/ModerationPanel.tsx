import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/common/EmptyState";
import { supabase } from "@/integrations/supabase/client";
import { removePostAsStaff } from "@/lib/admin.functions";
import { KIND_LABELS, STOP_TEXT, categoryLabel, type ModerationKind } from "@/lib/moderation-rules";
import { runModerationNow } from "@/lib/moderation.functions";

const card = "rounded-2xl border border-border bg-surface p-4";
const btn = "inline-flex h-9 items-center justify-center gap-1 rounded-full border border-border px-3 text-xs font-semibold text-surface-foreground hover:bg-muted disabled:opacity-50";
const dateFmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—");

/** Alerts raised by the automatic analysis. A person decides; nothing is removed automatically. */
export function ModerationPanel() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<"open" | "all">("open");
  const run = useServerFn(runModerationNow);
  const remove = useServerFn(removePostAsStaff);
  const q = useQuery({
    queryKey: ["admin", "moderation", status],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_list_moderation_flags", { _status: status });
      if (error) throw error;
      return data ?? [];
    },
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin"] });
  const analyse = useMutation({
    mutationFn: () => run(),
    onSuccess: async (r) => {
      const summary = `${r.checked} contenu(s) analysé(s), ${r.flagged} alerte(s), ${r.waiting} en attente.`;
      if (r.stop === "none") toast.success(summary); else toast.error(`${STOP_TEXT[r.stop]} ${summary}`);
      await refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const resolve = useMutation({
    mutationFn: async (v: { id: string; status: "confirmed" | "dismissed" }) => {
      const { error } = await supabase.rpc("admin_resolve_moderation_flag", { _id: v.id, _status: v.status });
      if (error) throw error;
    },
    onSuccess: async () => { toast.success("Alerte mise à jour"); await refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const removePost = useMutation({
    mutationFn: async (v: { id: string; postId: string }) => {
      await remove({ data: { postId: v.postId, reason: "Alerte de modération confirmée" } });
      const { error } = await supabase.rpc("admin_resolve_moderation_flag", { _id: v.id, _status: "confirmed" });
      if (error) throw error;
    },
    onSuccess: async () => { toast.success("Publication supprimée"); await refresh(); await queryClient.invalidateQueries({ queryKey: ["posts"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <section aria-labelledby="moderation-title" className="space-y-3">
      <CustomCategoriesReview />
      <div className={card}>
        <h2 id="moderation-title" className="text-sm font-semibold text-foreground">Modération automatique</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Publications, commentaires, stories, profils et messages de direct sont analysés chaque heure. Une vidéo est analysée par son titre, sa description et son image de couverture. Les messages privés ne sont jamais analysés. Rien n'est supprimé sans votre décision.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={btn} disabled={analyse.isPending} onClick={() => analyse.mutate()}>
            {analyse.isPending ? <Loader2 className="size-3.5 animate-spin" /> : null} Analyser maintenant
          </button>
          {(["open", "all"] as const).map((s) => (
            <button key={s} type="button" onClick={() => setStatus(s)} aria-pressed={status === s} className={`${btn} ${status === s ? "bg-muted" : ""}`}>
              {s === "open" ? "Alertes en attente" : "Toutes les alertes"}
            </button>
          ))}
        </div>
      </div>
      {q.isPending ? (
        <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
      ) : q.isError ? (
        <p className={`${card} text-sm text-destructive`}>Les alertes ne peuvent pas être chargées pour l'instant.</p>
      ) : q.data.length === 0 ? (
        <EmptyState icon={ShieldCheck} title="Aucune alerte" description="Les contenus jugés à risque par l'analyse automatique apparaîtront ici." />
      ) : (
        <ul className="space-y-2">
          {q.data.map((f) => (
            <li key={f.id} className={card}>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                <p className="min-w-0 text-sm font-semibold text-foreground">
                  {KIND_LABELS[f.target_kind as ModerationKind] ?? f.target_kind} · @{f.author_username ?? "compte supprimé"}
                </p>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[0.625rem] font-bold ${f.severity === "high" ? "bg-destructive text-destructive-foreground" : "bg-muted text-foreground"}`}>
                  {f.severity === "high" ? "Grave" : "À relire"}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {f.categories.map(categoryLabel).join(", ")} · indice {Math.round(f.top_score * 100)} % · {dateFmt(f.created_at)}
              </p>
              {f.excerpt ? <p className="mt-1 break-words text-sm text-surface-foreground">« {f.excerpt} »</p> : null}
              {f.status !== "open" ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  {f.status === "confirmed" ? "Confirmée" : "Rejetée"} par @{f.handled_by_username ?? "?"} le {dateFmt(f.handled_at)}
                </p>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  {f.post_id ? <Link to="/p/$postId" params={{ postId: f.post_id }} className={btn}>Voir</Link> : null}
                  {f.target_kind === "post" && f.post_id ? (
                    <button type="button" disabled={removePost.isPending} className={`${btn} text-destructive`}
                      onClick={() => { if (window.confirm("Supprimer cette publication ?")) removePost.mutate({ id: f.id, postId: f.post_id! }); }}>
                      Supprimer la publication
                    </button>
                  ) : null}
                  <button type="button" disabled={resolve.isPending} className={btn} onClick={() => resolve.mutate({ id: f.id, status: "confirmed" })}>Confirmer</button>
                  <button type="button" disabled={resolve.isPending} className={btn} onClick={() => resolve.mutate({ id: f.id, status: "dismissed" })}>Rejeter</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Catégories de profil proposées par les membres : rien n'apparaît sur un profil avant une décision. */
function CustomCategoriesReview() {
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: ["admin", "custom-categories"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_list_custom_categories");
      if (error) throw error;
      return data ?? [];
    },
  });
  const review = useMutation({
    mutationFn: async (v: { user: string; approve: boolean }) => {
      const { error } = await supabase.rpc("admin_review_custom_category", { _user: v.user, _approve: v.approve });
      if (error) throw error;
    },
    onSuccess: async (_, v) => {
      toast.success(v.approve ? "Catégorie acceptée" : "Catégorie refusée");
      await queryClient.invalidateQueries({ queryKey: ["admin", "custom-categories"] });
      await queryClient.invalidateQueries({ queryKey: ["public-profile"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (q.isPending || q.isError) return null;
  return (
    <div className={card}>
      <h2 className="text-sm font-semibold text-foreground">Catégories personnalisées à valider</h2>
      {q.data.length === 0 ? (
        <p className="mt-1 text-xs text-muted-foreground">Aucune catégorie personnalisée en attente.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {q.data.map((row) => (
            <li key={row.user_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <p className="min-w-0 text-sm text-surface-foreground">
                <span className="block truncate font-semibold text-foreground">« {row.custom_category} »</span>
                <span className="block truncate text-xs text-muted-foreground">{row.display_name} · @{row.username}</span>
              </p>
              <span className="flex gap-2">
                <button type="button" disabled={review.isPending} className={btn} onClick={() => review.mutate({ user: row.user_id, approve: true })}>Accepter</button>
                <button type="button" disabled={review.isPending} className={btn} onClick={() => review.mutate({ user: row.user_id, approve: false })}>Refuser</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
