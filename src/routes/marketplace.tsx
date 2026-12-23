import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { AppShell } from "@/components/layout/AppShell";
import { MarketHome } from "@/features/shop/MarketHome";

const searchSchema = z.object({
  q: z.string().max(80).optional(), cat: z.string().uuid().optional(), min: z.number().int().positive().optional(), max: z.number().int().positive().optional(),
  devise: z.enum(["USD", "CDF"]).optional(), stock: z.boolean().optional(), promo: z.boolean().optional(), tri: z.enum(["new", "popular", "price_asc", "price_desc"]).optional(),
});

export const Route = createFileRoute("/marketplace")({
  validateSearch: (search) => { const parsed = searchSchema.safeParse(search); return parsed.success ? parsed.data : {}; },
  head: () => ({
    meta: [
      { title: "PANU Market — Boutiques et produits" },
      { name: "description", content: "PANU Market : achetez auprès des boutiques africaines de PANU et ouvrez la vôtre pour vendre vos produits." },
      { property: "og:title", content: "PANU Market — Boutiques et produits" },
      { property: "og:description", content: "Boutiques, produits, promotions : la marketplace multiboutique de PANU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MarketplacePage,
});

function MarketplacePage() {
  const search = Route.useSearch();
  return (
    <AppShell title="PANU Market" subtitle="Acheter · Vendre">
      <MarketHome search={search} />
    </AppShell>
  );
}
