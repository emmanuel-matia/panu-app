import { createFileRoute, Link } from "@tanstack/react-router";

import { ActionButton } from "@/components/common/ActionButton";
import { AppShell } from "@/components/layout/AppShell";
import { ProductPage } from "@/features/shop/ProductPage";
import { formatMoney, effectivePrice } from "@/lib/market-rules";
import { getMarketProduct } from "@/lib/market.functions";

export const Route = createFileRoute("/marketplace_/produit/$id")({
  loader: async ({ params }) => {
    if (!/^[0-9a-f-]{36}$/.test(params.id)) return { product: null };
    return { product: await getMarketProduct({ data: { id: params.id } }) };
  },
  head: ({ loaderData }) => {
    const p = loaderData?.product;
    if (!p) return { meta: [{ title: "Produit — PANU Market" }, { name: "robots", content: "noindex" }] };
    const description = `${formatMoney(effectivePrice(p.price, p.promo), p.currency)} · ${p.store.name}${p.description ? ` — ${p.description.slice(0, 120)}` : ""}`;
    return { meta: [
      { title: `${p.name} — PANU Market` }, { name: "description", content: description },
      { property: "og:title", content: `${p.name} — PANU Market` }, { property: "og:description", content: description }, { property: "og:type", content: "product" },
      { name: "twitter:card", content: "summary" },
    ] };
  },
  errorComponent: () => <AppShell title="PANU Market"><div className="px-6 py-16 text-center"><p className="text-sm text-muted-foreground">Ce produit n'a pas pu être chargé.</p><Link to="/marketplace" className="mt-4 inline-block"><ActionButton variant="outline">Retour au Market</ActionButton></Link></div></AppShell>,
  notFoundComponent: () => <AppShell title="PANU Market"><p className="px-6 py-16 text-center text-sm text-muted-foreground">Produit introuvable.</p></AppShell>,
  component: ProductRoute,
});

function ProductRoute() {
  const { id } = Route.useParams();
  const { product } = Route.useLoaderData();
  return <AppShell title="PANU Market" subtitle={product?.store.name}><ProductPage id={id} initial={product} /></AppShell>;
}
