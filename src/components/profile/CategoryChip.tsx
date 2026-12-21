import { Link } from "@tanstack/react-router";
import { ChevronDown, Star } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { resolveCategories } from "@/lib/profile-categories";

const chip = "inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border border-primary/40 bg-primary/15 px-3 text-[0.8125rem] font-semibold text-foreground";

/** Catégorie principale du profil ; les autres catégories s'ouvrent en touchant la principale. */
export function CategoryChip({ categories, customCategory, isOwner }: { categories: string[]; customCategory: string | null; isOwner: boolean }) {
  const list = resolveCategories(categories, customCategory);
  const main = list[0];
  if (!main) {
    return isOwner ? (
      <Link to="/profil/modifier" className={`${chip} border-dashed text-muted-foreground`}>
        <Star className="size-4 shrink-0" strokeWidth={1.75} /> Choisir une catégorie
      </Link>
    ) : null;
  }
  const others = list.slice(1);
  if (others.length === 0) {
    return (
      <p className={chip}>
        <Star className="size-4 shrink-0 fill-current text-primary" /> <span className="truncate">{main.label}</span>
      </p>
    );
  }
  return (
    <Popover>
      <PopoverTrigger className={chip} aria-label={`${main.label}, catégorie principale. Voir les autres catégories`}>
        <Star className="size-4 shrink-0 fill-current text-primary" />
        <span className="truncate">{main.label}</span>
        <ChevronDown className="size-4 shrink-0" strokeWidth={2} />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-3">
        <p className="text-xs font-medium text-muted-foreground">Autres catégories</p>
        <ul className="mt-2 space-y-1.5">
          {others.map((c) => (
            <li key={c.id} className="text-sm font-medium text-popover-foreground">{c.label}</li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
