import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Compass, MessageCircle, Radio, Users, Wand2 } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { LiveCard } from "@/components/live/LiveCard";
import { Button } from "@/components/ui/button";
import { publicLives } from "@/lib/live.functions";

export const Route = createFileRoute("/live")({
  head: () => ({
    meta: [
      { title: "LIVE — PANU" },
      { name: "description", content: "Les diffusions en direct des créateurs PANU." },
      { property: "og:title", content: "LIVE — PANU" },
      { property: "og:description", content: "Les diffusions en direct des créateurs PANU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LivePage,
});

function LivePage() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["lives"],
    queryFn: () => publicLives({ data: {} }),
    refetchInterval: 15_000,
  });
  const count = data?.length ?? 0;

  return (
    <AppShell title="LIVE" subtitle="En direct">
      <div className="space-y-4 p-4">
        {isLoading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Chargement des directs">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="aspect-[3/4] animate-pulse rounded-2xl bg-muted" />
            ))}
          </div>
        ) : null}
        {isError ? (
          <p role="alert" className="text-sm text-destructive">
            Impossible de charger les directs.{" "}
            <button className="underline" onClick={() => void refetch()}>
              Réessayer
            </button>
          </p>
        ) : null}
        {count ? (
          <>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <p className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                <span className="size-2 shrink-0 animate-pulse rounded-full bg-live-red" />
                <span className="truncate">
                  {count} {count > 1 ? "lives en cours" : "live en cours"}
                </span>
              </p>
              <Button asChild size="sm" className="rounded-full">
                <Link to="/studio-live">
                  <Radio />
                  Passer en direct
                </Link>
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {data?.map((live) => (
                <LiveCard key={live.id} live={live} />
              ))}
            </div>
          </>
        ) : null}
        {data && count === 0 ? (
          <section className="bg-surface-gradient relative overflow-hidden rounded-3xl border border-border px-6 py-12 text-center">
            <div className="live-pulse mx-auto grid size-20 place-items-center rounded-full bg-brand text-on-media">
              <Radio className="size-9" />
            </div>
            <h2 className="mt-8 font-display text-2xl font-bold">La scène est libre</h2>
            <p className="mx-auto mt-2 max-w-xs text-sm text-muted-foreground">
              Aucun créateur n’est en direct pour le moment. Ouvrez le premier live et vos abonnés seront prévenus.
            </p>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Link
                to="/studio-live"
                className="bg-brand inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 font-bold text-on-media shadow-lg"
              >
                <Radio className="size-5" />
                Démarrer mon live
              </Link>
              <Button asChild variant="outline" className="h-auto rounded-full px-6 py-3">
                <Link to="/decouvrir">
                  <Compass />
                  Explorer PANU
                </Link>
              </Button>
            </div>
            <ul className="mt-8 grid gap-2 text-left text-sm sm:grid-cols-3">
              <li className="flex items-center gap-2 rounded-2xl bg-background/60 p-3"><Wand2 className="size-5 shrink-0 text-primary" />Embellir, filtres et effets</li>
              <li className="flex items-center gap-2 rounded-2xl bg-background/60 p-3"><Users className="size-5 shrink-0 text-primary" />Jusqu’à 10 invités à l’écran</li>
              <li className="flex items-center gap-2 rounded-2xl bg-background/60 p-3"><MessageCircle className="size-5 shrink-0 text-primary" />Commentaires et cœurs en direct</li>
            </ul>
          </section>
        ) : null}
      </div>
    </AppShell>
  );
}
