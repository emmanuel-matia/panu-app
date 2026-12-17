import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowUpRight, Loader2, Rocket } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CoinField, CoinSelect } from "@/features/wallet/CoinControls";
import { getBoost, startBoost, verifyBoost } from "@/lib/boost.functions";
import { BOOST_LIMITS, boostLabel } from "@/lib/boost-rules";
import { formatCoinPrice } from "@/lib/coins-rules";
import { COUNTRIES, findCountry } from "@/lib/countries";
import { paymentCheckMessage } from "@/lib/optgateway-rules";

const route = getRouteApi("/_authenticated/booster");
const ALL = "tous";

/** Booster : une campagne n’existe comme active qu’après la confirmation du paiement par le prestataire. */
export function BoostPage() {
  const { campagne, publication } = route.useSearch();
  const navigate = route.useNavigate();
  const fetchBoost = useServerFn(getBoost);
  const start = useServerFn(startBoost);
  const check = useServerFn(verifyBoost);
  const cache = useQueryClient();
  const q = useQuery({ queryKey: ["boost"], queryFn: () => fetchBoost() });
  const [postId, setPostId] = useState(publication ?? "");
  const [country, setCountry] = useState(ALL);
  const [days, setDays] = useState("3");
  const [budget, setBudget] = useState("");
  const request = useRef<{ key: string; id: string } | null>(null);
  const returned = useRef(false);
  const verify = useMutation({ mutationFn: (id: string) => check({ data: { id } }), onSuccess: (result) => {
    void cache.invalidateQueries({ queryKey: ["boost"] });
    const message = paymentCheckMessage(result.state, result.lastAttemptFailed);
    toast[message.tone](result.state === "active" ? `${message.text} La campagne est activée.` : message.text);
  }, onError: (e) => toast.error(e.message) });
  useEffect(() => {
    // Back from the payment page: the address proves nothing, so the server asks the provider for the real state.
    if (!campagne || returned.current || !q.isSuccess) return; // after the first load, so the refreshed list is the one shown
    returned.current = true;
    verify.mutate(campagne);
    void navigate({ to: "/booster", search: {}, replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campagne, q.isSuccess]);
  const pay = useMutation({ mutationFn: async () => {
    const key = `${postId}:${country}:${days}:${budget}`;
    if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
    return start({ data: { postId, requestId: request.current.id, country: country === ALL ? null : country, days: Number(days), budget: budget.trim().replace(",", ".") } });
  }, onSuccess: (result) => {
    void cache.invalidateQueries({ queryKey: ["boost"] });
    if (result.url) window.location.assign(result.url);
    else toast.info("Cette campagne existe déjà : consultez son statut ci-dessous");
  }, onError: (e) => toast.error(e.message) });
  const data = q.data;
  const postLabel = (id: string) => data?.posts.find((p) => p.id === id)?.label ?? "Publication";
  const ready = Boolean(postId) && /^\d{1,5}([.,]\d{1,2})?$/.test(budget.trim());

  return <AppShell title="Booster" subtitle="Promouvoir une publication">
    <div className="space-y-6 px-4 py-5">
      <Button asChild variant="link" className="h-auto p-0"><Link to="/parametres/$section" params={{ section: "paiements" }}><ArrowLeft />Paiements</Link></Button>
      {q.isPending ? <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-accent" aria-label="Chargement de Booster" /></div> : q.isError || !data ? <p role="alert" className="py-8 text-destructive">Booster n’a pas pu être chargé.</p> : <>
        {data.open ? <section aria-labelledby="boost-new" className="space-y-4">
          <p role="status" className="rounded-xl border border-gold/40 bg-gold/10 p-3 text-xs leading-relaxed text-foreground">Mode test OPTGateway, réservé au fondateur et aux testeurs qu’il a désignés : aucun argent réel n’est débité. Une campagne payée en test est enregistrée comme « test » et n’est pas encore diffusée dans le fil.</p>
          <h2 id="boost-new" className="text-lg font-semibold tracking-normal">Nouvelle campagne</h2>
          {data.posts.length ? <>
            <CoinSelect label="Publication à booster" value={postId} onChange={setPostId} options={data.posts.map((p) => ({ value: p.id, label: `${p.label} · ${new Date(p.date).toLocaleDateString("fr-FR")}` }))} />
            <CoinSelect label="Audience" value={country} onChange={setCountry} options={[{ value: ALL, label: "Tous les pays" }, ...COUNTRIES.map((c) => ({ value: c.code, label: c.name }))]} />
            <div className="grid grid-cols-2 gap-3">
              <CoinSelect label="Durée" value={days} onChange={setDays} options={[1, 3, 7, 14, 30].map((d) => ({ value: String(d), label: `${d} jour${d > 1 ? "s" : ""}` }))} />
              <CoinField label={`Budget (${BOOST_LIMITS.currency}, de 1 à 500)`}><Input inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="5" className="bg-surface text-foreground" /></CoinField>
            </div>
            <Button size="lg" className="w-full" disabled={!ready || pay.isPending} onClick={() => pay.mutate()}><Rocket />{pay.isPending ? "Préparation…" : "Payer et activer la campagne"}</Button>
            <p className="text-center text-xs text-muted-foreground">Paiement par Mobile Money, illicocash ou carte sur la page sécurisée d’OPTGateway. La campagne n’est activée qu’après la confirmation du paiement.</p>
          </> : <p className="border-y border-border py-8 text-center text-sm text-muted-foreground">Vous n’avez pas encore de publication à booster.</p>}
        </section> : <p className="border-y border-border py-8 text-center text-sm text-muted-foreground">Booster n’est pas encore ouvert.<br />Aucun paiement n’est accepté pour l’instant.</p>}
        <section aria-labelledby="boost-list" className="space-y-3 border-t border-border pt-5">
          <h2 id="boost-list" className="text-lg font-semibold tracking-normal">Mes campagnes</h2>
          {data.campaigns.length ? <ul className="divide-y divide-border">{data.campaigns.map((c) => <li key={c.id} className="space-y-2 py-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
              <div className="min-w-0"><p className="truncate font-semibold">{postLabel(c.postId)}</p><p className="text-sm text-muted-foreground">{c.country ? (findCountry(c.country)?.name ?? c.country) : "Tous les pays"} · {c.days} jour{c.days > 1 ? "s" : ""}{c.test ? " · test" : ""}</p></div>
              <div className="shrink-0 text-right"><p className="text-sm font-semibold">{formatCoinPrice(c.amountMinor, c.exponent, c.currency)}</p></div>
            </div>
            <p className={`text-xs ${c.status === "active" ? "text-accent" : c.status === "failed" ? "text-destructive" : "text-muted-foreground"}`}>{boostLabel(c.status, c.endsAt, Date.now())}</p>
            <p className="text-xs text-muted-foreground">{c.startsAt && c.endsAt ? `Du ${new Date(c.startsAt).toLocaleString("fr-FR")} au ${new Date(c.endsAt).toLocaleString("fr-FR")}` : `Créée le ${new Date(c.createdAt).toLocaleString("fr-FR")}`}</p>
            {["pending", "processing"].includes(c.status) ? <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={verify.isPending} onClick={() => verify.mutate(c.id)}><ArrowUpRight />Vérifier le paiement</Button>
              {c.resumeUrl ? <Button asChild variant="ghost" size="sm"><a href={c.resumeUrl}>Reprendre le paiement</a></Button> : null}
            </div> : null}
          </li>)}</ul> : <p className="py-6 text-center text-sm text-muted-foreground">Aucune campagne enregistrée.</p>}
        </section>
      </>}
    </div>
  </AppShell>;
}
