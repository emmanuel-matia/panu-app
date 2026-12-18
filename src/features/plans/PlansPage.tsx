import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowUpRight, Crown, Loader2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { formatCoinPrice } from "@/lib/coins-rules";
import { paymentCheckMessage } from "@/lib/optgateway-rules";
import { PLAN_OFFERS, PLAN_TERMS, planLabel, planPayLabel, type PaidPlan } from "@/lib/plan-rules";
import { getPlans, startPlan, verifyPlan } from "@/lib/plans.functions";

const route = getRouteApi("/_authenticated/abonnement");
const NAMES = { free: "Free", premium: "Premium", pro: "Pro" } as const;

/** Premium / Pro : une période n’existe comme active qu’après la confirmation du paiement par le prestataire. */
export function PlansPage() {
  const { paiement } = route.useSearch();
  const navigate = route.useNavigate();
  const fetchPlans = useServerFn(getPlans);
  const start = useServerFn(startPlan);
  const check = useServerFn(verifyPlan);
  const cache = useQueryClient();
  const q = useQuery({ queryKey: ["plans"], queryFn: () => fetchPlans() });
  const requests = useRef<Partial<Record<PaidPlan, string>>>({});
  const returned = useRef(false);
  const refresh = () => { void cache.invalidateQueries({ queryKey: ["plans"] }); void cache.invalidateQueries({ queryKey: ["payment-access"] }); void cache.invalidateQueries({ queryKey: ["posts"] }); };
  const verify = useMutation({ mutationFn: (id: string) => check({ data: { id } }), onSuccess: (result) => {
    refresh();
    const message = paymentCheckMessage(result.state, result.lastAttemptFailed);
    toast[message.tone](result.state === "active" ? "Paiement confirmé. L’abonnement est activé." : message.text);
  }, onError: (e) => toast.error(e.message) });
  useEffect(() => {
    // Back from the payment page: the address proves nothing, so the server asks the provider for the real state.
    if (!paiement || returned.current || !q.isSuccess) return;
    returned.current = true;
    verify.mutate(paiement);
    void navigate({ to: "/abonnement", search: {}, replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paiement, q.isSuccess]);
  const pay = useMutation({ mutationFn: async (plan: PaidPlan) => {
    const id = (requests.current[plan] ??= crypto.randomUUID());
    return start({ data: { plan, requestId: id } });
  }, onSuccess: (result, plan) => {
    refresh();
    if (result.url) window.location.assign(result.url);
    else { delete requests.current[plan]; toast.info("Ce paiement existe déjà : consultez son statut ci-dessous"); }
  }, onError: (e) => toast.error(e.message) });
  const data = q.data;
  const open = data ? (Object.keys(PLAN_OFFERS) as PaidPlan[]).filter((plan) => data.access[plan]) : [];
  const testing = open.some((plan) => data?.access[plan] === "test");

  return <AppShell title="Abonnement" subtitle="Premium et Pro">
    <div className="space-y-6 px-4 py-5">
      <Button asChild variant="link" className="h-auto p-0"><Link to="/parametres/$section" params={{ section: "abonnements" }}><ArrowLeft />Abonnements PANU</Link></Button>
      {q.isPending ? <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-accent" aria-label="Chargement des abonnements" /></div> : q.isError || !data ? <p role="alert" className="py-8 text-destructive">Les abonnements n’ont pas pu être chargés.</p> : <>
        <p className="text-sm text-muted-foreground">Offre actuelle : <strong className="font-display text-lg text-foreground">{NAMES[data.plan]}</strong></p>
        {open.length ? <section aria-labelledby="plans-offers" className="space-y-4">
          {testing ? <p role="status" className="rounded-xl border border-gold/40 bg-gold/10 p-3 text-xs leading-relaxed text-foreground">Mode test OPTGateway, réservé au fondateur et aux testeurs qu’il a désignés : aucun argent réel n’est débité. Sans renouvellement automatique.</p> : null}
          <h2 id="plans-offers" className="text-lg font-semibold tracking-normal">Choisir une offre</h2>
          <ul className="space-y-3">{open.map((plan) => { const offer = PLAN_OFFERS[plan]; const mode = data.access[plan]; if (!mode) return null; return <li key={plan} className="space-y-3 rounded-xl border border-border p-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
              <div className="min-w-0"><p className="flex items-center gap-1.5 font-semibold"><Crown className="size-4 shrink-0 text-gold" />{offer.label}</p><p className="text-sm text-muted-foreground">{offer.benefit}</p></div>
              <p className="shrink-0 text-right text-sm font-semibold">{formatCoinPrice(offer.amountMinor, PLAN_TERMS.exponent, PLAN_TERMS.currency)}<span className="block text-xs font-normal text-muted-foreground">{PLAN_TERMS.days} jours</span></p>
            </div>
            <Button className="w-full" disabled={pay.isPending} onClick={() => pay.mutate(plan)}>{pay.isPending && pay.variables === plan ? "Préparation…" : planPayLabel(plan, mode)}</Button>
          </li>; })}</ul>
          <p className="text-center text-xs text-muted-foreground">Paiement sécurisé par {data.methods} sur la page d’OPTGateway. L’abonnement est activé dès que le paiement est confirmé, pour {PLAN_TERMS.days} jours, sans renouvellement automatique.</p>
        </section> : <p className="border-y border-border py-8 text-center text-sm text-muted-foreground">Les abonnements Premium et Pro ne sont pas ouverts au paiement pour l’instant.</p>}
        <section aria-labelledby="plans-list" className="space-y-3 border-t border-border pt-5">
          <h2 id="plans-list" className="text-lg font-semibold tracking-normal">Historique des paiements</h2>
          {data.payments.length ? <ul className="divide-y divide-border">{data.payments.map((s) => <li key={s.id} className="space-y-2 py-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
              <p className="min-w-0 truncate font-semibold">{NAMES[s.plan]} · {s.days} jours{s.test ? " · test" : ""}</p>
              <p className="shrink-0 text-sm font-semibold">{formatCoinPrice(s.amountMinor, s.exponent, s.currency)}</p>
            </div>
            <p className={`text-xs ${s.status === "active" ? "text-accent" : s.status === "failed" ? "text-destructive" : "text-muted-foreground"}`}>{planLabel(s.status, s.startsAt, s.endsAt, Date.now())}</p>
            <p className="text-xs text-muted-foreground">{s.startsAt && s.endsAt ? `Du ${new Date(s.startsAt).toLocaleString("fr-FR")} au ${new Date(s.endsAt).toLocaleString("fr-FR")}` : `Créé le ${new Date(s.createdAt).toLocaleString("fr-FR")}`}</p>
            {["pending", "processing"].includes(s.status) ? <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={verify.isPending} onClick={() => verify.mutate(s.id)}><ArrowUpRight />Vérifier le paiement</Button>
              {s.resumeUrl ? <Button asChild variant="ghost" size="sm"><a href={s.resumeUrl}>Reprendre le paiement</a></Button> : null}
            </div> : null}
          </li>)}</ul> : <p className="py-6 text-center text-sm text-muted-foreground">Aucun paiement d’abonnement enregistré.</p>}
        </section>
      </>}
    </div>
  </AppShell>;
}
