import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Loader2, Rocket } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { getBoost, verifyBoost } from "@/lib/boost.functions";
import { paymentCheckMessage } from "@/lib/optgateway-rules";
import { BoostCampaigns } from "./BoostCampaigns";
import { BoostWizard } from "./BoostWizard";

const route = getRouteApi("/_authenticated/booster");

/** Booster : une campagne n’existe comme active qu’après la confirmation du paiement par le prestataire. */
export function BoostPage() {
  const { campagne, publication } = route.useSearch();
  const navigate = route.useNavigate();
  const fetchBoost = useServerFn(getBoost);
  const check = useServerFn(verifyBoost);
  const cache = useQueryClient();
  const q = useQuery({ queryKey: ["boost"], queryFn: () => fetchBoost() });
  const [creating, setCreating] = useState(Boolean(publication));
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
    setCreating(false);
    void navigate({ to: "/booster", search: {}, replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campagne, q.isSuccess]);
  const data = q.data;

  return <AppShell title="Booster" subtitle="Promouvoir une publication">
    <div className="space-y-6 px-4 py-5">
      <Button asChild variant="link" className="h-auto p-0"><Link to="/parametres/$section" params={{ section: "paiements" }}><ArrowLeft />Paiements</Link></Button>
      {q.isPending ? <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-accent" aria-label="Chargement de Booster" /></div> : q.isError || !data ? <p role="alert" className="py-8 text-destructive">Booster n’a pas pu être chargé.</p> : <>
        {data.open ? <>
          <p role="status" className="rounded-xl border border-gold/40 bg-gold/10 p-3 text-xs leading-relaxed text-foreground">Mode test OPTGateway, réservé au fondateur et aux testeurs qu’il a désignés : aucun argent réel n’est débité. Une campagne payée en test est enregistrée comme « test » et n’est pas encore diffusée dans le fil.</p>
          {creating ? <BoostWizard data={data} initialPost={publication} onClose={() => setCreating(false)} /> : <Button size="lg" className="w-full" onClick={() => setCreating(true)}><Rocket />Créer une campagne</Button>}
        </> : <p className="border-y border-border py-8 text-center text-sm text-muted-foreground">Booster n’est pas encore ouvert.<br />Aucun paiement n’est accepté pour l’instant.</p>}
        {creating && data.open ? null : <div className="border-t border-border pt-5"><BoostCampaigns data={data} onVerify={(id) => verify.mutate(id)} verifying={verify.isPending} /></div>}
      </>}
    </div>
  </AppShell>;
}
