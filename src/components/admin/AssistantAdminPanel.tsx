import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { getAssistantAdminState, setAssistantSettings } from "@/lib/assistant-admin.functions";
import type { AssistantModelTier } from "@/lib/assistant-rules";

const card = "rounded-2xl border border-border bg-surface p-4";
const btn = "inline-flex h-10 items-center justify-center gap-1 rounded-full border border-border px-4 text-xs font-semibold text-surface-foreground hover:bg-muted disabled:opacity-50";
const input = "h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground";
const n = (v: number) => Number(v).toLocaleString("fr-FR");

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className={card}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-xl font-bold text-foreground">{value}</p>
      {note ? <p className="mt-0.5 text-[0.6875rem] text-muted-foreground">{note}</p> : null}
    </div>
  );
}

/** PANU Assistant IA : ouverture, limites d'usage, modèle et consommation réelle. Fondateur seulement (contrôlé par la base). */
export function AssistantAdminPanel() {
  const queryClient = useQueryClient();
  const load = useServerFn(getAssistantAdminState);
  const save = useServerFn(setAssistantSettings);
  const q = useQuery({ queryKey: ["admin", "assistant"], queryFn: () => load() });
  const [hourly, setHourly] = useState("");
  const [daily, setDaily] = useState("");
  const [tier, setTier] = useState<AssistantModelTier>("rapide");
  const settings = q.data?.settings;
  useEffect(() => {
    if (!settings) return;
    setHourly(String(settings.hourly_limit));
    setDaily(String(settings.daily_limit));
    setTier(settings.model_tier);
  }, [settings]);

  const update = useMutation({
    mutationFn: (v: { enabled: boolean; hourlyLimit: number; dailyLimit: number; modelTier: AssistantModelTier }) => save({ data: v }),
    onSuccess: async () => {
      toast.success("Réglages enregistrés.");
      await queryClient.invalidateQueries({ queryKey: ["admin", "assistant"] });
      await queryClient.invalidateQueries({ queryKey: ["assistant", "status"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Action impossible. Réessayez."),
  });

  if (q.isPending) return <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  if (q.isError || !settings) return <p className={`${card} text-sm text-destructive`}>L'état de PANU Assistant IA ne peut pas être chargé pour l'instant.</p>;
  const { stats, by_provider: providers, by_day: days } = q.data;
  const h = Number(hourly), d = Number(daily);
  const valid = Number.isInteger(h) && Number.isInteger(d) && h >= 1 && h <= 1000 && d >= h && d <= 5000;

  return (
    <section aria-label="PANU Assistant IA" className="space-y-3">
      <div className={card}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">Assistant {settings.enabled ? "ouvert aux membres" : "fermé"}</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Service gratuit pour les membres, séparé du Studio IA : aucune question, dictée ou écoute ne débite leurs crédits. Le coût des fournisseurs IA est porté par PANU. Fermé, le bouton flottant disparaît et aucune demande n'est envoyée aux fournisseurs.
            </p>
          </div>
          <button type="button" className={btn} disabled={update.isPending}
            onClick={() => update.mutate({ enabled: !settings.enabled, hourlyLimit: settings.hourly_limit, dailyLimit: settings.daily_limit, modelTier: settings.model_tier })}>
            {settings.enabled ? "Désactiver" : "Activer"}
          </button>
        </div>
      </div>

      <form className={`${card} space-y-3`} onSubmit={(e) => { e.preventDefault(); if (valid) update.mutate({ enabled: settings.enabled, hourlyLimit: h, dailyLimit: d, modelTier: tier }); }}>
        <h3 className="text-sm font-semibold text-foreground">Contrôle des coûts et protection contre les abus</h3>
        <p className="text-xs leading-relaxed text-muted-foreground">Nombre maximal de demandes (questions, dictées, écoutes) qu'un même membre peut faire. Au-delà, l'assistant lui demande de patienter ; rien n'est envoyé aux fournisseurs.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-xs font-semibold text-foreground">Par heure
            <input className={`${input} mt-1`} inputMode="numeric" value={hourly} onChange={(e) => setHourly(e.target.value.replace(/\D/g, "").slice(0, 4))} />
          </label>
          <label className="block text-xs font-semibold text-foreground">Par jour (24 h)
            <input className={`${input} mt-1`} inputMode="numeric" value={daily} onChange={(e) => setDaily(e.target.value.replace(/\D/g, "").slice(0, 4))} />
          </label>
          <label className="block text-xs font-semibold text-foreground">Modèle Google Gemini essayé d'abord
            <select className={`${input} mt-1`} value={tier} onChange={(e) => setTier(e.target.value === "complet" ? "complet" : "rapide")}>
              <option value="rapide">Rapide (le moins coûteux)</option>
              <option value="complet">Complet (réponses plus poussées)</option>
            </select>
          </label>
        </div>
        {valid ? null : <p className="text-xs text-destructive">Par heure : de 1 à 1 000. Par jour : au moins la limite par heure, 5 000 au plus.</p>}
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className={btn} disabled={!valid || update.isPending}>{update.isPending ? <Loader2 className="size-3.5 animate-spin" /> : null} Enregistrer</button>
          <Link to="/admin" search={{ onglet: "ia" }} className={btn}>Fournisseurs et priorités</Link>
        </div>
        <p className="text-[0.6875rem] leading-relaxed text-muted-foreground">Le fournisseur qui répond et son ordre de secours se règlent dans « Fournisseurs IA », ligne « Texte et assistant » (et « Voix off » pour l'écoute).</p>
      </form>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Stat label="Membres actifs · 24 h" value={n(stats.users_24h)} />
        <Stat label="Membres actifs · 7 jours" value={n(stats.users_7d)} />
        <Stat label="Membres actifs · 30 jours" value={n(stats.users_30d)} />
        <Stat label="Conversations enregistrées" value={n(stats.conversations_total)} note={`${n(stats.conversations_7d)} ouvertes en 7 jours · ${n(stats.members_total)} membres`} />
        <Stat label="Réponses depuis l'ouverture" value={n(stats.replies_total)} />
        <Stat label="Demandes · 24 h" value={n(stats.requests_24h)} note={`${n(stats.requests_7d)} en 7 jours · ${n(stats.requests_30d)} en 30 jours`} />
        <Stat label="Demandes sans réponse · 7 jours" value={n(stats.failed_7d)} />
        <Stat label="Texte envoyé · 30 jours" value={`${n(stats.chars_in_30d)} car.`} />
        <Stat label="Texte reçu · 30 jours" value={`${n(stats.chars_out_30d)} car.`} />
      </div>

      <div className={card}>
        <h3 className="text-sm font-semibold text-foreground">Consommation par fournisseur · 30 jours</h3>
        {providers.length === 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">Aucune demande suivie pour l'instant.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border text-sm">
            {providers.map((p) => (
              <li key={p.provider} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-2">
                <span className="min-w-0 truncate text-foreground">{p.provider || "Fournisseur non précisé"}</span>
                <span className="text-xs text-muted-foreground">{n(p.replies)} réponses · {n(p.chars_in)} car. envoyés · {n(p.chars_out)} reçus</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-[0.6875rem] leading-relaxed text-muted-foreground">
          {stats.since ? `Suivi détaillé depuis le ${new Date(stats.since).toLocaleDateString("fr-FR")}. ` : "Le suivi détaillé commence avec la première demande. "}
          Les montants facturés n'apparaissent pas ici : les fournisseurs ne les transmettent pas à PANU. Ils se lisent sur le compte de chaque fournisseur ; les volumes ci-dessus permettent de les rapprocher.
        </p>
      </div>

      {days.length > 0 ? (
        <div className={card}>
          <h3 className="text-sm font-semibold text-foreground">Activité par jour · 14 jours</h3>
          <ul className="mt-2 divide-y divide-border text-sm">
            {days.map((day) => (
              <li key={day.day} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-1.5">
                <span className="text-foreground">{new Date(`${day.day}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" })}</span>
                <span className="text-xs text-muted-foreground">{n(day.requests)} demandes · {n(day.users)} membres</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
