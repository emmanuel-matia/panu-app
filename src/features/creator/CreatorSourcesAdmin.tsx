import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { useStepUp } from "@/components/security/StepUp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { findCreatorSources, setCreatorSource } from "@/lib/creator.functions";
import { FOUNDER_STATE_LABELS, FOUNDER_STATES, MONETIZATION_SOURCES, type FounderSourceId, type FounderState } from "@/lib/monetization-sources";
import { isStepUpRequiredError } from "@/lib/passkey-rules";
import { cn } from "@/lib/utils";

type Change = { userId: string; source: FounderSourceId; status: FounderState; reason: string };
const ACTIONS: Record<FounderState, string> = { active: "Activer", inactive: "Désactiver", suspended: "Suspendre" };

/** Espace Fondateur : état de chaque source de revenus, compte par compte. La base revérifie le fondateur et la confirmation de sécurité. */
export function CreatorSourcesAdmin() {
  const find = useServerFn(findCreatorSources);
  const save = useServerFn(setCreatorSource);
  const cache = useQueryClient();
  const stepUp = useStepUp();
  const [typed, setTyped] = useState("");
  const [username, setUsername] = useState("");
  const [reason, setReason] = useState("");
  const q = useQuery({ queryKey: ["creator-sources-admin", username], enabled: username.length >= 2, queryFn: () => find({ data: { username } }) });
  const mutation = useMutation({ mutationFn: (c: Change) => save({ data: c }),
    onSuccess: (_d, c) => { void cache.invalidateQueries({ queryKey: ["creator-sources-admin"] }); void cache.invalidateQueries({ queryKey: ["creator-sources"] }); toast.success(`Source ${FOUNDER_STATE_LABELS[c.status].toLowerCase()}`); },
    onError: (error, variables) => { if (isStepUpRequiredError(error.message)) stepUp.request(() => mutation.mutate(variables)); else toast.error(error.message); } });
  return <section className="space-y-3 rounded-2xl border border-border bg-surface p-4" aria-label="Sources de revenus par créateur">
    {stepUp.dialog}
    <h3 className="font-semibold text-foreground">Sources de revenus · par créateur</h3>
    <p className="text-sm leading-relaxed text-muted-foreground">Activez, désactivez, suspendez ou réactivez chaque source pour un compte. Une source coupée ne génère plus de nouveaux gains ; les gains déjà acquis restent. Seuls les cadeaux sur les publications rapportent de l’argent aujourd’hui.</p>
    <form className="grid grid-cols-[minmax(0,1fr)_auto] gap-2" onSubmit={(e) => { e.preventDefault(); setUsername(typed.trim().replace(/^@/, "")); }}>
      <label className="min-w-0"><span className="sr-only">Identifiant du créateur</span><Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Identifiant du créateur" className="bg-background text-foreground" /></label>
      <Button type="submit" disabled={typed.trim().length < 2}>Chercher</Button>
    </form>
    <label className="grid gap-1.5 text-xs text-muted-foreground"><span>Motif (facultatif, inscrit au journal)</span><Input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} className="bg-background text-foreground" /></label>
    {username.length < 2 ? null : q.isPending ? <p className="text-sm text-muted-foreground">Recherche…</p> : q.isError ? <p role="alert" className="text-sm text-destructive">Recherche impossible pour l’instant.</p> : !q.data.length ? <p className="text-sm text-muted-foreground">Aucun compte ne commence par « {username} ».</p> :
      <ul className="space-y-3">{q.data.map((u) => <li key={u.id} className="rounded-xl border border-border p-3">
        <p className="truncate text-sm font-semibold text-foreground">{u.display_name?.trim() || u.username}<span className="ml-1.5 font-normal text-muted-foreground">@{u.username}</span></p>
        <ul className="mt-2 divide-y divide-border">{u.sources.map((s) => { const label = MONETIZATION_SOURCES.find((m) => m.id === s.source)?.label ?? s.source; return <li key={s.source} className="py-2.5">
          <p className="text-sm text-foreground">{label}</p>
          <p className="text-xs text-muted-foreground">État : <b className="text-foreground">{!s.decided && s.status === "inactive" ? "En attente de votre décision" : FOUNDER_STATE_LABELS[s.status]}</b>{!s.decided && s.status === "active" ? " (par défaut)" : ""}</p>
          <div role="group" aria-label={`${label} pour @${u.username}`} className="mt-1.5 flex flex-wrap gap-1.5">
            {FOUNDER_STATES.map((st) => <button key={st} type="button" disabled={mutation.isPending || (s.status === st && s.decided)} onClick={() => mutation.mutate({ userId: u.id, source: s.source, status: st, reason })}
              className={cn("h-9 rounded-full border px-3 text-xs font-semibold disabled:opacity-50", s.status === st ? "border-transparent bg-brand text-primary-foreground" : "border-border text-foreground")}>{s.status === "suspended" && st === "active" ? "Réactiver" : ACTIONS[st]}</button>)}
          </div>
        </li>; })}</ul>
      </li>)}</ul>}
  </section>;
}
