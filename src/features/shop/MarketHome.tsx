import { useState, type FormEvent, type ReactNode } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Heart, Package, Search, ShoppingCart, SlidersHorizontal, Store, X } from "lucide-react";

import { ActionButton } from "@/components/common/ActionButton";
import { EmptyState } from "@/components/common/EmptyState";
import { useAuth } from "@/hooks/useAuth";
import { moneyInput, parseMoney } from "@/lib/market-rules";
import { getMarketHome, searchMarket, type MarketCard, type MarketFilter } from "@/lib/market.functions";
import { cn } from "@/lib/utils";

import { fieldClass, GridSkeleton, ProductCard, ProductGrid, Thumb } from "./market-ui";

export type MarketSearch = { q?: string | undefined; cat?: string | undefined; min?: number | undefined; max?: number | undefined; devise?: "USD" | "CDF" | undefined; stock?: boolean | undefined; promo?: boolean | undefined; tri?: "new" | "popular" | "price_asc" | "price_desc" | undefined };
const PAGE = 20;
const SORTS = [{ v: "new", l: "Nouveautés" }, { v: "popular", l: "Populaires" }, { v: "price_asc", l: "Prix croissant" }, { v: "price_desc", l: "Prix décroissant" }] as const;

export function CartLink({ count }: { count: number }) {
  return (
    <Link to="/marketplace/panier" aria-label={`Panier : ${count} article${count > 1 ? "s" : ""}`} className="relative flex size-10 shrink-0 items-center justify-center rounded-full border border-border text-foreground hover:bg-muted">
      <ShoppingCart className="size-5" />
      {count > 0 ? <span className="absolute -top-1 -right-1 flex min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[0.625rem] font-bold text-primary-foreground">{count > 99 ? "99+" : count}</span> : null}
    </Link>
  );
}

function Rail({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-3 px-4"><h2 className="font-display text-base font-bold text-foreground">{title}</h2>{action}</div>
      {children}
    </section>
  );
}

function ProductRail({ title, products, more }: { title: string; products: MarketCard[]; more?: MarketSearch }) {
  if (products.length === 0) return null;
  return (
    <Rail title={title} action={more ? <Link to="/marketplace" search={more} className="shrink-0 text-xs font-semibold text-electric">Tout voir</Link> : undefined}>
      <div className="flex snap-x gap-3 overflow-x-auto px-4 pb-1">{products.map((p) => <ProductCard key={p.id} product={p} className="w-40 shrink-0 snap-start sm:w-44" />)}</div>
    </Rail>
  );
}

export function MarketHome({ search }: { search: MarketSearch }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const loadHome = useServerFn(getMarketHome);
  const runSearch = useServerFn(searchMarket);
  const [text, setText] = useState(search.q ?? "");
  const [panel, setPanel] = useState(false);
  const home = useQuery({ queryKey: ["market", "home", user?.id ?? null], queryFn: () => loadHome() });
  const filtering = Boolean(search.q || search.cat || search.min || search.max || search.stock || search.promo || search.tri || search.devise);
  const filter: MarketFilter = {
    ...(search.q ? { q: search.q } : {}), ...(search.cat ? { category: search.cat } : {}), ...(search.min ? { min: search.min } : {}), ...(search.max ? { max: search.max } : {}),
    ...(search.devise ? { currency: search.devise } : {}), ...(search.stock ? { in_stock: true } : {}), ...(search.promo ? { promo: true } : {}), sort: search.tri ?? "new", limit: PAGE,
  };
  const results = useInfiniteQuery({
    queryKey: ["market", "search", filter, user?.id ?? null], enabled: filtering, initialPageParam: 0,
    queryFn: ({ pageParam }) => runSearch({ data: { ...filter, offset: pageParam } }),
    getNextPageParam: (last, pages) => (last.length === PAGE ? pages.length * PAGE : undefined),
  });
  const go = (next: MarketSearch) => navigate({ to: "/marketplace", search: next });
  const submit = (e: FormEvent) => { e.preventDefault(); const q = text.trim(); const { q: _old, ...rest } = search; void _old; void go(q ? { ...rest, q } : rest); };
  const overview = home.data?.overview;
  const found = results.data?.pages.flat() ?? [];
  const catName = overview?.categories.find((c) => c.id === search.cat)?.name;

  return (
    <div className="space-y-5 pb-6">
      <div className="sticky top-[3.75rem] z-10 space-y-2 border-b border-border bg-background/90 px-4 py-2.5 backdrop-blur-md">
        <form onSubmit={submit} role="search" className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2">
          <div className="relative min-w-0">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input value={text} onChange={(e) => setText(e.target.value)} type="search" enterKeyHint="search" maxLength={80} placeholder="Rechercher un produit, une boutique…" aria-label="Rechercher dans PANU Market" className={cn(fieldClass, "pl-9")} />
          </div>
          <button type="button" onClick={() => setPanel((v) => !v)} aria-expanded={panel} aria-label="Filtres" className={cn("flex size-11 items-center justify-center rounded-xl border border-border text-foreground", panel && "bg-muted")}><SlidersHorizontal className="size-5" /></button>
          <CartLink count={overview?.cart ?? 0} />
        </form>
        {panel ? <FilterPanel search={search} onApply={(next) => { setPanel(false); void go(next); }} /> : null}
      </div>

      <div className="flex gap-2 overflow-x-auto px-4">
        <Link to="/marketplace/commandes" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-foreground"><Package className="size-4" /> Mes commandes</Link>
        <Link to="/marketplace/favoris" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-foreground"><Heart className="size-4" /> Favoris</Link>
        <Link to="/marketplace/vendre" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-brand px-3 text-xs font-semibold text-primary-foreground"><Store className="size-4" /> {overview?.my_store ? "Ma boutique" : "Ouvrir ma boutique"}</Link>
      </div>

      {home.isError ? <EmptyState icon={Store} title="PANU Market est indisponible" description="Le catalogue n'a pas pu être chargé. Vérifiez votre connexion." action={<ActionButton onClick={() => void home.refetch()}>Réessayer</ActionButton>} /> : null}

      {overview && overview.categories.length > 0 ? (
        <Rail title="Catégories">
          <div className="flex gap-2 overflow-x-auto px-4 pb-1">
            {overview.categories.map((c) => (
              <Link key={c.id} to="/marketplace" search={search.cat === c.id ? {} : { cat: c.id }} aria-current={search.cat === c.id ? "true" : undefined}
                className={cn("inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium", search.cat === c.id ? "border-primary bg-primary/15 text-foreground" : "border-border bg-surface text-surface-foreground")}>
                {c.name}<span className="text-[0.625rem] text-muted-foreground">{c.count}</span>
              </Link>
            ))}
          </div>
        </Rail>
      ) : null}

      {filtering ? (
        <section className="space-y-3 px-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="min-w-0 truncate font-display text-base font-bold text-foreground">{search.q ? `Résultats pour « ${search.q} »` : catName ?? "Produits"}</h2>
            <Link to="/marketplace" className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-electric"><X className="size-3.5" /> Effacer</Link>
          </div>
          {results.isPending ? <GridSkeleton /> : results.isError ? <p className="py-8 text-center text-sm text-destructive">La recherche a échoué. Réessayez.</p>
            : found.length === 0 ? <EmptyState icon={Search} title="Aucun produit ne correspond" description="Essayez d'autres mots, une autre catégorie ou élargissez les filtres." />
            : <><ProductGrid products={found} />{results.hasNextPage ? <div className="flex justify-center pt-2"><ActionButton variant="outline" disabled={results.isFetchingNextPage} onClick={() => void results.fetchNextPage()}>{results.isFetchingNextPage ? "Chargement…" : "Voir plus de produits"}</ActionButton></div> : null}</>}
        </section>
      ) : home.isPending ? <div className="px-4"><GridSkeleton /></div> : home.data ? (
        <>
          {overview && overview.stores.length > 0 ? (
            <Rail title="Boutiques">
              <div className="flex gap-3 overflow-x-auto px-4 pb-1">
                {overview.stores.map((s) => (
                  <Link key={s.id} to="/marketplace/boutique/$slug" params={{ slug: s.slug }} className="w-20 shrink-0 text-center">
                    <span className="mx-auto block size-16 overflow-hidden rounded-full border border-border bg-muted">{s.logo_url ? <Thumb url={s.logo_url} alt="" /> : <span className="flex size-full items-center justify-center font-display text-lg font-bold text-muted-foreground">{s.name.slice(0, 1).toUpperCase()}</span>}</span>
                    <span className="mt-1.5 line-clamp-2 block text-[0.6875rem] leading-tight font-medium text-foreground">{s.name}</span>
                    <span className="block text-[0.625rem] text-muted-foreground">{s.products} produit{s.products > 1 ? "s" : ""}</span>
                  </Link>
                ))}
              </div>
            </Rail>
          ) : null}
          <ProductRail title="Promotions" products={home.data.promos} more={{ promo: true }} />
          <ProductRail title="Produits populaires" products={home.data.popular} more={{ tri: "popular" }} />
          <ProductRail title="Recommandés pour vous" products={home.data.recommended} />
          {home.data.newest.length > 0 ? (
            <section className="space-y-2.5 px-4">
              <div className="flex items-center justify-between gap-3"><h2 className="font-display text-base font-bold text-foreground">Nouveaux produits</h2><Link to="/marketplace" search={{ tri: "new" }} className="shrink-0 text-xs font-semibold text-electric">Tout voir</Link></div>
              <ProductGrid products={home.data.newest} />
            </section>
          ) : (
            <EmptyState icon={Store} title="Soyez le premier vendeur de PANU Market" description="Aucune boutique validée ne propose encore de produit. Ouvrez la vôtre : après validation par l'équipe PANU, vos produits apparaîtront ici."
              action={<Link to="/marketplace/vendre"><ActionButton>Ouvrir ma boutique</ActionButton></Link>} />
          )}
        </>
      ) : null}
    </div>
  );
}

function FilterPanel({ search, onApply }: { search: MarketSearch; onApply: (next: MarketSearch) => void }) {
  const [min, setMin] = useState(moneyInput(search.min));
  const [max, setMax] = useState(moneyInput(search.max));
  const [currency, setCurrency] = useState<"" | "USD" | "CDF">(search.devise ?? "");
  const [stock, setStock] = useState(Boolean(search.stock));
  const [promo, setPromo] = useState(Boolean(search.promo));
  const [sort, setSort] = useState<NonNullable<MarketSearch["tri"]>>(search.tri ?? "new");
  function apply(e: FormEvent) {
    e.preventDefault();
    const lo = parseMoney(min); const hi = parseMoney(max);
    onApply({ ...(search.q ? { q: search.q } : {}), ...(search.cat ? { cat: search.cat } : {}), ...(lo ? { min: lo } : {}), ...(hi ? { max: hi } : {}), ...(currency ? { devise: currency } : {}), ...(stock ? { stock: true } : {}), ...(promo ? { promo: true } : {}), ...(sort !== "new" ? { tri: sort } : {}) });
  }
  const check = "flex items-center gap-2 text-xs text-foreground";
  return (
    <form onSubmit={apply} className="space-y-3 rounded-2xl border border-border bg-surface p-3">
      <div className="grid grid-cols-3 gap-2">
        <input value={min} onChange={(e) => setMin(e.target.value)} inputMode="decimal" placeholder="Prix min." aria-label="Prix minimum" className={fieldClass} />
        <input value={max} onChange={(e) => setMax(e.target.value)} inputMode="decimal" placeholder="Prix max." aria-label="Prix maximum" className={fieldClass} />
        <select value={currency} onChange={(e) => setCurrency(e.target.value as "" | "USD" | "CDF")} aria-label="Devise" className={fieldClass}><option value="">Devise</option><option value="USD">Dollars ($)</option><option value="CDF">Francs (FC)</option></select>
      </div>
      <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Trier" className={fieldClass}>{SORTS.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}</select>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        <label className={check}><input type="checkbox" checked={stock} onChange={(e) => setStock(e.target.checked)} className="size-4 accent-primary" /> En stock uniquement</label>
        <label className={check}><input type="checkbox" checked={promo} onChange={(e) => setPromo(e.target.checked)} className="size-4 accent-primary" /> En promotion</label>
      </div>
      <ActionButton type="submit" className="w-full">Appliquer les filtres</ActionButton>
    </form>
  );
}
