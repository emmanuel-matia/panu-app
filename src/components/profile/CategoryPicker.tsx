import { Check, Search, Star, X } from "lucide-react";
import { useState } from "react";

import {
  CUSTOM_CATEGORY_ID, CUSTOM_CATEGORY_MAX, MAX_CATEGORIES, makePrimaryCategory, resolveCategories, searchCategories, toggleCategory,
} from "@/lib/profile-categories";
import { cn } from "@/lib/utils";

const STATUS_TEXT: Record<string, string> = {
  pending: "En attente de validation par l'équipe PANU : elle n'apparaît pas encore sur votre profil.",
  approved: "Validée par l'équipe PANU. La modifier la renvoie en validation.",
  rejected: "Refusée par l'équipe PANU. Proposez un autre libellé.",
};

/** Choix de quatre catégories au plus ; la première est la principale, les autres s'ouvrent depuis elle sur le profil. */
export function CategoryPicker({
  value,
  onChange,
  custom,
  onCustomChange,
  customStatus,
  savedCustom,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  custom: string;
  onCustomChange: (next: string) => void;
  /** État enregistré de la catégorie personnalisée, valable tant que son texte n'a pas changé. */
  customStatus: string;
  savedCustom: string;
}) {
  const [query, setQuery] = useState("");
  const groups = searchCategories(query);
  const chosen = resolveCategories(value, custom.trim() || "Catégorie personnalisée");
  const full = value.length >= MAX_CATEGORIES;
  const hasCustom = value.includes(CUSTOM_CATEGORY_ID);

  return (
    <fieldset className="space-y-3">
      <legend className="flex w-full items-center justify-between text-sm font-medium text-foreground">
        Catégories <span className="text-xs font-normal text-muted-foreground">{value.length}/{MAX_CATEGORIES}</span>
      </legend>
      <p className="text-xs text-muted-foreground">La catégorie principale apparaît sur votre profil ; les autres s'affichent en la touchant.</p>

      {chosen.length > 0 ? (
        <ul className="space-y-2" aria-label="Catégories choisies">
          {chosen.map((c, index) => (
            <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2">
              <span className="min-w-0 text-sm text-foreground">
                <span className="block truncate font-medium">{c.label}</span>
                <span className="text-xs text-muted-foreground">{index === 0 ? "Catégorie principale" : "Catégorie secondaire"}</span>
              </span>
              {index === 0 ? <Star className="size-4 fill-current text-primary" aria-hidden="true" /> : (
                <button type="button" onClick={() => onChange(makePrimaryCategory(value, c.id))} className="rounded-full border border-border px-2.5 py-1 text-xs font-semibold text-surface-foreground">
                  Principale
                </button>
              )}
              <button type="button" onClick={() => onChange(toggleCategory(value, c.id))} aria-label={`Retirer ${c.label}`} className="flex size-8 items-center justify-center rounded-full border border-border text-muted-foreground">
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.75} />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Rechercher une catégorie"
          placeholder="Rechercher une catégorie"
          className="h-11 w-full rounded-xl border border-border bg-surface pr-3 pl-9 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
        />
      </div>

      <div className="max-h-72 space-y-3 overflow-y-auto rounded-xl border border-border p-3">
        {groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune catégorie ne correspond. Vous pouvez proposer une catégorie personnalisée ci-dessous.</p>
        ) : (
          groups.map((group) => (
            <div key={group.label}>
              <p className="mb-1.5 text-xs font-semibold text-muted-foreground">{group.label}</p>
              <div className="flex flex-wrap gap-1.5">
                {group.items.map((c) => {
                  const selected = value.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={selected}
                      disabled={full && !selected}
                      onClick={() => onChange(toggleCategory(value, c.id))}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium disabled:opacity-40",
                        selected ? "border-transparent bg-brand text-primary-foreground" : "border-border text-surface-foreground",
                      )}
                    >
                      {selected ? <Check className="size-3.5" /> : null}
                      {c.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
      {full ? <p className="text-xs text-muted-foreground">Quatre catégories au maximum : retirez-en une pour en choisir une autre.</p> : null}

      <div className="space-y-2 rounded-xl border border-border p-3">
        <label htmlFor="custom-category" className="text-sm font-medium text-foreground">Ajouter une catégorie personnalisée</label>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <input
            id="custom-category"
            value={custom}
            maxLength={CUSTOM_CATEGORY_MAX}
            onChange={(e) => onCustomChange(e.target.value)}
            placeholder="Ex. : Apiculteur"
            className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
          />
          <button
            type="button"
            disabled={!hasCustom && (full || custom.trim().length < 2)}
            onClick={() => onChange(toggleCategory(value, CUSTOM_CATEGORY_ID))}
            className="h-11 rounded-xl border border-border px-4 text-sm font-semibold text-surface-foreground disabled:opacity-40"
          >
            {hasCustom ? "Retirer" : "Ajouter"}
          </button>
        </div>
        <p className="text-xs text-muted-foreground">
          {hasCustom && custom.trim() === savedCustom && STATUS_TEXT[customStatus]
            ? STATUS_TEXT[customStatus]
            : "Soumise aux règles de modération de PANU : elle apparaît sur votre profil après validation par l'équipe."}
        </p>
      </div>
    </fieldset>
  );
}
