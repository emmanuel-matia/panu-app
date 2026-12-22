import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useStepUp } from "@/components/security/StepUp";
import { getSourceSwitches, setSourceSwitch } from "@/lib/creator.functions";
import { MONETIZATION_SOURCES, type SwitchSourceId } from "@/lib/monetization-sources";
import { isStepUpRequiredError } from "@/lib/passkey-rules";
import { cn } from "@/lib/utils";

type Change = { source: SwitchSourceId; enabled: boolean };

/** ACTIVER / DÉSACTIVER for one source, shown to the founder only; the database re-checks the founder and the security confirmation. */
export function SourceSwitchButtons({ source, label, enabled }: { source: SwitchSourceId; label: string; enabled: boolean }) {
  const save = useServerFn(setSourceSwitch);
  const cache = useQueryClient();
  const stepUp = useStepUp();
  const mutation = useMutation({ mutationFn: (c: Change) => save({ data: c }),
    onSuccess: (data, c) => {
      cache.setQueryData(["source-switches"], data);
      void cache.invalidateQueries({ queryKey: ["creator-sources"] });
      void cache.invalidateQueries({ queryKey: ["creator-sources-admin"] });
      toast.success(c.enabled ? "Source activée" : "Source désactivée");
    },
    onError: (error, variables) => { if (isStepUpRequiredError(error.message)) stepUp.request(() => mutation.mutate(variables)); else toast.error(error.message); } });
  const button = (on: boolean, text: string) => <button type="button" aria-pressed={enabled === on} disabled={mutation.isPending || enabled === on} onClick={() => mutation.mutate({ source, enabled: on })}
    className={cn("h-9 rounded-full border px-4 text-xs font-bold tracking-wide disabled:cursor-default", enabled === on ? (on ? "border-transparent bg-brand text-primary-foreground" : "border-transparent bg-muted text-foreground") : "border-border text-foreground disabled:opacity-50")}>{text}</button>;
  return <div role="group" aria-label={`Contrôle du fondateur · ${label}`} className="mt-2 flex flex-wrap items-center gap-1.5">
    {stepUp.dialog}
    {button(true, "ACTIVER")}
    {button(false, "DÉSACTIVER")}
  </div>;
}

/** Espace Fondateur : l’interrupteur général de chaque source de revenus, pour toute la plateforme. */
export function SourceSwitchesAdmin() {
  const fetch = useServerFn(getSourceSwitches);
  const q = useQuery({ queryKey: ["source-switches"], staleTime: 0, queryFn: () => fetch() });
  return <section className="space-y-3 rounded-2xl border border-border bg-surface p-4" aria-label="Sources de revenus · activation">
    <h3 className="font-semibold text-foreground">Sources de revenus · activation</h3>
    <p className="text-sm leading-relaxed text-muted-foreground">Activez ou désactivez chaque source pour toute la plateforme. Le changement s’applique aussitôt ; une source désactivée ne génère plus de nouveaux gains et les gains déjà acquis restent.</p>
    {q.isPending ? <p className="text-sm text-muted-foreground">Chargement…</p> : q.isError ? <p role="alert" className="text-sm text-destructive">L’état des sources ne peut pas être confirmé pour l’instant.</p> :
      <ul className="divide-y divide-border">{q.data.map((s) => { const label = MONETIZATION_SOURCES.find((m) => m.id === s.source)?.label ?? s.source; return <li key={s.source} className="py-2.5">
        <p className="text-sm text-foreground">{label}</p>
        <p className="text-xs text-muted-foreground">État : <b className="text-foreground">{s.enabled ? "Activée" : "Désactivée"}</b></p>
        <SourceSwitchButtons source={s.source} label={label} enabled={s.enabled} />
      </li>; })}</ul>}
  </section>;
}
