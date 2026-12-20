import { describe, expect, it } from "vitest";

import {
  CATEGORY_GROUPS, CUSTOM_CATEGORY_ID, cleanCategories, findCategory, makePrimaryCategory, parseAccountType,
  publicCountry, resolveCategories, searchCategories, toggleCategory, validateCustomCategory,
} from "./profile-categories";

const ids = CATEGORY_GROUPS.flatMap((g) => g.items.map((c) => c.id));

describe("catalogue des catégories", () => {
  it("contient treize groupes et des identifiants uniques acceptés par la base", () => {
    expect(CATEGORY_GROUPS).toHaveLength(13);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => /^[a-z0-9-]{2,60}$/.test(id))).toBe(true);
    expect(ids).not.toContain(CUSTOM_CATEGORY_ID);
  });
  it("retrouve une catégorie sans accent ni majuscule", () => {
    expect(searchCategories("createur de cont").flatMap((g) => g.items.map((c) => c.label))).toEqual(["Créateur de contenu"]);
    expect(searchCategories("  ")).toHaveLength(13);
  });
});

describe("choix des catégories", () => {
  it("accepte quatre catégories et refuse la cinquième", () => {
    const four = ["musicien", "chanteur", "rappeur", "dj"];
    expect(toggleCategory(four.slice(0, 3), "dj")).toEqual(four);
    expect(toggleCategory(four, "danseur")).toEqual(four);
    expect(cleanCategories([...four, "danseur"])).toEqual(four);
  });
  it("la première choisie est la principale, et on peut en désigner une autre", () => {
    expect(resolveCategories(["musicien", "dj"], null)[0]?.label).toBe("Musicien");
    expect(makePrimaryCategory(["musicien", "dj"], "dj")).toEqual(["dj", "musicien"]);
  });
  it("retire une catégorie déjà choisie et ignore les identifiants inconnus", () => {
    expect(toggleCategory(["musicien", "dj"], "musicien")).toEqual(["dj"]);
    expect(cleanCategories(["musicien", "pirate", "musicien"])).toEqual(["musicien"]);
    expect(findCategory("pirate")).toBeNull();
  });
  it("n'affiche la catégorie personnalisée que lorsqu'un libellé validé est fourni", () => {
    expect(resolveCategories([CUSTOM_CATEGORY_ID, "dj"], null).map((c) => c.label)).toEqual(["DJ"]);
    expect(resolveCategories([CUSTOM_CATEGORY_ID, "dj"], "Apiculteur").map((c) => c.label)).toEqual(["Apiculteur", "DJ"]);
  });
});

describe("catégorie personnalisée", () => {
  it("accepte un libellé simple", () => {
    expect(validateCustomCategory("Apiculteur")).toBeNull();
  });
  it("refuse un lien, des chiffres, un texte trop court ou trop long", () => {
    expect(validateCustomCategory("http://x.com")).not.toBeNull();
    expect(validateCustomCategory("Top 1")).not.toBeNull();
    expect(validateCustomCategory("a")).not.toBeNull();
    expect(validateCustomCategory("a".repeat(41))).not.toBeNull();
  });
});

describe("type de compte et pays", () => {
  it("retombe sur le compte personnel pour une valeur inconnue", () => {
    expect(parseAccountType("entreprise")).toBe("entreprise");
    expect(parseAccountType("admin")).toBe("personnel");
  });
  it("affiche Congo-Kinshasa avec son drapeau, rien pour un code inconnu", () => {
    expect(publicCountry("CD")).toEqual({ code: "CD", flag: "🇨🇩", name: "Congo-Kinshasa" });
    expect(publicCountry("ZZ")).toBeNull();
    expect(publicCountry(null)).toBeNull();
  });
});
