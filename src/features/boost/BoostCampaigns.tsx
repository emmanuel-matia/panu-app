import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowUpRight, Pause, Play, Square } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { controlBoost, type getBoost } from "@/lib/boost.functions";
import { BOOST_BUCKETS, BOOST_PLACEMENTS, boostActions, boostBucket, boostLabel, findObjective, type BoostBucket } from "@/lib/boost-rules";
import { formatCoinPrice } from "@/lib/coins-rules";
import { findCountry } from "@/lib/countries";
import { cn } from "@/lib/utils";

type BoostData = Awaited<ReturnType<typeof getBoost>>;
const ACTION = { pause: ["Suspendre", Pause, "Campagne suspendue"], resume: ["Reprendre", Play, "Campagne reprise"], stop: ["Arrêter", Square, "Campagne arrêtée"] } as const;

/** Mes campagnes publicitaires : état réel de chaque campagne, classé par liste, avec pause, reprise et arrêt. */
export function BoostCampaigns({ data, onVerify, verifying }: { data: BoostData; onVerify: (id: string) => void; verifying: boolean }) {
  const cache = useQueryClient();
  const run = useServerFn(controlBoost);
  const now = Date.now();
  const bucketOf = (c: BoostData["campaigns"][number]) => boostBucket(c.status, c.startsAt, c.endsAt, now);
  const count = (b: BoostBucket) => data.campaigns.filter((c) => bucketOf(c) === b).length;
  const [tab, setTab] = useState<BoostBucket>(() => BOOST_BUCKETS.find(([b]) => count(b) > 0)?.[0] ?? "active");
  const [stopping, setStopping] = useState<string | null>(null);
  const control = useMutation({ mutationFn: (input: { id: string; action: keyof typeof ACTION }) => run({ data: input }), onSuccess: (_r, input) => { void cache.invalidateQueries({ queryKey: ["boost"] }); setStopping(null); toast.success(ACTION[input.action][2]); }, onError: (e) => toast.error(e.message) });
  const postLabel = (id: string) => data.posts.find((p) => p.id === id)?.label ?? "Publication";
  const rows = data.campaigns.filter((c) => bucketOf(c) === tab);
  const date = (s: string) => new Date(s).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });

  return <section aria-labelledby="boost-list" className="space-y-3">
    <h2 id="boost-list" className="text-lg font-semibold tracking-normal">Mes campagnes publicitaires</h2>
    <div role="tablist" aria-label="État des campagnes" className="flex gap-2 overflow-x-auto pb-1">{BOOST_BUCKETS.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
      className={cn("shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium", tab === id ? "border-accent bg-accent text-accent-foreground" : "border-border text-muted-foreground hover:bg-muted/60")}>{label} · {count(id)}</button>)}</div>
    {rows.length ? <ul className="space-y-3">{rows.map((c) => { const objective = c.config ? findObjective(c.config.resolved) : null; const actions = boostActions(c.status, c.endsAt, now); return <li key={c.id} className="space-y-2 rounded-2xl border border-border bg-surface p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0"><p className="truncate font-semibold text-foreground">{postLabel(c.postId)}</p><p className="truncate text-xs text-muted-foreground">{objective?.label ?? "Campagne Booster"}{c.config ? ` · bouton « ${c.config.cta} »` : ""}</p></div>
        <p className="shrink-0 text-sm font-semibold text-foreground">{formatCoinPrice(c.amountMinor, c.exponent, c.currency)}</p>
      </div>
      <p className={cn("text-xs font-medium", c.status === "active" ? "text-accent" : c.status === "failed" ? "text-destructive" : "text-muted-foreground")}>{boostLabel(c.status, c.startsAt, c.endsAt, now)}{c.test ? " · test" : ""}</p>
      <p className="text-xs text-muted-foreground">{c.countries.length ? c.countries.map((x) => findCountry(x)?.name ?? x).join(", ") : c.config && c.config.audience.type !== "manual" && c.config.audience.type !== "advantage" ? "Audience définie par PANU" : "Tous les pays"} · {c.days} jour{c.days > 1 ? "s" : ""}{c.config ? ` · ${c.config.placements.map((p) => BOOST_PLACEMENTS.find((x) => x.id === p)?.label ?? p).join(", ")}` : ""}</p>
      <p className="text-xs text-muted-foreground">{c.startsAt && c.endsAt ? `Du ${date(c.startsAt)} au ${date(c.endsAt)}` : `Créée le ${date(c.createdAt)}`}</p>
      {["active", "paused", "stopped"].includes(c.status) ? <dl className="grid grid-cols-2 gap-2 border-t border-border pt-2 text-xs">
        <div><dt className="text-muted-foreground">PANU · affichages</dt><dd className="text-foreground">Non mesurés</dd></div>
        <div><dt className="text-muted-foreground">PANU · clics</dt><dd className="text-foreground">Non mesurés</dd></div>
        <div className="col-span-2 text-muted-foreground">La diffusion des publications boostées n’est pas encore ouverte : aucun chiffre n’est affiché tant qu’il n’est pas réel. Plateformes externes : aucune connectée.</div>
      </dl> : null}
      {["pending", "processing"].includes(c.status) ? <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled={verifying} onClick={() => onVerify(c.id)}><ArrowUpRight />Vérifier le paiement</Button>
        {c.resumeUrl ? <Button asChild variant="ghost" size="sm"><a href={c.resumeUrl}>Reprendre le paiement</a></Button> : null}
      </div> : null}
      {actions.length ? <div className="flex flex-wrap gap-2">{actions.map((a) => { const [label, Icon] = ACTION[a]; return <Button key={a} variant={a === "stop" ? "ghost" : "outline"} size="sm" disabled={control.isPending} onClick={() => (a === "stop" ? setStopping(c.id) : control.mutate({ id: c.id, action: a }))}><Icon />{label}</Button>; })}</div> : null}
      {stopping === c.id ? <div role="alertdialog" aria-label="Arrêter la campagne ?" className="space-y-2 rounded-xl border border-destructive p-3">
        <p className="text-sm font-semibold text-foreground">Arrêter définitivement cette campagne ?</p>
        <p className="text-xs leading-relaxed text-muted-foreground">Elle ne pourra plus être reprise et les jours restants ne sont pas remboursés automatiquement. Pour l’interrompre sans la perdre, utilisez « Suspendre ».</p>
        <div className="flex flex-wrap gap-2"><Button variant="destructive" size="sm" disabled={control.isPending} onClick={() => control.mutate({ id: c.id, action: "stop" })}>Arrêter la campagne</Button><Button variant="outline" size="sm" onClick={() => setStopping(null)}>Annuler</Button></div>
      </div> : null}
    </li>; })}</ul> : <p className="py-6 text-center text-sm text-muted-foreground">Aucune campagne dans cette liste.</p>}
  </section>;
}
