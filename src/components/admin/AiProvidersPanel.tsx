import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDown, ArrowUp, CheckCircle2, KeyRound, Loader2, XCircle } from "lucide-react";
import { toast } from "sonner";

import { getAiAdminState, setAiProviderEnabled, setAiRoute, testAiProviders, type AiAdminState } from "@/lib/ai-admin.functions";
import {
  AI_CAPABILITIES,
  AI_CAPABILITY_LABELS,
  AI_PROVIDER_CAPABILITIES,
  AI_PROVIDER_KEYS,
  AI_PROVIDER_LABELS,
  AI_PROVIDERS,
  fullOrder,
  moveProvider,
  type AiCapability,
  type AiProviderId,
} from "@/lib/ai-routing-rules";

const card = "rounded-2xl border border-border bg-surface p-4";
const btn = "inline-flex h-9 items-center justify-center gap-1 rounded-full border border-border px-3 text-xs font-semibold text-surface-foreground hover:bg-muted disabled:opacity-50";
const dateFmt = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—");
const message = (e: unknown) => (e instanceof Error ? e.message : "Action impossible. Réessayez.");

/** Gestion centralisée des fournisseurs IA : clés, état, tests réels, erreurs, consommation et priorités. Fondateur seulement. */
export function AiProvidersPanel() {
  const queryClient = useQueryClient();
  const load = useServerFn(getAiAdminState);
  const test = useServerFn(testAiProviders);
  const toggle = useServerFn(setAiProviderEnabled);
  const route = useServerFn(setAiRoute);
  const q = useQuery({ queryKey: ["admin", "ai-providers"], queryFn: () => load() });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin", "ai-providers"] });

  const runTest = useMutation({
    mutationFn: (provider?: AiProviderId) => test({ data: provider ? { provider } : {} }),
    onSuccess: () => { toast.success("Tests terminés."); void refresh(); },
    onError: (e) => toast.error(message(e)),
  });
  const setEnabled = useMutation({
    mutationFn: (v: { provider: AiProviderId; enabled: boolean }) => toggle({ data: v }),
    onSuccess: (_, v) => { toast.success(`${AI_PROVIDER_LABELS[v.provider]} ${v.enabled ? "activé" : "désactivé"}.`); void refresh(); },
    onError: (e) => toast.error(message(e)),
  });
  const saveRoute = useMutation({
    mutationFn: (v: { capability: AiCapability; order: AiProviderId[] }) => route({ data: v }),
    onSuccess: () => { toast.success("Priorité enregistrée."); void refresh(); },
    onError: (e) => toast.error(message(e)),
  });

  if (q.isPending) return <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  if (q.isError) return <p className={`${card} text-sm text-destructive`}>L'état des fournisseurs IA ne peut pas être chargé pour l'instant.</p>;
  const state: AiAdminState = q.data;
  const enabled = Object.fromEntries(state.providers.map((p) => [p.provider, p.enabled])) as Record<string, boolean>;

  return (
    <section aria-labelledby="ai-providers-title" className="space-y-3">
      <div className={card}>
        <h2 id="ai-providers-title" className="text-sm font-semibold text-foreground">Fournisseurs IA</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          PANU essaie les fournisseurs actifs dans l'ordre de priorité et passe au suivant en cas de panne. Un fournisseur désactivé n'est jamais appelé ; sa clé reste enregistrée. Les clés ne sont jamais affichées : seul leur nom et leur présence apparaissent ici.
        </p>
        <button type="button" className={`${btn} mt-3`} disabled={runTest.isPending} onClick={() => runTest.mutate(undefined)}>
          {runTest.isPending ? <Loader2 className="size-3.5 animate-spin" /> : null} Tester toutes les connexions
        </button>
      </div>

      <ul className="space-y-2">
        {AI_PROVIDERS.map((p) => {
          const check = state.checks[p];
          const on = enabled[p] !== false;
          const usage = state.usage.filter((u) => u.provider === p);
          const ok = usage.reduce((n, u) => n + Number(u.ok), 0);
          const failed = usage.reduce((n, u) => n + Number(u.failed), 0);
          return (
            <li key={p} className={card}>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">{AI_PROVIDER_LABELS[p]}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <KeyRound className="size-3 shrink-0" />
                    <span className="min-w-0 break-all">{AI_PROVIDER_KEYS[p].join(" ou ")} : {state.keys[p] ? "clé enregistrée" : "aucune clé"}</span>
                  </p>
                </div>
                <label className="flex shrink-0 items-center gap-2 text-xs font-semibold text-foreground">
                  <input
                    type="checkbox"
                    className="size-5 accent-[var(--primary)]"
                    checked={on}
                    disabled={setEnabled.isPending}
                    onChange={(e) => setEnabled.mutate({ provider: p, enabled: e.target.checked })}
                    aria-label={`Activer ${AI_PROVIDER_LABELS[p]}`}
                  />
                  {on ? "Actif" : "Désactivé"}
                </label>
              </div>

              <ul className="mt-3 space-y-1">
                {AI_PROVIDER_CAPABILITIES[p].map((c) => {
                  const last = state.last.find((l) => l.provider === p && l.capability === c);
                  return (
                    <li key={c} className="text-xs leading-relaxed text-surface-foreground">
                      <span className="font-semibold text-foreground">{AI_CAPABILITY_LABELS[c]} : </span>
                      {!last ? (
                        <span className="text-muted-foreground">jamais essayé depuis l'installation du moteur</span>
                      ) : last.ok ? (
                        <span>fonctionne (dernier appel réussi le {dateFmt(last.created_at)})</span>
                      ) : (
                        <span className="text-destructive">dernier appel en échec le {dateFmt(last.created_at)} — {last.message}</span>
                      )}
                    </li>
                  );
                })}
              </ul>

              <div className="mt-3 rounded-xl bg-muted/50 p-3 text-xs leading-relaxed">
                {check ? (
                  <>
                    <p className="flex items-start gap-1.5 text-foreground">
                      {check.ok ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-accent" /> : <XCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />}
                      <span className="min-w-0 break-words">{check.summary}</span>
                    </p>
                    {check.details.balance ? <p className="mt-1 text-muted-foreground">Solde / quota : {check.details.balance}</p> : null}
                    <p className="mt-1 text-muted-foreground">Testé le {dateFmt(check.checked_at)}</p>
                    {check.details.models && Object.keys(check.details.models).length > 0 ? (
                      <details className="mt-2">
                        <summary className="cursor-pointer font-semibold text-foreground">Modèles accessibles avec cette clé</summary>
                        {Object.entries(check.details.models).map(([label, names]) => (
                          <p key={label} className="mt-1 break-words text-muted-foreground"><span className="font-semibold text-foreground">{label} ({names.length}) : </span>{names.join(", ")}</p>
                        ))}
                      </details>
                    ) : null}
                  </>
                ) : (
                  <p className="text-muted-foreground">Connexion jamais testée.</p>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" className={btn} disabled={runTest.isPending} onClick={() => runTest.mutate(p)}>Tester</button>
                <p className="text-xs text-muted-foreground">7 derniers jours : {ok} réussite{ok > 1 ? "s" : ""}, {failed} échec{failed > 1 ? "s" : ""}</p>
              </div>
            </li>
          );
        })}
      </ul>

      <div className={card}>
        <h3 className="text-sm font-semibold text-foreground">Priorités de routage</h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Pour chaque type de demande, le premier fournisseur actif de la liste est essayé d'abord. Utilisez les flèches pour changer l'ordre.</p>
        <div className="mt-3 space-y-4">
          {AI_CAPABILITIES.map((c) => {
            const order = fullOrder(c, state.routing[c]);
            return (
              <div key={c}>
                <p className="text-xs font-semibold text-foreground">{AI_CAPABILITY_LABELS[c]}</p>
                <ol className="mt-1 space-y-1">
                  {order.map((p, i) => (
                    <li key={p} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-border px-3 py-1.5">
                      <span className={`min-w-0 truncate text-xs ${enabled[p] === false || !state.keys[p] ? "text-muted-foreground line-through" : "text-foreground"}`}>
                        {i + 1}. {AI_PROVIDER_LABELS[p]}{enabled[p] === false ? " (désactivé)" : !state.keys[p] ? " (sans clé)" : ""}
                      </span>
                      <span className="flex shrink-0 gap-1">
                        <button type="button" className={`${btn} size-9 px-0`} aria-label={`Monter ${AI_PROVIDER_LABELS[p]} pour ${AI_CAPABILITY_LABELS[c]}`} disabled={i === 0 || saveRoute.isPending} onClick={() => saveRoute.mutate({ capability: c, order: moveProvider(order, p, -1) })}><ArrowUp className="size-3.5" /></button>
                        <button type="button" className={`${btn} size-9 px-0`} aria-label={`Descendre ${AI_PROVIDER_LABELS[p]} pour ${AI_CAPABILITY_LABELS[c]}`} disabled={i === order.length - 1 || saveRoute.isPending} onClick={() => saveRoute.mutate({ capability: c, order: moveProvider(order, p, 1) })}><ArrowDown className="size-3.5" /></button>
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            );
          })}
        </div>
      </div>

      <div className={card}>
        <h3 className="text-sm font-semibold text-foreground">Dernières erreurs</h3>
        {state.errors.length === 0 ? (
          <p className="mt-1 text-xs text-muted-foreground">Aucune erreur enregistrée.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {state.errors.map((e, i) => (
              <li key={`${e.created_at}-${i}`} className="text-xs leading-relaxed">
                <span className="font-semibold text-foreground">{AI_PROVIDER_LABELS[e.provider as AiProviderId] ?? e.provider} · {AI_CAPABILITY_LABELS[e.capability as AiCapability] ?? e.capability}</span>
                <span className="text-muted-foreground"> · {dateFmt(e.created_at)}</span>
                <p className="break-words text-surface-foreground">{e.message}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={card}>
        <h3 className="text-sm font-semibold text-foreground">Clés enregistrées mais non reliées au moteur</h3>
        <ul className="mt-2 space-y-1 text-xs text-surface-foreground">
          {state.unlinked.map((k) => (
            <li key={k.name}><span className="font-semibold text-foreground">{k.service}</span> ({k.name}) : {k.present ? "clé enregistrée, aucun outil PANU ne l'utilise encore" : "aucune clé"}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
