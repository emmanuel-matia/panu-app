import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BoostLimitsAdmin } from "@/features/boost/BoostLimitsAdmin";
import { CreatorSourcesAdmin } from "@/features/creator/CreatorSourcesAdmin";
import { SourceSwitchesAdmin } from "@/features/creator/SourceSwitches";
import { useStepUp } from "@/components/security/StepUp";
import { Switch } from "@/components/ui/switch";
import { formatCoinPrice } from "@/lib/coins-rules";
import { OPT_LIVE_PROVIDER, OPT_METHODS, type OptMethod } from "@/lib/optgateway-rules";
import { isStepUpRequiredError } from "@/lib/passkey-rules";
import { checkPaymentGatewayKeys, getPaymentGateway, listPaymentTransactions, setPaymentGateway, setPaymentProducts, setPaymentTester } from "@/lib/payment-gateway.functions";

const card = "space-y-3 rounded-2xl border border-border bg-surface p-4";
const KIND = { coins: "PANU Coins", boost: "Booster", plans: "Premium / Pro" } as const;
const METHOD: Record<OptMethod, string> = { mobile_money: "Mobile Money", illicocash: "illicocash", card: "Carte bancaire" };
const PRODUCT = { coins: "Achat de PANU Coins", premium: "Abonnement Premium", pro: "Abonnement Pro" } as const;
const FILTERS = [[null, "Toutes"], ["paid", "Réussies"], ["pending", "En attente"], ["failed", "Échouées"], ["refunded", "Remboursées"]] as const;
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
  const saveProducts = useServerFn(setPaymentProducts);
  const cache = useQueryClient();
  const stepUp = useStepUp();
  const [username, setUsername] = useState("");
  const [confirm, setConfirm] = useState<null | { live: boolean; open: boolean; title: string; text: string }>(null);
  const q = useQuery({ queryKey: ["admin", "payment-gateway"], queryFn: () => fetchState() });
  const refresh = () => { void cache.invalidateQueries({ queryKey: ["admin", "payment-gateway"] }); void cache.invalidateQueries({ queryKey: ["panu-coins"] }); void cache.invalidateQueries({ queryKey: ["payment-access"] }); };
  const check = useMutation({ mutationFn: () => runCheck(), onError: (e) => toast.error(e.message) });
  const mode = useMutation({ mutationFn: (input: Parameters<typeof saveMode>[0]) => saveMode(input), onSuccess: (r) => {
    refresh(); toast.success(r.live ? (r.open ? "Paiements réels activés pour tous les utilisateurs" : "Paiements réels autorisés pour votre compte seul") : "Paiements réels désactivés");
  }, onError: (error, variables) => { if (isStepUpRequiredError(error.message)) stepUp.request(() => mode.mutate(variables)); else toast.error(error.message); } });
  const products = useMutation({ mutationFn: (input: Parameters<typeof saveProducts>[0]) => saveProducts(input), onSuccess: () => { refresh(); void cache.invalidateQueries({ queryKey: ["plans"] }); toast.success("Réglages des paiements enregistrés"); },
    onError: (error, variables) => { if (isStepUpRequiredError(error.message)) stepUp.request(() => products.mutate(variables)); else toast.error(error.message); } });
  const tester = useMutation({ mutationFn: (input: Parameters<typeof saveTester>[0]) => saveTester(input), onSuccess: () => { refresh(); setUsername(""); toast.success("Liste des testeurs mise à jour"); },
    onError: (error, variables) => { if (isStepUpRequiredError(error.message)) stepUp.request(() => tester.mutate(variables)); else toast.error(error.message); } });

  if (q.isPending) return <p className="py-10 text-center text-sm text-muted-foreground">Chargement des paiements…</p>;
  if (q.isError || !q.data) return <p role="alert" className="py-6 text-sm text-destructive">État des paiements inaccessible : {q.error?.message}</p>;
  const d = q.data;
  const production = d.mode === "production";
  const total = (provider: string, kind: keyof typeof KIND) => d.counts.filter((c) => c.provider === provider && c.kind === kind);
  const config = { ...d.products, methods: d.methods };
  const money = (provider: string, refunded: boolean) => d.totals.filter((t) => t.provider === provider && t.refunded === refunded);
  return <div className="space-y-4">
    {stepUp.dialog}
    <section className={`rounded-2xl border-2 p-4 ${production ? "border-destructive" : "border-gold"}`} aria-label="Mode actif des paiements">
      <p className="text-xs font-semibold uppercase text-muted-foreground">Mode actif · OPTGateway</p>
      <p data-testid="gateway-mode" className={`font-display text-3xl font-bold ${production ? "text-destructive" : "text-gold"}`}>{production ? "PRODUCTION" : "TEST"}</p>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{production
        ? d.livePublic ? "Paiements réels activés pour tous les utilisateurs, pour les produits ouverts ci-dessous." : "Paiements réels en vérification : votre compte seul peut payer. Les membres ne voient aucun paiement."
        : "Aucun argent réel ne circule. Les essais sont réservés à votre compte et aux testeurs désignés ci-dessous."}</p>
      {d.liveEnabled && !d.liveKey ? <p role="alert" className="mt-2 text-sm text-destructive">Les paiements réels sont autorisés mais la clé de production est absente du serveur : aucun paiement réel ne peut être créé.</p> : null}
    </section>

    <section className={card} aria-label="Clés et confirmation">
      <h3 className="font-semibold text-foreground">Clés enregistrées sur le serveur</h3>
      <div>
        <Line label="Clé de test" ok={d.testKey} yes="Enregistrée" no="Absente" />
        <Line label="Clé de production (OPTGATEWAY_LIVE_SECRET_KEY)" ok={d.liveKey} yes="Enregistrée" no="Absente" />
        <Line label="Secret de confirmation de production (OPTGATEWAY_LIVE_WEBHOOK_SECRET)" ok={d.liveWebhook} yes="Enregistré" no="Absent" />
        <Line label="Secret de confirmation de test (OPTGATEWAY_WEBHOOK_SECRET)" ok={d.webhook} yes="Enregistré" no="Absent" />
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
      <p className="text-sm leading-relaxed text-muted-foreground">Chaque changement demande votre confirmation de sécurité et s’inscrit au journal. Booster reste en mode test.</p>
      <div>
        <Line label="Paiements réels désactivés" ok={!d.liveEnabled} yes="État actuel" no="—" />
        <Line label="Vérification : mon compte seul" ok={d.liveEnabled && !d.livePublic} yes="État actuel" no="—" />
        <Line label="Activés pour tous les utilisateurs" ok={d.livePublic} yes="État actuel" no="—" />
      </div>
      {!d.liveEnabled
        ? <Button className="h-auto w-full whitespace-normal py-2" disabled={mode.isPending || !d.liveKey || !d.webhook} onClick={() => setConfirm({ live: true, open: false, title: "Autoriser les paiements réels pour votre compte ?", text: "Votre compte pourra payer des PANU Coins, Premium et Pro avec de l’argent réel, pour vérifier un vrai paiement. Les membres ne verront rien. Le moyen de test ne sera plus proposé." })}>1. Vérifier avec mon compte seul</Button>
        : <>
          {!d.livePublic
            ? <Button className="h-auto w-full whitespace-normal py-2" disabled={mode.isPending} onClick={() => setConfirm({ live: true, open: true, title: "Activer les paiements réels pour tous les utilisateurs ?", text: "Tous les membres pourront payer avec de l’argent réel les produits ouverts ci-dessous. Faites-le après un premier paiement réel confirmé sur votre compte." })}>2. Activer pour tous les utilisateurs</Button>
            : <Button className="h-auto w-full whitespace-normal py-2" variant="outline" disabled={mode.isPending} onClick={() => setConfirm({ live: true, open: false, title: "Fermer aux membres ?", text: "Seul votre compte pourra encore payer en réel. Les paiements déjà encaissés restent crédités." })}>Fermer aux membres</Button>}
          <Button className="h-auto w-full whitespace-normal py-2" variant="outline" disabled={mode.isPending} onClick={() => setConfirm({ live: false, open: false, title: "Désactiver les paiements réels ?", text: "Plus aucun paiement réel ne pourra être créé. Un paiement réel déjà encaissé sera tout de même crédité." })}>Désactiver les paiements réels</Button>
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

    <section className={card} aria-label="Produits et moyens de paiement">
      <h3 className="font-semibold text-foreground">Produits ouverts au paiement</h3>
      <div>{(Object.keys(PRODUCT) as (keyof typeof PRODUCT)[]).map((key) => <label key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-border py-2 text-sm first:border-t-0">
        <span className="min-w-0 text-foreground">{PRODUCT[key]}</span>
        <Switch checked={d.products[key]} disabled={products.isPending} onCheckedChange={(on) => products.mutate({ data: { ...config, [key]: on } })} aria-label={PRODUCT[key]} />
      </label>)}</div>
      <h3 className="pt-2 font-semibold text-foreground">Moyens de paiement proposés</h3>
      <div>{OPT_METHODS.map((m) => { const on = d.methods.includes(m); return <label key={m} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-border py-2 text-sm first:border-t-0">
        <span className="min-w-0 text-foreground">{METHOD[m]}</span>
        <Switch checked={on} disabled={products.isPending || (on && d.methods.length === 1)} onCheckedChange={(next) => products.mutate({ data: { ...config, methods: OPT_METHODS.filter((x) => (x === m ? next : d.methods.includes(x))) } })} aria-label={METHOD[m]} />
      </label>; })}</div>
      <p className="text-xs leading-relaxed text-muted-foreground">Un produit fermé n’accepte plus de nouveau paiement ; un paiement déjà encaissé reste crédité. Au moins un moyen de paiement doit rester proposé. Les paiements se font en dollars américains (USD) sur la page d’OPTGateway.</p>
    </section>

    <BoostLimitsAdmin />
    <SourceSwitchesAdmin />
    <CreatorSourcesAdmin />

    <section className={card} aria-label="Montants et transactions">
      <h3 className="font-semibold text-foreground">Montants payés par les clients</h3>
      {([OPT_LIVE_PROVIDER, "optgateway_test"] as const).map((provider) => <div key={provider} className="space-y-0.5">
        <p className="text-sm font-medium text-foreground">{provider === OPT_LIVE_PROVIDER ? "Production (argent réel)" : "Test (aucun argent réel)"}</p>
        <p className="text-sm text-muted-foreground">Encaissé : {money(provider, false).length ? money(provider, false).map((t) => `${KIND[t.kind]} ${formatCoinPrice(t.amount_minor, t.exponent, t.currency)} (${t.n})`).join(" · ") : "aucun paiement confirmé"}</p>
        <p className="text-sm text-muted-foreground">Remboursé : {money(provider, true).length ? money(provider, true).map((t) => `${KIND[t.kind]} ${formatCoinPrice(t.amount_minor, t.exponent, t.currency)} (${t.n})`).join(" · ") : "aucun"}</p>
        {(Object.keys(KIND) as (keyof typeof KIND)[]).map((kind) => { const rows = total(provider, kind); return <p key={kind} className="text-xs text-muted-foreground">{KIND[kind]} : {rows.length ? rows.map((r) => `${r.n} ${STATUS[r.status] ?? r.status}`).join(" · ") : "aucun"}</p>; })}
      </div>)}
      <p className="text-xs leading-relaxed text-muted-foreground">Montants avant les frais d’OPTGateway. Les deux historiques sont séparés : un paiement de test n’est jamais compté comme un paiement réel.</p>
      {d.stale > 0 ? <p role="alert" className="text-sm text-destructive">{d.stale} paiement{d.stale > 1 ? "s" : ""} réel{d.stale > 1 ? "s" : ""} sans confirmation depuis plus d’une heure : à contrôler dans la liste « En attente ».</p> : null}
      <p className="text-xs leading-relaxed text-muted-foreground">Les litiges ne sont pas transmis à PANU : ils se consultent dans votre espace marchand OPTGateway. Un remboursement confirmé par OPTGateway retire ici les Coins ou met fin à l’abonnement.</p>
      <Transactions />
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

/** Liste des transactions du fondateur : production ou test, filtrée par statut. Lecture seule. */
function Transactions() {
  const fetchList = useServerFn(listPaymentTransactions);
  const [live, setLive] = useState(true);
  const [status, setStatus] = useState<(typeof FILTERS)[number][0]>(null);
  const q = useQuery({ queryKey: ["admin", "payment-gateway", "transactions", live, status], queryFn: () => fetchList({ data: { mode: live ? "live" : "test", status } }) });
  return <div className="space-y-2 border-t border-border pt-3">
    <h3 className="font-semibold text-foreground">Transactions</h3>
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant={live ? "default" : "outline"} aria-pressed={live} onClick={() => setLive(true)}>Production</Button>
      <Button size="sm" variant={live ? "outline" : "default"} aria-pressed={!live} onClick={() => setLive(false)}>Test</Button>
    </div>
    <div className="flex flex-wrap gap-2">{FILTERS.map(([value, label]) => <Button key={label} size="sm" variant={status === value ? "secondary" : "ghost"} aria-pressed={status === value} onClick={() => setStatus(value)}>{label}</Button>)}</div>
    {q.isPending ? <p className="text-sm text-muted-foreground">Chargement des transactions…</p> : q.isError ? <p role="alert" className="text-sm text-destructive">Transactions inaccessibles : {q.error.message}</p> : q.data.length ? <ul className="divide-y divide-border">{q.data.map((t) => <li key={`${t.kind}-${t.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-2 text-sm">
      <span className="min-w-0"><span className="block truncate text-foreground">{KIND[t.kind]} · {t.kind === "plans" ? (t.label === "pro" ? "Pro" : "Premium") : t.label}</span><span className="block truncate text-xs text-muted-foreground">{t.username ? `@${t.username}` : "compte supprimé"} · {new Date(t.createdAt).toLocaleString("fr-FR")}</span>{t.reference ? <span className="block truncate text-xs text-muted-foreground">Réf. {t.reference}</span> : null}</span>
      <span className="shrink-0 text-right"><span className="block font-semibold text-foreground">{formatCoinPrice(t.amountMinor, t.exponent, t.currency)}</span><span className="block text-xs text-muted-foreground">{STATUS[t.status] ?? t.status}</span></span>
    </li>)}</ul> : <p className="text-sm text-muted-foreground">Aucune transaction{live ? " réelle" : " de test"} dans cette liste.</p>}
  </div>;
}

/** Bandeau de la vue générale du fondateur : rappelle en permanence le mode actif des paiements. */
export function PaymentModeBanner() {
  const fetchState = useServerFn(getPaymentGateway);
  const q = useQuery({ queryKey: ["admin", "payment-gateway"], queryFn: () => fetchState() });
  if (!q.data) return null;
  const production = q.data.mode === "production";
  return <Link to="/admin" search={{ onglet: "passerelle" }} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border-2 bg-surface p-3 text-sm ${production ? "border-destructive" : "border-gold"}`}>
    <span className="min-w-0 text-foreground">Paiements OPTGateway · <b className={production ? "text-destructive" : "text-gold"}>{production ? "PRODUCTION" : "MODE TEST"}</b><span className="block text-xs text-muted-foreground">{production ? (q.data.livePublic ? "Argent réel, activé pour tous" : "Argent réel, votre compte seul") : "Aucun argent réel ne circule"}</span></span>
    <span className="shrink-0 text-xs font-medium text-accent underline">Gérer</span>
  </Link>;
}
