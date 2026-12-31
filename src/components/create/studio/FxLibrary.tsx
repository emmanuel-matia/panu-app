import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Image as ImageIcon, PersonStanding, ScanFace, Search, Star, type LucideIcon } from "lucide-react";

import { loadFxDemo, paintFxThumb } from "@/lib/fx-demo";
import { FX_BY_ID, FX_CATEGORIES, FX_CATEGORY_LABELS, FX_LIBRARY, NEEDS_LABELS, searchFx, type FxCategory, type FxDef, type FxNeeds } from "@/lib/fx-library";
import { cn } from "@/lib/utils";

type Demo = Awaited<ReturnType<typeof loadFxDemo>>;
const NEEDS_ICON: Record<FxNeeds, LucideIcon> = { aucun: ImageIcon, corps: PersonStanding, visage: ScanFace };

/** Vignette : le vrai rendu de l'effet sur la photo de démonstration ; animée quand `live`. */
export function FxThumb({ id, demo, live, className }: { id: string; demo: Demo | null; live?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !demo) return;
    if (!live) { paintFxThumb(c, demo, id, 1.37); return; }
    let raf = 0;
    const began = performance.now();
    const tick = () => { paintFxThumb(c, demo, id, (performance.now() - began) / 1000 + 1.37); raf = requestAnimationFrame(tick); };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [id, demo, live]);
  return <canvas ref={ref} width={live ? 240 : 150} height={live ? 320 : 200} aria-hidden className={cn("block w-full bg-muted", className)} />;
}

/** Bibliothèque d'effets PANU : rubriques, recherche, favoris, vignettes réelles. `children` reçoit les réglages de l'effet choisi. */
export function FxLibrary({
  selected, favorites, onToggleFavorite, onTry, children, initialCategory,
}: {
  /** Rubrique ouverte en premier (« Tendance » par défaut). */ initialCategory?: FxCategory;
  selected: string | null; favorites: ReadonlySet<string>; onToggleFavorite: (id: string) => void; onTry: (id: string) => void; children?: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<FxCategory | "favoris">(initialCategory ?? "tendance");
  const [demo, setDemo] = useState<Demo | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true;
    loadFxDemo().then((d) => on && setDemo(d), () => on && setFailed(true));
    return () => { on = false; };
  }, []);
  const list = useMemo(() => searchFx(category, query, favorites), [category, query, favorites]);
  const current: FxDef | null = selected ? FX_BY_ID.get(selected) ?? null : null;
  const CurrentIcon = current ? NEEDS_ICON[current.needs] : null;

  return (
    <div className="space-y-3">
      {current ? (
        <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3 rounded-xl border border-border bg-background p-2" data-testid="effet-choisi">
          <FxThumb id={current.id} demo={demo} live className="aspect-[3/4] rounded-lg" />
          <div className="min-w-0 space-y-2">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold">{current.label}</p>
                <p className="truncate text-xs text-muted-foreground">{FX_CATEGORY_LABELS[current.cats[0]!]}</p>
                <p className="mt-0.5 flex items-center gap-1 text-[0.6875rem] font-semibold text-accent">{CurrentIcon ? <CurrentIcon className="size-3.5 shrink-0" /> : null}{NEEDS_LABELS[current.needs]}</p>
              </div>
              <button type="button" aria-pressed={favorites.has(`lib:${current.id}`)} aria-label={favorites.has(`lib:${current.id}`) ? "Retirer des favoris" : "Ajouter aux favoris"}
                onClick={() => onToggleFavorite(current.id)} className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted">
                <Star className={cn("size-4", favorites.has(`lib:${current.id}`) ? "fill-gold text-gold" : "")} />
              </button>
            </div>
            {children}
          </div>
        </div>
      ) : null}

      <label className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 rounded-xl border border-border bg-background px-3">
        <Search className="size-4 text-muted-foreground" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher des effets" aria-label="Rechercher des effets"
          className="min-h-10 min-w-0 bg-transparent text-sm outline-hidden placeholder:text-muted-foreground" />
      </label>

      <div className="-mx-3 flex gap-1 overflow-x-auto px-3" role="tablist" aria-label="Rubriques d'effets">
        {FX_CATEGORIES.map((c) => (
          <button key={c.id} type="button" role="tab" aria-selected={!query && category === c.id} onClick={() => { setQuery(""); setCategory(c.id); }}
            className={cn("min-h-10 shrink-0 border-b-2 px-2.5 text-sm font-semibold whitespace-nowrap", !query && category === c.id ? "border-primary text-foreground" : "border-transparent text-muted-foreground")}>
            {c.id === "favoris" ? <Star className="mr-1 inline size-3.5" /> : null}{c.label}
          </button>
        ))}
      </div>

      <p className="text-xs text-muted-foreground" data-testid="nombre-effets">
        {query ? `${list.length} résultat${list.length > 1 ? "s" : ""}` : `${list.length} effet${list.length > 1 ? "s" : ""} · ${FX_LIBRARY.length} dans la bibliothèque`}
      </p>
      {failed ? <p role="alert" className="text-xs text-destructive">Les vignettes n'ont pas pu être chargées (connexion). Les effets restent utilisables.</p> : null}

      {list.length ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-3">
          {list.map((f) => {
            const Icon = NEEDS_ICON[f.needs];
            const fav = favorites.has(`lib:${f.id}`);
            return (
              <div key={f.id} className={cn("relative overflow-hidden rounded-xl border-2 bg-background", selected === f.id ? "border-primary" : "border-transparent")}>
                <button type="button" aria-label={`Essayer l'effet ${f.label}`} aria-pressed={selected === f.id} onClick={() => onTry(f.id)} className="block w-full text-left">
                  <span className="relative block">
                    <FxThumb id={f.id} demo={demo} className="aspect-[3/4]" />
                    <span className="absolute bottom-1 left-1 flex items-center gap-1 rounded-full bg-background/80 px-1.5 py-0.5 text-[0.625rem] font-semibold" title={NEEDS_LABELS[f.needs]}>
                      <Icon className="size-3" />{f.needs === "aucun" ? "Tout média" : f.needs === "corps" ? "Corps" : "Visage"}
                    </span>
                    {f.fresh ? <span className="absolute top-1 left-1 rounded-full bg-primary px-1.5 py-0.5 text-[0.625rem] font-bold text-primary-foreground">Nouveau</span> : null}
                  </span>
                  <span className="block px-1.5 pt-1 text-xs font-semibold leading-tight">{f.label}</span>
                  <span className="block truncate px-1.5 text-[0.625rem] text-muted-foreground">{FX_CATEGORY_LABELS[f.cats[0]!]}</span>
                  <span className="m-1.5 block rounded-full bg-primary/20 py-1 text-center text-[0.6875rem] font-bold text-foreground">Essayer</span>
                </button>
                <button type="button" aria-pressed={fav} aria-label={fav ? `Retirer ${f.label} des favoris` : `Ajouter ${f.label} aux favoris`} onClick={() => onToggleFavorite(f.id)}
                  className="absolute top-1 right-1 flex size-8 items-center justify-center rounded-full bg-background/80">
                  <Star className={cn("size-4", fav ? "fill-gold text-gold" : "")} />
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="py-4 text-center text-sm text-muted-foreground">
          {query ? "Aucun effet ne correspond à cette recherche." : "Aucun favori pour l'instant : touchez l'étoile d'un effet pour le retrouver ici."}
        </p>
      )}
    </div>
  );
}
