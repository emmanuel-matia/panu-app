import { createFileRoute, Link } from "@tanstack/react-router";

import { ActionButton } from "@/components/common/ActionButton";
import { AppShell } from "@/components/layout/AppShell";
import { StorePage } from "@/features/shop/StorePage";
import { getMarketStore } from "@/lib/market.functions";

export const Route = createFileRoute("/marketplace_/boutique/$slug")({
  loader: async ({ params }) => ({ result: await getMarketStore({ data: { slug: params.slug.slice(0, 60) } }) }),
  head: ({ loaderData }) => {
    const s = loaderData?.result?.store;
    if (!s) return { meta: [{ title: "Boutique — PANU Market" }, { name: "robots", content: "noindex" }] };
    const description = s.description ? s.description.slice(0, 150) : `Boutique ${s.name} sur PANU Market.`;
    return { meta: [
      { title: `${s.name} — Boutique PANU Market` }, { name: "description", content: description },
      { property: "og:title", content: `${s.name} — Boutique PANU Market` }, { property: "og:description", content: description }, { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ] };
  },
  errorComponent: () => <AppShell title="PANU Market"><div className="px-6 py-16 text-center"><p className="text-sm text-muted-foreground">Cette boutique n'a pas pu être chargée.</p><Link to="/marketplace" className="mt-4 inline-block"><ActionButton variant="outline">Retour au Market</ActionButton></Link></div></AppShell>,
  notFoundComponent: () => <AppShell title="PANU Market"><p className="px-6 py-16 text-center text-sm text-muted-foreground">Boutique introuvable.</p></AppShell>,
  component: StoreRoute,
});

function StoreRoute() {
  const { slug } = Route.useParams();
  const { result } = Route.useLoaderData();
  return <AppShell title="PANU Market" subtitle="Boutique"><StorePage slug={slug} initial={result} /></AppShell>;
}
