import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useStepUp } from "@/components/security/StepUp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getBoostLimits, setBoostLimits } from "@/lib/boost.functions";
import { isStepUpRequiredError } from "@/lib/passkey-rules";

const FIELDS = [["min", "Budget minimum d’une campagne (USD)"], ["max", "Budget maximum d’une campagne (USD)"], ["days", "Durée maximum (jours, 30 au plus)"], ["cpm", "Prix de 1 000 affichages (USD)"]] as const;
type Form = Record<(typeof FIELDS)[number][0], string>;

/** Espace Fondateur : limites et tarif de diffusion de Booster. La base revérifie le fondateur et la confirmation de sécurité. */
export function BoostLimitsAdmin() {
  const fetchLimits = useServerFn(getBoostLimits);
  const save = useServerFn(setBoostLimits);
  const cache = useQueryClient();
  const stepUp = useStepUp();
  const q = useQuery({ queryKey: ["boost-limits"], queryFn: () => fetchLimits() });
  const [form, setForm] = useState<Form | null>(null);
  useEffect(() => { if (q.data) setForm({ min: String(q.data.minMinor / 100), max: String(q.data.maxMinor / 100), days: String(q.data.maxDays), cpm: String(q.data.cpmMinor / 100) }); }, [q.data]);
  const minor = (v: string) => Math.round(Number(v.replace(",", ".")) * 100);
  const mutation = useMutation({ mutationFn: (f: Form) => save({ data: { minMinor: minor(f.min), maxMinor: minor(f.max), maxDays: Math.round(Number(f.days)), cpmMinor: minor(f.cpm) } }), onSuccess: () => { void cache.invalidateQueries({ queryKey: ["boost-limits"] }); void cache.invalidateQueries({ queryKey: ["boost"] }); toast.success("Réglages Booster enregistrés"); },
    onError: (error, variables) => { if (isStepUpRequiredError(error.message)) stepUp.request(() => mutation.mutate(variables)); else toast.error(error.message.includes("too_small") || error.message.includes("too_big") || error.message.includes("invalid") ? "Valeurs invalides : minimum 1 USD, maximum supérieur au minimum, durée de 1 à 30 jours." : error.message); } });
  return <section className="space-y-3 rounded-2xl border border-border bg-surface p-4" aria-label="Réglages Booster">
    {stepUp.dialog}
    <h3 className="font-semibold text-foreground">Booster · limites et tarif</h3>
    <p className="text-sm leading-relaxed text-muted-foreground">Appliqués à chaque nouvelle campagne. Booster reste en mode test : aucune campagne n’est encore payée en argent réel ni diffusée.</p>
    {form ? <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); mutation.mutate(form); }}>
      {FIELDS.map(([key, label]) => <label key={key} className="grid gap-1.5 text-xs text-muted-foreground"><span>{label}</span><Input inputMode="decimal" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="bg-background text-foreground" /></label>)}
      <Button type="submit" className="w-full" disabled={mutation.isPending}>{mutation.isPending ? "Enregistrement…" : "Enregistrer les réglages Booster"}</Button>
    </form> : <p className="text-sm text-muted-foreground">{q.isError ? "Réglages inaccessibles." : "Chargement…"}</p>}
  </section>;
}
