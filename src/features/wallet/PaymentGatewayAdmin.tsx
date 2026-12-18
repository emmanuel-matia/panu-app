import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useStepUp } from "@/components/security/StepUp";
import { OPT_LIVE_PROVIDER } from "@/lib/optgateway-rules";
import { isStepUpRequiredError } from "@/lib/passkey-rules";
import { checkPaymentGatewayKeys, getPaymentGateway, setPaymentGateway, setPaymentTester } from "@/lib/payment-gateway.functions";

const card = "space-y-3 rounded-2xl border border-border bg-surface p-4";
const KIND = { coins: "PANU Coins", boost: "Booster", plans: "Premium / Pro" } as const;
const STATUS: Record<string, string> = { pending: "en attente", processing: "en vérification", succeeded: "réussi", active: "réussi", failed: "échoué", cancelled: "annulé", refunded: "remboursé" };

function Line({ label, ok, yes, no }: { label: string; ok: boolean; yes: string; no: string }) {
  return <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-border py-2 text-sm first:border-t-0">
    <span className="min-w-0 text-foreground">{label}</span>
    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs ${ok ? "border-accent text-accent" : "border-border text-muted-foreground"}`}>{ok ? yes : no}</span>
  </div>;
}

/** Espace Fondateur : mode actif des paiements OPTGateway, autorisation des paiements réels, testeurs. Le serveur et la base revérifient chaque action. */
export function PaymentGatewayAdmin() {
  const fetchState = useServerFn(getPaymentGateway);
  const runCheck = useServerFn(checkPaymentGatewayKeys);
  const saveMode = useServerFn(setPaymentGateway);
  const saveTester = useServerFn(setPaymentTester);
  const cache = useQueryClient();
  const stepUp = useStepUp();
  const [username, setUsername] = useState("");
  const [confirm, setConfirm] = useState<null | { live: boolean; open: boolean; title: string; text: string }>(null);
  const q = useQuery({ queryKey: ["admin", "payment-gateway"], queryFn: () => fetchState() });
  const refresh = () => { void cache.invalidateQueries({ queryKey: ["admin", "payment-gateway"] }); void cache.invalidateQueries({ queryKey: ["panu-coins"] }); void cache.invalidateQueries({ queryKey: ["payment-access"] }); };
  const check = useMutation({ mutationFn: () => runCheck(), onError: (e) => toast.error(e.message) });
  const mode = useMutation({ mutationFn: (input: Parameters<typeof saveMode>[0]) => saveMode(input), onSuccess: (r) => {
    refresh(); toast.success(r.live ? (r.open ? "Paiements réels ouverts aux membres" : "Paiements réels autorisés pour le fondateur seul") : "Retour au mode test");
  }, onError: (error, variables) => { if (isStepUpRequiredError(error.message)) stepUp.request(() => mode.mutate(variables)); else toast.error(error.message); } });
  const tester = useMutation({ mutationFn: (input: Parameters<typeof saveTester>[0]) => saveTester(input), onSuccess: () => { refresh(); setUsername(""); toast.success("Liste des testeurs mise à jour"); },
    onError: (error, variables) => { if (isStepUpRequiredError(error.message)) stepUp.request(() => tester.mutate(variables)); else toast.error(error.message); } });

  if (q.isPending) return <p className="py-10 text-center text-sm text-muted-foreground">Chargement des paiements…</p>;
  if (q.isError || !q.data) return <p role="alert" className="py-6 text-sm text-destructive">État des paiements inaccessible : {q.error?.message}</p>;
  const d = q.data;
  const production = d.mode === "production";
  const total = (provider: string, kind: keyof typeof KIND) => d.counts.filter((c) => c.provider === provider && c.kind === kind);
  return <div className="space-y-4">
    {stepUp.dialog}
    <section className={`rounded-2xl border-2 p-4 ${production ? "border-destructive" : "border-gold"}`} aria-label="Mode actif des paiements">
      <p className="text-xs font-semibold uppercase text-muted-foreground">Mode actif · OPTGateway</p>
      <p data-testid="gateway-mode" className={`font-display text-3xl font-bold ${production ? "text-destructive" : "text-gold"}`}>{production ? "PRODUCTION" : "TEST"}</p>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{production
        ? d.livePublic ? "Paiements réels ouverts à tous les membres pour l’achat de PANU Coins." : "Paiements réels autorisés pour votre compte seulement. Les membres ne voient pas ce moyen de paiement."
        : "Aucun argent réel ne circule. Les essais sont réservés à votre compte et aux testeurs désignés ci-dessous."}</p>
      {d.liveEnabled && !d.liveKey ? <p role="alert" className="mt-2 text-sm text-destructive">Les paiements réels sont autorisés mais la clé de production est absente du serveur : aucun paiement réel ne peut être créé.</p> : null}
    </section>

    <section className={card} aria-label="Clés et confirmation">
      <h3 className="font-semibold text-foreground">Clés enregistrées sur le serveur</h3>
      <div>
        <Line label="Clé de test" ok={d.testKey} yes="Enregistrée" no="Absente" />
        <Line label="Clé de production (OPTGATEWAY_LIVE_SECRET_KEY)" ok={d.liveKey} yes="Enregistrée" no="Absente" />
        <Line label="Secret de confirmation (OPTGATEWAY_WEBHOOK_SECRET)" ok={d.webhook} yes="Enregistré" no="Absent" />
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">Les clés ne sont jamais affichées. Elles se gèrent dans les paramètres sécurisés du projet (Secrets), jamais dans cette page ni dans une conversation.</p>
      <Button className="h-auto w-full whitespace-normal py-2" variant="outline" disabled={check.isPending} onClick={() => check.mutate()}>{check.isPending ? "Vérification…" : "Vérifier les clés auprès d’OPTGateway"}</Button>
      {check.data ? <div role="status">
        <Line label="Clé de test" ok={check.data.test.ok} yes="Acceptée par OPTGateway" no="Refusée ou absente" />
        <Line label="Clé de production" ok={check.data.live.ok} yes="Acceptée par OPTGateway" no="Refusée ou absente" />
        <p className="text-xs text-muted-foreground">Simple lecture chez OPTGateway : aucun paiement n’a été créé.</p>
      </div> : null}
    </section>

    <section className={card} aria-label="Autorisation des paiements réels">
      <h3 className="font-semibold text-foreground">Paiements réels</h3>
      <p className="text-sm leading-relaxed text-muted-foreground">Deux étapes, chacune avec confirmation de sécurité et inscription au journal. Elles ne concernent que l’achat de PANU Coins ; Booster et Premium / Pro restent en mode test.</p>
      {!d.liveEnabled
        ? <Button className="h-auto w-full whitespace-normal py-2" disabled={mode.isPending || !d.liveKey || !d.webhook} onClick={() => setConfirm({ live: true, open: false, title: "Autoriser les paiements réels ?", text: "Votre compte pourra acheter des PANU Coins avec de l’argent réel. Les membres ne verront rien tant que vous n’ouvrez pas la seconde étape. Le moyen de test ne sera plus proposé pour les Coins." })}>1. Autoriser les paiements réels (mon compte seul)</Button>
        : <>
          {!d.livePublic
            ? <Button className="h-auto w-full whitespace-normal py-2" disabled={mode.isPending} onClick={() => setConfirm({ live: true, open: true, title: "Ouvrir les paiements réels à tous les membres ?", text: "Tous les membres de RDC pourront acheter des PANU Coins avec de l’argent réel par OPTGateway." })}>2. Ouvrir aux membres</Button>
            : <Button className="h-auto w-full whitespace-normal py-2" variant="outline" disabled={mode.isPending} onClick={() => setConfirm({ live: true, open: false, title: "Fermer aux membres ?", text: "Seul votre compte pourra encore payer en réel. Les paiements déjà encaissés restent crédités." })}>Fermer aux membres</Button>}
          <Button className="h-auto w-full whitespace-normal py-2" variant="outline" disabled={mode.isPending} onClick={() => setConfirm({ live: false, open: false, title: "Revenir au mode test ?", text: "Plus aucun paiement réel ne pourra être créé. Un paiement réel déjà encaissé sera tout de même crédité." })}>Revenir au mode test</Button>
        </>}
      {!d.liveEnabled && (!d.liveKey || !d.webhook) ? <p className="text-xs text-muted-foreground">Indisponible tant que la clé de production et le secret de confirmation ne sont pas enregistrés.</p> : null}
      {confirm ? <div role="alertdialog" aria-label={confirm.title} className="space-y-2 rounded-xl border border-destructive p-3">
        <p className="text-sm font-semibold text-foreground">{confirm.title}</p>
        <p className="text-sm leading-relaxed text-muted-foreground">{confirm.text}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="destructive" onClick={() => { mode.mutate({ data: { live: confirm.live, open: confirm.open } }); setConfirm(null); }}>Confirmer</Button>
          <Button variant="outline" onClick={() => setConfirm(null)}>Annuler</Button>
        </div>
      </div> : null}
    </section>

    <section className={card} aria-label="Paiements enregistrés">
      <h3 className="font-semibold text-foreground">Paiements enregistrés</h3>
      {(["optgateway_test", OPT_LIVE_PROVIDER] as const).map((provider) => <div key={provider}>
        <p className="text-sm font-medium text-foreground">{provider === OPT_LIVE_PROVIDER ? "Production (argent réel)" : "Test (aucun argent réel)"}</p>
        {(Object.keys(KIND) as (keyof typeof KIND)[]).map((kind) => { const rows = total(provider, kind); return <p key={kind} className="text-sm text-muted-foreground">{KIND[kind]} : {rows.length ? rows.map((r) => `${r.n} ${STATUS[r.status] ?? r.status}`).join(" · ") : "aucun"}</p>; })}
      </div>)}
      <p className="text-xs text-muted-foreground">Les deux historiques sont séparés : un paiement de test n’est jamais compté comme un paiement réel.</p>
    </section>

    <section className={card} aria-label="Testeurs">
      <h3 className="font-semibold text-foreground">Testeurs du mode test</h3>
      <p className="text-sm leading-relaxed text-muted-foreground">Comptes autorisés, en plus du vôtre, à essayer les paiements de test (Coins, Booster, Premium / Pro, contenu réservé). Aucun argent réel.</p>
      {d.testers.length ? <ul className="divide-y divide-border">{d.testers.map((t) => <li key={t.username} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2 text-sm">
        <span className="min-w-0 truncate text-foreground">{t.name ?? t.username} <span className="text-muted-foreground">@{t.username}</span></span>
        <Button size="sm" variant="outline" disabled={tester.isPending} onClick={() => tester.mutate({ data: { username: t.username, on: false } })}>Retirer</Button>
      </li>)}</ul> : <p className="text-sm text-muted-foreground">Aucun testeur désigné.</p>}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (username.trim()) tester.mutate({ data: { username: username.trim(), on: true } }); }}>
        <Input value={username} onChange={(e) => setUsername(e.target.value)} aria-label="Identifiant du testeur" placeholder="@identifiant" className="min-w-0 flex-1" />
        <Button type="submit" disabled={tester.isPending || !username.trim()}>Ajouter</Button>
      </form>
    </section>
  </div>;
}

/** Bandeau de la vue générale du fondateur : rappelle en permanence le mode actif des paiements. */
export function PaymentModeBanner() {
  const fetchState = useServerFn(getPaymentGateway);
  const q = useQuery({ queryKey: ["admin", "payment-gateway"], queryFn: () => fetchState() });
  if (!q.data) return null;
  const production = q.data.mode === "production";
  return <Link to="/admin" search={{ onglet: "passerelle" }} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border-2 bg-surface p-3 text-sm ${production ? "border-destructive" : "border-gold"}`}>
    <span className="min-w-0 text-foreground">Paiements OPTGateway · <b className={production ? "text-destructive" : "text-gold"}>{production ? "PRODUCTION" : "MODE TEST"}</b><span className="block text-xs text-muted-foreground">{production ? (q.data.livePublic ? "Argent réel, ouvert aux membres" : "Argent réel, votre compte seul") : "Aucun argent réel ne circule"}</span></span>
    <span className="shrink-0 text-xs font-medium text-accent underline">Gérer</span>
  </Link>;
}
